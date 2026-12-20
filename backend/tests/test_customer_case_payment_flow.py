"""Execute the payment functions in isolation without starting the application."""
import ast
import asyncio
import json
import logging
from copy import deepcopy
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock


def matches(doc, query):
    return all(doc.get(key) != value['$ne'] if isinstance(value, dict) and '$ne' in value
               else doc.get(key) == value for key, value in query.items())


class Collection:
    def __init__(self, doc):
        self.doc = deepcopy(doc)

    async def find_one(self, query, *args, **kwargs):
        return deepcopy(self.doc) if matches(self.doc, query) else None

    async def update_one(self, query, update, **kwargs):
        if matches(self.doc, query):
            self.doc.update(update['$set'])


class Session(dict):
    def __getattr__(self, key):
        try:
            return self[key]
        except KeyError as exc:
            raise AttributeError(key) from exc


class CasePaymentTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        source = Path(__file__).resolve().parents[1].joinpath('server.py').read_text()
        names = {'fulfill_customer_case_payment', 'sync_user_subscription_from_stripe_event', 'check_payment_status', 'stripe_webhook'}
        nodes = [node for node in ast.parse(source).body if isinstance(node, ast.AsyncFunctionDef) and node.name in names]
        for node in nodes:
            node.decorator_list = []
            node.returns = None
            for arg in node.args.args:
                arg.annotation = None
        self.db = SimpleNamespace(
            customer_cases=Collection({'id': 'case-1', 'user_id': 'u1', 'amount_cents': 5000,
                                       'currency': 'usd', 'payment_status': 'pending', 'status': 'payment_due'}),
            payment_transactions=Collection({'id': 'txn-1', 'session_id': 'cs_1', 'user_id': 'u1',
                                             'account_case_id': 'case-1', 'purpose': 'customer_case_fee',
                                             'payment_status': 'pending', 'plan': 'account_case'}),
            users=SimpleNamespace(update_one=AsyncMock()),
        )
        self.session = Session(id='cs_1', mode='payment', status='complete', payment_status='paid',
                               amount_total=5000, currency='usd')
        self.env = dict(db=self.db, datetime=datetime, timezone=timezone, asyncio=asyncio,
                        extract_stripe_subscription_id=lambda obj: None,
                        extract_stripe_object_id=lambda obj: obj,
                        parse_stripe_timestamp=lambda value: None,
                        get_stripe_subscription_period_end=lambda obj: None,
                        get_current_user=AsyncMock(return_value={'_id': 'u1'}), STRIPE_API_KEY='test',
                        json=json, logger=logging.getLogger(__name__),
                        normalize_giveaway_plan=lambda value: None, GIVEAWAY_PROMO_CODE='test-giveaway',
                        send_payment_receipt_email_for_transaction=AsyncMock(),
                        JSONResponse=lambda **kwargs: kwargs,
                        stripe=SimpleNamespace(checkout=SimpleNamespace(Session=SimpleNamespace(retrieve=lambda *a, **k: self.session))))
        class HTTPException(Exception):
            def __init__(self, status_code, detail):
                self.status_code = status_code
        self.env['HTTPException'] = HTTPException
        exec(compile(ast.Module(body=nodes, type_ignores=[]), 'server.py', 'exec'), self.env)

    async def event(self, kind='checkout.session.completed', **changes):
        payload = {**self.session, **changes}
        return await self.env['sync_user_subscription_from_stripe_event']({'type': kind, 'data': {'object': payload}})

    async def test_signed_webhook_handler_closes_case_without_granting_plan(self):
        metadata = {'purpose': 'customer_case_fee', 'user_id': 'u1', 'account_case_id': 'case-1'}
        event = {'type': 'checkout.session.completed', 'data': {'object': {**self.session, 'metadata': metadata}}}
        adapter = SimpleNamespace(handle_webhook=AsyncMock(return_value=SimpleNamespace(
            metadata=metadata, payment_status='paid', session_id='cs_1', event_type=event['type'])))
        self.env['StripeCheckout'] = lambda **kwargs: adapter
        request = SimpleNamespace(body=AsyncMock(return_value=json.dumps(event).encode()),
                                  headers={'Stripe-Signature': 'mock-signature'}, base_url='https://example.test/')
        result = await self.env['stripe_webhook'](request, object())
        self.assertEqual(result, {'status': 'ok'})
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')
        self.db.users.update_one.assert_not_awaited()
        adapter.handle_webhook.assert_awaited_once()
        receipt = self.env['send_payment_receipt_email_for_transaction']
        receipt.assert_awaited_once()
        self.assertEqual(receipt.await_args.args[0]['payment_status'], 'paid')

    async def test_return_before_webhook_closes_case_and_confirms_fulfillment(self):
        result = await self.env['check_payment_status']('cs_1', object())
        self.assertEqual(result['fulfillment_status'], 'processed')
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')
        self.assertEqual(self.db.payment_transactions.doc['status'], 'complete')
        self.db.users.update_one.assert_not_awaited()

    async def test_webhook_closes_case_without_customer_return(self):
        await self.event()
        self.assertEqual(self.db.customer_cases.doc['payment_status'], 'paid')
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')
        self.db.users.update_one.assert_not_awaited()

    async def test_unpaid_and_expired_do_not_close_case(self):
        await self.event(payment_status='unpaid')
        self.assertEqual(self.db.customer_cases.doc['status'], 'payment_due')
        await self.event('checkout.session.expired', payment_status='unpaid', status='expired')
        self.assertEqual(self.db.customer_cases.doc['payment_status'], 'pending')
        self.assertEqual(self.db.payment_transactions.doc['payment_status'], 'failed')

    async def test_async_success_after_pending_closes_case(self):
        await self.event(payment_status='unpaid')
        await self.event('checkout.session.async_payment_succeeded')
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')

    async def test_duplicate_success_and_late_failure_preserve_paid_state(self):
        await self.event()
        paid_at = self.db.customer_cases.doc['paid_at']
        await self.event()
        await self.event('checkout.session.async_payment_failed', payment_status='unpaid')
        self.assertEqual(self.db.customer_cases.doc['paid_at'], paid_at)
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')
        self.assertEqual(self.db.payment_transactions.doc['payment_status'], 'paid')

    async def test_wrong_amount_currency_or_case_owner_cannot_close(self):
        for changes in ({'amount_total': 4900}, {'currency': 'eur'}):
            with self.assertRaises(ValueError):
                await self.event(**changes)
        self.db.customer_cases.doc['user_id'] = 'other'
        with self.assertRaises(ValueError):
            await self.event()
        self.assertEqual(self.db.customer_cases.doc['status'], 'payment_due')

    async def test_other_user_cannot_reconcile_checkout(self):
        self.env['get_current_user'].return_value = {'_id': 'other'}
        with self.assertRaises(self.env['HTTPException']) as error:
            await self.env['check_payment_status']('cs_1', object())
        self.assertEqual(error.exception.status_code, 403)
        self.assertEqual(self.db.customer_cases.doc['status'], 'payment_due')

    async def test_retry_repairs_transaction_after_case_update(self):
        original_update = self.db.payment_transactions.update_one
        self.db.payment_transactions.update_one = AsyncMock(side_effect=RuntimeError('temporary failure'))
        with self.assertRaises(RuntimeError):
            await self.event()
        self.assertEqual(self.db.customer_cases.doc['status'], 'closed')
        self.db.payment_transactions.update_one = original_update
        await self.event()
        self.assertEqual(self.db.payment_transactions.doc['fulfillment_status'], 'processed')


if __name__ == '__main__':
    unittest.main()
