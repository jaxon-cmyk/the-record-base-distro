import asyncio
import hashlib
import os
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

os.environ.setdefault('MONGO_URL', 'mongodb://localhost:27017')
os.environ.setdefault('DB_NAME', 'test_agreement')
os.environ.setdefault('JWT_SECRET', 'test-only-agreement-secret')
from backend import server


class AgreementTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.user = {'_id': '507f1f77bcf86cd799439011', 'email': 'test@example.invalid'}
        self.db = SimpleNamespace(users=SimpleNamespace(update_one=AsyncMock()), legal_consents=SimpleNamespace(insert_one=AsyncMock()))
        self.request = SimpleNamespace(json=AsyncMock(return_value={
            'agreement_version': server.CURRENT_AGREEMENT_TERMS_KEY,
            'agreement_sha256': server.CURRENT_AGREEMENT_SHA256,
        }), headers={'user-agent': 'test'}, client=SimpleNamespace(host='127.0.0.1'))

    async def test_exact_accepted_text_is_recorded(self):
        with patch.object(server, 'get_current_user', AsyncMock(return_value=self.user)), patch.object(server, 'db', self.db):
            result = await server.accept_agreement(self.request)
        doc = self.db.legal_consents.insert_one.await_args.args[0]
        self.assertEqual(result['agreement_version_accepted'], 11)
        self.assertEqual(doc['agreement_text'], server.CURRENT_AGREEMENT_TEXT)
        self.assertEqual(doc['agreement_sha256'], hashlib.sha256(doc['agreement_text'].encode()).hexdigest())

    async def test_stale_browser_cannot_accept_new_version(self):
        self.request.json.return_value = {'agreement_version': 'master_agreement_v10'}
        with patch.object(server, 'get_current_user', AsyncMock(return_value=self.user)), patch.object(server, 'db', self.db):
            with self.assertRaises(server.HTTPException) as err:
                await server.accept_agreement(self.request)
        self.assertEqual(err.exception.status_code, 409)
        self.db.users.update_one.assert_not_awaited()
        self.db.legal_consents.insert_one.assert_not_awaited()

    async def test_missing_body_cannot_accept(self):
        self.request.json.side_effect = ValueError('missing')
        with patch.object(server, 'get_current_user', AsyncMock(return_value=self.user)), patch.object(server, 'db', self.db):
            with self.assertRaises(server.HTTPException):
                await server.accept_agreement(self.request)
        self.db.users.update_one.assert_not_awaited()

    async def test_failed_consent_write_does_not_mark_account_accepted(self):
        self.db.legal_consents.insert_one.side_effect = RuntimeError('unavailable')
        with patch.object(server, 'get_current_user', AsyncMock(return_value=self.user)), patch.object(server, 'db', self.db):
            with self.assertRaises(RuntimeError):
                await server.accept_agreement(self.request)
        self.db.users.update_one.assert_not_awaited()

    async def test_public_text_and_terms_api_match(self):
        result = await server.public_current_agreement(server.Response())
        terms = server.serialize_legal_page({'sections': [{'title': 'Old', 'body': 'Old terms'}]}, 'terms')
        self.assertEqual(result['text'], server.CURRENT_AGREEMENT_TEXT)
        self.assertEqual(terms['agreement_sha256'], result['sha256'])
        self.assertEqual(len(terms['sections']), 33)
        self.assertIn('90', result['text'])
        self.assertNotIn('NOT PUBLISHED', result['text'])

    async def test_signup_stale_terms_rejected_before_account_creation(self):
        payload = server.UserRegister(email='test@example.com', password='test-password', name='Test', agreement_version='master_agreement_v10')
        with patch.object(server, 'db', self.db):
            with self.assertRaises(server.HTTPException) as err:
                await server.register(payload, server.Response(), self.request)
        self.assertEqual(err.exception.status_code, 409)

    async def test_signup_consent_preserves_exact_text(self):
        with patch.object(server, 'db', self.db):
            await server.log_legal_consent(user_id=self.user['_id'], email=self.user['email'], request=self.request, accepted_terms=server.CURRENT_AGREEMENT_TERMS_KEY)
        self.assertEqual(self.db.legal_consents.insert_one.await_args.args[0]['agreement_text'], server.CURRENT_AGREEMENT_TEXT)

    async def test_existing_v10_user_requires_new_acceptance(self):
        self.assertFalse(server.agreement_is_accepted({'agreement_version_accepted': 10}))
        self.assertTrue(server.agreement_is_accepted({'agreement_version_accepted': 11}))


if __name__ == '__main__':
    unittest.main()
