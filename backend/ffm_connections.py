"""Explicit two-account authorization and opt-in draft import from TRB distribution."""
import secrets,uuid
from datetime import timedelta
from fastapi import APIRouter,HTTPException,Request
from pydantic import BaseModel,ConfigDict,Field
from . import ffm_site as F,ffm_business as B,ffm_presaves as C
router=APIRouter()
main_router=APIRouter(prefix='/api/links-connection')

class Approval(BaseModel):
    model_config=ConfigDict(extra='forbid')
    token:str=Field(min_length=20,max_length=200)
    approved:bool=False
class ImportInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    release_ids:list[str]=Field(min_length=1,max_length=100)

async def own(request):
    user=await B.context(request);actor=await F.current_user(request);F.require_publish(actor)
    if user.get('_workspace_role','owner')!='owner' or user.get('_account_id',actor['id'])!=actor['id']:raise HTTPException(403,'Only the account owner can connect distribution.')
    return actor,user

@router.get('/connections/distribution')
async def connection(request:Request):
    actor,user=await own(request)
    row=await F.S.db.ffm_distribution_connections.find_one({'account_id':actor['id'],'workspace_id':user['id'],'active':True},{'_id':0})
    return {'connected':bool(row),'connection':{k:row.get(k) for k in ('id','connected_at','account_name','auto_sync')} if row else None}

@router.post('/connections/distribution/start')
async def start(request:Request):
    actor,user=await own(request);raw=secrets.token_urlsafe(36)
    await F.S.db.ffm_connection_requests.insert_one({'token_hash':F.digest(raw),'account_id':actor['id'],'workspace_id':user['id'],'workspace_name':user['name'],'expires_at':F.now()+timedelta(minutes=10),'created_at':F.now().isoformat()})
    return {'url':'https://therecordbase.com/links-connect?request='+raw}

async def request_record(token):
    row=await F.S.db.ffm_connection_requests.find_one({'token_hash':F.digest(token),'expires_at':{'$gt':F.now()},'used_at':{'$exists':False}},{'_id':0})
    if not row:raise HTTPException(404,'This connection request expired. Start again from TRB Links.')
    return row

@main_router.get('/request')
async def preview(token:str,request:Request):
    user=await F.S.get_current_user(request)
    row=await request_record(token)
    return {'workspace_name':row['workspace_name'],'distribution_account':user.get('name') or user.get('artist_name'),'scope':'Read your approved/distributed release metadata and store links; create and refresh unpublished campaign drafts. No billing, royalties, fan contacts or distribution changes.'}

@main_router.post('/approve')
async def approve(data:Approval,request:Request):
    user=await F.S.get_current_user(request)
    F.S.require_not_manual_review(user,'connect your distribution catalog')
    if not data.approved:raise HTTPException(422,'Explicitly approve this connection.')
    row=await request_record(data.token)
    owner=await F.S.db.ffm_users.find_one({'id':row['account_id']},{'_id':0})
    if not owner:raise HTTPException(404,'The TRB Links account is unavailable.')
    F.require_publish(owner)
    key=str(user.get('_id') or user.get('id'))
    if not key:raise HTTPException(403,'Distribution account unavailable.')
    async with B.owner_lock(row['account_id']):
        claimed=await F.S.db.ffm_connection_requests.update_one({'token_hash':F.digest(data.token),'used_at':{'$exists':False},'expires_at':{'$gt':F.now()}},{'$set':{'used_at':F.now().isoformat()}})
        if not claimed.matched_count:raise HTTPException(409,'This request has already been handled.')
        link={'id':uuid.uuid4().hex,'account_id':row['account_id'],'workspace_id':row['workspace_id'],'distribution_user_id':key,'account_name':user.get('artist_name') or user.get('name') or 'TRB distribution','active':True,'connected_at':F.now().isoformat()}
        await F.S.db.ffm_distribution_connections.update_one({'account_id':row['account_id'],'workspace_id':row['workspace_id']},{'$set':link},upsert=True)
        await B.audit(row['account_id'],key,'distribution.connected',row['workspace_id'])
    return {'ok':True,'return_url':F.ORIGIN+'/growth?tab=connection'}

@router.delete('/connections/distribution')
async def disconnect(request:Request):
    actor,user=await own(request)
    await F.S.db.ffm_distribution_connections.update_one({'account_id':actor['id'],'workspace_id':user['id']},{'$set':{'active':False,'disconnected_at':F.now().isoformat()}})
    return {'ok':True,'message':'Disconnected. Existing campaign drafts remain yours.'}

async def connected(request):
    actor,user=await own(request)
    row=await F.S.db.ffm_distribution_connections.find_one({'account_id':actor['id'],'workspace_id':user['id'],'active':True},{'_id':0})
    if not row:raise HTTPException(403,'Connect your distribution account first.')
    distributor=await F.S.db.users.find_one({'$or':[{'id':row['distribution_user_id']},{'_id':F.S.resolve_user_record_id(row['distribution_user_id'])}]})
    if not distributor:raise HTTPException(403,'Reconnect your distribution account.')
    F.S.require_not_manual_review(distributor,'sync your distribution catalog')
    return user,row

def release_query(row,ids=None):
    query={'user_id':row['distribution_user_id'],'status':{'$in':['approved','distributed']}}
    if ids is not None:query['id']={'$in':ids}
    return query

@router.get('/connections/distribution/releases')
async def catalog(request:Request):
    user,link=await connected(request)
    rows=await F.S.db.releases.find(release_query(link),{'_id':0,'id':1,'title':1,'primary_artists':1,'release_date':1,'upc':1}).sort('created_at',-1).to_list(1000)
    return {'items':rows}

@router.post('/connections/distribution/import')
async def import_releases(data:ImportInput,request:Request):
    user,link=await connected(request)
    return await sync_imports(user,link,data.release_ids)

async def sync_imports(user,link,release_ids):
    results=[]
    async with B.owner_lock(link['account_id']):
        for key in dict.fromkeys(release_ids):
            release=await F.S.db.releases.find_one(release_query(link,[key]),{'_id':0})
            if not release:raise HTTPException(404,'Choose a release from your authorized catalog.')
            existing=await F.S.db.ffm_presave_campaigns.find_one({'owner_key':user['id'],'distribution_release_id':key},{'_id':0})
            if existing:
                # Never overwrite published pages or a recording already authorized by fans.
                locked=await F.S.db.ffm_presave_campaign_signups.count_documents({'campaign_id':existing['id'],'refresh_token_encrypted':{'$exists':True}})
                if existing.get('active') or locked:results.append({'id':existing['id'],'status':'kept_existing'});continue
            name=', '.join(F.S.extract_artist_names(release)) or user['name']
            values={'title':release['title'],'artist_name':name,'release_date':str(release.get('release_date') or '')[:10],'slug':existing['slug'] if existing else F.S.slugify_text(name+'-'+release['title'])[:65]+'-'+secrets.token_hex(3),'upc':str(release.get('upc') or ''),'artwork_url':F.S.get_release_public_artwork_url(release) or '','platform_links':C.store_links(F.S.build_platform_links(release)),'active':False,'rights_confirmed':True}
            if existing:values={**{k:v for k,v in existing.items() if k in C.CampaignInput.model_fields},**values}
            saved=await C.save_campaign(C.CampaignInput(**values),user,existing)
            await F.S.db.ffm_presave_campaigns.update_one({'id':saved['id']},{'$set':{'distribution_release_id':key,'distribution_connection_id':link['id'],'distribution_synced_at':F.now().isoformat()}})
            results.append({'id':saved['id'],'status':'draft_refreshed' if existing else 'draft_created'})
    return {'items':results}

class SyncInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    auto_sync:bool=False

@router.patch('/connections/distribution')
async def sync_preference(data:SyncInput,request:Request):
    user,link=await connected(request)
    await F.S.db.ffm_distribution_connections.update_one({'id':link['id'],'active':True},{'$set':{'auto_sync':data.auto_sync,'updated_at':F.now().isoformat()}})
    return {'ok':True}

async def sync_selected_drafts():
    links=await F.S.db.ffm_distribution_connections.find({'active':True,'auto_sync':True,'$or':[{'last_sync_at':{'$exists':False}},{'last_sync_at':{'$lt':(F.now()-timedelta(minutes=15)).isoformat()}}]},{'_id':0}).to_list(10)
    for link in links:
        account=await F.S.db.ffm_users.find_one({'id':link['account_id']},{'_id':0})
        if not account or account.get('status')!='active' or not account.get('email_verified'):continue
        folder=await F.S.db.ffm_artist_folders.find_one({'id':link['workspace_id'],'owner_id':account['id'],'archived':{'$ne':True}},{'_id':0}) if link['workspace_id']!=account['id'] else None
        if link['workspace_id']!=account['id'] and (not folder or not B.limits(account)['business']):continue
        distributor=await F.S.db.users.find_one({'_id':F.S.resolve_user_record_id(link['distribution_user_id'])})
        if not distributor:continue
        try:F.S.require_not_manual_review(distributor,'sync your distribution catalog')
        except HTTPException:continue
        user={**account,'id':link['workspace_id'],'_id':link['workspace_id'],'name':folder['name'] if folder else account['name'],'_account_id':account['id'],'_actor_id':account['id'],'_workspace_role':'owner'}
        rows=await F.S.db.ffm_presave_campaigns.find({'owner_key':user['id'],'distribution_connection_id':link['id'],'active':False},{'_id':0}).to_list(100)
        status='synced'
        for row in rows:
            try:await sync_imports(user,link,[row['distribution_release_id']])
            except (HTTPException,ValueError):status='needs_review'
        await F.S.db.ffm_distribution_connections.update_one({'id':link['id']},{'$set':{'last_sync_at':F.now().isoformat(),'sync_status':status}})
