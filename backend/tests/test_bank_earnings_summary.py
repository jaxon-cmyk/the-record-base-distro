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
