"""Double-opt-in artist subscriptions, separate from one-release fan permissions."""
import html,secrets,uuid,hashlib
from datetime import timedelta
from fastapi import APIRouter,HTTPException,Request
from pydantic import BaseModel,ConfigDict,EmailStr,Field
from . import ffm_site as F,ffm_business as B,ffm_presaves as C
router=APIRouter()

def artist_key(name):return hashlib.sha256(name.strip().casefold().encode()).hexdigest()

class Settings(BaseModel):
    model_config=ConfigDict(extra='forbid')
    enabled:bool=False
    mailing_address:str=Field(default='',max_length=400)
class Subscribe(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email:EmailStr
    consent:bool=False
class Token(BaseModel):token:str=Field(min_length=20,max_length=200)
class Preferences(Token):
    email_updates:bool
    spotify_saves:bool=False

async def settings_for(owner_key):
    owner=await B.resolve_owner(owner_key)
    settings=await F.S.db.ffm_subscription_settings.find_one({'owner_key':owner_key},{'_id':0}) or {}
    return owner,settings

@router.get('/subscriptions/settings')
async def get_settings(request:Request):
    user=await B.context(request)
    owner,settings=await settings_for(user['id'])
    return {'delivery_tracking_ready':bool((await F.settings()).get('subscription_mail_webhook_secret_encrypted')),'enabled':bool(settings.get('enabled')),'mailing_address':settings.get('mailing_address',''),'eligible':F.plan_id(user)!='free','confirmed_subscribers':await F.S.db.ffm_artist_subscribers.count_documents({'owner_key':user['id'],'confirmed_at':{'$exists':True},'active':True})}

@router.put('/subscriptions/settings')
async def save_settings(data:Settings,request:Request):
    user=await B.context(request);F.require_publish(user)
    if user.get('_workspace_role','owner')!='owner':raise HTTPException(403,'Only the owner can manage release subscriptions.')
    if F.plan_id(user)=='free':raise HTTPException(403,'A paid plan is required.')
    if data.enabled and not (await F.settings()).get('subscription_mail_webhook_secret_encrypted'):raise HTTPException(503,'Release subscriptions are awaiting delivery-tracking setup.')
    if data.enabled and not data.mailing_address.strip():raise HTTPException(422,'Add your business mailing address for the release-update footer.')
    await F.S.db.ffm_subscription_settings.update_one({'owner_key':user['id']},{'$set':{**data.model_dump(),'mailing_address':data.mailing_address.strip(),'updated_at':F.now().isoformat()}},upsert=True)
    return {'ok':True}

async def public_workspace(slug):
    campaign=await C.public_campaign(slug)
    owner,settings=await settings_for(campaign['owner_key'])
    if not settings.get('enabled') or F.plan_id(owner)=='free':raise HTTPException(404,'Ongoing release updates are unavailable for this artist.')
    return campaign,owner,settings

@router.get('/public/artist-subscriptions/campaign/{slug}')
async def public_settings(slug:str):
    campaign,owner,settings=await public_workspace(slug)
    return {'artist_name':campaign['artist_name'],'available':True,'spotify_available':C.S.spotify_is_configured()}

@router.post('/public/artist-subscriptions/campaign/{slug}')
async def subscribe(slug:str,data:Subscribe,request:Request):
    campaign,owner,settings=await public_workspace(slug)
    if not data.consent:raise HTTPException(422,'Choose to receive future releases from this artist.')
    email=str(data.email).lower();await F.throttle(request,'artist-subscribe',10,3600)
    bucket=int(F.now().timestamp())//3600
    allowance=await F.S.db.ffm_rate_limits.find_one_and_update({'_id':F.digest('artist-confirm:'+email+':'+str(bucket))},{'$inc':{'count':1},'$setOnInsert':{'expires_at':F.now()+timedelta(hours=2)}},upsert=True,return_document=F.ReturnDocument.AFTER)
    if allowance['count']>3:raise HTTPException(429,'Too many confirmation requests. Try again later.')
    if await F.S.db.ffm_email_suppressions.find_one({'email':email}):return {'message':'Check your inbox to confirm updates if this address can receive them.'}
    key=campaign['owner_key'];token=secrets.token_urlsafe(40)
    await F.S.db.ffm_artist_subscription_tokens.insert_one({'token_hash':F.digest(token),'owner_key':key,'email':email,'artist_name':campaign['artist_name'],'artist_key':artist_key(campaign['artist_name']),'purpose':'confirm','expires_at':F.now()+timedelta(hours=24)})
    url=F.ORIGIN+'/release-updates?token='+token
    title=html.escape(campaign['artist_name']);body=f'<h2>Confirm release updates from {title}</h2><p>You asked to hear about future releases from this artist. This does not authorize automatic Spotify saves.</p><p><a href="{html.escape(url,quote=True)}">Confirm and choose preferences</a></p><p>The link expires in 24 hours. Ignore this email if you did not request it.</p>'
    sent=await F.S.send_notification_email(email,'Confirm release updates from '+campaign['artist_name'],body,text='Confirm future release updates: '+url)
    if not sent:raise HTTPException(503,'The confirmation could not be sent. Please try again later.')
    return {'message':'Check your inbox to confirm and choose your release-update preferences.'}

async def token_record(token):
    row=await F.S.db.ffm_artist_subscription_tokens.find_one({'token_hash':F.digest(token),'expires_at':{'$gt':F.now()}},{'_id':0})
    if not row:raise HTTPException(404,'This link expired. Request a new link from the artist’s page.')
    return row

@router.post('/public/artist-subscriptions/confirm-email')
async def confirm(data:Token):
    row=await token_record(data.token)
    if row['purpose']!='confirm':raise HTTPException(404,'Confirmation link unavailable.')
    owner,settings=await settings_for(row['owner_key'])
    if not owner or not settings.get('enabled') or F.plan_id(owner)=='free':raise HTTPException(404,'Release updates are unavailable.')
    token=secrets.token_urlsafe(40);now=F.now().isoformat()
    subscriber=await F.S.db.ffm_artist_subscribers.find_one({'owner_key':row['owner_key'],'artist_key':row['artist_key'],'email':row['email']},{'_id':0})
    key=subscriber['id'] if subscriber else uuid.uuid4().hex
    await F.S.db.ffm_artist_subscribers.update_one({'owner_key':row['owner_key'],'artist_key':row['artist_key'],'email':row['email']},{'$setOnInsert':{'id':key,'created_at':now},'$set':{'artist_name':row['artist_name'],'active':True,'email_updates':True,'confirmed_at':now,'consent_version':'artist-updates-v1','manage_hash':F.digest(token)}},upsert=True)
    await F.S.db.ffm_artist_subscription_tokens.delete_one({'token_hash':row['token_hash']})
    return {'token':token,'artist_name':row['artist_name'],'email_updates':True,'spotify_saves':bool(subscriber and subscriber.get('spotify_saves'))}

async def managed(token):
    row=await F.S.db.ffm_artist_subscribers.find_one({'manage_hash':F.digest(token),'confirmed_at':{'$exists':True}},{'_id':0})
    if not row:
        grant=await F.S.db.ffm_artist_subscription_tokens.find_one({'token_hash':F.digest(token),'purpose':'manage','expires_at':{'$gt':F.now()}},{'_id':0})
        row=await F.S.db.ffm_artist_subscribers.find_one({'id':grant['subscription_id']},{'_id':0}) if grant else None
    if not row:raise HTTPException(404,'Preferences link unavailable.')
    return row

@router.get('/public/artist-subscriptions/preferences/{token}')
async def preferences(token:str):
    row=await managed(token)
    return {'artist_name':row['artist_name'],'email_updates':bool(row.get('active') and row.get('email_updates')),'spotify_saves':bool(row.get('active') and row.get('spotify_saves'))}

@router.put('/public/artist-subscriptions/preferences')
async def save_preferences(data:Preferences):
    row=await managed(data.token)
    # Enabling library writes requires a fresh Spotify OAuth consent, never a checkbox alone.
    if data.spotify_saves and not row.get('spotify_saves'):raise HTTPException(422,'Connect Spotify to authorize ongoing saves.')
    changes={'email_updates':data.email_updates,'spotify_saves':data.spotify_saves,'active':data.email_updates or data.spotify_saves,'updated_at':F.now().isoformat()}
    update={'$set':changes}
    if not data.spotify_saves:update['$unset']={'refresh_token_encrypted':''}
    await F.S.db.ffm_artist_subscribers.update_one({'id':row['id']},update)
    return {'ok':True}

@router.post('/public/artist-subscriptions/spotify')
async def spotify_start(data:Token):
    row=await managed(data.token);owner,settings=await settings_for(row['owner_key'])
    if not row.get('active'):raise HTTPException(422,'Save your release-update preferences before reconnecting Spotify.')
    if not owner or not settings.get('enabled') or not C.S.spotify_is_configured():raise HTTPException(403,'Ongoing Spotify saves are unavailable.')
    state='ffm_artist_'+secrets.token_urlsafe(32)
    await C.S.db.spotify_pre_save_sessions.insert_one({'state':state,'subscription_id':row['id'],'expires_at':F.now()+timedelta(minutes=15)})
    from urllib.parse import urlencode
    return {'auth_url':'https://accounts.spotify.com/authorize?'+urlencode({'response_type':'code','client_id':C.S.SPOTIFY_CLIENT_ID,'redirect_uri':C.S.SPOTIFY_REDIRECT_URI,'scope':'user-library-modify','state':state,'show_dialog':'true'})}

async def spotify_callback(state,code,error):
    from fastapi.responses import RedirectResponse
    session=await C.S.db.spotify_pre_save_sessions.find_one_and_delete({'state':state,'subscription_id':{'$exists':True}})
    if not session or session['expires_at'].replace(tzinfo=F.now().tzinfo)<=F.now():return RedirectResponse(F.ORIGIN+'/release-updates?error=expired')
    row=await F.S.db.ffm_artist_subscribers.find_one({'id':session['subscription_id'],'active':True},{'_id':0})
    if not row or error or not code:return RedirectResponse(F.ORIGIN+'/release-updates?error=cancelled')
    try:
        tokens=await C.S.spotify_exchange_code_for_tokens(code)
        if 'user-library-modify' not in tokens.get('scope','').split() or not tokens.get('refresh_token'):raise ValueError()
        await F.S.db.ffm_artist_subscribers.update_one({'id':row['id'],'active':True},{'$set':{'spotify_saves':True,'refresh_token_encrypted':C.encode_token(tokens['refresh_token']),'spotify_consented_at':F.now().isoformat(),'spotify_consent_version':'artist-future-saves-v1'}})
        return RedirectResponse(F.ORIGIN+'/release-updates?spotify=connected')
    except Exception:return RedirectResponse(F.ORIGIN+'/release-updates?error=spotify')

async def subscription_can_save(key,owner_key=None):
    row=await F.S.db.ffm_artist_subscribers.find_one({'id':key,'active':True,'spotify_saves':True,'confirmed_at':{'$exists':True}},{'_id':0})
    owner,settings=await settings_for(row['owner_key']) if row else (None,{})
    return bool(row and (owner_key is None or row['owner_key']==owner_key) and owner and owner.get('status')=='active' and owner.get('email_verified') and F.plan_id(owner)!='free' and settings.get('enabled'))

async def send_updates():
    """Bounded queue. An uncertain send is held for review instead of duplicated."""
    now=F.now();settings_rows=await F.S.db.ffm_subscription_settings.find({'enabled':True},{'_id':0}).to_list(1000)
    budget=50
    for settings in settings_rows:
        owner=await B.resolve_owner(settings['owner_key'])
        if not owner or owner.get('status')!='active' or not owner.get('email_verified') or F.plan_id(owner)=='free':continue
        releases=await F.S.db.ffm_presave_campaigns.find({'owner_key':settings['owner_key'],'active':True,'archived':{'$ne':True},**C.released_query()},{'_id':0}).sort('release_at',-1).to_list(100)
        for campaign in releases:
            if not C.store_links(campaign.get('platform_links')):continue
            fans=await F.S.db.ffm_artist_subscribers.find({'owner_key':settings['owner_key'],'artist_key':artist_key(campaign['artist_name']),'active':True,'confirmed_at':{'$exists':True}},{'_id':0}).to_list(10000)
            for fan in fans:
                # Only notify releases published/created after explicit subscription.
                release_at=campaign.get('release_at') or campaign['release_date']+'T00:00:00+00:00'
                if release_at<=fan['confirmed_at']:continue
                if fan.get('spotify_saves') and await subscription_can_save(fan['id']):
                    query={'campaign_id':campaign['id'],'email':fan['email']}
                    existing=await F.S.db.ffm_presave_campaign_signups.find_one(query,{'_id':0})
                    fields={'refresh_token_encrypted':fan['refresh_token_encrypted'],'source_subscription_id':fan['id'],'spotify_connected_at':fan['spotify_consented_at']}
                    if existing:
                        if not existing.get('refresh_token_encrypted'):await F.S.db.ffm_presave_campaign_signups.update_one({**query,'refresh_token_encrypted':{'$exists':False}},{'$set':fields})
                    else:
                        try:await F.S.db.ffm_presave_campaign_signups.insert_one({**query,**fields,'id':uuid.uuid4().hex,'created_at':now.isoformat()})
                        except F.DuplicateKeyError:pass
                if not fan.get('email_updates') or not settings.get('mailing_address') or budget<=0:continue
                mail_config=await F.settings()
                if not mail_config.get('subscription_mail_webhook_secret_encrypted'):continue
                if await F.S.db.ffm_email_suppressions.find_one({'email':fan['email']}):continue
                key=F.digest(fan['id']+':'+campaign['id'])
                try:await F.S.db.ffm_subscription_deliveries.insert_one({'_id':key,'subscription_id':fan['id'],'campaign_id':campaign['id'],'owner_key':settings['owner_key'],'status':'sending','created_at':now.isoformat()})
                except F.DuplicateKeyError:continue
                # A fresh, emailed preferences token grants no account access.
                token=secrets.token_urlsafe(40)
                await F.S.db.ffm_artist_subscription_tokens.insert_one({'token_hash':F.digest(token),'purpose':'manage','subscription_id':fan['id'],'expires_at':F.now()+timedelta(days=365)})
                manage=F.ORIGIN+'/release-updates?manage='+token;url=F.ORIGIN+'/p/'+campaign['slug'];title=html.escape(campaign['title']);artist=html.escape(fan['artist_name'])
                body=f'<h2>New from {artist}: {title}</h2><p><a href="{html.escape(url,quote=True)}">Listen to {title}</a></p><p>You confirmed future-release updates from this artist.</p><p><a href="{html.escape(manage,quote=True)}">Manage preferences or unsubscribe</a></p><p>{html.escape(settings["mailing_address"])}</p>'
                try:
                    result=await F.S.send_notification_email(fan['email'],'New from '+fan['artist_name']+': '+campaign['title'],body,headers={'List-Unsubscribe':'<'+F.ORIGIN+'/api/ffm/public/artist-subscriptions/unsubscribe/'+token+'>','List-Unsubscribe-Post':'List-Unsubscribe=One-Click','Message-ID':'<'+key+'@ffm.therecordbase.com>'},text=campaign['title']+': '+url+'\nPreferences and unsubscribe: '+manage+'\n'+settings['mailing_address'])
                    status='provider_accepted' if result else 'unknown'
                except Exception:status='unknown'
                await F.S.db.ffm_subscription_deliveries.update_one({'_id':key},{'$set':{'status':status,'provider_message_id':str((result or {}).get('id','')) if status=='provider_accepted' else '', 'updated_at':F.now().isoformat()}})
                budget-=1

@router.post('/public/artist-subscriptions/unsubscribe/{token}')
async def unsubscribe(token:str):
    row=await managed(token)
    await F.S.db.ffm_artist_subscribers.update_one({'id':row['id']},{'$set':{'active':False,'email_updates':False,'spotify_saves':False,'updated_at':F.now().isoformat()},'$unset':{'refresh_token_encrypted':''}})
    return {'ok':True}

@router.post('/public/subscription-mail-events')
async def mail_events(request:Request):
    import base64,hashlib,hmac,json
    cfg=await F.settings();encrypted=cfg.get('subscription_mail_webhook_secret_encrypted')
    if not encrypted:raise HTTPException(503,'Delivery webhook is not configured.')
    raw=await request.body()
    if len(raw)>1000000:raise HTTPException(413,'Payload too large.')
    try:
        stamp=request.headers['svix-timestamp'];event_id=request.headers['svix-id']
        if abs(F.now().timestamp()-int(stamp))>300:raise ValueError()
        key=base64.b64decode(C.decode_token(encrypted).removeprefix('whsec_'))
        expected=base64.b64encode(hmac.new(key,(event_id+'.'+stamp+'.').encode()+raw,hashlib.sha256).digest()).decode()
        if not any(part.startswith('v1,') and hmac.compare_digest(part[3:],expected) for part in request.headers['svix-signature'].split()):raise ValueError()
        event=json.loads(raw)
    except Exception:raise HTTPException(400,'Invalid webhook signature.')
    kind=event.get('type');data=event.get('data') or {};message_id=data.get('email_id')
    if kind in {'email.bounced','email.complained','email.suppressed'}:
        recipients=data.get('to') or []
        for email in recipients if isinstance(recipients,list) else [recipients]:
            try:email=str(EmailStr._validate(email)).lower()
            except Exception:continue
            await F.S.db.ffm_email_suppressions.update_one({'email':email},{'$set':{'reason':kind,'created_at':F.now().isoformat()}},upsert=True)
    if message_id:await F.S.db.ffm_subscription_deliveries.update_many({'provider_message_id':message_id},{'$set':{'status':kind.removeprefix('email.'),'provider_event_at':F.now().isoformat()}})
    return {'ok':True}
