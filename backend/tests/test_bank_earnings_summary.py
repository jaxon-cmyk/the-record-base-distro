import asyncio
import csv
import io
import os
from types import SimpleNamespace

from starlette.datastructures import UploadFile

os.environ.setdefault("MONGO_URL", "mongodb://localhost:27017")
os.environ.setdefault("DB_NAME", "test_db")
os.environ.setdefault("JWT_SECRET", "test-secret")

from backend import server


class Cursor:
    def __init__(self, items):
        self.items = items

    async def to_list(self, _limit):
        return list(self.items)


class Collection:
    def __init__(self, docs=None):
        self.docs = [dict(doc) for doc in (docs or [])]

    @staticmethod
    def matches(doc, query):
        for key, value in query.items():
            actual = doc.get(key)
            if isinstance(value, dict) and "$nin" in value:
                if actual in value["$nin"]:
                    return False
            elif actual != value:
                return False
        return True

    def find(self, query=None, _projection=None):
        return Cursor([doc for doc in self.docs if self.matches(doc, query or {})])

    async def find_one(self, query, _projection=None):
        return next((doc for doc in self.docs if self.matches(doc, query)), None)

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def update_one(self, query, update):
        doc = next((doc for doc in self.docs if self.matches(doc, query)), None)
        if not doc:
            return
        for key, value in update.get("$inc", {}).items():
            doc[key] = float(doc.get(key, 0) or 0) + float(value)
        for key, value in update.get("$set", {}).items():
            doc[key] = value


def make_upload(rows, filename="2026-08-09-Artists-Earning-Summary.csv"):
    content = io.StringIO()
    writer = csv.DictWriter(content, fieldnames=["User ID", "User Email", "Release Artist", "Total"])
    writer.writeheader()
    writer.writerows(rows)
    return UploadFile(filename=filename, file=io.BytesIO(content.getvalue().encode()))


def make_track_upload(rows):
    content = io.StringIO()
    writer = csv.DictWriter(content, fieldnames=[
        "User ID", "User Email", "Release Title", "Release Artist", "Release UPC",
        "Track Title", "Track Artist", "Track ISRC", "Royalty Share", "Total",
    ])
    writer.writeheader()
    writer.writerows(rows)
    return UploadFile(
        filename="2026-10-04-Tracks-Earning-Summary-Report-173332.csv",
        file=io.BytesIO(content.getvalue().encode()),
    )


def test_artist_earnings_summary_credits_each_matched_artist_and_replaces_month(monkeypatch):
    users = Collection([
        {"_id": "artist-1", "role": "artist", "artist_name": "Jaxon West", "name": "Jaxon", "email": "jaxon@example.com", "wallet_balance": 0, "bank_balance": 0},
        {"_id": "artist-2", "role": "artist", "artist_name": "B&J", "name": "B and J", "email": "bj@example.com", "wallet_balance": 2, "bank_balance": 2},
    ])
    transactions = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=users,
        releases=Collection(),
        transactions=transactions,
        transaction_history=Collection(),
    ))

    first = asyncio.run(server.process_royalty_report_file(make_upload([
        {"User ID": "173332", "User Email": "owner@example.com", "Release Artist": "Jaxon West", "Total": "1.25"},
        {"User ID": "173332", "User Email": "owner@example.com", "Release Artist": "B&J", "Total": "0.50"},
    ])))
    assert first["source_format"] == "artist_earning_summary"
    assert first["period"] == "2026-08"
    assert first["matched_rows"] == 2
    assert users.docs[0]["bank_balance"] == 1.25
    assert users.docs[1]["bank_balance"] == 2.5

    second = asyncio.run(server.process_royalty_report_file(make_upload([
        {"User ID": "173332", "User Email": "owner@example.com", "Release Artist": "Jaxon West", "Total": "2.00"},
        {"User ID": "173332", "User Email": "owner@example.com", "Release Artist": "B&J", "Total": "0.50"},
    ])))
    assert second["matched_rows"] == 2
    assert users.docs[0]["bank_balance"] == 2.0
    assert users.docs[1]["bank_balance"] == 2.5
    assert len(transactions.docs) == 2
    assert sorted(doc["amount"] for doc in transactions.docs) == [0.5, 2.0]


def test_track_earnings_summary_uses_release_code_and_rounds_artist_total_once(monkeypatch):
    users = Collection([{
        "_id": "artist-1", "role": "artist", "artist_name": "Account Name",
        "name": "Account Name", "email": "artist@example.com", "wallet_balance": 0, "bank_balance": 0,
    }])
    transactions = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=users,
        releases=Collection([{
            "id": "release-1", "user_id": "artist-1", "primary_artists": ["Different Public Artist"],
            "upc": "0672896188768", "tracks": [{"isrc": "QZTB32668768"}],
        }]),
        transactions=transactions,
        transaction_history=Collection(),
    ))
    rows = [
        {"User ID": "173332", "User Email": "distributor@example.com", "Release Title": "Test",
         "Release Artist": "Composite Artist", "Release UPC": "0672896188768",
         "Track Title": f"Track {index}", "Track Artist": "Composite Artist",
         "Track ISRC": "QZTB32668768", "Royalty Share": "100%", "Total": "0.006"}
        for index in range(2)
    ]
    first = asyncio.run(server.process_royalty_report_file(make_track_upload(rows)))
    second = asyncio.run(server.process_royalty_report_file(make_track_upload(rows)))
    assert first["source_format"] == "track_earning_summary"
    assert first["period"] == "2026-10"
    assert first["matched_rows"] == 1
    assert first["total_amount"] == 0.01
    assert second["users_updated"] == 0
    assert users.docs[0]["bank_balance"] == users.docs[0]["wallet_balance"] == 0.01
    assert len(transactions.docs) == 1


def test_track_earnings_summary_skips_conflicting_release_owners(monkeypatch):
    users = Collection([
        {"_id": "artist-1", "role": "artist", "artist_name": "One", "wallet_balance": 0, "bank_balance": 0},
        {"_id": "artist-2", "role": "artist", "artist_name": "Two", "wallet_balance": 0, "bank_balance": 0},
    ])
    transactions = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(
        users=users,
        releases=Collection([
            {"id": "release-1", "user_id": "artist-1", "upc": "0672896188768", "tracks": []},
            {"id": "release-2", "user_id": "artist-2", "upc": "0672896188768", "tracks": []},
        ]),
        transactions=transactions,
        transaction_history=Collection(),
    ))
    rows = [{"Release Artist": "Shared Name", "Release UPC": "0672896188768", "Track Title": "Track",
             "Track ISRC": "", "Total": "1.00"} for _ in range(2)]
    result = asyncio.run(server.process_royalty_report_file(make_track_upload(rows)))
    assert result["matched_rows"] == 0
    assert result["skipped_rows"] == 2
    assert result["artist_breakdown"][0]["status"] == "ambiguous_release_owner"
    assert users.docs[0]["bank_balance"] == users.docs[1]["bank_balance"] == 0
    assert transactions.docs == []


def test_unmatched_track_artist_can_be_mapped_and_reimported_without_duplicate_credit(monkeypatch):
    users = Collection([{"_id": "artist-1", "role": "artist", "name": "Legal Name", "email": "artist@example.com", "wallet_balance": 0, "bank_balance": 0}])
    transactions = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users, releases=Collection(), transactions=transactions, transaction_history=Collection()))
    rows = [{"Release Artist": "Stage Name", "Release UPC": "0672896188768", "Track Title": "Song", "Total": "1.23"}]
    first = asyncio.run(server.process_royalty_report_file(make_track_upload(rows)))
    assert first["skipped_rows"] == 1
    assert first["artist_breakdown"][0]["upc"] == "0672896188768"
    mappings = {"0672896188768": "artist-1"}
    second = asyncio.run(server.process_royalty_report_file(make_track_upload(rows), artist_mappings=mappings))
    third = asyncio.run(server.process_royalty_report_file(make_track_upload(rows), artist_mappings=mappings))
    assert second["skipped_rows"] == third["skipped_rows"] == 0
    assert users.docs[0]["bank_balance"] == 1.23
    assert third["users_updated"] == 0
    assert len(transactions.docs) == 1


def test_track_report_uses_only_upc_and_replaces_old_artist_credit(monkeypatch):
    users = Collection([{"_id": "artist-1", "role": "artist", "artist_name": "Stage Name", "wallet_balance": 2.0, "bank_balance": 2.0}])
    old_key = f"artist-earnings-summary:2026-10:{server.normalize_import_artist_text('Stage Name')}"
    legacy = {"id": "old-1", "user_id": "artist-1", "amount": 2.0, "import_key": old_key}
    transactions = Collection([legacy])
    history = Collection([legacy])
    monkeypatch.setattr(server, "db", SimpleNamespace(users=users, releases=Collection(), transactions=transactions, transaction_history=history))
    rows = [{"Release Artist": "Stage Name", "Release UPC": "0672896188768", "Track Title": "Song", "Total": "1.25"}]
    first = asyncio.run(server.process_royalty_report_file(make_track_upload(rows)))
    assert first["matched_rows"] == 0
    assert first["skipped_rows"] == 1
    assert users.docs[0]["bank_balance"] == 0
    assert transactions.docs[0]["amount"] == 0
    second = asyncio.run(server.process_royalty_report_file(make_track_upload(rows), artist_mappings={"0672896188768": "artist-1"}))
    third = asyncio.run(server.process_royalty_report_file(make_track_upload(rows), artist_mappings={"0672896188768": "artist-1"}))
    assert second["matched_rows"] == 1
    assert third["users_updated"] == 0
    assert users.docs[0]["bank_balance"] == 1.25
    assert len(transactions.docs) == 2
