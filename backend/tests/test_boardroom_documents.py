import asyncio
import io
import os
import zipfile
from types import SimpleNamespace

import pytest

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

    async def count_documents(self, query):
        return len(self.docs)

    async def find_one(self, query, _projection=None):
        return next((doc for doc in self.docs if all(doc.get(key) == value for key, value in query.items())), None)

    def find(self, query=None, _projection=None):
        query = query or {}
        return Cursor([doc for doc in self.docs if all(doc.get(key) == value for key, value in query.items())])

    async def insert_one(self, doc):
        self.docs.append(dict(doc))

    async def insert_many(self, docs):
        self.docs.extend(dict(doc) for doc in docs)

    async def update_one(self, query, update):
        document = await self.find_one(query)
        if document:
            document.update(update.get("$set", {}))


def test_seeded_boardroom_documents_have_required_templates_and_review_metadata(monkeypatch):
    collection = Collection()
    monkeypatch.setattr(server, "db", SimpleNamespace(boardroom_documents=collection))

    asyncio.run(server.seed_boardroom_documents())

    assert len(collection.docs) == 15
    assert {document["status"] for document in collection.docs} == {"draft"}
    assert all(document["legal_review_status"] == "not_reviewed" for document in collection.docs)
    assert {"Formal Policy Violation Notice", "Staff Offer & Onboarding Letter"}.issubset({document["title"] for document in collection.docs})


def test_published_snapshot_is_required_for_download_and_preserves_body():
    document = {
        "id": "doc-1",
        "slug": "incident-report",
        "title": "Incident Report",
        "category": "Incidents",
        "purpose": "Capture facts",
        "body": "Reported by: [[reported_by]]",
        "placeholders": ["reported_by"],
        "legal_review_required": False,
        "status": "published",
        "version": 1,
        "published_snapshot": {
            "title": "Incident Report",
            "category": "Incidents",
            "purpose": "Capture facts",
            "body": "Reported by: [[reported_by]]",
            "placeholders": ["reported_by"],
            "legal_review_required": False,
            "version": 1,
        },
    }
    serialized = server.serialize_boardroom_document(document, published_view=True)
    assert serialized["body"] == "Reported by: [[reported_by]]"
    assert b"Reported by" in server.build_boardroom_document_pdf(serialized)
    docx = server.build_boardroom_document_docx(serialized)
    with zipfile.ZipFile(io.BytesIO(docx)) as archive:
        assert "word/document.xml" in archive.namelist()
        assert "reported_by" in archive.read("word/document.xml").decode()


def test_publish_rejects_unreviewed_legal_document(monkeypatch):
    document = {
        "id": "doc-1",
        "title": "Warning",
        "category": "Discipline",
        "body": "Body",
        "legal_review_required": True,
        "legal_review_status": "not_reviewed",
        "status": "review",
    }
    monkeypatch.setattr(server, "db", SimpleNamespace(boardroom_documents=Collection([document])))
    monkeypatch.setattr(server, "get_current_user", lambda _request: asyncio.sleep(0, result={"_id": "admin-1", "email": "admin@example.com", "role": "admin", "power_level": 10}))

    with pytest.raises(server.HTTPException) as exc_info:
        asyncio.run(server.publish_boardroom_document("doc-1", object()))
    assert exc_info.value.status_code == 400
    assert "Legal review" in exc_info.value.detail
