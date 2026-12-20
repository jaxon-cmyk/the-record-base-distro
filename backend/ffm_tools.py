"""Release operations for TRB Links. Content ownership stays server-authoritative."""
import secrets,uuid
from datetime import timedelta
from fastapi import APIRouter,HTTPException,Request
from pydantic import BaseModel,ConfigDict,Field
from . import ffm_site as F,ffm_business as B,ffm_presaves as C
router=APIRouter()

async def owner_context(request):
    user=await B.context(request)
    if user.get('_workspace_role','owner')!='owner':raise HTTPException(403,'Only the account owner can manage this setting.')
    return user

class MoveInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    workspace_id:str=Field(min_length=1,max_length=100)

@router.post('/pre-save-campaigns/{campaign_id}/move')
async def move(campaign_id:str,data:MoveInput,request:Request):
    user=await owner_context(request);account=user.get('_account_id',user['id'])
    if not B.limits(user)['business']:raise HTTPException(403,'Artist workspaces require a business plan.')
    if data.workspace_id!=account:
        dest=await F.S.db.ffm_artist_folders.find_one({'id':data.workspace_id,'owner_id':account,'archived':{'$ne':True}})
        if not dest:raise HTTPException(404,'Choose an artist workspace you own.')
    async with B.owner_lock(account):
        row=await C.owned(campaign_id,user)
        if row['owner_key']==data.workspace_id:return {'ok':True,'workspace_id':data.workspace_id,'id':campaign_id}
        # One atomic ownership change; fan rows and recording identity never change.
        result=await F.S.db.ffm_presave_campaigns.update_one({'id':campaign_id,'owner_key':user['id']},{'$set':{'owner_key':data.workspace_id,'owner_user_id':data.workspace_id,'updated_at':F.now().isoformat()}})
        if not result.matched_count:raise HTTPException(409,'This link moved already. Reload your library.')
        await B.audit(account,user.get('_actor_id',account),'campaign.moved',campaign_id)
    return {'ok':True,'id':campaign_id,'workspace_id':data.workspace_id,'public_url':F.ORIGIN+'/p/'+row['slug']}


def readiness(row):
    checks=[]
    def add(code,ok,message):checks.append({'code':code,'ok':bool(ok),'message':message})
    add('rights',row.get('rights_confirmed'),'Confirm release rights')
    add('artwork',row.get('artwork_url'),'Add cover artwork')
    add('identity',row.get('title') and row.get('artist_name'),'Complete release details')
    add('schedule',row.get('release_date'),'Set the release schedule')
    add('published',row.get('active') and not row.get('archived'),'Publish when ready')
    add('stores',not C.is_released(row) or bool(C.store_links(row.get('platform_links'))),'Add listening destinations for release day')
    add('discovery',row.get('metadata_sync_status')!='failed','Retry failed store discovery')
    return {'id':row['id'],'title':row['title'],'artist_name':row['artist_name'],'release_date':row.get('release_date'),'release_at':row.get('release_at'),'release_timezone':row.get('release_timezone','UTC'),'released':C.is_released(row),'checks':checks,'ready':all(v['ok'] for v in checks),'edit_url':'/links/'+row['id']+'/edit','public_url':F.ORIGIN+'/p/'+row['slug']}

@router.get('/readiness')
async def release_readiness(request:Request):
    user=await B.context(request)
    rows=await F.S.db.ffm_presave_campaigns.find({'owner_key':user['id'],'archived':{'$ne':True}},{'_id':0}).sort('release_date',1).to_list(1000)
    return {'items':[readiness(row) for row in rows]}

class KitInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=2,max_length=80)
    page_settings:C.CampaignPageSettings
class KitApply(BaseModel):
    model_config=ConfigDict(extra='forbid')
    campaign_ids:list[str]=Field(min_length=1,max_length=100)

@router.get('/brand-kits')
async def kits(request:Request):
    user=await B.context(request)
    return {'items':await F.S.db.ffm_brand_kits.find({'owner_key':user['id']},{'_id':0}).sort('name',1).to_list(100)}

@router.post('/brand-kits')
async def create_kit(data:KitInput,request:Request):
    user=await B.context(request)
    if await F.S.db.ffm_brand_kits.count_documents({'owner_key':user['id']})>=100:raise HTTPException(422,'Remove an unused kit before creating another.')
    row={'id':uuid.uuid4().hex,'owner_key':user['id'],'name':data.name.strip(),'page_settings':data.page_settings.model_dump(),'created_at':F.now().isoformat()}
    if len(row['name'])<2:raise HTTPException(422,'Enter a kit name.')
    await F.S.db.ffm_brand_kits.insert_one(row);row.pop('_id',None);return row

@router.delete('/brand-kits/{kit_id}')
async def delete_kit(kit_id:str,request:Request):
    user=await B.context(request)
    await F.S.db.ffm_brand_kits.delete_one({'id':kit_id,'owner_key':user['id']});return {'ok':True}

@router.post('/brand-kits/{kit_id}/apply')
async def apply_kit(kit_id:str,data:KitApply,request:Request):
    user=await B.context(request)
    kit=await F.S.db.ffm_brand_kits.find_one({'id':kit_id,'owner_key':user['id']},{'_id':0})
    if not kit:raise HTTPException(404,'Brand kit not found.')
    rows=[]
    for key in dict.fromkeys(data.campaign_ids):rows.append(await C.owned(key,user))
    results=[]
    for row in rows:
        values={key:row[key] for key in C.CampaignInput.model_fields if key in row and row[key] is not None}
        # Sharing metadata and social identity remain specific to each campaign.
        design={k:v for k,v in kit['page_settings'].items() if k not in {'share_title','share_description','share_image_url','social_links'}}
        values['page_settings']={**(row.get('page_settings') or {}),**design}
        try:await C.save_campaign(C.CampaignInput(**values),user,row);results.append({'id':row['id'],'ok':True})
        except HTTPException as exc:results.append({'id':row['id'],'ok':False,'error':exc.detail})
    return {'items':results}

@router.get('/funnel')
async def funnel(request:Request,days:int=28,campaign_id:str=''):
    user=await B.context(request)
    metrics=await F.analytics(request,days,campaign_id)
    rows=await F.S.db.ffm_presave_campaigns.find({'owner_key':user['id'],**({'id':campaign_id} if campaign_id else {})},{'id':1}).to_list(None)
    query={'campaign_id':{'$in':[v['id'] for v in rows]}}
    window=metrics['history_days'];since=(F.now()-timedelta(days=window)).isoformat() if window>0 else None
    signup_query={**query,**({'created_at':{'$gte':since}} if since else {})}
    counts={'signups':await F.S.db.ffm_presave_campaign_signups.count_documents(signup_query)}
    for name,field in [('spotify_authorizations','spotify_connected_at'),('completed_saves','spotify_saved_at')]:
        counts[name]=await F.S.db.ffm_presave_campaign_signups.count_documents({**query,field:{'$gte':since} if since else {'$exists':True}})
    return {'workspace_id':user['id'],'generated_at':F.now().isoformat(),'history_days':window,'visits':metrics['totals']['visits'],'service_clicks':metrics['totals']['clicks'],**counts,'definition':'Event totals in the selected plan-limited period. Signups count records across links, not unique people. Clicks are not streams.'}

class ReportInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    days:int=Field(default=28,ge=0,le=3650)
    campaign_id:str=Field(default='',max_length=100)
    expires_days:int=Field(default=7,ge=1,le=30)

@router.get('/reports')
async def reports(request:Request):
    user=await owner_context(request)
    return {'items':await F.S.db.ffm_reports.find({'owner_key':user['id']},{'_id':0,'token_hash':0,'snapshot':0}).sort('created_at',-1).to_list(100)}

@router.post('/reports')
async def create_report(data:ReportInput,request:Request):
    user=await owner_context(request)
    if await F.S.db.ffm_reports.count_documents({'owner_key':user['id'],'active':True})>=100:raise HTTPException(422,'Revoke an old report first.')
    snapshot=await funnel(request,data.days,data.campaign_id)
    token=secrets.token_urlsafe(32);row={'id':uuid.uuid4().hex,'owner_key':user['id'],'account_id':user.get('_account_id',user['id']),'token_hash':F.digest(token),'snapshot':snapshot,'workspace_name':user['name'],'active':True,'created_at':F.now().isoformat(),'expires_at':(F.now()+timedelta(days=data.expires_days)).isoformat()}
    await F.S.db.ffm_reports.insert_one(row)
    return {'id':row['id'],'url':F.ORIGIN+'/report/'+token,'expires_at':row['expires_at']}

@router.delete('/reports/{report_id}')
async def revoke_report(report_id:str,request:Request):
    user=await owner_context(request)
    await F.S.db.ffm_reports.update_one({'id':report_id,'owner_key':user['id']},{'$set':{'active':False}});return {'ok':True}

@router.get('/public/reports/{token}')
async def public_report(token:str):
    row=await F.S.db.ffm_reports.find_one({'token_hash':F.digest(token),'active':True,'expires_at':{'$gt':F.now().isoformat()}},{'_id':0})
    owner=await B.resolve_owner(row['owner_key']) if row else None
    if not owner or owner.get('status')!='active' or not owner.get('email_verified'):raise HTTPException(404,'This report has expired or been revoked.')
    # A downgrade must not disclose history beyond the new entitlement.
    permitted=F.PLANS[F.plan_id(owner)]['history_days'];history=row['snapshot']['history_days']
    if permitted>0 and (history<=0 or history>permitted):raise HTTPException(404,'This report is no longer available.')
    return {'report':row['snapshot'],'expires_at':row['expires_at'],'workspace_name':row.get('workspace_name',owner['name']),'read_only':True}
