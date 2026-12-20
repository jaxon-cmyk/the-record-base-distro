import hashlib
import json
import math
import re
import secrets
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from argon2 import PasswordHasher
from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from .models import Approval, Audit, Budget, Job, Memory, Task, now

passwords = PasswordHasher()
PHONE = re.compile(r'^\+[1-9][0-9]{7,14}$')
EMAIL = re.compile(r'^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$')
GSM = set('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà')
EXT = set('^{}\\[~]|€\f')


def newer_status(old, new):
    order = {'accepted': 1, 'registered': 1, 'queued': 2, 'pending': 2, 'sending': 3, 'sent': 4, 'delivered': 5, 'read': 6}
    return order.get(new, 0) > order.get(old, 0) or (new in ('failed', 'undelivered', 'error', 'declined') and old not in ('delivered', 'read'))


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def canonical(payload):
    return digest(json.dumps(payload, sort_keys=True, separators=(',', ':')))


def token():
    return secrets.token_urlsafe(32)


def valid_email(value):
    value = value.strip().lower()
    if len(value) > 254 or not EMAIL.fullmatch(value):
        raise HTTPException(422, 'Enter a valid email address')
    return value


def valid_zone(value):
    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, 'Choose a valid IANA time zone')
    return value


def epoch(value):
    try:
        dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
        if not dt.tzinfo:
            raise ValueError()
        return int(dt.timestamp())
    except (ValueError, TypeError):
        raise HTTPException(422, 'Use an ISO date/time with an explicit UTC offset')


def segments(body):
    if set(body) <= GSM | EXT:
        length = sum(2 if char in EXT else 1 for char in body)
        return max(1, math.ceil(length / (160 if length <= 160 else 153)))
    length = len(body.encode('utf-16-be')) // 2
    return max(1, math.ceil(length / (70 if length <= 70 else 67)))


def sms_excerpt(body):
    if segments(body) <= 2:
        return body
    suffix = '... See your task history.'
    end = len(body)
    while segments(body[:end] + suffix) > 2:
        end -= 1
    return body[:end] + suffix


def month():
    return datetime.now(timezone.utc).strftime('%Y-%m')


async def ensure_budget(s, name, limit):
    cls = pg_insert if s.bind.dialect.name == 'postgresql' else sqlite_insert
    await s.execute(cls(Budget).values(id=f'{month()}:{name}', used=0, limit=limit).on_conflict_do_nothing(index_elements=['id']))


async def reserve(s, entries):
    """All counters reserve atomically; callers may catch an exhausted savepoint."""
    async with s.begin_nested():
        for name, limit, amount in sorted(entries):
            await ensure_budget(s, name, limit)
            result = await s.execute(update(Budget).where(Budget.id == f'{month()}:{name}', Budget.used + amount <= Budget.limit).values(used=Budget.used + amount))
            if result.rowcount != 1:
                raise HTTPException(429, 'Monthly usage allowance reached. New paid work is paused.')


async def account_inbound(s, user_id, count):
    entries = [('sms_micro_usd', 30_000_000, count * 15_000), ('sms_segments', 2000, count)]
    if user_id:
        entries.append((f'sms_user:{user_id}', 100, count))
    # Incoming messages have already incurred a bill; record them even over cap.
    for name, limit, amount in sorted(entries):
        await ensure_budget(s, name, limit)
        await s.execute(update(Budget).where(Budget.id == f'{month()}:{name}').values(used=Budget.used + amount))


async def enqueue(s, user_id, kind, title, payload, due=None, job_kind=None):
    task = Task(user_id=user_id, kind=kind, title=title[:300], payload=payload)
    s.add(task)
    await s.flush()
    s.add(Job(task_id=task.id, kind=job_kind or kind, due=now() if due is None else due))
    return task


async def draft(s, user_id, kind, payload):
    if kind not in ('email', 'calendar'):
        raise HTTPException(422, 'Unsupported external action')
    if kind == 'email':
        to = payload.get('to', [])
        if not isinstance(to, list) or not 1 <= len(to) <= 5:
            raise HTTPException(422, 'Provide one to five recipient email addresses')
        payload = {'to': [valid_email(x) for x in to], 'subject': str(payload.get('subject', '')).strip(), 'body': str(payload.get('body', '')).strip()}
        if not payload['subject'] or len(payload['subject']) > 200 or not payload['body'] or len(payload['body']) > 10000:
            raise HTTPException(422, 'Provide a subject and message within the allowed length')
        title = 'Email: ' + payload['subject']
    else:
        start, end = epoch(payload.get('start', '')), epoch(payload.get('end', ''))
        if start < now() or end <= start or end-start > 86400:
            raise HTTPException(422, 'Choose a future event lasting no more than one day')
        payload = {'title': str(payload.get('title', '')).strip()[:200], 'start': payload['start'], 'end': payload['end']}
        if not payload['title']:
            raise HTTPException(422, 'Give the event a title')
        title = 'Calendar: ' + payload['title']
    task = Task(user_id=user_id, kind=kind, title=title, status='awaiting_approval', payload=payload)
    s.add(task)
    await s.flush()
    approval = Approval(user_id=user_id, task_id=task.id, digest=canonical(payload), expires=now()+900)
    s.add(approval)
    s.add(Audit(user_id=user_id, event='action.proposed', target=task.id))
    await s.flush()
    return task, approval


async def reminder(s, user_id, title, due):
    ts = epoch(due)
    if not now() < ts <= now() + 366*86400:
        raise HTTPException(422, 'Choose a time in the next year')
    if not title.strip() or len(title) > 300:
        raise HTTPException(422, 'Reminder must have 1-300 characters')
    count = len((await s.execute(select(Task.id).where(Task.user_id == user_id, Task.kind == 'reminder', Task.status == 'queued').limit(100))).all())
    if count >= 100:
        raise HTTPException(429, 'You have 100 scheduled reminders; cancel one before adding another')
    return await enqueue(s, user_id, 'reminder', title.strip(), {'due': due}, due=ts, job_kind='reminder')


async def owned(s, model, identifier, user_id, lock=False):
    query = select(model).where(model.id == identifier, model.user_id == user_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    row = (await s.execute(query)).scalar_one_or_none()
    if not row:
        raise HTTPException(404, 'Not found')
    return row


async def use_tool(s, user, name, args):
    if name == 'remember':
        text = str(args.get('text', '')).strip()
        if not text or len(text) > 1000:
            raise HTTPException(422, 'Memory must have 1-1000 characters')
        count = len((await s.execute(select(Memory.id).where(Memory.user_id == user.id))).all())
        if count >= 100:
            raise HTTPException(422, 'Memory limit reached; remove an old memory first')
        s.add(Memory(user_id=user.id, text=text))
        return 'Saved this explicit preference to memory.'
    if name == 'create_reminder':
        task = await reminder(s, user.id, args.get('title', ''), args.get('due', ''))
        return f'Reminder scheduled. Task {task.id}.'
    if name == 'cancel_reminder':
        await s.execute(select(Job).where(Job.task_id == args.get('task_id', '')).order_by(Job.id).with_for_update())
        task = await owned(s, Task, args.get('task_id', ''), user.id, lock=True)
        if task.kind != 'reminder' or task.status != 'queued':
            raise HTTPException(409, 'That reminder cannot be canceled now')
        task.status = 'canceled'
        await s.execute(update(Job).where(Job.task_id == task.id, Job.status == 'queued').values(status='canceled'))
        return 'Reminder canceled.'
    if name == 'draft_email':
        task, approval = await draft(s, user.id, 'email', args)
        return f'Draft prepared. Approval required at /?approval={approval.id}; no email has been sent.'
    if name == 'draft_calendar':
        task, approval = await draft(s, user.id, 'calendar', args)
        return f'Event proposed. Approval required at /?approval={approval.id}; no calendar has been changed.'
    raise HTTPException(422, 'Unknown tool')
