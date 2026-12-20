"""Standalone TRB Links accounts, billing and bio pages. No TRB user entitlements are mutated."""
import asyncio
import hashlib
import hmac
import html
import os
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import urlparse

import stripe
from fastapi import APIRouter, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from . import ffm_presaves as campaigns

S = None
ORIGIN = 'https://ffm.therecordbase.com'
router = APIRouter(prefix='/api/ffm')
admin_router = APIRouter(prefix='/api/admin/ffm')
PLANS = {
    'free': {'name':'Free','amount':0,'email_access':0,'history_days':7,'services':1,'trial_days':0},
    'basic': {'name':'Basic Artist','amount':500,'email_access':50,'history_days':28,'services':3,'trial_days':0},
    'artist': {'name':'Artist','amount':1200,'email_access':200,'history_days':90,'services':10,'trial_days':7},
    'pro': {'name':'Pro Artist','amount':2500,'email_access':-1,'history_days':-1,'services':10,'trial_days':7},
    'marketer': {'name':'Marketer','amount':4900,'email_access':250,'history_days':-1,'services':10,'trial_days':0},
    'pro_marketer': {'name':'Pro Marketer','amount':9900,'email_access':-1,'history_days':-1,'services':10,'trial_days':0},
    'enterprise': {'name':'Enterprise','amount':None,'email_access':-1,'history_days':-1,'services':10,'trial_days':0,'contact_sales':True},
}
DEFAULT_SETTINGS = {'signups_enabled':True,'metadata_enabled':True,'daily_lookup_limit':25,'announcement':'','billing_enabled':False}
RESERVED = {'artists','admin','api','login','signup','dashboard','pricing','bio-links','pre-saves','audience','settings','billing','privacy','terms','reset-password','verify','p'}


def now(): return datetime.now(timezone.utc)
def digest(value): return hmac.new(S.get_jwt_secret().encode(),str(value).encode(),hashlib.sha256).hexdigest()


def active_plan_override(user):
    override=user.get('admin_plan_override') or {}
    if override.get('plan') not in PLANS: return None
    expiry=override.get('expires_at')
    if expiry and expiry <= now().isoformat(): return None
    return override


def plan_id(user):
    override=active_plan_override(user)
    if override: return override['plan']
    if user.get('subscription_status') in {'active','trialing'} and user.get('plan') in PLANS:
        expiry = user.get('subscription_expires_at')
        if not expiry or expiry > now().isoformat(): return user['plan']
    return 'free'


def public_user(user):
    return {**{key:user.get(key) for key in ('id','name','email','email_verified','subscription_status','subscription_expires_at')},'plan':plan_id(user),'plan_name':PLANS[plan_id(user)]['name'],'enterprise_api_enabled':bool(user.get('enterprise_api_enabled')),'plan_source':'admin' if active_plan_override(user) else 'subscription','has_billing_account':bool(user.get('stripe_customer_id'))}


def require_publish(user):
    if user.get('status') != 'active': raise HTTPException(403,'This account is suspended.')
    if not user.get('email_verified'): raise HTTPException(403,'Verify your email address before publishing or looking up stores.')


async def settings():
    return {**DEFAULT_SETTINGS,**(await S.db.ffm_settings.find_one({'id':'site'},{'_id':0}) or {})}


async def throttle(request,action,limit,seconds):
    seed = str(request.client.host if request.client else 'unknown')
    bucket=int(now().timestamp())//seconds
    key=digest(f'{action}:{seed}:{bucket}')
    row=await S.db.ffm_rate_limits.find_one_and_update({'_id':key},{'$inc':{'count':1},'$setOnInsert':{'expires_at':now()+timedelta(seconds=seconds*2)}},upsert=True,return_document=ReturnDocument.AFTER)
    if row['count']>limit: raise HTTPException(429,'Too many attempts. Please try again later.',headers={'Retry-After':str(seconds)})


def check_origin(request):
    origin=request.headers.get('origin','').rstrip('/')
    if origin and origin not in {ORIGIN,'http://localhost:4187','http://127.0.0.1:4187'}:
        raise HTTPException(403,'Request origin is not allowed.')


async def current_user(request):
    if getattr(request.state,'ffm_api_user',None):return request.state.ffm_api_user
    raw=request.cookies.get('ffm_session','')
    if not raw: raise HTTPException(401,'Sign in to TRB Links to continue.')
    session=await S.db.ffm_sessions.find_one({'token_hash':digest(raw),'expires_at':{'$gt':now()}},{'_id':0})
    if not session: raise HTTPException(401,'Your session has expired. Please sign in again.')
    user=await S.db.ffm_users.find_one({'id':session['user_id']},{'_id':0})
    if not user or user.get('status')!='active': raise HTTPException(403,'This account is unavailable.')
    if request.method not in {'GET','HEAD','OPTIONS'}: check_origin(request)
    return {**user,'_id':user['id'],'role':'artist'}


async def set_session(user,response,request):
    raw=secrets.token_urlsafe(48)
    await S.db.ffm_sessions.insert_one({'token_hash':digest(raw),'user_id':user['id'],'expires_at':now()+timedelta(days=30),'created_at':now().isoformat()})
    response.set_cookie('ffm_session',raw,max_age=30*86400,httponly=True,secure=request.url.scheme=='https',samesite='lax',path='/api/ffm')


class Signup(BaseModel):
    name:str=Field(min_length=2,max_length=100)
    email:EmailStr
    password:str=Field(min_length=12,max_length=72)
    accepted_terms:bool=False
    @field_validator('password')
    @classmethod
    def valid_password(cls,value):
        if len(value.encode('utf-8'))>72: raise ValueError('Password must be at most 72 UTF-8 bytes.')
        return value

class Login(BaseModel):
    email:EmailStr
    password:str=Field(min_length=1,max_length=72)
    _valid_password=field_validator('password')(Signup.valid_password.__func__)

class EmailInput(BaseModel): email:EmailStr
class PasswordReset(BaseModel):
    token:str=Field(min_length=20,max_length=200)
    password:str=Field(min_length=12,max_length=72)
    _valid_password=field_validator('password')(Signup.valid_password.__func__)


async def send_account_token(user,purpose):
    recent=await S.db.ffm_tokens.count_documents({'user_id':user['id'],'purpose':purpose,'created_at':{'$gt':(now()-timedelta(hours=1)).isoformat()}})
    if recent>=3: return False
    token=secrets.token_urlsafe(40)
    await S.db.ffm_tokens.insert_one({'token_hash':digest(token),'user_id':user['id'],'purpose':purpose,'expires_at':now()+timedelta(hours=24 if purpose=='verify' else 1),'created_at':now().isoformat()})
    path='verify' if purpose=='verify' else 'reset-password'
    title='Verify your TRB Links email' if purpose=='verify' else 'Reset your TRB Links password'
    url=f'{ORIGIN}/{path}?token={token}'
    return await S.send_notification_email(user['email'],title,f'<h2>{title}</h2><p><a href="{html.escape(url,quote=True)}">{title}</a></p><p>If you did not request this, you can ignore this email.</p>')


@router.get('/config')
async def config():
    cfg=await settings()
    return {'name':'TRB Links','origin':ORIGIN,'plans':[{'id':key,**value} for key,value in PLANS.items()],**{key:cfg[key] for key in ('signups_enabled','announcement','billing_enabled')}}


@router.post('/auth/signup')
async def signup(data:Signup,request:Request,response:Response):
    check_origin(request);await throttle(request,'signup',5,3600)
    if not (await settings())['signups_enabled']: raise HTTPException(403,'New signups are paused.')
    if not data.accepted_terms: raise HTTPException(422,'Accept the Terms and Privacy Policy to create an account.')
    user={'id':str(uuid.uuid4()),'name':data.name.strip(),'email':str(data.email).lower(),'password_hash':S.hash_password(data.password),'terms_accepted_at':now().isoformat(),'terms_version':'2026-10-15','email_verified':False,'status':'active','plan':'free','subscription_status':'none','created_at':now().isoformat()}
    try: await S.db.ffm_users.insert_one(user)
    except DuplicateKeyError: raise HTTPException(409,'This email is already registered. Sign in or reset your password.')
    await set_session(user,response,request)
    try: await send_account_token(user,'verify')
    except Exception: S.logger.exception('FFM verification delivery failed for account %s',user['id'])
    return public_user(user)


@router.post('/auth/login')
async def login(data:Login,request:Request,response:Response):
    check_origin(request);await throttle(request,'login',10,300)
    user=await S.db.ffm_users.find_one({'email':str(data.email).lower()},{'_id':0})
    if not user or not S.verify_password(data.password,user['password_hash']): raise HTTPException(401,'Email or password is incorrect.')
    if user.get('status')!='active': raise HTTPException(403,'This account is unavailable.')
    await set_session(user,response,request)
    return public_user(user)


@router.get('/auth/me')
async def me(request:Request): return public_user(await current_user(request))


@router.post('/auth/logout')
async def logout(request:Request,response:Response):
    check_origin(request)
    await S.db.ffm_sessions.delete_one({'token_hash':digest(request.cookies.get('ffm_session',''))})
    response.delete_cookie('ffm_session',path='/api/ffm')
    return {'ok':True}


@router.post('/auth/forgot-password')
async def forgot_password(data:EmailInput,request:Request):
    check_origin(request);await throttle(request,'forgot',5,3600)
    user=await S.db.ffm_users.find_one({'email':str(data.email).lower()},{'_id':0})
    if user:
        try: await send_account_token(user,'reset')
        except Exception: S.logger.exception('FFM reset delivery failed for account %s',user['id'])
    return {'message':'If an account exists, a reset link has been sent.'}


@router.post('/auth/resend-verification')
async def resend_verification(request:Request):
    user=await current_user(request);await throttle(request,'verify',3,3600)
    if not user.get('email_verified'): await send_account_token(user,'verify')
    return {'message':'Check your inbox for your verification link.'}


@router.post('/auth/verify')
async def verify(data:dict,request:Request):
    check_origin(request);await throttle(request,'verify-token',15,300)
    token=await S.db.ffm_tokens.find_one_and_delete({'token_hash':digest(data.get('token','')),'purpose':'verify','expires_at':{'$gt':now()}})
    if not token: raise HTTPException(400,'This verification link is invalid or expired.')
    await S.db.ffm_users.update_one({'id':token['user_id']},{'$set':{'email_verified':True}})
    return {'message':'Email verified. Your links are ready to publish.'}


@router.post('/auth/reset-password')
async def reset_password(data:PasswordReset,request:Request):
    check_origin(request);await throttle(request,'reset-token',10,300)
    token=await S.db.ffm_tokens.find_one_and_delete({'token_hash':digest(data.token),'purpose':'reset','expires_at':{'$gt':now()}})
    if not token: raise HTTPException(400,'This reset link is invalid or expired.')
    await S.db.ffm_users.update_one({'id':token['user_id']},{'$set':{'password_hash':S.hash_password(data.password)}})
    await S.db.ffm_sessions.delete_many({'user_id':token['user_id']})
    return {'message':'Password updated. Sign in with your new password.'}


class IsolatedDatabase:
    def __getattr__(self,name): return S.db['ffm_'+name]


class CampaignAdapter:
    db=IsolatedDatabase()
    FRONTEND_URL=ORIGIN
    def __getattr__(self,name): return getattr(S,name)
    async def get_current_user(self,request):
        from .ffm_business import context
        return await context(request)
    require_bio_links_access=staticmethod(lambda user: None)
    require_ffm_publish=staticmethod(require_publish)
    require_not_manual_review=staticmethod(lambda *args: None)
    has_bio_links_access=staticmethod(lambda user: bool(user.get('status')=='active' and user.get('email_verified')))
    resolve_user_record_id=staticmethod(lambda value:value)
    async def load_bio_link_owner(self,record):
        from .ffm_business import resolve_owner
        return await resolve_owner(record.get('owner_key'))
    async def get_active_paid_subscription_best_effort(self,user): return {'plan':plan_id(user)}
    async def reserve_ffm_lookup(self,owner_id):
        from .ffm_business import resolve_owner
        user=await resolve_owner(owner_id)
        if not user: raise HTTPException(403,'Account not found.')
        require_publish(user)
        if plan_id(user)=='free': raise HTTPException(403,'Upgrade to a paid plan for automatic store discovery. You can add links manually on Free.')
        cfg=await settings()
        if not cfg['metadata_enabled']: raise HTTPException(503,'Automatic store discovery is paused.')
        limit=int(cfg['daily_lookup_limit'])
        if limit<=0: raise HTTPException(429,'Store discovery is paused for today.')
        try:
            row=await S.db.ffm_usage.find_one_and_update({'_id':'metadata:'+now().date().isoformat(),'requests':{'$lt':limit}},{'$inc':{'requests':1}},upsert=True,return_document=ReturnDocument.AFTER)
        except DuplicateKeyError: raise HTTPException(429,'The daily store lookup allowance is used. Checks resume tomorrow.',headers={'Retry-After':'3600'})
        if not row or row['requests']>limit: raise HTTPException(429,'Store lookup allowance reached.',headers={'Retry-After':'3600'})


def configure(server):
    global S
    S=server
    campaigns.configure(CampaignAdapter())


def stripe_client():
    key=os.environ.get('FFM_STRIPE_API_KEY') or S.STRIPE_API_KEY
    if not key: raise HTTPException(503,'Billing is not configured yet.')
    return stripe.StripeClient(key,stripe_version='2026-08-26.dahlia')


class CheckoutInput(BaseModel): plan:str


@router.post('/billing/checkout')
async def checkout(data:CheckoutInput,request:Request):
    user=await current_user(request)
    lock=secrets.token_urlsafe(24)
    acquired=await S.db.ffm_users.find_one_and_update({'id':user['id'],'$or':[{'checkout_lock_until':{'$exists':False}},{'checkout_lock_until':{'$lt':now().isoformat()}}]},{'$set':{'checkout_lock':lock,'checkout_lock_until':(now()+timedelta(minutes=2)).isoformat()}})
    if not acquired:raise HTTPException(409,'Checkout is already being prepared. Please wait a moment.')
    try:return await prepare_checkout(data,request)
    finally:await S.db.ffm_users.update_one({'id':user['id'],'checkout_lock':lock},{'$unset':{'checkout_lock':'','checkout_lock_until':''}})


async def prepare_checkout(data:CheckoutInput,request:Request):
    user=await current_user(request);require_publish(user);await throttle(request,'checkout',5,300)
    if data.plan not in PLANS or data.plan=='free': raise HTTPException(422,'Choose a paid plan.')
    if PLANS[data.plan].get('contact_sales'): raise HTTPException(422,'Contact TRB Links for an Enterprise quote. Enterprise access is assigned by an administrator after agreement.')
    cfg=await settings()
    if not cfg['billing_enabled'] or not cfg.get('stripe_webhook_secret_encrypted'):
        raise HTTPException(503,'Paid plans are not open for checkout yet.')
    if user.get('subscription_id') and user.get('subscription_status') not in {'canceled','incomplete_expired','none',None}:
        raise HTTPException(409,'Manage your current subscription from Billing.')
    existing=user.get('pending_checkout') or {}
    current_price=await S.db.ffm_billing_catalog.find_one({'id':data.plan,'active':True},{'_id':0})
    if existing.get('expires_at','')>now().isoformat() and existing.get('plan')==data.plan and current_price and existing.get('price_id')==current_price['price_id']: return {'url':existing['url']}
    if existing.get('session_id') and existing.get('expires_at','')>now().isoformat():
        try:await asyncio.to_thread(stripe_client().v1.checkout.sessions.expire,existing['session_id'])
        except stripe.InvalidRequestError:raise HTTPException(409,'Your previous checkout is already completing. Refresh Billing before choosing another plan.')
    price=await S.db.ffm_billing_catalog.find_one({'id':data.plan,'active':True},{'_id':0})
    if not price or price.get('amount')!=PLANS[data.plan]['amount']: raise HTTPException(503,'This plan is not configured for checkout.')
    client=stripe_client()
    customer_id=user.get('stripe_customer_id')
    if not customer_id:
        customer=await asyncio.to_thread(client.v1.customers.create,{'email':user['email'],'name':user['name'],'metadata':{'application':'trb_links','ffm_user_id':user['id']}},{'idempotency_key':'ffm-customer-'+user['id']})
        customer_id=customer.id
        await S.db.ffm_users.update_one({'id':user['id']},{'$set':{'stripe_customer_id':customer_id}})
    metadata={'application':'trb_links','ffm_user_id':user['id'],'plan':data.plan}
    subscription={'metadata':metadata}
    trial=PLANS[data.plan]['trial_days'] if not user.get('trial_used') else 0
    if trial: subscription['trial_period_days']=trial
    params={'mode':'subscription','customer':customer_id,'client_reference_id':user['id'],'line_items':[{'price':price['price_id'],'quantity':1}],'subscription_data':subscription,'metadata':metadata,'success_url':ORIGIN+'/billing?checkout=complete','cancel_url':ORIGIN+'/pricing?checkout=cancelled','expires_at':int((now()+timedelta(minutes=35)).timestamp()),'integration_identifier':'trb_links_fmhqsite'}
    session=await asyncio.to_thread(client.v1.checkout.sessions.create,params,{'idempotency_key':f"ffm-checkout-{user['id']}-{data.plan}-{price['price_id']}-{int(now().timestamp())//1800}"})
    await S.db.ffm_users.update_one({'id':user['id']},{'$set':{'pending_checkout':{'url':session.url,'session_id':session.id,'plan':data.plan,'price_id':price['price_id'],'expires_at':(now()+timedelta(minutes=30)).isoformat()}}})
    return {'url':session.url}


@router.post('/billing/portal')
async def billing_portal(request:Request):
    user=await current_user(request)
    if not user.get('stripe_customer_id'): raise HTTPException(400,'No billing account yet. Choose a plan first.')
    cfg=await settings()
    params={'customer':user['stripe_customer_id'],'return_url':ORIGIN+'/billing'}
    if cfg.get('stripe_portal_configuration'):params['configuration']=cfg['stripe_portal_configuration']
    portal=await asyncio.to_thread(stripe_client().v1.billing_portal.sessions.create,params)
    return {'url':portal.url}


async def apply_subscription(subscription):
    meta=dict(subscription.get('metadata') or {})
    if meta.get('application')!='trb_links': return
    user=await S.db.ffm_users.find_one({'id':meta.get('ffm_user_id')},{'_id':0})
    if not user or user.get('stripe_customer_id')!=subscription.get('customer'): return
    # A retrieved Stripe price, never the redirect URL, determines entitlement.
    prices=[item.get('price',{}).get('id') for item in subscription.get('items',{}).get('data',[])]
    plan=await S.db.ffm_billing_catalog.find_one({'$or':[{'price_id':{'$in':prices}},{'legacy_price_ids':{'$in':prices}}],'active':True},{'_id':0})
    if not plan: return
    items=subscription.get('items',{}).get('data',[])
    period=subscription.get('current_period_end') or max([item.get('current_period_end',0) for item in items] or [0])
    fields={'plan':plan['id'],'subscription_id':subscription['id'],'subscription_status':subscription['status'],'subscription_expires_at':datetime.fromtimestamp(period,timezone.utc).isoformat() if period else None,'billing_updated_at':now().isoformat()}
    if subscription.get('trial_start'): fields['trial_used']=True
    await S.db.ffm_users.update_one({'id':user['id']},{'$set':fields,'$unset':{'pending_checkout':''}})


@router.post('/billing/webhook')
async def billing_webhook(request:Request):
    cfg=await settings()
    if not cfg.get('stripe_webhook_secret_encrypted'): raise HTTPException(503,'Billing webhook is not configured.')
    try:
        secret=campaigns.decode_token(cfg['stripe_webhook_secret_encrypted'])
        event=stripe.Webhook.construct_event(await request.body(),request.headers.get('stripe-signature',''),secret)
    except Exception: raise HTTPException(400,'Invalid webhook signature.')
    if await S.db.ffm_billing_events.find_one({'id':event['id']}): return {'received':True}
    obj=event['data']['object'];kind=event['type']
    sub_id=obj.get('id') if kind.startswith('customer.subscription.') else obj.get('subscription')
    if not sub_id and kind.startswith('invoice.'):
        sub_id=(obj.get('parent',{}).get('subscription_details') or {}).get('subscription')
    if sub_id:
        subscription=await asyncio.to_thread(stripe_client().v1.subscriptions.retrieve,sub_id)
        await apply_subscription(subscription.to_dict_recursive())
    await S.db.ffm_billing_events.update_one({'id':event['id']},{'$set':{'processed_at':now().isoformat()}},upsert=True)
    return {'received':True}


async def send_fan_confirmation(profile,email):
    token=secrets.token_urlsafe(40)
    await S.db.ffm_tokens.insert_one({'token_hash':digest(token),'purpose':'fan_bio','profile_id':profile['id'],'email':email,'expires_at':now()+timedelta(days=1),'created_at':now().isoformat()})
    url=ORIGIN+'/confirm-email?token='+token
    await S.send_notification_email(email,'Confirm updates from '+profile['artist_name'],f'<h2>Stay in the loop</h2><p>You requested email updates from {html.escape(profile["artist_name"])}.</p><p><a href="{html.escape(url,quote=True)}">Confirm email signup</a></p><p>If this wasn’t you, ignore this email.</p>')


@router.post('/public/confirm-email')
async def confirm_fan(data:dict,request:Request):
    await throttle(request,'fan-confirm',15,300)
    token=await S.db.ffm_tokens.find_one_and_delete({'token_hash':digest(data.get('token','')),'purpose':'fan_bio','expires_at':{'$gt':now()}})
    if not token: raise HTTPException(400,'This confirmation link is invalid or expired.')
    await S.db.ffm_bio_link_signups.update_one({'bio_link_id':token['profile_id'],'email':token['email']},{'$setOnInsert':{'id':str(uuid.uuid4()),'bio_link_id':token['profile_id'],'email':token['email'],'created_at':now().isoformat()},'$set':{'confirmed_at':now().isoformat()}},upsert=True)
    return {'message':'Your signup is confirmed.'}


@router.get('/catalog')
async def campaign_catalog(request:Request):
    user=await workspace_user(request)
    rows=await S.db.ffm_presave_campaigns.find({'owner_key':user['id']},{'_id':0}).sort('created_at',-1).to_list(1000)
    return [{**row,'primary_artists':[row['artist_name']],'promo_slug':row['slug'],'smart_link_url':ORIGIN+'/p/'+row['slug'],'pre_save_url':ORIGIN+'/p/'+row['slug']} for row in rows]


@router.get('/audience')
async def audience(request:Request):
    user=await workspace_user(request, 'audience');limit=PLANS[plan_id(user)]['email_access']
    links=await S.db.ffm_presave_campaigns.find({'owner_key':user['id']},{'id':1,'title':1}).to_list(10000)
    profile=await S.db.ffm_bio_links.find_one({'owner_key':user['id']},{'id':1,'artist_name':1})
    sources=[('campaign',row['id'],row['title']) for row in links]
    if profile: sources.append(('bio',profile['id'],profile['artist_name']))
    output=[];total=0
    for kind,link_id,title in sources:
        collection=S.db.ffm_presave_campaign_signups if kind=='campaign' else S.db.ffm_bio_link_signups
        query={'campaign_id' if kind=='campaign' else 'bio_link_id':link_id}
        total+=await collection.count_documents(query)
        if limit==0: continue
        rows=await collection.find(query,{'_id':0,'email':1,'created_at':1,'notification_platforms':1}).sort('created_at',-1).to_list(100000 if limit<0 else limit)
        output.extend({**row,'link_title':title,'link_id':link_id,'source':kind} for row in rows)
    return {'items':output,'total_collected':total,'accessible':len(output),'per_link_limit':limit}


@router.get('/audience/export')
async def export_audience(request:Request):
    import csv,io
    data=await audience(request)
    if data['per_link_limit']==0: raise HTTPException(403,'Upgrade to access and export your audience.')
    output=io.StringIO();writer=csv.writer(output);writer.writerow(['Email','Link','Created at'])
    for row in data['items']:
        # Avoid spreadsheet formula execution in exported user-provided fields.
        writer.writerow([("'"+str(value)) if str(value).startswith(('=','+','-','@')) else value for value in [row['email'],row['link_title'],row.get('created_at','')]])
    return StreamingResponse(iter([output.getvalue()]),media_type='text/csv',headers={'Content-Disposition':'attachment; filename="trb-links-audience.csv"'})


async def require_admin(request):
    user=await S.get_current_user(request)
    S.require_admin_panel_access(user,'presaves')
    return user


class AdminSettings(BaseModel):
    signups_enabled:bool
    metadata_enabled:bool
    daily_lookup_limit:int=Field(ge=0,le=10000)
    announcement:str=Field(default='',max_length=250)


@admin_router.get('')
async def admin_overview(request:Request):
    await require_admin(request)
    accounts=await S.db.ffm_users.find({},{'_id':0,'password_hash':0,'pending_checkout':0}).sort('created_at',-1).to_list(500)
    pages=await S.db.ffm_presave_campaigns.find({},{'_id':0}).sort('created_at',-1).to_list(500)
    cfg=await settings()
    return {'settings':{key:cfg[key] for key in DEFAULT_SETTINGS},'accounts':[admin_user(user) for user in accounts],'campaigns':pages,'counts':{'accounts':await S.db.ffm_users.count_documents({}),'campaigns':await S.db.ffm_presave_campaigns.count_documents({}),'bio_links':await S.db.ffm_bio_links.count_documents({}),'signups':await S.db.ffm_presave_campaign_signups.count_documents({})+await S.db.ffm_bio_link_signups.count_documents({})},'plans':PLANS}


@admin_router.put('/settings')
async def admin_settings(data:AdminSettings,request:Request):
    user=await require_admin(request)
    await S.db.ffm_settings.update_one({'id':'site'},{'$set':{**data.model_dump(),'updated_by':str(user['_id']),'updated_at':now().isoformat()}},upsert=True)
    return {'ok':True}


def admin_user(user):
    return public_user(user)|{key:user.get(key) for key in ('status','admin_plan_override','admin_note','created_at','moderated_at')}|{'revision':user.get('ffm_admin_revision',0),'billing_plan':user.get('plan','free'),'enterprise_team_limit':user.get('enterprise_team_limit') or 25,'enterprise_api_enabled':bool(user.get('enterprise_api_enabled'))}


class AccountUpdate(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str|None=Field(default=None,min_length=2,max_length=100)
    email:EmailStr|None=None
    email_verified:bool|None=None
    status:str|None=Field(default=None,pattern='^(active|suspended)$')
    plan_override:str|None=Field(default=None,pattern='^(subscription|free|basic|artist|pro|marketer|pro_marketer|enterprise)$')
    plan_override_expires_at:datetime|None=None
    admin_note:str|None=Field(default=None,max_length=1000)
    enterprise_team_limit:int|None=Field(default=None,ge=1,le=250)
    enterprise_api_enabled:bool|None=None
    revision:int|None=Field(default=None,ge=0)

    @field_validator('name')
    @classmethod
    def clean_name(cls,value):
        if value is not None and len(value.strip())<2: raise ValueError('Enter a name with at least two characters.')
        return value.strip() if value is not None else value


@admin_router.patch('/accounts/{account_id}')
async def admin_account_status(account_id:str,data:AccountUpdate,request:Request):
    actor=await require_admin(request)
    existing=await S.db.ffm_users.find_one({'id':account_id},{'_id':0})
    if not existing: raise HTTPException(404,'Account not found.')
    revision=existing.get('ffm_admin_revision',0)
    if data.revision is not None and data.revision!=revision: raise HTTPException(409,'This account changed. Refresh and reopen it before saving.')
    supplied=data.model_dump(exclude_unset=True)
    if any(supplied.get(key) is None for key in ('name','email','email_verified','status','enterprise_api_enabled','enterprise_team_limit') if key in supplied):
        raise HTTPException(422,'Account details cannot be empty.')
    changes={key:supplied[key] for key in ('name','email_verified','status','admin_note','enterprise_team_limit','enterprise_api_enabled') if key in supplied}
    if 'email' in supplied: changes['email']=str(data.email).lower()
    email_changed='email' in changes and changes['email']!=existing['email']
    if email_changed and 'email_verified' not in supplied: changes['email_verified']=False
    if data.plan_override_expires_at is not None and 'plan_override' not in supplied:
        raise HTTPException(422,'Choose the plan for this access expiry.')
    if 'plan_override' in supplied:
        if data.plan_override is None: raise HTTPException(422,'Choose a plan or subscription access.')
        expiry=data.plan_override_expires_at
        if expiry and (expiry.tzinfo is None or expiry<=now()): raise HTTPException(422,'Access expiry must be a future date with a timezone.')
        changes['admin_plan_override']=None if data.plan_override=='subscription' else {'plan':data.plan_override,'expires_at':expiry.astimezone(timezone.utc).isoformat() if expiry else None}
    if not changes: raise HTTPException(422,'Choose an account detail to update.')
    changes={key:value for key,value in changes.items() if existing.get(key)!=value}
    if not changes: return {'ok':True,'account':admin_user(existing)}
    stamp=now().isoformat()
    event={'id':str(uuid.uuid4()),'actor_id':str(actor['_id']),'created_at':stamp,'before':{key:existing.get(key) for key in changes},'after':dict(changes)}
    changes.update({'moderated_by':str(actor['_id']),'moderated_at':stamp,'ffm_admin_revision':revision+1})
    query={'id':account_id,'$or':[{'ffm_admin_revision':revision},{'ffm_admin_revision':{'$exists':False}}]} if revision==0 else {'id':account_id,'ffm_admin_revision':revision}
    try:
        result=await S.db.ffm_users.update_one(query,{'$set':changes,'$push':{'admin_edit_history':{'$each':[event],'$slice':-100}}})
    except DuplicateKeyError: raise HTTPException(409,'That email address is already used by another TRB Links account.')
    if not result.matched_count: raise HTTPException(409,'This account changed. Refresh and reopen it before saving.')
    if email_changed or changes.get('status')=='suspended' or 'email_verified' in changes:
        await S.db.ffm_sessions.delete_many({'user_id':account_id})
        await S.db.ffm_tokens.delete_many({'user_id':account_id})
    return {'ok':True,'account':admin_user({**existing,**changes})}


@admin_router.post('/campaigns/{campaign_id}/unpublish')
async def admin_unpublish(campaign_id:str,request:Request):
    await require_admin(request)
    result=await S.db.ffm_presave_campaigns.update_one({'id':campaign_id},{'$set':{'active':False,'updated_at':now().isoformat()}})
    if not result.matched_count: raise HTTPException(404,'Campaign not found.')
    return {'ok':True}


async def startup():
    for collection,keys in [(S.db.ffm_users,'email'),(S.db.ffm_users,'id'),(S.db.ffm_bio_links,'owner_key'),(S.db.ffm_bio_links,'slug'),(S.db.ffm_billing_events,'id'),(S.db.ffm_settings,'id'),(S.db.ffm_billing_catalog,'id')]:
        await collection.create_index(keys,unique=True)
    await S.db.ffm_sessions.create_index('token_hash',unique=True)
    await S.db.ffm_sessions.create_index('expires_at',expireAfterSeconds=0)
    await S.db.ffm_tokens.create_index('token_hash',unique=True)
    await S.db.ffm_tokens.create_index('expires_at',expireAfterSeconds=0)
    await S.db.ffm_rate_limits.create_index('expires_at',expireAfterSeconds=0)
    await S.db.ffm_campaign_events.create_index([('owner_key',1),('created_at',-1)])
    await S.db.ffm_bio_link_events.create_index([('bio_link_id',1),('created_at',-1)])
    await S.db.ffm_bio_link_signups.create_index([('bio_link_id',1),('email',1)],unique=True)
    await S.db.ffm_artist_folders.create_index('id',unique=True)
    await S.db.ffm_artist_folders.create_index('owner_id')
    await S.db.ffm_team_members.create_index([('owner_id',1),('user_id',1)],unique=True)
    await S.db.ffm_team_invites.create_index('token_hash',unique=True)
    await S.db.ffm_team_invites.create_index([('owner_id',1),('status',1)])
    await S.db.ffm_workspace_locks.create_index('until',expireAfterSeconds=0)
    await S.db.ffm_api_keys.create_index('token_hash',unique=True)
    await S.db.ffm_api_keys.create_index([('owner_id',1),('created_at',-1)])
    await S.db.ffm_api_usage.create_index('expires_at',expireAfterSeconds=0)
    await S.db.ffm_api_idempotency.create_index('expires_at',expireAfterSeconds=0)
    for name,keys in [('ffm_email_suppressions','email'),('ffm_domains','hostname'),('ffm_brand_kits','id'),('ffm_reports','token_hash'),('ffm_artist_subscribers',[('owner_key',1),('artist_key',1),('email',1)]),('ffm_distribution_connections',[('account_id',1),('workspace_id',1)])]:
        await S.db[name].create_index(keys,unique=True)
    for name in ('ffm_connection_requests','ffm_artist_subscription_tokens'):
        await S.db[name].create_index('token_hash',unique=True)
        await S.db[name].create_index('expires_at',expireAfterSeconds=0)
    await campaigns.start()


def ffm_platforms(user):
    order=['spotify','apple_music','youtube_music','youtube','deezer','tidal','gaana','awa','kkbox','soundcloud']
    return order[:PLANS[plan_id(user)]['services']]


async def discovery_enabled(owner_id):
    from .ffm_business import resolve_owner
    user=await resolve_owner(owner_id)
    return bool(user and user.get('status')=='active' and user.get('email_verified') and plan_id(user)!='free' and (await settings())['metadata_enabled'])

CampaignAdapter.ffm_platforms=staticmethod(ffm_platforms)
CampaignAdapter.ffm_store_discovery_enabled=staticmethod(discovery_enabled)

class CampaignEvent(BaseModel):
    platform:str=Field(default='',max_length=30)
    referrer:str=Field(default='',max_length=253)
    channel:str=Field(default='',max_length=80)

@router.post('/public/campaign-events/{slug}')
async def campaign_event(slug:str,data:CampaignEvent,request:Request):
    campaign=await campaigns.public_campaign(slug)
    await throttle(request,'page-event',120,60)
    if data.platform and data.platform not in campaigns.store_links(campaign.get('platform_links')):
        raise HTTPException(404,'Destination not found.')
    import re
    referrer=data.referrer.lower() if re.fullmatch(r'[a-z0-9][a-z0-9.-]{0,252}',data.referrer.lower()) else 'Direct'
    visitor=digest(f"{request.client.host if request.client else ''}:{request.headers.get('user-agent','')[:120]}:{now().date()}")
    await S.db.ffm_campaign_events.insert_one({'id':str(uuid.uuid4()),'owner_key':campaign['owner_key'],'campaign_id':campaign['id'],'event':'click' if data.platform else 'visit','platform':data.platform,'referrer':referrer,'channel':data.channel if re.fullmatch(r'[A-Za-z0-9 _.-]{1,80}',data.channel) else 'Direct','visitor_key':visitor,'created_at':now().isoformat()})
    return {'ok':True}

@router.get('/analytics')
async def analytics(request:Request,days:int=0,campaign_id:str=''):
    user=await workspace_user(request)
    if days<0 or days>3650:raise HTTPException(422,'Choose an insight range between 0 and 3650 days.')
    allowed=PLANS[plan_id(user)]['history_days']
    window=min(days,allowed) if days and allowed>0 else allowed if allowed>0 else days
    links=await S.db.ffm_presave_campaigns.find({'owner_key':user['id']},{'id':1,'title':1}).to_list(None)
    query={'campaign_id':{'$in':[row['id'] for row in links]}}
    since=(now()-timedelta(days=window)).isoformat() if window>0 else None
    if since:query['created_at']={'$gte':since}
    if campaign_id:
        owned=await S.db.ffm_presave_campaigns.find_one({'id':campaign_id,'owner_key':user['id']},{'id':1})
        if not owned:raise HTTPException(404,'Campaign not found.')
        query['campaign_id']=campaign_id
    pipeline=[{'$match':query},{'$group':{'_id':{'campaign':'$campaign_id','event':'$event','platform':'$platform','referrer':'$referrer','channel':'$channel','day':{'$substrBytes':['$created_at',0,10]}},'count':{'$sum':1}}}]
    rows=await S.db.ffm_campaign_events.aggregate(pipeline,maxTimeMS=15000).to_list(None)
    links=await S.db.ffm_presave_campaigns.find({'owner_key':user['id']},{'id':1,'title':1}).to_list(None)
    names={row['id']:row['title'] for row in links};totals={'visits':0,'clicks':0};by_campaign={};services={};referrers={};channels={};timeline={}
    for row in rows:
        key=row['_id'];count=row['count'];metric='clicks' if key['event']=='click' else 'visits';totals[metric]+=count
        item=by_campaign.setdefault(key['campaign'],{'id':key['campaign'],'title':names.get(key['campaign'],'Campaign'),'visits':0,'clicks':0});item[metric]+=count
        day=timeline.setdefault(key['day'],{'date':key['day'],'visits':0,'clicks':0});day[metric]+=count
        if metric=='clicks':services[key['platform']]=services.get(key['platform'],0)+count
        else:
            ref=key.get('referrer') or 'Direct';referrers[ref]=referrers.get(ref,0)+count
            channel=key.get('channel') or 'Direct';channels[channel]=channels.get(channel,0)+count
    conversion_rows=await S.db.ffm_campaign_events.aggregate([{'$match':query},{'$group':{'_id':{'campaign':'$campaign_id','visitor':'$visitor_key'},'visited':{'$max':{'$cond':[{'$eq':['$event','visit']},1,0]}},'clicked':{'$max':{'$cond':[{'$eq':['$event','click']},1,0]}}}},{'$group':{'_id':'$_id.campaign','visitors':{'$sum':'$visited'},'conversions':{'$sum':{'$cond':[{'$and':[{'$eq':['$visited',1]},{'$eq':['$clicked',1]}]},1,0]}}}}],maxTimeMS=15000).to_list(None)
    unique_visitors=0;conversions=0
    for row in conversion_rows:
        visitors=row['visitors'];converted=row['conversions'];unique_visitors+=visitors;conversions+=converted
        if row['_id'] in by_campaign:by_campaign[row['_id']].update({'unique_visitors':visitors,'conversions':converted,'ctr':round(converted/visitors*100,1) if visitors else 0})
    bio={'visits':0,'clicks':0}
    if not campaign_id:
        profile=await S.db.ffm_bio_links.find_one({'owner_key':user['id']},{'id':1})
        if profile:
            bio_query={'bio_link_id':profile['id']}
            if since:bio_query['created_at']={'$gte':since}
            bio_rows=await S.db.ffm_bio_link_events.aggregate([{'$match':bio_query},{'$group':{'_id':{'event':'$event','day':{'$substrBytes':['$created_at',0,10]}},'count':{'$sum':1}}}],maxTimeMS=15000).to_list(None)
            for row in bio_rows:
                key=row['_id'];metric='clicks' if key['event']=='click' else 'visits';bio[metric]+=row['count']
                day=timeline.setdefault(key['day'],{'date':key['day'],'visits':0,'clicks':0});day[metric]+=row['count']
    return {**totals,'history_days':window,'plan_history_days':allowed,'ctr':round(conversions/unique_visitors*100,1) if unique_visitors else 0,'conversions':conversions,'unique_visitors':unique_visitors,'campaigns':list(by_campaign.values()),'services':services,'referrers':referrers,'channels':channels,'timeline':[timeline[key] for key in sorted(timeline)],'bio':bio,'totals':{key:totals[key]+bio[key] for key in totals}}

@router.get('/public/pages/{kind}/{slug}',include_in_schema=False)
async def public_page_html(kind:str,slug:str):
    """Serve real campaign metadata to social crawlers as well as the React app."""
    from pathlib import Path
    from fastapi.responses import HTMLResponse
    from urllib.parse import quote
    if kind=='campaign':
        row=await campaigns.public_campaign(slug)
        title=row['title']+' by '+row['artist_name']+' | TRB Links'
        description=row.get('description') or 'Choose your music service and connect with '+row['artist_name']+'.'
        page=row.get('page_settings') or {}
        title=page.get('share_title') or title
        description=page.get('share_description') or description
        image=page.get('share_image_url') or row.get('artwork_url');url=ORIGIN+'/p/'+quote(row['slug'])
    elif kind=='bio':
        from .ffm_bio import get_public_bio_link
        row=await get_public_bio_link(slug)
        title=row['artist_name']+' | Music & Links'
        description=row.get('bio') or 'Music, links and updates from '+row['artist_name']+'.'
        image=row.get('image_url');url=ORIGIN+'/@'+quote(row['slug'])
    else:raise HTTPException(404,'Page not found.')
    path=Path(os.environ.get('FFM_PUBLIC_INDEX','/home/ubuntu/trb-ffm/frontend/build/index.html'))
    if not path.is_file():raise HTTPException(503,'This page is temporarily unavailable.')
    source=path.read_text()
    import re
    source=re.sub(r'<title>.*?</title>','<title>'+html.escape(title)+'</title>',source,flags=re.S)
    source=re.sub(r'<meta name="description"[^>]*>','',source)
    tags={'description':description,'og:title':title,'og:description':description,'og:url':url,'og:type':'music.album' if kind=='campaign' else 'profile','twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description}
    if image:
        image=ORIGIN+image if image.startswith('/') else image
        tags.update({'og:image':image,'twitter:image':image})
    extra=''.join('<meta '+('property' if key.startswith('og:') else 'name')+'="'+key+'" content="'+html.escape(str(value),quote=True)+'">' for key,value in tags.items())
    extra+='<link rel="canonical" href="'+html.escape(url,quote=True)+'">'
    return HTMLResponse(source.replace('</head>',extra+'</head>'),headers={'Cache-Control':'no-cache'})


async def workspace_user(request,permission="content"):
    from .ffm_business import context
    return await context(request,permission)

from .ffm_business import router as business_router
router.include_router(business_router)

from .ffm_api import router as company_api_router
router.include_router(company_api_router)

from .ffm_tools import router as release_tools_router
from .ffm_domains import router as domains_router
from .ffm_connections import router as connections_router, main_router as distribution_connection_router
from .ffm_subscriptions import router as subscriptions_router
router.include_router(release_tools_router)
router.include_router(domains_router)
router.include_router(connections_router)
router.include_router(subscriptions_router)
