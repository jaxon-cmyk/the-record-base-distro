import os,sys,asyncio,json,logging,secrets
from datetime import timedelta
from pathlib import Path
for item in open('/proc/'+sys.argv[1]+'/environ','rb').read().split(b'\0'):
 if b'=' in item:
  key,value=item.split(b'=',1);os.environ[key.decode()]=value.decode()
sys.path.insert(0,'/home/ubuntu/the-record-base-distro')
from backend import server as S
from backend import ffm_site as F,ffm_bio as Bio,ffm_api as A
from httpx import AsyncClient,ASGITransport
logging.getLogger('httpx').setLevel(logging.WARNING)
async def main():
 original=S.db;qa=S.db.client.get_database('trb_ffm_company_api_qa_20261016');S.db=qa;Bio.configure(S)
 user={'id':'qa-company-a','name':'QA Company','email':'company@example.com','status':'active','email_verified':True,'admin_plan_override':{'plan':'enterprise'},'enterprise_api_enabled':False}
 other={**user,'id':'qa-company-b','email':'other@example.com'}
 await qa.ffm_users.insert_many([dict(user),dict(other)])
 for collection,key in [(qa.ffm_api_keys,'token_hash'),(qa.ffm_artist_folders,'id'),(qa.ffm_bio_links,'owner_key'),(qa.ffm_presave_campaigns,'slug')]:await collection.create_index(key,unique=True)
 session=secrets.token_urlsafe(40)
 await qa.ffm_sessions.insert_one({'user_id':user['id'],'token_hash':F.digest(session),'expires_at':F.now()+timedelta(hours=1)})
 await qa.ffm_artist_folders.insert_one({'id':'other-folder','owner_id':other['id'],'name':'Private artist'})
 examples=json.loads(Path('/home/ubuntu/the-record-base-distro/frontend/src/ffm/apiExamples.json').read_text())
 async def admin(_):return {'_id':'qa-admin'}
 F.require_admin=admin
 checks=[]
 async with AsyncClient(transport=ASGITransport(app=S.app),base_url=F.ORIGIN) as client:
  async def call(method,path,code=200,body=None,token=None,workspace=None,idem=None,session_auth=False):
   headers={}
   if session_auth:headers.update(cookie='ffm_session='+session,origin=F.ORIGIN)
   if token:headers['authorization']='Bearer '+token
   if workspace:headers['x-ffm-workspace']=workspace
   if idem:headers['idempotency-key']=idem
   response=await client.request(method,'/api/ffm'+path,headers=headers,json=body)
   assert response.status_code==code,(method,path,response.status_code,response.text[:350])
   return response
  try:
   key_input={'name':'QA documentation examples','scopes':A.SCOPES,'expires_in_days':30}
   await call('POST','/developer/keys',403,body=key_input,session_auth=True)
   result=await F.admin_account_status(user['id'],F.AccountUpdate(enterprise_api_enabled=True,enterprise_team_limit=3,revision=0),None)
   assert result['account']['enterprise_team_limit']==3 and result['account']['enterprise_api_enabled']
   made=(await call('POST','/developer/keys',201,body=key_input,session_auth=True)).json();token=made['key']
   listed=(await call('GET','/developer/keys',session_auth=True)).json()
   assert token not in json.dumps(listed) and 'token_hash' not in json.dumps(listed)
   await call('GET','/v1/links',401,session_auth=True)
   folder=(await call('POST','/v1/folders',201,body=examples['folder'],token=token,idem='docs-folder-001')).json()
   replay=(await call('POST','/v1/folders',201,body=examples['folder'],token=token,idem='docs-folder-001')).json()
   assert folder['id']==replay['id'];wid=folder['id']
   await call('POST','/v1/folders',409,body={'name':'Changed'},token=token,idem='docs-folder-001')
   created_response=await call('POST','/v1/links',201,body=examples['link'],token=token,workspace=wid,idem='docs-link-001')
   assert created_response.headers['x-ratelimit-limit']=='60'
   created=created_response.json();lid=created['id']
   replay=(await call('POST','/v1/links',201,body=examples['link'],token=token,workspace=wid,idem='docs-link-001')).json()
   assert replay['id']==lid and await qa.ffm_presave_campaigns.count_documents({})==1
   assert (await call('GET','/v1/links?limit=1&offset=0',token=token,workspace=wid)).json()['total']==1
   assert not (await call('GET','/v1/links',token=token)).json()['items']
   await call('GET','/v1/links/'+lid,404,token=token)
   await call('GET','/v1/links/'+lid,404,token=token,workspace='other-folder')
   await call('GET','/v1/links?limit=101',422,token=token,workspace=wid)
   await call('POST','/v1/links',422,body={**examples['link'],'wrong_field':True},token=token,workspace=wid)
   updated=(await call('PUT','/v1/links/'+lid,body={**examples['link'],'active':True},token=token,workspace=wid)).json()
   assert updated['active']
   public=(await call('GET','/public/pre-save-campaigns/'+examples['link']['slug'])).json()
   assert public['title']==examples['link']['title']
   branded={**examples['link'],'active':True,'page_settings':{'hide_branding':True}}
   await call('PUT','/v1/links/'+lid,body=branded,token=token,workspace=wid)
   assert (await call('GET','/public/pre-save-campaigns/'+examples['link']['slug'])).json()['page_settings']['hide_branding'] is True
   await call('PUT','/v1/bio',body={**examples['bio'],'hide_branding':True,'active':True},token=token,workspace=wid)
   assert (await call('GET','/public/bio-links/'+examples['bio']['slug'])).json()['hide_branding'] is True
   await qa.ffm_users.update_one({'id':user['id']},{'$set':{'admin_plan_override':{'plan':'free'}}})
   assert (await call('GET','/public/pre-save-campaigns/'+examples['link']['slug'])).json()['page_settings']['hide_branding'] is False
   assert (await call('GET','/public/bio-links/'+examples['bio']['slug'])).json()['hide_branding'] is False
   await call('PUT','/bio-links/me',403,body={'hide_branding':True},session_auth=True,workspace=wid)
   await call('PUT','/pre-save-campaigns/'+lid,403,body=branded,session_auth=True,workspace=wid)
   await qa.ffm_users.update_one({'id':user['id']},{'$set':{'admin_plan_override':{'plan':'enterprise'}}})
   print('PASS: campaign and bio branding hides on paid Enterprise, reappears immediately on Free, and Free session write bypasses are rejected.')

   await call('PUT','/v1/bio',body=examples['bio'],token=token,workspace=wid)
   assert (await call('GET','/v1/bio',token=token,workspace=wid)).json()['artist_name']==examples['bio']['artist_name']
   stamp=F.now().isoformat();old=(F.now()-timedelta(days=40)).isoformat()
   events=[]
   for event,visitor,platform in [('visit','a',''),('visit','b',''),('click','a','spotify'),('click','a','spotify'),('click','orphan','apple_music')]:
    events.append({'owner_key':wid,'campaign_id':lid,'event':event,'visitor_key':visitor,'platform':platform,'created_at':stamp,'referrer':'example.com','channel':'launch'})
   events.extend([{'owner_key':wid,'campaign_id':lid,'event':'visit','visitor_key':'old','created_at':old}, {'owner_key':other['id'],'campaign_id':lid,'event':'visit','visitor_key':'foreign','created_at':stamp}])
   await qa.ffm_campaign_events.insert_many(events)
   await qa.ffm_presave_campaigns.insert_one({'id':'signup-only','owner_key':wid,'title':'No traffic yet','slug':'qa-no-traffic'})
   await qa.ffm_presave_campaign_signups.insert_many([
    {'campaign_id':lid,'email':'a@example.com','created_at':stamp,'notification_platforms':['spotify','apple_music'],'refresh_token_encrypted':'PRIVATE','spotify_saved_at':stamp},
    {'campaign_id':lid,'email':'b@example.com','created_at':stamp,'notification_platforms':['youtube']},
    {'campaign_id':lid,'email':'old@example.com','created_at':old},
    {'campaign_id':'signup-only','email':'c@example.com','created_at':stamp},
    {'campaign_id':'foreign','email':'private@example.com','created_at':stamp}])
   profile=await qa.ffm_bio_links.find_one({'owner_key':wid})
   await qa.ffm_bio_link_events.insert_many([{'bio_link_id':profile['id'],'event':'visit','created_at':stamp},{'bio_link_id':profile['id'],'event':'click','created_at':stamp}])
   stats_response=await call('GET','/v1/analytics?days=28',token=token,workspace=wid)
   stats=stats_response.json()
   assert stats['visits']==2 and stats['clicks']==3 and stats['unique_visitors']==2
   assert stats['conversions']==1 and stats['ctr']==50.0
   assert stats['totals']=={'visits':3,'clicks':4} and stats['bio']=={'visits':1,'clicks':1}
   assert stats['presaves']=={'signups':3,'spotify_connected':1,'spotify_saved':1}
   assert stats['services']=={'spotify':2,'apple_music':1}
   assert stats['referrers']=={'example.com':2} and stats['channels']=={'launch':2}
   assert next(v for v in stats['campaigns'] if v['id']=='signup-only')['signups']==1
   assert 'PRIVATE' not in stats_response.text and '@example.com' not in stats_response.text
   scoped=(await call('GET','/v1/analytics?days=28&campaign_id='+lid,token=token,workspace=wid)).json()
   assert scoped['presaves']['signups']==2 and scoped['bio']['visits']==0 and len(scoped['campaigns'])==1
   alltime=(await call('GET','/v1/analytics?days=0',token=token,workspace=wid)).json()
   assert alltime['visits']==3 and alltime['presaves']['signups']==4
   await call('GET','/v1/analytics?campaign_id='+lid,404,token=token)
   assert stats_response.headers['x-request-id']
   # Remove the minimal signup-only fixture before ordinary list schema checks.
   await qa.ffm_presave_campaigns.delete_one({'id':'signup-only'})
   print('PASS: nonzero traffic, repeated/orphan clicks, 50% unique-visitor CTR, bio totals, service/referrer/channel counts, date filters, all-time history, signup-only campaigns, multi-service signup deduplication, Spotify counts and no private fan data.')
   folders=(await call('GET','/v1/folders',token=token)).json()
   assert folders['total']==1 and folders['items'][0]['id']==wid
   schema=(await call('GET','/v1/openapi.json')).json()
   assert schema['paths']['/api/ffm/v1/links']['post']['responses']['201']
   restricted=(await call('POST','/developer/keys',201,body={'name':'Restricted read only','scopes':['links.read','folders.read'],'workspace_ids':[wid]},session_auth=True)).json()
   await call('GET','/v1/links',403,token=restricted['key'])
   await call('GET','/v1/links',token=restricted['key'],workspace=wid)
   await call('POST','/v1/links',403,body=examples['link'],token=restricted['key'],workspace=wid)
   assert len((await call('GET','/v1/folders',token=restricted['key'],workspace=wid)).json()['items'])==1
   await call('POST','/developer/keys/'+restricted['id']+'/revoke',session_auth=True)
   await call('GET','/v1/links',401,token=restricted['key'],workspace=wid)
   await F.admin_account_status(user['id'],F.AccountUpdate(enterprise_api_enabled=False,revision=1),None)
   await call('GET','/v1/links',403,token=token,workspace=wid)
   await F.admin_account_status(user['id'],F.AccountUpdate(enterprise_api_enabled=True,revision=2),None)
   minute=int(F.now().timestamp())//60
   await qa.ffm_api_usage.update_one({'_id':made['id']+':minute:'+str(minute)},{'$set':{'count':60}},upsert=True)
   rate=await call('GET','/v1/links',429,token=token,workspace=wid)
   assert rate.headers['retry-after']=='60'
   await qa.ffm_api_usage.update_one({'_id':made['id']+':minute:'+str(minute)},{'$set':{'count':0}})
   await qa.ffm_api_usage.update_one({'_id':made['id']+':day:'+F.now().date().isoformat()},{'$set':{'count':10000}},upsert=True)
   rate=await call('GET','/v1/links',429,token=token,workspace=wid)
   assert rate.headers['retry-after']=='86400'
   assert await qa.ffm_business_audit.count_documents({'action':'api_key.created'})==2
   print('PASS: documentation payloads through actual HTTP routes and real Mongo; session key creation; hashed secret; Enterprise/admin switch; user limit; idempotent folders/links; publication; bio; analytics; OpenAPI; pagination; foreign-company isolation; scoped keys; revocation; minute/day limits. No live company accounts, mail or provider actions changed.')
  finally:
   await qa.client.drop_database(qa.name);S.db=original
asyncio.run(main())
