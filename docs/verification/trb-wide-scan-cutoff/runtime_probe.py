"""Check deployed FFM eligibility and real Mongo bulk-queue selection without providers."""
import sys,os,asyncio
from datetime import timedelta
from unittest.mock import AsyncMock
for item in open('/proc/'+sys.argv[1]+'/environ','rb').read().split(b'\0'):
 if b'=' in item:
  key,value=item.split(b'=',1);os.environ[key.decode()]=value.decode()
sys.path.insert(0,'/home/ubuntu/the-record-base-distro')
from backend import server as S,presave_campaigns as C
async def main():
 original=S.db;qa=S.db.client.get_database('trb_wide_scan_cutoff_qa_20261017');S.db=qa
 try:
  links={'deezer':'https://www.deezer.com/track/123','tidal':'https://tidal.com/browse/track/123','gaana':'https://gaana.com/song/example'}
  today=C.utcnow().date()
  def row(identity,age,count):return {'id':identity,'owner_key':'qa','title':'QA','slug':identity,'active':True,'release_date':(today-timedelta(days=age)).isoformat(),'platform_links':dict(list(links.items())[:count]),'upc':'123456789012'}
  rows=[row('future',-1,0),row('release-day',0,3),row('day-seven',7,3),row('day-eight',8,3),row('old-two',30,2)]
  await qa.presave_campaigns.insert_many(rows)
  assert [r['id'] for r in rows if C.campaign_store_scan_eligible(r)]==['release-day','day-seven','old-two']
  C.require_store_sync_admin=AsyncMock(return_value={'_id':'internal-qa'})
  result=await C.queue_store_sync(None)
  assert result['total']==3
  queued=await qa.presave_campaigns.find({'store_sync_status':'queued'}).to_list(None)
  assert {r['id'] for r in queued}=={'release-day','day-seven','old-two'}
  lookup=AsyncMock(return_value={'candidates':[{'platform_links':links}]})
  C.lookup_upc_metadata=lookup;C.S.reserve_ffm_lookup=AsyncMock()
  await C.resolve_campaign_links(rows[0]);await C.resolve_campaign_links(rows[3])
  lookup.assert_not_awaited()
  await C.resolve_campaign_links(rows[3],force=True)
  lookup.assert_awaited_once()
  S.spotify_is_configured=lambda:True
  S.build_platform_links=lambda _:links
  legacy_lookup=AsyncMock();S.spotify_find_album_by_upc=legacy_lookup
  legacy=await S.attempt_spotify_presaves_for_release(rows[3])
  assert legacy['saved_count']==0
  legacy_lookup.assert_not_awaited()
  from backend import ffm_presaves as F
  assert not F.campaign_store_scan_eligible(rows[3]) and not F.campaign_store_scan_eligible(rows[0])
  print('PASS: deployed distribution and FFM rules and real Mongo bulk queue exclude future/old-three, include release-day/day-seven/old-two. Skipped campaigns and the legacy Spotify path made no provider calls; explicit manual override still works. Disposable database removed.')
 finally:
  await qa.client.drop_database(qa.name);S.db=original
asyncio.run(main())
