import asyncio
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from bson import ObjectId
from backend.tests.test_api_contract import server


def read(doc, key):
    for part in key.split('.'):
        if not isinstance(doc, dict) or part not in doc:
            return None
        doc = doc[part]
    return doc


def matches(doc, query):
    for key, value in query.items():
        if key == '$or':
            if not any(matches(doc, clause) for clause in value):
                return False
        elif isinstance(value, dict):
            actual = read(doc, key)
            if '$in' in value and actual not in value['$in']:
                return False
            if '$nin' in value and actual in value['$nin']:
                return False
            if '$exists' in value and (actual is not None) != value['$exists']:
                return False
        elif read(doc, key) != value:
            return False
    return True


class Cursor:
    def __init__(self, docs):
        self.docs = docs
    def sort(self, *_args):
        return self
    async def to_list(self, limit):
        return deepcopy(self.docs if limit is None else self.docs[:limit])


class Collection:
    def __init__(self, docs=()):
        self.docs = deepcopy(list(docs))
        self.fail_once = False
    def find(self, query, *_args):
        return Cursor([doc for doc in self.docs if matches(doc, query)])
    async def find_one(self, query):
        return deepcopy(next((doc for doc in self.docs if matches(doc, query)), None))
    async def count_documents(self, query):
        return sum(matches(doc, query) for doc in self.docs)
    async def update_one(self, query, update, upsert=False):
        if self.fail_once:
            self.fail_once = False
            raise TimeoutError('simulated persistence failure')
        doc = next((doc for doc in self.docs if matches(doc, query)), None)
        inserted = doc is None
        if inserted and not upsert:
            return SimpleNamespace(matched_count=0)
        if inserted:
            doc = deepcopy(query)
            self.docs.append(doc)
        for operator, values in update.items():
            if operator == '$setOnInsert' and not inserted:
                continue
            for key, value in values.items():
                target = doc
                parts = key.split('.')
                for part in parts[:-1]:
                    target = target.setdefault(part, {})
                key = parts[-1]
                if operator == '$inc':
                    target[key] = target.get(key, 0) + value
                elif operator == '$push':
                    target.setdefault(key, []).append(deepcopy(value))
                elif operator == '$unset':
                    target.pop(key, None)
                else:
                    target[key] = deepcopy(value)
        return SimpleNamespace(matched_count=1)
    async def update_many(self, query, update):
        for doc in list(self.docs):
            if matches(doc, query):
                await self.update_one({'id': doc['id']}, update)


@pytest.fixture
def bank(monkeypatch):
    user = {'_id': 'artist-1', 'role': 'artist', 'email': 'artist@example.com',
            'bank_balance': 10.0, 'wallet_balance': 10.0}
    credit = {'id': 'credit', 'user_id': 'artist-1', 'amount': 10, 'type': 'Credit', 'status': 'completed'}
    db = SimpleNamespace(users=Collection([user]), withdrawals=Collection(),
                         transactions=Collection([credit]), transaction_history=Collection([credit]))
    monkeypatch.setattr(server, 'db', db)
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value=deepcopy(user)))
    for name in ('require_not_manual_review', 'require_verified_tax_form', 'require_admin_panel_access'):
        monkeypatch.setattr(server, name, lambda *_args: None)
    monkeypatch.setattr(server, 'can_manage_artist_earnings', lambda _user: True)
    for name in ('send_notification_email', 'send_lifecycle_email_once', 'create_user_notification', 'log_audit_event', 'send_payout_completed_email'):
        monkeypatch.setattr(server, name, AsyncMock())
    return db


def request():
    return server.request_withdrawal(server.WithdrawalRequest(amount=7, payment_method='venmo', payment_details='@test'), SimpleNamespace())


def test_concurrent_requests_cannot_reuse_balance(bank, monkeypatch):
    async def run():
        barrier = asyncio.Event()
        calls = 0
        async def same_ledger(_ids):
            nonlocal calls
            calls += 1
            if calls == 2:
                barrier.set()
            await barrier.wait()
            return [{'type': 'Credit', 'amount': 10}]
        monkeypatch.setattr(server, '_load_bank_statement_transactions', same_ledger)
        results = await asyncio.gather(request(), request(), return_exceptions=True)
        assert sum(isinstance(result, dict) for result in results) == 1
        assert bank.users.docs[0]['bank_balance'] == 3
        assert len(bank.withdrawals.docs) == 1
        assert len(bank.transactions.docs) == len(bank.transaction_history.docs) == 2
    asyncio.run(run())


def test_failed_persistence_keeps_recoverable_reservation(bank):
    bank.transaction_history.fail_once = True
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(request())
    assert error.value.status_code == 503
    assert bank.users.docs[0]['bank_balance'] == 3
    reserved = next(iter(bank.users.docs[0]['payout_reservations'].values()))
    asyncio.run(server.persist_payout_reservation(reserved))
    asyncio.run(server.persist_payout_reservation(reserved))
    assert len(bank.withdrawals.docs) == 1
    assert len(bank.transactions.docs) == len(bank.transaction_history.docs) == 2
    assert bank.withdrawals.docs[0]['ledger_ready']


def test_cancel_retry_refunds_once_and_leaves_other_payout_unchanged(bank):
    result = asyncio.run(request())
    bank.transactions.docs.append({'id': 'other', 'withdrawal_id': 'other', 'user_id': 'artist-1', 'amount': -7,
                                   'source': 'Payout Request', 'type': 'Withdrawal', 'status': 'pending'})
    async def cancel():
        return await server.update_withdrawal_status(result['id'], server.WithdrawalStatusUpdate(status='canceled'), SimpleNamespace())
    asyncio.run(cancel())
    asyncio.run(cancel())
    assert bank.users.docs[0]['bank_balance'] == bank.users.docs[0]['wallet_balance'] == 10
    assert bank.transactions.docs[-1]['status'] == 'pending'
    assert bank.transactions.docs[1]['status'] == 'canceled'


def test_refund_failure_can_be_retried(bank):
    result = asyncio.run(request())
    bank.users.fail_once = True
    async def cancel():
        return await server.update_withdrawal_status(result['id'], server.WithdrawalStatusUpdate(status='failed'), SimpleNamespace())
    with pytest.raises(TimeoutError):
        asyncio.run(cancel())
    asyncio.run(cancel())
    assert bank.users.docs[0]['bank_balance'] == 10


def test_estimates_and_returned_debits_do_not_reduce_earnings():
    result = server.summarize_live_bank_balance([
        {'type': 'Credit', 'amount': 20}, {'type': 'Estimate', 'amount': 100},
        {'type': 'Withdrawal', 'amount': -7, 'status': 'returned'},
        {'type': 'Withdrawal', 'amount': -7, 'status': 'processing'},
    ])
    assert result['available_balance'] == 13
    assert result['total_credits'] == 20
    assert result['total_debits'] == 7
    assert not server.summarize_live_bank_balance([{'type': 'Estimate'}])['has_entries']


def test_owner_reset_zeros_balances_hides_prior_ledger_and_keeps_audit(bank, monkeypatch):
    bank.transactions.docs[0]['created_at'] = '2026-09-01T00:00:00+00:00'
    bank.transaction_history.docs[0]['created_at'] = '2026-09-01T00:00:00+00:00'
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'owner-1', 'role': 'owner', 'email': 'owner@example.com'}))
    result = asyncio.run(server.reset_artist_royalties(
        server.ArtistRoyaltyResetRequest(target_user_id='artist-1', reason='Correct opening balance'), SimpleNamespace(),
    ))
    artist = bank.users.docs[0]
    assert artist['bank_balance'] == artist['wallet_balance'] == 0
    assert artist['bank_reset_history'][0]['previous_bank_balance'] == 10
    assert result['reset_at'] == artist['bank_reset_at']
    assert server.filter_bank_entries_after_reset(bank.transactions.docs, [artist]) == []
    assert len(server.filter_bank_entries_after_reset([
        *bank.transactions.docs,
        {'id': 'new-credit', 'user_id': 'artist-1', 'created_at': '9999-01-01T00:00:00+00:00', 'amount': 2},
    ], [artist])) == 1
    assert len(bank.transactions.docs) == 1  # Historical accounting evidence is retained.


def test_owner_reset_rejects_pending_payout(bank, monkeypatch):
    bank.withdrawals.docs.append({'user_id': 'artist-1', 'status': 'pending'})
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'owner-1', 'role': 'owner'}))
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.reset_artist_royalties(
            server.ArtistRoyaltyResetRequest(target_user_id='artist-1', reason='Correction'), SimpleNamespace(),
        ))
    assert error.value.status_code == 409
    assert bank.users.docs[0]['bank_balance'] == 10


def test_owner_reset_all_zeros_accounts_and_is_idempotent_per_batch(bank, monkeypatch):
    bank.users.docs.append({'_id': 'artist-2', 'role': 'artist', 'email': 'second@example.com',
                            'bank_balance': 7.0, 'wallet_balance': 7.0})
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'owner-1', 'role': 'owner'}))
    payload = server.AllArtistRoyaltyResetRequest(
        reason='Correct opening balances', confirmation='RESET ALL ARTIST ROYALTIES',
        batch_id='8181361e-61e4-4f90-815d-dad8d078eae0',
    )
    first = asyncio.run(server.reset_all_artist_royalties(payload, SimpleNamespace()))
    second = asyncio.run(server.reset_all_artist_royalties(payload, SimpleNamespace()))
    assert first['reset_count'] == second['reset_count'] == 2
    assert first['failed_count'] == second['failed_count'] == 0
    assert all(user['bank_balance'] == user['wallet_balance'] == 0 for user in bank.users.docs)
    assert all(len(user['bank_reset_history']) == 1 for user in bank.users.docs)


def test_owner_reset_all_blocks_entire_batch_for_pending_payout(bank, monkeypatch):
    bank.withdrawals.docs.append({'user_id': 'artist-1', 'status': 'pending'})
    monkeypatch.setattr(server, 'get_current_user', AsyncMock(return_value={'_id': 'owner-1', 'role': 'owner'}))
    payload = server.AllArtistRoyaltyResetRequest(
        reason='Correction', confirmation='RESET ALL ARTIST ROYALTIES',
        batch_id='8181361e-61e4-4f90-815d-dad8d078eae0',
    )
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(server.reset_all_artist_royalties(payload, SimpleNamespace()))
    assert error.value.status_code == 409
    assert bank.users.docs[0]['bank_balance'] == 10


def test_both_mongo_identifier_types_are_retained():
    identifier = ObjectId()
    ids = server.collect_scope_user_identifiers([{'_id': identifier}, {'_id': str(identifier)}])
    assert len(ids) == 2
    assert identifier in ids and str(identifier) in ids


def test_full_history_is_loaded_once(bank):
    rows = [{'id': str(n), 'user_id': 'artist-1', 'amount': 1, 'type': 'Credit'} for n in range(2505)]
    bank.transactions = Collection(rows)
    bank.transaction_history = Collection(rows)
    loaded = asyncio.run(server._load_bank_statement_transactions(['artist-1']))
    assert len(loaded) == 2505
    assert server.summarize_live_bank_balance(loaded)['available_balance'] == 2505


def test_legacy_payout_match_uses_timestamp_not_only_amount():
    query = server.withdrawal_ledger_query({'id': 'one', 'user_id': 'artist-1', 'amount': 7, 'created_at': '2026-09-07T10:00:00'})
    entry = {'user_id': 'artist-1', 'amount': -7, 'source': 'Payout Request', 'type': 'Withdrawal', 'created_at': '2026-09-07T11:00:00'}
    assert not matches(entry, query)
    entry['created_at'] = '2026-09-07T10:00:00'
    assert matches(entry, query)


def test_complete_only_updates_selected_payout(bank):
    result = asyncio.run(request())
    bank.transaction_history.docs.append({'id': 'other', 'withdrawal_id': 'other', 'user_id': 'artist-1', 'amount': -7,
                                         'source': 'Payout Request', 'type': 'Withdrawal', 'status': 'pending'})
    asyncio.run(server.complete_withdrawal(result['id'], SimpleNamespace()))
    assert bank.transactions.docs[1]['status'] == 'completed'
    assert bank.transaction_history.docs[-1]['status'] == 'pending'
    assert bank.users.docs[0]['bank_balance'] == 3


def test_missing_history_fails_closed(bank):
    class BrokenCollection:
        def find(self, *_args):
            raise TimeoutError('unavailable')
    bank.transaction_history = BrokenCollection()
    with pytest.raises(server.HTTPException) as error:
        asyncio.run(request())
    assert error.value.status_code == 503
    assert bank.users.docs[0]['bank_balance'] == 10
    assert bank.withdrawals.docs == []
