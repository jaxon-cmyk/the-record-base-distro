"""Short-lived unlisted public-page fixtures for browser consent verification."""
import sys,os,asyncio,json
from pathlib import Path
for item in open('/proc/'+sys.argv[1]+'/environ','rb').read().split(b'\0'):
 if b'=' in item:
  k,v=item.split(b'=',1);os.environ[k.decode()]=v.decode()
sys.path.insert(0,'/home/ubuntu/the-record-base-distro')
from backend import server as S,ffm_site as F
PREFIX='privacy-preview-20261017'
async def main():
 action=sys.argv[2]
 if action=='setup':
  for paid in [True,False]:
   key=PREFIX+('-paid' if paid else '-free');plan='basic' if paid else 'free'
   await S.db.ffm_users.update_one({'id':key},{'$set':{'name':'Artist Preview','email':key+'@example.invalid','status':'active','email_verified':True,'admin_plan_override':{'plan':plan}}},upsert=True)
   await S.db.ffm_presave_campaigns.update_one({'id':key},{'$set':{'owner_key':key,'slug':key,'title':'The Next Chapter','artist_name':'Artist Preview','release_date':'2099-01-01','active':True,'archived':False,'platform_links':{},'page_settings':{'hide_branding':True},'created_at':F.now().isoformat()}},upsert=True)
   await S.db.ffm_bio_links.update_one({'owner_key':key},{'$set':{'id':key,'slug':key,'artist_name':'Artist Preview','bio':'Independent music. Your next chapter.','active':True,'hide_branding':True,'signup_enabled':False,'links':[{'id':'preview','type':'custom','title':'Explore the music','url':'https://ffm.therecordbase.com/privacy','active':True}]}},upsert=True)
  print('Ready: /@'+PREFIX+'-paid ; /@'+PREFIX+'-free ; /p/'+PREFIX+'-paid ; /p/'+PREFIX+'-free')
 elif action=='counts':
  for paid in ['paid','free']:
   key=PREFIX+'-'+paid
   print(paid,{'bio_events':await S.db.ffm_bio_link_events.count_documents({'bio_link_id':key}),'campaign_events':await S.db.ffm_campaign_events.count_documents({'campaign_id':key})})
 elif action=='cleanup':
  for tail in ['paid','free']:
   key=PREFIX+'-'+tail
   for name,query in [('ffm_users',{'id':key}),('ffm_presave_campaigns',{'id':key}),('ffm_bio_links',{'owner_key':key}),('ffm_bio_link_events',{'bio_link_id':key}),('ffm_campaign_events',{'campaign_id':key})]:await S.db[name].delete_many(query)
  print('Temporary preview accounts, pages and events removed.')
asyncio.run(main())
