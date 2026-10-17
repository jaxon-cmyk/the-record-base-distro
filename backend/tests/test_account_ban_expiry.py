"""Ban timing and race regressions, isolated from application startup/services."""
import ast
import asyncio
import re
import logging
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock
import uuid

NOW = datetime(2026, 9, 7, 12, tzinfo=timezone.utc)


class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW if tz else NOW.replace(tzinfo=None)


class HTTPException(Exception):
    def __init__(self, status_code, detail):
        self.status_code = status_code
        super().__init__(detail)


class Users:
    def __init__(self, doc):
        self.doc = deepcopy(doc)
        self.writes = 0
        self.replace_on_update = None

    async def update_one(self, query, update):
        self.writes += 1
        if self.replace_on_update:
            self.doc.update(self.replace_on_update)
            self.replace_on_update = None
        if any(self.doc.get(k) != v for k, v in query.items()):
            return SimpleNamespace(matched_count=0)
        self.doc.update(deepcopy(update['$set']))
        for key, value in update.get('$push', {}).items():
            self.doc[key] = (self.doc.get(key, []) + deepcopy(value['$each']))[value['$slice']:]
        return SimpleNamespace(matched_count=1)

    async def find_one(self, query, projection=None):
        if self.doc['_id'] != query['_id']:
            return None
        return deepcopy(self.doc) if projection is None else {
            k: deepcopy(v) for k, v in self.doc.items() if k == '_id' or projection.get(k)
        }


class BanExpiryTests(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls):
        source = Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
        names = {'parse_account_ban_end', 'get_active_ban_status', 'lift_account_ban',
                 'expire_account_ban', 'expire_due_account_bans', 'unban_user',
                 'load_account_compliance_data', 'serialize_compliance_timeline_event', '_compliance_event_sort_key'}
        nodes = [node for node in ast.parse(source).body if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name in names]
        for node in nodes:
            node.decorator_list = []
            node.returns = None
            for arg in [*node.args.args, *node.args.kwonlyargs]:
                arg.annotation = None
        cls.code = compile(ast.Module(body=nodes, type_ignores=[]), 'server.py', 'exec')

    def setUp(self):
        self.user = {'_id': 'u1', 'banned_at': (NOW-timedelta(days=7)).isoformat(),
                     'banned_until': NOW.isoformat(), 'banned_reason': 'test', 'banned_by': 'admin',
                     'plan': 'artist', 'manual_review_status': 'pending', 'social_banned_at': 'separate'}
        self.users = Users(self.user)
        self.env = dict(datetime=Clock, timezone=timezone, uuid=uuid, asyncio=asyncio,
                        logger=logging.getLogger(__name__), re=re, _json_safe_value=lambda v: v,
                        build_release_user_id_clauses=lambda target: [{"user_id": target["_id"]}],
                        add_release_catalog_visibility_filter=lambda query: query,
                        db=SimpleNamespace(users=self.users), resolve_user_record_id=lambda v: v,
                        HTTPException=HTTPException, ObjectId=lambda v: v,
                        get_current_user=AsyncMock(return_value={'_id': 'admin'}),
                        require_admin_panel_access=lambda *args: None)
        exec(self.code, self.env)

    async def test_expires_at_exact_deadline_and_records_one_history_event(self):
        self.assertFalse(self.env['get_active_ban_status'](self.user)['active'])
        updated = await self.env['expire_account_ban'](self.user)
        self.assertIsNone(updated['banned_at'])
        self.assertEqual(updated['unbanned_at'], NOW.isoformat())
        self.assertEqual(updated['ban_lift_history'][0]['source'], 'expired')
        await self.env['expire_account_ban'](self.user)  # stale simultaneous caller
        self.assertEqual(len(self.users.doc['ban_lift_history']), 1)

    async def test_future_permanent_and_invalid_bans_stay_active(self):
        for end in [(NOW+timedelta(seconds=1)).isoformat(), None, 'bad-date']:
            user = {**self.user, 'banned_until': end}
            self.assertTrue(self.env['get_active_ban_status'](user)['active'])
            self.assertEqual(await self.env['expire_account_ban'](user), user)
        self.assertEqual(self.users.writes, 0)

    async def test_supported_timestamp_formats_expire_consistently(self):
        for end in ['2026-09-07T12:00:00Z', '2026-09-07T06:00:00-06:00',
                    '2026-09-07T12:00:00', NOW]:
            user = {**self.user, 'banned_until': end}
            self.users.doc = deepcopy(user)
            self.assertFalse(self.env['get_active_ban_status'](user)['active'])
            self.assertIsNone((await self.env['expire_account_ban'](user))['banned_at'])

    async def test_new_permanent_or_extended_ban_wins_race_with_expiry(self):
        for end in [None, (NOW+timedelta(days=30)).isoformat()]:
            self.users.doc = deepcopy(self.user)
            self.users.replace_on_update = {'banned_at': NOW.isoformat(), 'banned_until': end}
            updated = await self.env['expire_account_ban'](self.user)
            self.assertTrue(self.env['get_active_ban_status'](updated)['active'])
            self.assertNotIn('ban_lift_history', self.users.doc)

    async def test_expiry_preserves_independent_restrictions_and_plan(self):
        updated = await self.env['expire_account_ban'](self.user)
        for field in ['manual_review_status', 'social_banned_at', 'plan']:
            self.assertEqual(updated[field], self.user[field])

    async def test_manual_unban_clears_permanent_ban_and_records_staff_action(self):
        self.users.doc['banned_until'] = None
        result = await self.env['unban_user']('u1', object())
        self.assertEqual(result['message'], 'User unbanned')
        self.assertFalse(self.env['get_active_ban_status'](self.users.doc)['active'])
        self.assertEqual(self.users.doc['ban_lift_history'][0]['source'], 'admin')
        self.assertEqual(self.users.doc['ban_lift_history'][0]['actor_id'], 'admin')

    async def test_manual_unban_reports_conflict_instead_of_claiming_success(self):
        self.users.replace_on_update = {'banned_at': NOW.isoformat(), 'banned_until': None}
        with self.assertRaises(HTTPException) as error:
            await self.env['unban_user']('u1', object())
        self.assertEqual(error.exception.status_code, 409)

    async def test_compliance_timeline_contains_both_unban_types(self):
        class EmptyCollection:
            def find(self, *args):
                return self
            def sort(self, *args):
                return self
            async def to_list(self, *args):
                return []
        for name in ['account_risk_strikes', 'releases', 'notifications', 'legal_consents', 'rights_appeals', 'transactions']:
            setattr(self.env['db'], name, EmptyCollection())
        updated = await self.env['expire_account_ban'](self.user)
        updated['ban_lift_history'].append({'id': 'manual', 'source': 'admin', 'occurred_at': NOW.isoformat()})
        data = await self.env['load_account_compliance_data'](updated)
        self.assertEqual({e['title'] for e in data['timeline']},
                         {'Temporary ban expired', 'Account unbanned by staff'})
        self.assertTrue(all(e['type'] == 'account_unbanned' for e in data['timeline']))

    async def test_background_sweep_expires_accounts_without_login(self):
        async def cursor():
            yield deepcopy(self.user)
        self.users.find = lambda *args: cursor()
        await self.env['expire_due_account_bans']()
        self.assertIsNone(self.users.doc['banned_at'])


if __name__ == '__main__':
    unittest.main()
