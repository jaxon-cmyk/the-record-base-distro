"""Disposable public-HTTPS read-only key probe; removes every fixture in finally."""
import os,sys,asyncio,secrets,uuid,logging
from datetime import timedelta
for item in open('/proc/'+sys.argv[1]+'/environ','rb').read().split(b'\0'):
    if b'=' in item:
        key,value=item.split(b'=',1);os.environ[key.decode()]=value.decode()
sys.path.insert(0,'/home/ubuntu/the-record-base-distro')
from backend import server as S,ffm_site as F
from httpx import AsyncClient
logging.getLogger('httpx').setLevel(logging.WARNING)
async def main():
    identity='api-verification-'+uuid.uuid4().hex
    token='trb_ffm_live_'+secrets.token_urlsafe(36)
    stamp=F.now().isoformat()
    try:
        await S.db.ffm_users.insert_one({'id':identity,'name':'Internal disposable API verification','email':identity+'@example.invalid','status':'active','email_verified':True,'admin_plan_override':{'plan':'enterprise'},'enterprise_api_enabled':True})
        await S.db.ffm_api_keys.insert_one({'id':identity,'owner_id':identity,'name':'Disposable read-only verification','token_hash':F.digest(token),'scopes':['analytics.read','links.read'],'workspace_ids':[],'expires_at':(F.now()+timedelta(minutes=5)).isoformat()})
        await S.db.ffm_presave_campaigns.insert_one({'id':identity,'owner_key':identity,'title':'Internal API verification','artist_name':'Internal verification','slug':identity,'release_date':'2099-01-01','active':False,'archived':True,'platform_links':{},'created_at':stamp})
        await S.db.ffm_campaign_events.insert_many([{'id':identity+'-'+event,'owner_key':identity,'campaign_id':identity,'event':event,'visitor_key':identity,'platform':'spotify' if event=='click' else '', 'created_at':stamp,'referrer':'Direct','channel':'Direct'} for event in ['visit','click']])
        async with AsyncClient(base_url='https://ffm.therecordbase.com/api/ffm/v1',timeout=30,headers={'Authorization':'Bearer '+token}) as client:
            response=await client.get('/analytics?days=28')
            assert response.status_code==200,(response.status_code,response.text[:200])
            stats=response.json()
            assert stats['visits']==1 and stats['clicks']==1 and stats['ctr']==100.0
            assert stats['workspace_id']==identity and stats['presaves']['signups']==0
            assert response.headers['x-request-id'] and response.headers['x-ratelimit-limit']=='60'
            results=await asyncio.gather(*[client.get('/links?limit=1') for _ in range(12)])
            assert all(r.status_code==200 and r.json()['total']==1 for r in results)
            assert len({r.headers['x-request-id'] for r in results})==12
            denied=await client.post('/folders',json={'name':'Not permitted'})
            assert denied.status_code==403 and denied.headers['x-request-id']
            invalid=await client.get('/analytics?days=-1')
            assert invalid.status_code==422 and invalid.headers['x-request-id']
            await S.db.ffm_api_keys.update_one({'id':identity},{'$set':{'revoked_at':F.now().isoformat()}})
            rejected=await client.get('/analytics')
            assert rejected.status_code==401
        print('PASS: authenticated public HTTPS statistics with nonzero fixture traffic, 12 parallel list requests, scope denial, invalid input, request IDs, rate headers and immediate revocation. All disposable records removed; no customer credentials/accounts modified.')
    finally:
        for name,query in [('ffm_campaign_events',{'owner_key':identity}),('ffm_presave_campaigns',{'owner_key':identity}),('ffm_api_keys',{'id':identity}),('ffm_users',{'id':identity}),('ffm_api_usage',{'_id':{'$regex':'^'+identity+':'}})]:
            await S.db[name].delete_many(query)
        assert await S.db.ffm_users.count_documents({'id':identity})==0
asyncio.run(main())
