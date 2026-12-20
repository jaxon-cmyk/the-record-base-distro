"""Durable worker. No automatic retries for possibly executed remote actions."""
import asyncio
import json
import logging
import re
from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy import select, update
from .config import Settings
from .models import Approval, Audit, Base, Budget, Job, Memory, Message, Receipt, Task, User, database, now, uid
from .core import canonical, epoch, month, newer_status, reserve, segments, sms_excerpt, use_tool
from .providers import Providers, UncertainDelivery, model_response

log = logging.getLogger('assistant.worker')


class Worker:
    def __init__(self, factory, providers):
        self.db, self.providers = factory, providers
        self.cfg = providers.cfg

    async def mark(self, job_id, status, result=None):
        async with self.db() as s:
            job = await s.get(Job, job_id, with_for_update=True)
            task = await s.get(Task, job.task_id, with_for_update=True)
            job.status, job.lease = status, 0
            task.status, task.updated = status, now()
            if result is not None:
                task.result = result[:30000]
            await s.commit()

    async def once(self):
        async with self.db() as s:
            receipts = (await s.execute(select(Receipt).order_by(Receipt.created).limit(100).with_for_update(skip_locked=True))).scalars().all()
            for receipt in receipts:
                message = (await s.execute(select(Message).where(Message.provider == receipt.provider, Message.external_id == receipt.external_id, Message.direction == 'out').with_for_update())).scalar_one_or_none()
                if message:
                    if newer_status(message.status, receipt.status):
                        message.status = receipt.status
                    if receipt.service:
                        message.service = receipt.service
                    await s.delete(receipt)
                elif receipt.created < now()-7*86400:
                    await s.delete(receipt)
            # A worker that died while processing may have already called a provider.
            abandoned = (await s.execute(select(Job).where(Job.status == 'running', Job.lease < now()).with_for_update(skip_locked=True))).scalars().all()
            for old in abandoned:
                old.status = 'needs_review'
                task = await s.get(Task, old.task_id)
                task.status, task.result = 'needs_review', 'Worker interrupted. Reconcile the provider result before creating another request.'
            job = (await s.execute(select(Job).where(Job.status == 'queued', Job.due <= now()).order_by(Job.due, Job.id).limit(1).with_for_update(skip_locked=True))).scalar_one_or_none()
            if not job:
                await s.commit()
                return False
            task = await s.get(Task, job.task_id, with_for_update=True)
            user = await s.get(User, task.user_id)
            if not user or not user.active or task.status == 'canceled':
                job.status = 'canceled'
                await s.commit()
                return True
            job.status, job.lease, job.attempts = 'running', now()+600, job.attempts+1
            task.status, task.updated = 'running', now()
            job_id, kind = job.id, job.kind
            await s.commit()
        try:
            if kind == 'external_action':
                await self.action(job_id)
            elif kind == 'assistant':
                await self.assistant(job_id)
            elif kind in ('reminder', 'reply'):
                async with self.db() as s:
                    job = await s.get(Job, job_id)
                    task = await s.get(Task, job.task_id)
                    text = 'Reminder: ' + task.title if kind == 'reminder' else task.payload['body']
                await self.reply(job_id, text)
                await self.mark(job_id, 'completed', text)
            else:
                await self.mark(job_id, 'failed', 'Unsupported job type')
        except UncertainDelivery:
            await self.mark(job_id, 'needs_review', 'The provider result is uncertain. Do not resend before reconciliation.')
        except HTTPException as exc:
            status = 'paused' if exc.status_code == 429 else 'needs_connection' if exc.status_code in (409, 503) else 'failed'
            await self.mark(job_id, status, str(exc.detail))
        except Exception:
            # Never expose prompts, credentials, or exception bodies in logs/results.
            log.error('Job %s stopped; manual review required', job_id)
            await self.mark(job_id, 'needs_review', 'Processing stopped. Review this task before trying again.')
        return True

    async def reply(self, job_id, text):
        async with self.db() as s:
            job = await s.get(Job, job_id)
            task = await s.get(Task, job.task_id)
            user = await s.get(User, task.user_id, with_for_update=True)
            route = task.payload.get('route', user.route)
            if route == 'web' or self.cfg.demo:
                return
            if not user.phone or not user.consent or not user.active:
                raise HTTPException(409, 'Messaging is paused or the phone is disconnected')
            if route == 'sendblue' and not user.imessage_allowed:
                raise HTTPException(403, 'iMessage sandbox access was removed')
            body = sms_excerpt(text) if route == 'twilio' else text[:5000]
            count = segments(body) if route == 'twilio' else 0
            # Validate availability before reserving money. Reservations stay for uncertain sends.
            if route == 'twilio' and not all((self.cfg.twilio_auth_token, self.cfg.twilio_number, self.cfg.sms_registered)):
                raise HTTPException(503, 'SMS is not configured and registered')
            if route == 'sendblue' and not all((self.cfg.sendblue_key, self.cfg.sendblue_secret, self.cfg.sendblue_number)):
                raise HTTPException(503, 'iMessage sandbox is not configured')
            if route == 'twilio':
                await reserve(s, [('sms_micro_usd', 30_000_000, count*15_000), ('sms_segments', 2000, count), (f'sms_user:{user.id}', 100, count)])
            # Record intent before network activity. The temporary ID distinguishes uncertain attempts.
            outbound = Message(user_id=user.id, provider=route, external_id='pending:' + job.id,
                               direction='out', body=text[:30000], status='attempting', segments=count)
            s.add(outbound)
            await s.flush()
            outgoing_id, phone = outbound.id, user.phone
            task.result = text[:30000]
            await s.commit()
        external, status, service = await self.providers.send_text(route, phone, body)
        async with self.db() as s:
            outgoing = await s.get(Message, outgoing_id)
            outgoing.external_id, outgoing.status, outgoing.service = external, status, service
            await s.commit()

    async def action(self, job_id):
        async with self.db() as s:
            job = await s.get(Job, job_id)
            task = await s.get(Task, job.task_id)
            approval = (await s.execute(select(Approval).where(Approval.task_id == task.id).with_for_update())).scalar_one_or_none()
            if not approval or approval.status != 'approved' or approval.digest != canonical(task.payload) or approval.expires <= now():
                raise HTTPException(409, 'Approval is no longer valid; create a fresh proposal')
            if self.cfg.demo:
                raise HTTPException(503, 'Preview mode cannot execute external actions')
            access = await self.providers.access_token(s, task.user_id, 'gmail' if task.kind == 'email' else 'calendar')
            approval.status = 'executing'
            kind, payload, action_id, user_id = task.kind, task.payload, task.id, task.user_id
            await s.commit()
        result = await self.providers.execute_action(kind, payload, access, action_id)
        async with self.db() as s:
            approval = (await s.execute(select(Approval).where(Approval.task_id == action_id))).scalar_one()
            approval.status = 'executed'
            s.add(Audit(user_id=user_id, event='action.provider_accepted', target=action_id))
            await s.commit()
        await self.mark(job_id, 'completed', 'Provider accepted the action. Reference: ' + result)

    async def assistant(self, job_id):
        async with self.db() as s:
            job = await s.get(Job, job_id)
            task = await s.get(Task, job.task_id)
            user = await s.get(User, task.user_id)
            if self.cfg.demo:
                await self.mark(job_id, 'previewed', 'Local preview: your request was saved. Use the reminder, memory, and draft forms to try those workflows. Live AI is disabled until a dedicated key and approved model are configured.')
                return
            if not self.cfg.openai_key or not self.cfg.openai_verified:
                raise HTTPException(503, 'AI is not configured. Add a dedicated key and verify the approved model.')
            # Check incoming SMS quota before any additional paid work.
            if task.payload.get('route') == 'twilio':
                await reserve(s, [('sms_micro_usd', 30_000_000, 0), ('sms_segments', 2000, 0), (f'sms_user:{user.id}', 100, 0)])
            memories = (await s.execute(select(Memory.text).where(Memory.user_id == user.id).limit(30))).scalars().all()
            reminders = (await s.execute(select(Task).where(Task.user_id == user.id, Task.kind == 'reminder', Task.status == 'queued').limit(30))).scalars().all()
            context = {'now_utc': datetime.now(timezone.utc).isoformat(), 'timezone': user.timezone,
                       'saved_preferences': [x[:500] for x in memories],
                       'reminders': [{'id': x.id, 'title': x.title, 'due': x.payload.get('due')} for x in reminders],
                       'approval_base_url': self.cfg.public_url}
            user_id, text = user.id, task.payload['text']
            recent = (await s.execute(select(Task).where(Task.user_id == user.id, Task.kind == 'assistant', Task.status == 'completed', Task.id != task.id).order_by(Task.created.desc()).limit(4))).scalars().all()
            previous = []
            for old in reversed(recent):
                previous.extend([{'role': 'user', 'content': old.payload.get('text', '')[:1200]},
                                 {'role': 'assistant', 'content': old.result[:1600]}])
        history = previous + [{'role': 'user', 'content': text[:4000]}]
        results = []
        for round_number in range(3):
            if len(json.dumps(history).encode()) > 32000:
                raise HTTPException(422, 'The task context exceeded its limit; narrow the request')
            reservation_month = month()
            async with self.db() as s:
                await reserve(s, [('ai_micro_usd', 15_000_000, 50_000)])
                await s.commit()
            data = await model_response(self.providers, history, context, allow_search=round_number == 0)
            usage = data.get('usage', {})
            if all(isinstance(usage.get(k), int) and usage[k] >= 0 for k in ('input_tokens', 'output_tokens')):
                searches = sum(x.get('type') == 'web_search_call' for x in data.get('output', []))
                actual = int(usage['input_tokens']*.1 + usage['output_tokens']*.5 + searches*10000 + 1)
                # Conservative reservation remains if usage is missing or exceeds expectation.
                if actual <= 50000:
                    async with self.db() as s:
                        await s.execute(update(Budget).where(Budget.id == f'{reservation_month}:ai_micro_usd').values(used=Budget.used-(50000-actual)))
                        await s.commit()
            outputs = data.get('output', [])
            calls = [x for x in outputs if x.get('type') == 'function_call']
            history.extend(outputs)
            for output in outputs:
                if output.get('type') == 'message':
                    for content in output.get('content', []):
                        if content.get('type') == 'output_text':
                            results.append(content.get('text', ''))
                            for annotation in content.get('annotations', []):
                                if annotation.get('type') == 'url_citation':
                                    url = annotation.get('url', '')
                                    if url.startswith('https://'):
                                        results.append('Source: ' + url)
            if not calls:
                break
            for call in calls[:4]:
                try:
                    args = json.loads(call['arguments'])
                    async with self.db() as s:
                        user = await s.get(User, user_id)
                        if call['name'] == 'calendar_availability':
                            start, end = epoch(args.get('start', '')), epoch(args.get('end', ''))
                            if not 0 < end-start <= 31*86400:
                                raise HTTPException(422, 'Availability window must be at most 31 days')
                            result = await self.providers.availability(s, user_id, args['start'], args['end'])
                        elif call['name'] == 'remember' and not re.search(r'\bremember\b', text, re.I):
                            result = 'Memory was not saved. Ask explicitly to remember it, or use the Memory page.'
                        else:
                            result = await use_tool(s, user, call['name'], args)
                        await s.commit()
                except (HTTPException, ValueError, KeyError, TypeError) as exc:
                    result = {'error': str(exc.detail) if isinstance(exc, HTTPException) else 'Invalid tool arguments'}
                history.append({'type': 'function_call_output', 'call_id': call['call_id'], 'output': json.dumps(result)})
                if isinstance(result, str):
                    results.append(result.replace('/?approval=', self.cfg.public_url + '/?approval='))
        text = '\n\n'.join(dict.fromkeys(results)) or 'The task reached its step limit. Check your task history before asking again.'
        await self.reply(job_id, text)
        await self.mark(job_id, 'completed', text)


async def run():
    cfg = Settings.from_env()
    engine, factory = database(cfg.database_url)
    providers = Providers(cfg)
    worker = Worker(factory, providers)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        while True:
            if not await worker.once():
                await asyncio.sleep(1)
    finally:
        await providers.close()
        await engine.dispose()


if __name__ == '__main__':
    logging.basicConfig(level=logging.INFO)
    asyncio.run(run())

