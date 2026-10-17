import os,sys,asyncio,json,logging
from datetime import timedelta
from urllib.parse import urlparse,parse_qs
for item in open('/proc/'+sys.argv[1]+'/environ','rb').read().split(b'\0'):
 if b'=' in item:
  key,value=item.split(b'=',1);os.environ[key.decode()]=value.decode()
sys.path.insert(0,'/home/ubuntu/the-record-base-distro')
from backend import server as S
from backend import ffm_site as F,ffm_business as B
from httpx import AsyncClient,ASGITransport
logging.getLogger('httpx').setLevel(logging.WARNING)
logging.getLogger('stripe').setLevel(logging.WARNING)
async def main():
 original=S.db
 # This database is created solely for this disposable, process-local integration test.
 qa=S.db.client.get_database('trb_ffm_business_qa_20261016')
 S.db=qa
 from backend import ffm_bio
 ffm_bio.configure(S)
 await qa.ffm_artist_folders.create_index('id',unique=True)
 await qa.ffm_team_members.create_index([('owner_id',1),('user_id',1)],unique=True)
 await qa.ffm_team_invites.create_index('token_hash',unique=True)
 owner={'id':'qa-owner','_id':'qa-owner','name':'QA Label','email':'qa-label@example.com','status':'active','email_verified':True,'admin_plan_override':{'plan':'marketer'}}
 member={'id':'qa-member','_id':'qa-member','name':'QA Member','email':'qa-member@example.com','status':'active','email_verified':True,'plan':'free'}
 await qa.ffm_users.insert_many([{k:v for k,v in u.items() if k!='_id'} for u in (owner,member)])
 async def actor(request):
  F.check_origin(request)
  return member if request.headers.get('x-qa-actor')=='member' else owner
 F.current_user=actor
 passed=[]
 async with AsyncClient(transport=ASGITransport(app=S.app),base_url=F.ORIGIN,headers={'origin':F.ORIGIN}) as client:
  async def call(method,path,code=200,body=None,workspace=None,who='owner'):
   headers={'x-qa-actor':who}
   if workspace:headers['x-ffm-workspace']=workspace
   response=await client.request(method,'/api/ffm'+path,headers=headers,json=body)
   assert response.status_code==code,(method,path,response.status_code,response.text[:250])
   return response.json() if code!=204 and 'json' in response.headers.get('content-type','') else response.text
  try:
   folder=await call('POST','/business/folders',body={'name':'QA Artist A'});key=folder['id']
   folder_b=await call('POST','/business/folders',body={'name':'QA Artist B'})
   await call('PATCH','/business/folders/'+key,body={'name':'QA Artist One'})
   campaign={'title':'QA release','artist_name':'QA Artist One','release_date':'2026-11-01','slug':'qa-business-release','rights_confirmed':True,'active':False}
   created=await call('POST','/pre-save-campaigns',body=campaign,workspace=key)
   assert not (await call('GET','/pre-save-campaigns'))['items']
   invitation=await call('POST','/business/invitations',body={'email':member['email'],'role':'viewer','scope':'folders','folder_ids':[key]})
   token=parse_qs(urlparse(invitation['url']).query)['token'][0]
   await call('POST','/business/invitations/accept',404,body={'token':token})
   await call('POST','/business/invitations/accept',body={'token':token},who='member')
   await call('POST','/business/invitations/accept',404,body={'token':token},who='member')
   items=(await call('GET','/workspaces',who='member'))['items']
   assert {i['id'] for i in items}=={member['id'],key}
   assert (await call('GET','/pre-save-campaigns',workspace=key,who='member'))['items'][0]['id']==created['id']
   await call('GET','/pre-save-campaigns/'+created['id'],403,workspace=folder_b['id'],who='member')
   await call('PUT','/pre-save-campaigns/'+created['id'],403,body=campaign,workspace=key,who='member')
   await call('GET','/audience',403,workspace=key,who='member')
   await call('GET','/analytics',workspace=key,who='member')
   team=await call('GET','/business');grant=team['members'][0]
   await call('PATCH','/business/members/'+grant['id'],body={'email':member['email'],'role':'editor','scope':'folders','folder_ids':[key],'audience_access':True})
   await call('PUT','/pre-save-campaigns/'+created['id'],body={**campaign,'description':'Edited by collaborator'},workspace=key,who='member')
   await call('PUT','/bio-links/me',body={'artist_name':'QA Artist One','slug':'qa-business-bio','active':False},workspace=key,who='member')
   await call('GET','/bio-links/me/analytics',workspace=key,who='member')
   await call('GET','/audience',workspace=key,who='member')
   await call('GET','/audience/export?workspace='+key,who='member')
   assert not (await call('GET','/business',who='member'))['members']
   await call('POST','/business/members/'+grant['id']+'/revoke')
   await call('GET','/pre-save-campaigns',403,workspace=key,who='member')
   assert (await call('GET','/workspaces',who='member'))['items'][0]['id']==member['id']
   print('PASS: real Mongo + ASGI folder create/rename; root isolation; verified-email invite acceptance/replay; scoped viewer/editor; separate fan-contact access; bio/analytics/CSV; immediate revocation. No mail or provider calls.')
  finally:
   await qa.client.drop_database(qa.name)
   S.db=original
asyncio.run(main())
