from contextlib import asynccontextmanager
import json
import secrets
from urllib.parse import urlencode
from pathlib import Path
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from twilio.request_validator import RequestValidator
from .config import Settings
from .models import (Approval, Audit, Base, Budget, Connection, Invite, Job, Link,
                     Memory, Message, OAuthState, Receipt, Session, Task, Throttle, User, database, now)
from .core import (PHONE, account_inbound, canonical, digest, draft, enqueue, epoch,
                   month, newer_status, owned, passwords, reminder, reserve, segments, token, valid_email, valid_zone)
from .providers import Providers, SCOPES


class Input(BaseModel):
    model_config = ConfigDict(extra='forbid')


class LoginInput(Input):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=200)


class RegisterInput(LoginInput):
    name: str = Field(min_length=1, max_length=100)
    invitation: str = Field(min_length=20, max_length=100)
    timezone: str = 'America/Denver'


class SettingsInput(Input):
    name: str = Field(min_length=1, max_length=100)
    timezone: str
    route: str


class TextInput(Input):
    text: str = Field(min_length=1, max_length=4000)


class ReminderInput(Input):
    title: str = Field(min_length=1, max_length=300)
    due: str


class DraftInput(Input):
    kind: str
    payload: dict


class PhoneInput(Input):
    phone: str = Field(max_length=20)
    provider: str


class InviteInput(Input):
    email: str = Field(max_length=254)


class AllowInput(Input):
    allowed: bool


def public_user(user):
    return {key: getattr(user, key) for key in ('id', 'email', 'name', 'admin', 'timezone', 'route', 'phone', 'consent', 'imessage_allowed')}


def public_task(task):
    return {key: getattr(task, key) for key in ('id', 'kind', 'title', 'status', 'payload', 'result', 'created', 'updated')}


def create_app(settings=None, providers=None):
    cfg = settings or Settings.from_env()
    cfg.validate()
    engine, factory = database(cfg.database_url)
    remote = providers or Providers(cfg)

    @asynccontextmanager
    async def lifespan(app):
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        if cfg.demo:
            async with factory() as s:
                user = (await s.execute(select(User).where(User.email == 'preview@example.invalid'))).scalar_one_or_none()
                if not user:
                    user = User(email='preview@example.invalid', name='Jaxon', password=passwords.hash(token()), admin=True)
                    s.add(user)
                    await s.flush()
                    s.add(Memory(user_id=user.id, text='Keep replies concise and include sources when researching.', source='preview example'))
                    s.add(Task(user_id=user.id, kind='research', title='A little less to keep track of', status='completed',
                               payload={'text': 'How does this workspace work?'},
                               result='This is a local preview. Create a reminder, save a preference, or prepare an approval. No texts, email, or AI requests will be sent.'))
                    await s.commit()
        yield
        await remote.close()
        await engine.dispose()

    app = FastAPI(title='Personal Assistant', version='0.1.0', lifespan=lifespan)
    app.state.cfg, app.state.db, app.state.providers = cfg, factory, remote

    @app.middleware('http')
    async def boundaries(request, call_next):
        try:
            length = int(request.headers.get('content-length', '0') or '0')
        except ValueError:
            return JSONResponse({'detail': 'Invalid request length'}, 400)
        if length > 65536:
            return JSONResponse({'detail': 'Request too large'}, 413)
        if request.method not in ('GET', 'HEAD', 'OPTIONS') and not request.url.path.startswith('/api/webhooks/'):
            if request.headers.get('origin') != cfg.public_url:
                return JSONResponse({'detail': 'Request origin is not permitted'}, 403)
        response = await call_next(request)
        response.headers['X-Content-Type-Options'] = 'nosniff'
        response.headers['Referrer-Policy'] = 'same-origin'
        response.headers['X-Frame-Options'] = 'DENY'
        response.headers['Cache-Control'] = 'no-store' if request.url.path.startswith('/api/') else 'no-cache'
        response.headers['Content-Security-Policy'] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
        return response

    async def db():
        async with factory() as s:
            try:
                yield s
                await s.commit()
            except Exception:
                await s.rollback()
                raise

    async def current(request: Request, s=Depends(db)):
        session = await s.get(Session, digest(request.cookies.get('assistant_session', '')))
        user = await s.get(User, session.user_id) if session and session.expires > now() else None
        if not user or not user.active:
            raise HTTPException(401, 'Sign in to continue')
        return user

    async def administrator(user=Depends(current)):
        if not user.admin:
            raise HTTPException(403, 'Owner access required')
        return user

    async def start_session(s, response, user):
        raw = token()
        s.add(Session(token=digest(raw), user_id=user.id, expires=now()+7*86400))
        response.set_cookie('assistant_session', raw, httponly=True, secure=cfg.environment == 'production', samesite='lax', max_age=7*86400, path='/')

    async def throttle(request):
        # Commit separately so rejected logins still count.
        from sqlalchemy.dialects.postgresql import insert as pg_insert
        from sqlalchemy.dialects.sqlite import insert as sq_insert
        key = digest((request.client.host if request.client else 'unknown') + ':' + str(now()//900))
        async with factory() as s:
            cls = pg_insert if s.bind.dialect.name == 'postgresql' else sq_insert
            await s.execute(cls(Throttle).values(id=key, count=0).on_conflict_do_nothing(index_elements=['id']))
            count = (await s.execute(update(Throttle).where(Throttle.id == key).values(count=Throttle.count+1).returning(Throttle.count))).scalar_one()
            await s.commit()
            if count > 15:
                raise HTTPException(429, 'Too many sign-in attempts. Try again in 15 minutes.')

    @app.exception_handler(IntegrityError)
    async def conflict(request, exc):
        return JSONResponse({'detail': 'That record already exists or was changed. Refresh and try again.'}, 409)

    @app.get('/api/health')
    async def health(s=Depends(db)):
        await s.execute(select(1))
        return {'ok': True, 'version': '0.1.0', 'demo': cfg.demo}

    @app.post('/api/auth/login')
    async def login(data: LoginInput, request: Request, response: Response, s=Depends(db)):
        await throttle(request)
        user = (await s.execute(select(User).where(User.email == valid_email(data.email)))).scalar_one_or_none()
        try:
            if not user or not user.active or not passwords.verify(user.password, data.password):
                raise ValueError()
        except Exception:
            raise HTTPException(401, 'Email or password was not recognized')
        await start_session(s, response, user)
        return public_user(user)

    @app.post('/api/auth/register')
    async def register(data: RegisterInput, request: Request, response: Response, s=Depends(db)):
        await throttle(request)
        if len(data.password) < 12:
            raise HTTPException(422, 'Use a password with at least 12 characters')
        await s.execute(select(User).where(User.admin == True).with_for_update())
        if (await s.execute(select(func.count(User.id)))).scalar_one() >= 25:
            raise HTTPException(409, 'This beta has reached its 25-user limit')
        invitation = await s.get(Invite, digest(data.invitation), with_for_update=True)
        email = valid_email(data.email)
        if not invitation or invitation.used or invitation.expires <= now() or invitation.email != email:
            raise HTTPException(403, 'The invitation is invalid or expired')
        invitation.used = True
        user = User(email=email, name=data.name.strip(), password=passwords.hash(data.password), timezone=valid_zone(data.timezone))
        s.add(user)
        await s.flush()
        await start_session(s, response, user)
        return public_user(user)

    @app.post('/api/auth/preview')
    async def preview(response: Response, s=Depends(db)):
        if not cfg.demo or cfg.environment == 'production':
            raise HTTPException(404, 'Not found')
        user = (await s.execute(select(User).where(User.email == 'preview@example.invalid'))).scalar_one()
        await start_session(s, response, user)
        return public_user(user)

    @app.post('/api/auth/logout')
    async def logout(request: Request, response: Response, s=Depends(db)):
        await s.execute(delete(Session).where(Session.token == digest(request.cookies.get('assistant_session', ''))))
        response.delete_cookie('assistant_session', path='/')
        return {'ok': True}

    @app.get('/api/workspace')
    async def workspace(user=Depends(current), s=Depends(db)):
        tasks = (await s.execute(select(Task).where(Task.user_id == user.id).order_by(Task.created.desc(), Task.id.desc()).limit(100))).scalars().all()
        approvals = (await s.execute(select(Approval).where(Approval.user_id == user.id, Approval.status == 'pending', Approval.expires > now()))).scalars().all()
        memories = (await s.execute(select(Memory).where(Memory.user_id == user.id).order_by(Memory.created.desc()).limit(100))).scalars().all()
        budgets = (await s.execute(select(Budget).where(Budget.id.startswith(month() + ':')))).scalars().all()
        connections = (await s.execute(select(Connection.kind).where(Connection.user_id == user.id))).scalars().all()
        visible = budgets if user.admin else [x for x in budgets if x.id == f'{month()}:sms_user:{user.id}']
        return {'user': public_user(user), 'demo': cfg.demo, 'tasks': [public_task(x) for x in tasks],
                'approvals': [{'id': x.id, 'task_id': x.task_id, 'expires': x.expires} for x in approvals],
                'memories': [{'id': x.id, 'text': x.text, 'source': x.source} for x in memories],
                'connections': connections, 'budgets': [{'name': x.id.split(':', 1)[1], 'used': x.used, 'limit': x.limit} for x in visible],
                'readiness': {'sms': bool(cfg.twilio_number and cfg.twilio_auth_token and cfg.sms_registered),
                              'imessage': bool(cfg.sendblue_number and cfg.sendblue_secret and cfg.sendblue_webhook_secret),
                              'ai': bool(cfg.openai_key and cfg.openai_verified), 'google': bool(cfg.google_client_id and cfg.encryption_key),
                              'backups': cfg.backup_configured, 'reviewed': cfg.integrations_reviewed},
                'numbers': {'twilio': cfg.twilio_number, 'sendblue': cfg.sendblue_number if user.imessage_allowed else ''}}

    @app.patch('/api/profile')
    async def profile(data: SettingsInput, user=Depends(current)):
        if data.route not in ('twilio', 'sendblue') or (data.route == 'sendblue' and not user.imessage_allowed):
            raise HTTPException(403, 'That messaging route is not enabled for your account')
        user.name, user.timezone, user.route = data.name.strip(), valid_zone(data.timezone), data.route
        return public_user(user)

    @app.post('/api/phone/link')
    async def phone_link(data: PhoneInput, user=Depends(current), s=Depends(db)):
        if not PHONE.fullmatch(data.phone):
            raise HTTPException(422, 'Use an international phone number, such as +15551234567')
        if data.provider not in ('twilio', 'sendblue') or (data.provider == 'sendblue' and not user.imessage_allowed):
            raise HTTPException(403, 'Messaging route is not enabled')
        number = cfg.twilio_number if data.provider == 'twilio' else cfg.sendblue_number
        if not number:
            raise HTTPException(503, 'This messaging provider has not been configured yet')
        if (await s.execute(select(User).where(User.phone == data.phone, User.id != user.id))).scalar_one_or_none():
            raise HTTPException(409, 'That phone is already linked to an account')
        await s.execute(delete(Link).where(Link.user_id == user.id))
        code = token()[:20]
        s.add(Link(token=digest(code), user_id=user.id, phone=data.phone, provider=data.provider, expires=now()+600))
        return {'number': number, 'message': 'LINK ' + code, 'expires_in': 600,
                'consent': 'Sending this code opts you into assistant replies and requested reminders. Message and data rates may apply. STOP to opt out; HELP for help.'}

    @app.delete('/api/phone')
    async def unlink(user=Depends(current), s=Depends(db)):
        user.phone, user.consent = None, False
        await s.execute(delete(Link).where(Link.user_id == user.id))
        await s.execute(update(Approval).where(Approval.user_id == user.id, Approval.status == 'pending').values(status='revoked'))
        s.add(Audit(user_id=user.id, event='phone.unlinked'))
        return {'ok': True}

    @app.post('/api/messages')
    async def message(data: TextInput, user=Depends(current), s=Depends(db)):
        # Browser chat is a first-class way to test the same durable task pipeline.
        await reserve(s, [(f'web_requests:{user.id}', 300, 1)])
        task = await enqueue(s, user.id, 'assistant', data.text, {'text': data.text, 'route': 'web'})
        return public_task(task)

    @app.post('/api/reminders')
    async def create_reminder(data: ReminderInput, user=Depends(current), s=Depends(db)):
        return public_task(await reminder(s, user.id, data.title, data.due))

    @app.patch('/api/reminders/{identifier}')
    async def change_reminder(identifier: str, data: ReminderInput, user=Depends(current), s=Depends(db)):
        await s.execute(select(Job).where(Job.task_id == identifier).order_by(Job.id).with_for_update())
        task = await owned(s, Task, identifier, user.id, lock=True)
        if task.kind != 'reminder' or task.status != 'queued':
            raise HTTPException(409, 'This reminder cannot be changed now')
        ts = epoch(data.due)
        if not now() < ts <= now()+366*86400:
            raise HTTPException(422, 'Choose a time in the next year')
        task.title, task.payload, task.updated = data.title, {'due': data.due}, now()
        await s.execute(update(Job).where(Job.task_id == task.id, Job.status == 'queued').values(due=ts))
        return public_task(task)

    @app.post('/api/tasks/{identifier}/cancel')
    async def cancel(identifier: str, user=Depends(current), s=Depends(db)):
        await s.execute(select(Job).where(Job.task_id == identifier).order_by(Job.id).with_for_update())
        task = await owned(s, Task, identifier, user.id, lock=True)
        if task.status not in ('queued', 'awaiting_approval'):
            raise HTTPException(409, 'This task has already started')
        task.status, task.updated = 'canceled', now()
        await s.execute(update(Job).where(Job.task_id == task.id, Job.status == 'queued').values(status='canceled'))
        await s.execute(update(Approval).where(Approval.task_id == task.id, Approval.status == 'pending').values(status='rejected'))
        return {'ok': True}

    @app.post('/api/memories')
    async def add_memory(data: TextInput, user=Depends(current), s=Depends(db)):
        from .core import use_tool
        await use_tool(s, user, 'remember', {'text': data.text})
        return {'ok': True}

    @app.patch('/api/memories/{identifier}')
    async def edit_memory(identifier: str, data: TextInput, user=Depends(current), s=Depends(db)):
        row = await owned(s, Memory, identifier, user.id)
        if len(data.text) > 1000:
            raise HTTPException(422, 'Keep memory below 1000 characters')
        row.text, row.source = data.text.strip(), 'edited by user'
        return {'ok': True}

    @app.delete('/api/memories/{identifier}')
    async def forget(identifier: str, user=Depends(current), s=Depends(db)):
        await s.delete(await owned(s, Memory, identifier, user.id))
        return {'ok': True}

    @app.post('/api/drafts')
    async def create_draft(data: DraftInput, user=Depends(current), s=Depends(db)):
        task, approval = await draft(s, user.id, data.kind, data.payload)
        return {'task': public_task(task), 'approval_id': approval.id}

    @app.post('/api/approvals/{identifier}/{decision}')
    async def approve(identifier: str, decision: str, user=Depends(current), s=Depends(db)):
        approval = await owned(s, Approval, identifier, user.id)
        task = await owned(s, Task, approval.task_id, user.id, lock=True)
        approval = await owned(s, Approval, identifier, user.id, lock=True)
        if approval.status != 'pending' or approval.expires <= now() or approval.digest != canonical(task.payload) or task.status != 'awaiting_approval':
            raise HTTPException(409, 'Approval expired, changed, or was already used')
        if decision == 'reject':
            approval.status, task.status = 'rejected', 'canceled'
        elif decision == 'approve':
            if cfg.demo:
                approval.status, task.status, task.result = 'previewed', 'previewed', 'Preview only: approval reviewed. No external action was taken.'
            else:
                kind = 'gmail' if task.kind == 'email' else 'calendar'
                if not (await s.execute(select(Connection.id).where(Connection.user_id == user.id, Connection.kind == kind))).scalar_one_or_none():
                    raise HTTPException(409, 'Connect the required Google account first')
                approval.status, task.status = 'approved', 'queued'
                s.add(Job(task_id=task.id, kind='external_action', due=now()))
        else:
            raise HTTPException(422, 'Choose approve or reject')
        s.add(Audit(user_id=user.id, event='approval.' + approval.status, target=task.id))
        return {'ok': True}

    @app.get('/api/google/{kind}/connect')
    async def connect(kind: str, user=Depends(current), s=Depends(db)):
        if kind not in SCOPES or cfg.demo or not all((cfg.google_client_id, cfg.google_client_secret, cfg.encryption_key)):
            raise HTTPException(503, 'Google account connections are not configured')
        raw = token()
        s.add(OAuthState(token=digest(raw), user_id=user.id, kind=kind, expires=now()+600))
        return {'url': 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode({
            'client_id': cfg.google_client_id, 'redirect_uri': cfg.public_url + '/api/google/callback',
            'response_type': 'code', 'scope': SCOPES[kind], 'access_type': 'offline',
            'prompt': 'consent', 'state': raw})}

    @app.get('/api/google/callback')
    async def callback(state: str, code: str = '', user=Depends(current), s=Depends(db)):
        row = await s.get(OAuthState, digest(state), with_for_update=True)
        if not row or row.user_id != user.id or row.expires <= now() or not code:
            raise HTTPException(403, 'Account connection state is invalid or expired')
        kind = row.kind
        await s.delete(row)
        # Consume state before contacting Google so concurrent callbacks cannot reuse it.
        await s.commit()
        response = await remote.http.post('https://oauth2.googleapis.com/token', data={
            'client_id': cfg.google_client_id, 'client_secret': cfg.google_client_secret, 'code': code,
            'redirect_uri': cfg.public_url + '/api/google/callback', 'grant_type': 'authorization_code'})
        if response.status_code != 200:
            raise HTTPException(502, 'Google could not complete the connection; start again')
        result = response.json()
        if not result.get('refresh_token') or SCOPES[kind] not in result.get('scope', '').split():
            raise HTTPException(403, 'Required account permission was not granted')
        conn = (await s.execute(select(Connection).where(Connection.user_id == user.id, Connection.kind == kind))).scalar_one_or_none()
        encrypted = remote.encrypt(result['refresh_token'])
        if conn:
            conn.encrypted, conn.scopes = encrypted, SCOPES[kind]
        else:
            s.add(Connection(user_id=user.id, kind=kind, encrypted=encrypted, scopes=SCOPES[kind]))
        s.add(Audit(user_id=user.id, event='connection.added', target=kind))
        return RedirectResponse('/?view=settings', status_code=303)

    @app.delete('/api/google/{kind}')
    async def disconnect(kind: str, user=Depends(current), s=Depends(db)):
        await s.execute(delete(Connection).where(Connection.user_id == user.id, Connection.kind == kind))
        await s.execute(delete(OAuthState).where(OAuthState.user_id == user.id, OAuthState.kind == kind))
        await s.execute(update(Approval).where(Approval.user_id == user.id, Approval.status.in_(['pending', 'approved'])).values(status='revoked'))
        s.add(Audit(user_id=user.id, event='connection.removed', target=kind))
        return {'ok': True}

    @app.get('/api/admin/users')
    async def users(user=Depends(administrator), s=Depends(db)):
        return [public_user(x) for x in (await s.execute(select(User).order_by(User.created))).scalars()]

    @app.post('/api/admin/invites')
    async def invite(data: InviteInput, user=Depends(administrator), s=Depends(db)):
        raw = token()
        s.add(Invite(token=digest(raw), email=valid_email(data.email), expires=now()+7*86400))
        s.add(Audit(user_id=user.id, event='invitation.created'))
        return {'url': cfg.public_url + '/?invite=' + raw, 'expires_in_days': 7}

    @app.patch('/api/admin/users/{identifier}/imessage')
    async def allow(identifier: str, data: AllowInput, user=Depends(administrator), s=Depends(db)):
        # Serialize allowlist capacity across administrators.
        await s.execute(select(User).where(User.admin == True).order_by(User.id).with_for_update())
        target = await s.get(User, identifier, with_for_update=True)
        if not target:
            raise HTTPException(404, 'Not found')
        count = (await s.execute(select(func.count(User.id)).where(User.imessage_allowed == True))).scalar_one()
        if data.allowed and not target.imessage_allowed and count >= 10:
            raise HTTPException(409, 'The sandbox has a ten-contact limit')
        target.imessage_allowed = data.allowed
        if not data.allowed:
            target.route = 'twilio'
        s.add(Audit(user_id=user.id, event='imessage.allowed' if data.allowed else 'imessage.removed', target=identifier))
        return public_user(target)

    async def authenticate_webhook(request, route):
        if cfg.demo:
            raise HTTPException(503, 'Preview mode does not accept live provider events')
        body = await request.body()
        if len(body) > 65536:
            raise HTTPException(413, 'Request too large')
        if route == 'twilio':
            if not cfg.twilio_auth_token:
                raise HTTPException(503, 'SMS webhook is not configured')
            data = await request.form()
            url = cfg.public_url + request.url.path + ('?' + request.url.query if request.url.query else '')
            if not RequestValidator(cfg.twilio_auth_token).validate(url, data, request.headers.get('x-twilio-signature', '')):
                raise HTTPException(403, 'Webhook authentication failed')
            if data.get('AccountSid') != cfg.twilio_account_sid:
                raise HTTPException(403, 'Unexpected provider account')
            return dict(data)
        secret = request.headers.get(cfg.sendblue_webhook_header, '')
        if not cfg.sendblue_webhook_secret or not secrets.compare_digest(secret, cfg.sendblue_webhook_secret):
            raise HTTPException(403, 'Webhook authentication failed')
        try:
            result = json.loads(body)
            if not isinstance(result, dict):
                raise ValueError()
            return result
        except ValueError:
            raise HTTPException(422, 'Invalid webhook payload')

    @app.post('/api/webhooks/{route}/inbound')
    async def inbound(route: str, request: Request, s=Depends(db)):
        if route not in ('twilio', 'sendblue'):
            raise HTTPException(404, 'Not found')
        data = await authenticate_webhook(request, route)
        if route == 'twilio':
            phone, to, body, external = data.get('From', ''), data.get('To'), data.get('Body', ''), data.get('MessageSid', '')
            service = 'sms'
            if data.get('NumMedia', '0') != '0':
                body = '[Attachment omitted] ' + body
        else:
            if data.get('is_outbound') is not False or data.get('group_id') or len(data.get('participants') or []) > 2:
                return {'ok': True, 'ignored': True}
            phone, to = data.get('from_number', data.get('number', '')), data.get('sendblue_number', data.get('to_number'))
            body, external = data.get('content', ''), data.get('message_handle', '')
            service = data.get('service', 'iMessage')
        expected = cfg.twilio_number if route == 'twilio' else cfg.sendblue_number
        if not expected or to != expected or not PHONE.fullmatch(phone) or not external or len(external) > 160 or not isinstance(body, str) or len(body) > 8000:
            raise HTTPException(422, 'Unexpected destination or invalid message')
        duplicate = (await s.execute(select(Message.id).where(Message.provider == route, Message.external_id == external))).scalar_one_or_none()
        if duplicate:
            return Response('<Response/>', media_type='application/xml') if route == 'twilio' else {'ok': True}
        user = (await s.execute(select(User).where(User.phone == phone).with_for_update())).scalar_one_or_none()
        if body.startswith('LINK '):
            link = await s.get(Link, digest(body[5:].strip()), with_for_update=True)
            if link and link.expires > now() and link.phone == phone and link.provider == route:
                candidate = await s.get(User, link.user_id, with_for_update=True)
                if candidate and candidate.active and (route != 'sendblue' or candidate.imessage_allowed) and (not user or user.id == candidate.id):
                    candidate.phone, candidate.consent, candidate.route = phone, True, route
                    user = candidate
                    await s.delete(link)
                    s.add(Audit(user_id=user.id, event='phone.verified_and_consented', target=route))
                    body = 'HELP'
        allowed = user and user.active and (route != 'sendblue' or user.imessage_allowed)
        try:
            nseg = max(segments(body), min(128, int(data.get('NumSegments', '0')))) if route == 'twilio' else 0
        except (ValueError, TypeError):
            nseg = segments(body) if route == 'twilio' else 0
        s.add(Message(user_id=user.id if allowed else None, provider=route, external_id=external,
                      direction='in', body=body if allowed else '[Unlinked or unauthorized sender]', service=service, segments=nseg))
        if route == 'twilio':
            await account_inbound(s, user.id if allowed else None, nseg)
        if allowed:
            command = body.strip().upper()
            if command in ('STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT'):
                user.consent = False
                s.add(Audit(user_id=user.id, event='messaging.opted_out', target=route))
            elif command in ('START', 'UNSTOP'):
                user.consent = True
                s.add(Audit(user_id=user.id, event='messaging.opted_in', target=route))
                await enqueue(s, user.id, 'reply', 'Messaging resumed', {'body': 'Assistant messaging is enabled. STOP to opt out; HELP for help.', 'route': route})
            elif user.consent:
                if command == 'HELP':
                    await enqueue(s, user.id, 'reply', 'Assistant help', {'body': 'Text a request or create a reminder. Manage accounts and approvals at ' + cfg.public_url + '. STOP to opt out.', 'route': route})
                else:
                    await enqueue(s, user.id, 'assistant', body, {'text': body, 'route': route})
        # Commit explicitly before acknowledgement, independent of framework cleanup timing.
        await s.commit()
        return Response('<Response/>', media_type='application/xml') if route == 'twilio' else {'ok': True}

    @app.post('/api/webhooks/{route}/status')
    async def status(route: str, request: Request, s=Depends(db)):
        if route not in ('twilio', 'sendblue'):
            raise HTTPException(404, 'Not found')
        data = await authenticate_webhook(request, route)
        external = data.get('MessageSid') if route == 'twilio' else data.get('message_handle')
        new = str(data.get('MessageStatus') if route == 'twilio' else data.get('status', '')).lower()
        if not isinstance(external, str) or not external or len(external) > 160 or new not in ('accepted', 'registered', 'queued', 'pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'undelivered', 'error', 'declined'):
            raise HTTPException(422, 'Invalid delivery receipt')
        from sqlalchemy.dialects.postgresql import insert as pg_insert
        from sqlalchemy.dialects.sqlite import insert as sq_insert
        cls = pg_insert if s.bind.dialect.name == 'postgresql' else sq_insert
        identifier = route + ':' + external
        # Persist even if the callback beats the sending HTTP response.
        await s.execute(cls(Receipt).values(id=identifier, provider=route, external_id=external, status=new,
            service=str(data.get('service', ''))[:20], created=now()).on_conflict_do_nothing(index_elements=['id']))
        receipt = await s.get(Receipt, identifier, with_for_update=True)
        if newer_status(receipt.status, new):
            receipt.status = new
        if data.get('service'):
            receipt.service = str(data['service'])[:20]
        await s.commit()
        return {'ok': True}

    @app.delete('/api/account')
    async def delete_account(response: Response, user=Depends(current), s=Depends(db)):
        if user.admin:
            raise HTTPException(409, 'Transfer ownership before deleting the owner account')
        task_ids = select(Task.id).where(Task.user_id == user.id)
        await s.execute(delete(Job).where(Job.task_id.in_(task_ids)))
        for model in (Approval, Memory, Message, Connection, OAuthState, Session, Link, Audit, Task):
            await s.execute(delete(model).where(model.user_id == user.id))
        await s.delete(user)
        response.delete_cookie('assistant_session', path='/')
        return {'ok': True, 'note': 'Active app data deleted. Provider records and retained backups follow their retention policies.'}

    static = Path(__file__).resolve().parents[2] / 'web' / 'dist'
    if static.exists():
        app.mount('/', StaticFiles(directory=static, html=True), name='portal')
    return app


app = create_app()
