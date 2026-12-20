import asyncio
import json
from datetime import datetime, timedelta, timezone
import httpx
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from sqlalchemy import select
from twilio.request_validator import RequestValidator
from app.config import Settings
from app.core import canonical, digest, month, passwords, reserve, segments, sms_excerpt
from app.main import create_app
from app.models import Approval, Budget, Connection, Job, Message, Task, User, now
from app.providers import Providers, UncertainDelivery
from app.worker import Worker


@pytest.fixture
def system(tmp_path):
    cfg = Settings(database_url='sqlite+aiosqlite:///' + str(tmp_path/'test.db'), public_url='http://testserver',
        twilio_account_sid='ACtest', twilio_auth_token='test-token', twilio_number='+15550000001', sms_registered=True,
        sendblue_key='sb-test', sendblue_secret='sb-test-secret', sendblue_webhook_secret='hook-secret', sendblue_number='+15550000002')
    calls = []
    def transport(request):
        calls.append(request)
        return httpx.Response(200, json={'sid': 'SMoutgoing', 'status': 'accepted'})
    providers = Providers(cfg, httpx.MockTransport(transport))
    app = create_app(cfg, providers)
    with TestClient(app, headers={'Origin': cfg.public_url}) as client:
        async def seed():
            async with app.state.db() as s:
                for name, admin, phone in [('Owner', True, '+15550000011'), ('Member', False, '+15550000012')]:
                    s.add(User(id=name.lower(), email=name.lower()+'@example.com', name=name,
                        password=passwords.hash('a-long-test-password'), admin=admin, phone=phone, consent=True))
                from app.models import Session
                s.add_all([Session(token=digest('owner-session'), user_id='owner', expires=now()+3600), Session(token=digest('member-session'), user_id='member', expires=now()+3600)])
                await s.commit()
        asyncio.run(seed())
        client.cookies.set('assistant_session', 'owner-session')
        yield app, client, cfg, providers, calls


def run(coro):
    return asyncio.run(coro)


def future(hours=1):
    return (datetime.now(timezone.utc)+timedelta(hours=hours)).isoformat()


def hook(client, cfg, body='Hi there', sid='SMtest', phone='+15550000011', extra=None):
    data = {'AccountSid':cfg.twilio_account_sid,'From':phone,'To':cfg.twilio_number,'Body':body,'MessageSid':sid}
    data.update(extra or {})
    path='/api/webhooks/twilio/inbound'
    signature=RequestValidator(cfg.twilio_auth_token).compute_signature(cfg.public_url+path,data)
    return client.post(path,data=data,headers={'X-Twilio-Signature':signature})


def test_origin_and_session_boundaries(system):
    app,c,cfg,remote,calls=system
    assert c.post('/api/memories',json={'text':'test'},headers={'Origin':'https://elsewhere.test'}).status_code==403
    c.cookies.clear()
    assert c.get('/api/workspace').status_code==401
    assert c.post('/api/auth/preview').status_code==404
    assert c.post('/api/auth/login',json={'email':'owner@example.com','password':'wrong'}).status_code==401


def test_login_cookie_is_http_only_and_logout_invalidates(system):
    app,c,*_=system
    c.cookies.clear()  # Real browsers have one cookie for this host, not the fixture's hostless cookie.
    response=c.post('/api/auth/login',json={'email':'owner@example.com','password':'a-long-test-password'})
    assert response.status_code==200
    assert 'HttpOnly' in response.headers['set-cookie']
    c.post('/api/auth/logout')
    assert c.get('/api/workspace').status_code==401


def test_invitation_is_email_bound_and_consumed_once(system):
    app,c,*_=system
    response=c.post('/api/admin/invites',json={'email':'new@example.com'})
    invite=response.json()['url'].split('invite=')[1]
    data={'name':'New','email':'wrong@example.com','password':'another-long-password','invitation':invite}
    assert c.post('/api/auth/register',json=data).status_code==403
    data['email']='new@example.com'
    assert c.post('/api/auth/register',json=data).status_code==200
    assert c.post('/api/auth/register',json=data).status_code==403


def test_memories_and_tasks_do_not_cross_accounts(system):
    app,c,*_=system
    assert c.post('/api/memories',json={'text':'My private preference'}).status_code==200
    task=c.post('/api/reminders',json={'title':'Private reminder','due':future()}).json()
    memory=c.get('/api/workspace').json()['memories'][0]['id']
    c.cookies.set('assistant_session','member-session')
    data=c.get('/api/workspace').json()
    assert not data['tasks'] and not data['memories']
    assert c.delete('/api/memories/'+memory).status_code==404
    assert c.post('/api/tasks/'+task['id']+'/cancel').status_code==404
    assert c.get('/api/admin/users').status_code==403


def test_reminders_require_aware_future_time_and_can_be_changed(system):
    app,c,*_=system
    assert c.post('/api/reminders',json={'title':'Ambiguous','due':'2027-01-01T10:00'}).status_code==422
    task=c.post('/api/reminders',json={'title':'Call Mom','due':future()}).json()
    assert c.patch('/api/reminders/'+task['id'],json={'title':'Call Dad','due':future(2)}).status_code==200
    assert c.post('/api/tasks/'+task['id']+'/cancel').status_code==200
    assert c.patch('/api/reminders/'+task['id'],json={'title':'Too late','due':future()}).status_code==409


def test_phone_link_requires_matching_sender_and_is_not_replayable(system):
    app,c,cfg,*_=system
    result=c.post('/api/phone/link',json={'phone':'+15550000099','provider':'twilio'}).json()
    assert hook(c,cfg,result['message'],'SMwrong',phone='+15550000098').status_code==200
    assert c.get('/api/workspace').json()['user']['phone']=='+15550000011'
    assert hook(c,cfg,result['message'],'SMcorrect',phone='+15550000099').status_code==200
    assert c.get('/api/workspace').json()['user']['phone']=='+15550000099'
    assert hook(c,cfg,result['message'],'SMreplay',phone='+15550000098').status_code==200
    assert c.get('/api/workspace').json()['user']['phone']=='+15550000099'


def test_twilio_signatures_destination_and_deduplication(system):
    app,c,cfg,*_=system
    assert c.post('/api/webhooks/twilio/inbound',data={'Body':'Hi'}).status_code==403
    assert hook(c,cfg,extra={'To':'+15550000999'}).status_code==422
    assert hook(c,cfg).status_code==200
    assert hook(c,cfg).status_code==200
    async def check():
        async with app.state.db() as s:
            assert len((await s.execute(select(Message))).scalars().all())==1
            assert len((await s.execute(select(Job))).scalars().all())==1
    run(check())


def test_stop_blocks_work_and_start_records_consent(system):
    app,c,cfg,remote,calls=system
    hook(c,cfg,'STOP')
    hook(c,cfg,'Research for me','SMsecond')
    data=c.get('/api/workspace').json()
    assert data['user']['consent'] is False and not data['tasks']
    hook(c,cfg,'START','SMthird')
    assert c.get('/api/workspace').json()['user']['consent'] is True


def test_sendblue_allowlist_and_shared_number_filter(system):
    app,c,cfg,*_=system
    body={'from_number':'+15550000011','to_number':cfg.sendblue_number,'sendblue_number':cfg.sendblue_number,
          'content':'Hello','message_handle':'SB1','is_outbound':False,'service':'iMessage'}
    assert c.post('/api/webhooks/sendblue/inbound',json=body).status_code==403
    assert c.post('/api/webhooks/sendblue/inbound',json=body,headers={'sb-signing-secret':'hook-secret'}).status_code==200
    assert not c.get('/api/workspace').json()['tasks']
    c.patch('/api/admin/users/owner/imessage',json={'allowed':True})
    body['message_handle']='SB2'
    assert c.post('/api/webhooks/sendblue/inbound',json=body,headers={'sb-signing-secret':'hook-secret'}).status_code==200
    assert len(c.get('/api/workspace').json()['tasks'])==1
    body['message_handle']='SB3';body['group_id']='group'
    c.post('/api/webhooks/sendblue/inbound',json=body,headers={'sb-signing-secret':'hook-secret'})
    assert len(c.get('/api/workspace').json()['tasks'])==1


def test_allowlist_ten_user_limit(system):
    app,c,*_=system
    async def add():
        async with app.state.db() as s:
            for i in range(10):
                s.add(User(id='tester'+str(i),email=f'tester{i}@example.com',name='Tester',password='unused',imessage_allowed=True))
            await s.commit()
    run(add())
    assert c.patch('/api/admin/users/member/imessage',json={'allowed':True}).status_code==409


def test_budget_multi_counter_reservation_rolls_back_on_failure(system):
    app,c,*_=system
    async def check():
        async with app.state.db() as s:
            await reserve(s,[('a',100,1),('b',1,1)])
            await s.commit()
        async with app.state.db() as s:
            with pytest.raises(HTTPException):
                await reserve(s,[('a',100,5),('b',1,1)])
            await s.commit()
        async with app.state.db() as s:
            assert (await s.get(Budget,month()+':a')).used==1
    run(check())


def test_approval_payload_binding_expiry_ownership_and_replay(system):
    app,c,*_=system
    draft=c.post('/api/drafts',json={'kind':'email','payload':{'to':['friend@example.com'],'subject':'Hi','body':'Hello'}}).json()
    c.cookies.set('assistant_session','member-session')
    assert c.post('/api/approvals/'+draft['approval_id']+'/reject').status_code==404
    c.cookies.set('assistant_session','owner-session')
    async def tamper():
        async with app.state.db() as s:
            task=await s.get(Task,draft['task']['id']);task.payload={**task.payload,'body':'Changed after proposal'}
            await s.commit()
    run(tamper())
    assert c.post('/api/approvals/'+draft['approval_id']+'/approve').status_code==409
    second=c.post('/api/drafts',json={'kind':'email','payload':{'to':['friend@example.com'],'subject':'Hi','body':'Hello'}}).json()
    assert c.post('/api/approvals/'+second['approval_id']+'/reject').status_code==200
    assert c.post('/api/approvals/'+second['approval_id']+'/reject').status_code==409


def test_worker_restart_does_not_resend_unknown_attempt(system):
    app,c,cfg,remote,calls=system
    async def execute():
        async with app.state.db() as s:
            task=Task(user_id='owner',kind='reply',title='Old task',status='running',payload={'body':'Hello','route':'twilio'})
            s.add(task);await s.flush();s.add(Job(task_id=task.id,kind='reply',due=now()-20,status='running',lease=now()-1));await s.commit()
        await Worker(app.state.db,remote).once()
    run(execute())
    assert c.get('/api/workspace').json()['tasks'][0]['status']=='needs_review'
    assert not calls


def test_due_reminder_sends_only_selected_route_and_records_receipt(system):
    app,c,cfg,remote,calls=system
    task=c.post('/api/reminders',json={'title':'Call Mom','due':future()}).json()
    async def execute():
        async with app.state.db() as s:
            job=(await s.execute(select(Job).where(Job.task_id==task['id']))).scalar_one();job.due=now()-1;await s.commit()
        await Worker(app.state.db,remote).once()
        async with app.state.db() as s:
            msg=(await s.execute(select(Message).where(Message.direction=='out'))).scalar_one()
            assert msg.provider=='twilio' and msg.external_id=='SMoutgoing' and msg.status=='accepted'
    run(execute())
    assert len(calls)==1 and 'api.twilio.com' in str(calls[0].url)


def test_timeout_never_falls_back_or_automatically_retries(system):
    app,c,cfg,remote,calls=system
    async def uncertain(*args):
        calls.append('uncertain');raise UncertainDelivery()
    remote.send_text=uncertain
    hook(c,cfg,'HELP')
    async def execute():
        worker=Worker(app.state.db,remote)
        await worker.once();await worker.once()
    run(execute())
    assert len(calls)==1
    assert c.get('/api/workspace').json()['tasks'][0]['status']=='needs_review'


def test_unicode_and_gsm_segment_limits():
    assert segments('a'*160)==1
    assert segments('a'*161)==2
    assert segments('^'*81)==2
    assert segments('😀'*35)==1
    assert segments('😀'*36)==2
    assert segments(sms_excerpt('😀'*500))<=2
    assert segments(sms_excerpt('a'*1000))<=2


def test_production_and_demo_fail_closed():
    with pytest.raises(ValueError):
        Settings(environment='production').validate()
    with pytest.raises(ValueError):
        Settings(demo=True,openai_key='not-permitted').validate()


def test_offsets_distinguish_repeated_daylight_saving_hour():
    from app.core import epoch
    assert epoch('2026-11-01T01:30:00-07:00')-epoch('2026-11-01T01:30:00-06:00')==3600


def test_expired_approval_is_rejected(system):
    app,c,*_=system
    result=c.post('/api/drafts',json={'kind':'email','payload':{'to':['friend@example.com'],'subject':'Hello','body':'Hi'}}).json()
    async def expire():
        async with app.state.db() as s:
            row=await s.get(Approval,result['approval_id']);row.expires=now()-1;await s.commit()
    run(expire())
    assert c.post('/api/approvals/'+result['approval_id']+'/approve').status_code==409


def test_live_action_requires_connection_and_is_executed_once(system):
    from cryptography.fernet import Fernet
    app,c,cfg,remote,calls=system
    cfg.encryption_key=Fernet.generate_key().decode()
    result=c.post('/api/drafts',json={'kind':'email','payload':{'to':['friend@example.com'],'subject':'Hello','body':'Hi'}}).json()
    path='/api/approvals/'+result['approval_id']+'/approve'
    assert c.post(path).status_code==409
    async def connection():
        async with app.state.db() as s:
            s.add(Connection(user_id='owner',kind='gmail',encrypted=remote.encrypt('test-refresh-token'),scopes='https://www.googleapis.com/auth/gmail.send'))
            await s.commit()
    run(connection())
    assert c.post(path).status_code==200
    async def access(*args): return 'test-access-token'
    async def execute(kind,payload,access_token,action_id):
        calls.append((kind,payload,action_id));return 'google-message-id'
    remote.access_token,remote.execute_action=access,execute
    async def process():
        worker=Worker(app.state.db,remote);await worker.once();await worker.once()
    run(process())
    assert len(calls)==1
    assert c.post(path).status_code==409
    assert c.get('/api/workspace').json()['tasks'][0]['status']=='completed'


def test_disconnect_revokes_queued_external_action(system):
    app,c,cfg,remote,calls=system
    result=c.post('/api/drafts',json={'kind':'email','payload':{'to':['friend@example.com'],'subject':'Hello','body':'Hi'}}).json()
    async def connect():
        async with app.state.db() as s:
            s.add(Connection(user_id='owner',kind='gmail',encrypted='placeholder',scopes='gmail.send'));await s.commit()
    run(connect())
    c.post('/api/approvals/'+result['approval_id']+'/approve')
    c.delete('/api/google/gmail')
    run(Worker(app.state.db,remote).once())
    assert not calls
    assert c.get('/api/workspace').json()['tasks'][0]['status']=='needs_connection'


def test_model_contract_reserves_and_reconciles_usage_without_live_network(system):
    app,c,cfg,remote,calls=system
    cfg.openai_key='mock-key';cfg.openai_verified=True
    seen=[]
    def transport(request):
        data=json.loads(request.content);seen.append(data)
        return httpx.Response(200,json={'status':'completed','usage':{'input_tokens':100,'output_tokens':30},'output':[{'type':'message','role':'assistant','content':[{'type':'output_text','text':'Here is a sourced answer.','annotations':[{'type':'url_citation','url':'https://example.com/source'}]}]}]})
    remote.http=httpx.AsyncClient(transport=httpx.MockTransport(transport))
    c.post('/api/messages',json={'text':'Research a question'})
    run(Worker(app.state.db,remote).once())
    task=c.get('/api/workspace').json()['tasks'][0]
    assert task['status']=='completed' and 'https://example.com/source' in task['result']
    assert seen[0]['model']=='gpt-6-luna' and seen[0]['store'] is False
    assert seen[0]['max_tool_calls']==1 and seen[0]['parallel_tool_calls'] is False
    assert len(seen)==1 and not calls
    budget=next(b for b in c.get('/api/workspace').json()['budgets'] if b['name']=='ai_micro_usd')
    assert 0 < budget['used'] < 50000


def test_provider_adapter_treats_timeout_as_uncertain(system):
    app,c,cfg,remote,calls=system
    def transport(request): raise httpx.ReadTimeout('test timeout')
    remote.http=httpx.AsyncClient(transport=httpx.MockTransport(transport))
    async def check():
        with pytest.raises(UncertainDelivery):
            await remote.send_text('twilio','+15550000011','A reminder')
    run(check())


def test_early_and_out_of_order_delivery_receipts_are_retained(system):
    app,c,cfg,remote,calls=system
    path='/api/webhooks/twilio/status'
    def status(value):
        data={'AccountSid':cfg.twilio_account_sid,'MessageSid':'SMearly','MessageStatus':value}
        signature=RequestValidator(cfg.twilio_auth_token).compute_signature(cfg.public_url+path,data)
        return c.post(path,data=data,headers={'X-Twilio-Signature':signature})
    assert status('delivered').status_code==200
    async def later_send_record():
        async with app.state.db() as s:
            s.add(Message(user_id='owner',provider='twilio',external_id='SMearly',direction='out',body='Hello',status='accepted'))
            await s.commit()
        await Worker(app.state.db,remote).once()
    run(later_send_record())
    assert status('sent').status_code==200
    async def check():
        await Worker(app.state.db,remote).once()
        async with app.state.db() as s:
            row=(await s.execute(select(Message).where(Message.external_id=='SMearly'))).scalar_one()
            assert row.status=='delivered'
    run(check())
