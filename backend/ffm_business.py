"""Business folders and explicitly accepted team grants for standalone TRB Links."""
import secrets, uuid
from contextlib import asynccontextmanager
from datetime import timedelta
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from urllib.parse import urlparse
from pymongo.errors import DuplicateKeyError
from . import ffm_site as F
router=APIRouter()
BUSINESS={'marketer':(5,2),'pro_marketer':(10,10),'enterprise':(25,25)}

def limits(user):
    count,folder=BUSINESS.get(F.plan_id(user),(1,0))
    if F.plan_id(user)=='enterprise':count=folder=int(user.get('enterprise_team_limit') or 25)
    return {'account_seats':count,'folder_seats':folder,'business':F.plan_id(user) in BUSINESS}

def require_business(user):
    F.require_publish(user)
    if not limits(user)['business']:raise HTTPException(403,'A business plan is required for artist folders and team access.')

async def resolve_owner(key):
    owner=await F.S.db.ffm_users.find_one({'id':key},{'_id':0})
    if owner:return owner
    folder=await F.S.db.ffm_artist_folders.find_one({'id':key,'archived':{'$ne':True}},{'_id':0})
    return await F.S.db.ffm_users.find_one({'id':folder['owner_id']},{'_id':0}) if folder else None

def covers(grant,folder_id):return grant.get('scope')=='account' or folder_id in grant.get('folder_ids',[])

async def context(request, permission='content'):
    actor=await F.current_user(request)
    if request is None:return actor  # Direct service tests have no HTTP workspace selection.
    key=(getattr(request.state,'ffm_api_workspace','') or request.headers.get('x-ffm-workspace','') or (request.query_params.get('workspace','') if request.url.path.endswith('/audience/export') else '')).strip() or actor['id']
    if key==actor['id']:return {**actor,'_workspace_role':'owner','_account_id':actor['id'],'_actor_id':actor['id']}
    folder=await F.S.db.ffm_artist_folders.find_one({'id':key,'archived':{'$ne':True}},{'_id':0})
    owner=await resolve_owner(key)
    if not owner:raise HTTPException(404,'Workspace not found.')
    require_business(owner)
    role='owner';grant=None
    if owner['id']!=actor['id']:
        if not actor.get('email_verified'):raise HTTPException(403,'Verify your email before using team access.')
        grant=await F.S.db.ffm_team_members.find_one({'owner_id':owner['id'],'user_id':actor['id'],'active':True},{'_id':0})
        if not grant or not covers(grant,folder['id'] if folder else None):raise HTTPException(403,'You do not have access to this workspace.')
        active=await F.S.db.ffm_team_members.find({'owner_id':owner['id'],'active':True},{'_id':0}).to_list(500)
        cap=limits(owner)
        if len(active)+1>cap['account_seats'] or (folder and sum(covers(v,key) for v in active)>cap['folder_seats']):raise HTTPException(403,'The owner must reduce team seats or upgrade the workspace plan.')
        role=grant['role']
        # Every request re-checks current membership and owner entitlement. Revocation is immediate.
        if permission=='audience' and not grant.get('audience_access'):raise HTTPException(403,'The workspace owner has not granted fan-contact access.')
        if request.method not in {'GET','HEAD','OPTIONS'} and role!='editor':raise HTTPException(403,'Viewer access cannot change links or upload files.')
    return {**owner,'id':key,'_id':key,'role':'artist','name':folder['name'] if folder else owner['name'],'artist_name':folder['name'] if folder else owner.get('artist_name'),'_account_id':owner['id'],'_actor_id':actor['id'],'_workspace_role':role,'_audience_access':role=='owner' or bool(grant and grant.get('audience_access'))}

@asynccontextmanager
async def owner_lock(owner_id):
    token=secrets.token_hex(16)
    try:
        row=await F.S.db.ffm_workspace_locks.find_one_and_update({'_id':owner_id,'$or':[{'until':{'$lt':F.now()}},{'until':{'$exists':False}}]},{'$set':{'token':token,'until':F.now()+timedelta(seconds=30)}},upsert=True,return_document=F.ReturnDocument.AFTER)
    except DuplicateKeyError:raise HTTPException(409,'Another team change is in progress. Try again.')
    if not row or row.get('token')!=token:raise HTTPException(409,'Another team change is in progress. Try again.')
    try:yield
    finally:await F.S.db.ffm_workspace_locks.delete_one({'_id':owner_id,'token':token})

async def audit(owner,actor,action,resource):
    await F.S.db.ffm_business_audit.insert_one({'id':str(uuid.uuid4()),'owner_id':owner,'actor_id':actor,'action':action,'resource_id':resource,'created_at':F.now().isoformat()})

@router.get('/workspaces')
async def workspaces(request:Request):
    user=await F.current_user(request)
    items=[{'id':user['id'],'name':user['name'],'role':'owner','kind':'account','account_name':user['name'],'plan':F.plan_id(user),'plan_name':F.PLANS[F.plan_id(user)]['name'],'audience_access':True}]
    if limits(user)['business']:
        folders=await F.S.db.ffm_artist_folders.find({'owner_id':user['id'],'archived':{'$ne':True}},{'_id':0}).sort('name',1).to_list(5000)
        items.extend({'id':v['id'],'name':v['name'],'image_url':v.get('image_url',''),'role':'owner','kind':'folder','account_name':user['name'],'plan':F.plan_id(user),'plan_name':F.PLANS[F.plan_id(user)]['name'],'audience_access':True} for v in folders)
    grants=await F.S.db.ffm_team_members.find({'user_id':user['id'],'active':True},{'_id':0}).to_list(500)
    for grant in grants:
        owner=await resolve_owner(grant['owner_id'])
        if not owner or owner.get('status')!='active' or not owner.get('email_verified') or not limits(owner)['business'] or not user.get('email_verified'):continue
        active=await F.S.db.ffm_team_members.find({'owner_id':owner['id'],'active':True},{'_id':0}).to_list(500)
        cap=limits(owner)
        if len(active)+1>cap['account_seats']:continue
        common={'role':grant['role'],'account_name':owner['name'],'plan':F.plan_id(owner),'plan_name':F.PLANS[F.plan_id(owner)]['name'],'audience_access':bool(grant.get('audience_access'))}
        if grant['scope']=='account':items.append({'id':owner['id'],'name':owner['name'],'kind':'account',**common})
        folders=await F.S.db.ffm_artist_folders.find({'owner_id':owner['id'],'archived':{'$ne':True}},{'_id':0}).sort('name',1).to_list(5000)
        items.extend({'id':v['id'],'name':v['name'],'image_url':v.get('image_url',''),'kind':'folder',**common} for v in folders if covers(grant,v['id']) and sum(covers(member,v['id']) for member in active)<=cap['folder_seats'])
    return {'items':items,'limits':limits(user)}

@router.get('/artists')
async def artists(request:Request):
    """Roster summaries only for accessible workspaces; never return fan identities."""
    actor=await F.current_user(request)
    if not limits(actor)['business']:raise HTTPException(403,'A business plan is required for the Artists page.')
    result=await workspaces(request)
    items={v['id']:{**v,'links':0,'bio_pages':0,'visits':0,'signups':0 if v['audience_access'] else None,'spotify_connections':0 if v['audience_access'] else None,'history_days':F.PLANS[v['plan']]['history_days']} for v in result['items']}
    keys=list(items)
    campaigns=await F.S.db.ffm_presave_campaigns.find({'owner_key':{'$in':keys}},{'_id':0,'id':1,'owner_key':1,'archived':1}).to_list(None)
    campaign_owners={v['id']:v['owner_key'] for v in campaigns}
    for row in campaigns:
        if not row.get('archived'):items[row['owner_key']]['links']+=1
    profiles=await F.S.db.ffm_bio_links.find({'owner_key':{'$in':keys}},{'_id':0,'id':1,'owner_key':1,'image_url':1}).to_list(None)
    bio_owners={v['id']:v['owner_key'] for v in profiles}
    for row in profiles:
        item=items[row['owner_key']];item['bio_pages']+=1
        if not item.get('image_url'):item['image_url']=row.get('image_url') or ''
    async def grouped(collection,query,key):
        return await collection.aggregate([{'$match':query},{'$group':{'_id':'$'+key,'count':{'$sum':1}}}],maxTimeMS=15000).to_list(None)
    # Apply each owner's current history entitlement, including on shared rosters.
    visit_scopes=[];bio_scopes=[]
    for key,item in items.items():
        period={'created_at':{'$gte':(F.now()-timedelta(days=item['history_days'])).isoformat()}} if item['history_days']>0 else {}
        visit_scopes.append({'campaign_id':{'$in':[cid for cid,owner in campaign_owners.items() if owner==key]},**period})
        ids=[profile for profile,owner in bio_owners.items() if owner==key]
        if ids:bio_scopes.append({'bio_link_id':{'$in':ids},**period})
    if visit_scopes:
        for row in await grouped(F.S.db.ffm_campaign_events,{'event':'visit','$or':visit_scopes},'campaign_id'):
            items[campaign_owners[row['_id']]]['visits']+=row['count']
    if bio_scopes:
        for row in await grouped(F.S.db.ffm_bio_link_events,{'event':'visit','$or':bio_scopes},'bio_link_id'):
            items[bio_owners[row['_id']]]['visits']+=row['count']
    allowed_campaigns=[key for key,owner in campaign_owners.items() if items[owner]['audience_access']]
    allowed_bios=[key for key,owner in bio_owners.items() if items[owner]['audience_access']]
    if allowed_campaigns:
        query={'campaign_id':{'$in':allowed_campaigns}}
        for row in await grouped(F.S.db.ffm_presave_campaign_signups,query,'campaign_id'):
            items[campaign_owners[row['_id']]]['signups']+=row['count']
        for row in await grouped(F.S.db.ffm_presave_campaign_signups,{**query,'refresh_token_encrypted':{'$exists':True}},'campaign_id'):
            items[campaign_owners[row['_id']]]['spotify_connections']+=row['count']
    if allowed_bios:
        for row in await grouped(F.S.db.ffm_bio_link_signups,{'bio_link_id':{'$in':allowed_bios}},'bio_link_id'):
            items[bio_owners[row['_id']]]['signups']+=row['count']
    return {'items':list(items.values()),'limits':result['limits']}

class FolderInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=2,max_length=100)
    image_url:str=Field(default='',max_length=2000)

    @field_validator('image_url')
    @classmethod
    def secure_image(cls,value):
        value=value.strip();parsed=urlparse(value)
        if value and not (value.startswith('/uploads/bio-links/ffm/') or (parsed.scheme=='https' and parsed.hostname and not parsed.username and not parsed.password)):
            raise ValueError('Use an uploaded image or a secure HTTPS image URL.')
        return value

@router.get('/business')
async def business(request:Request):
    user=await F.current_user(request)
    folders=await F.S.db.ffm_artist_folders.find({'owner_id':user['id'],'archived':{'$ne':True}},{'_id':0}).sort('name',1).to_list(5000)
    members=await F.S.db.ffm_team_members.find({'owner_id':user['id'],'active':True},{'_id':0}).to_list(500)
    invites=await F.S.db.ffm_team_invites.find({'owner_id':user['id'],'status':'pending','expires_at':{'$gt':F.now().isoformat()}},{'_id':0,'token_hash':0}).to_list(500)
    # Only the account owner can retrieve or administer these records, regardless of selected workspace.
    return {'folders':folders,'members':members,'invites':invites,'limits':limits(user),'plan':F.plan_id(user)}

@router.post('/business/folders')
async def create_folder(data:FolderInput,request:Request):
    user=await F.current_user(request);require_business(user)
    name=data.name.strip()
    if len(name)<2:raise HTTPException(422,'Enter an artist name.')
    record={'id':'folder_'+uuid.uuid4().hex,'owner_id':user['id'],'name':name,'image_url':data.image_url,'created_at':F.now().isoformat()}
    await F.S.db.ffm_artist_folders.insert_one(record)
    await audit(user['id'],user['id'],'folder.created',record['id'])
    record.pop('_id',None)
    return record

@router.patch('/business/folders/{folder_id}')
async def rename_folder(folder_id:str,data:FolderInput,request:Request):
    user=await F.current_user(request);require_business(user)
    name=data.name.strip()
    if len(name)<2:raise HTTPException(422,'Enter an artist name.')
    changes={'name':name,'updated_at':F.now().isoformat()}
    if 'image_url' in data.model_fields_set:changes['image_url']=data.image_url
    result=await F.S.db.ffm_artist_folders.update_one({'id':folder_id,'owner_id':user['id'],'archived':{'$ne':True}},{'$set':changes})
    if not result.matched_count:raise HTTPException(404,'Artist folder not found.')
    await audit(user['id'],user['id'],'folder.renamed',folder_id)
    return {'ok':True}

class GrantInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    email:EmailStr
    role:str=Field(default='viewer',pattern='^(viewer|editor)$')
    scope:str=Field(default='folders',pattern='^(account|folders)$')
    folder_ids:list[str]=Field(default_factory=list,max_length=200)
    audience_access:bool=False

async def validate_grant(data,user,exclude=None):
    if data.scope=='folders' and not data.folder_ids:raise HTTPException(422,'Choose at least one artist folder.')
    folders=await F.S.db.ffm_artist_folders.find({'owner_id':user['id'],'archived':{'$ne':True}},{'_id':0}).to_list(5000)
    ids={row['id'] for row in folders}
    if any(key not in ids for key in data.folder_ids):raise HTTPException(404,'Choose your own artist folders.')
    members=await F.S.db.ffm_team_members.find({'owner_id':user['id'],'active':True},{'_id':0}).to_list(500)
    pending=await F.S.db.ffm_team_invites.find({'owner_id':user['id'],'status':'pending','expires_at':{'$gt':F.now().isoformat()}},{'_id':0}).to_list(500)
    grants=[v for v in members+pending if v.get('id')!=exclude]
    if any(v.get('email')==str(data.email).lower() for v in grants):raise HTTPException(409,'This person already has access or a pending invitation.')
    cap=limits(user)
    if len(grants)+1>=cap['account_seats']:raise HTTPException(403,'All team seats are in use. Revoke an invitation or upgrade your plan.')
    for folder_id in ids if data.scope=='account' else data.folder_ids:
        if sum(covers(v,folder_id) for v in grants)>=cap['folder_seats']:raise HTTPException(403,'The artist folder team limit has been reached.')

@router.post('/business/invitations')
async def invite(data:GrantInput,request:Request):
    user=await F.current_user(request);require_business(user)
    email=str(data.email).lower()
    if email==user['email']:raise HTTPException(422,'You already own this account.')
    async with owner_lock(user['id']):
        await validate_grant(data,user)
        token=secrets.token_urlsafe(40);record={'id':str(uuid.uuid4()),'owner_id':user['id'],'email':email,'role':data.role,'scope':data.scope,'folder_ids':list(dict.fromkeys(data.folder_ids)) if data.scope=='folders' else [],'audience_access':data.audience_access,'token_hash':F.digest(token),'status':'pending','created_at':F.now().isoformat(),'expires_at':(F.now()+timedelta(days=7)).isoformat()}
        await F.S.db.ffm_team_invites.insert_one(record)
        await audit(user['id'],user['id'],'team.invited',record['id'])
    return {'id':record['id'],'url':F.ORIGIN+'/team/accept?token='+token,'expires_at':record['expires_at']}

class AcceptInput(BaseModel):token:str=Field(min_length=20,max_length=200)

@router.post('/business/invitations/accept')
async def accept(data:AcceptInput,request:Request):
    user=await F.current_user(request)
    if not user.get('email_verified'):raise HTTPException(403,'Verify your email before accepting an invitation.')
    invitation=await F.S.db.ffm_team_invites.find_one({'token_hash':F.digest(data.token),'status':'pending','expires_at':{'$gt':F.now().isoformat()}},{'_id':0})
    if not invitation or invitation['email']!=user['email']:raise HTTPException(404,'This invitation is unavailable for your account.')
    owner=await resolve_owner(invitation['owner_id'])
    if not owner:raise HTTPException(404,'Workspace not found.')
    require_business(owner)
    async with owner_lock(owner['id']):
        # Re-read inside the lock: revocation, replay and plan changes cannot reuse this grant.
        current=await F.S.db.ffm_team_invites.find_one({'id':invitation['id'],'status':'pending','expires_at':{'$gt':F.now().isoformat()}},{'_id':0})
        if not current:raise HTTPException(409,'This invitation has already been handled.')
        await validate_grant(GrantInput(**{k:current[k] for k in GrantInput.model_fields}),owner,exclude=current['id'])
        record={k:current[k] for k in ('id','owner_id','email','role','scope','folder_ids','audience_access')}
        record.update(user_id=user['id'],active=True,accepted_at=F.now().isoformat())
        await F.S.db.ffm_team_members.update_one({'owner_id':owner['id'],'user_id':user['id']},{'$set':record},upsert=True)
        await F.S.db.ffm_team_invites.update_one({'id':current['id']},{'$set':{'status':'accepted','accepted_at':F.now().isoformat()}})
        await audit(owner['id'],user['id'],'team.accepted',current['id'])
    return {'ok':True,'workspace_id':current['folder_ids'][0] if current['scope']=='folders' else owner['id']}

@router.post('/business/members/{member_id}/revoke')
async def revoke_member(member_id:str,request:Request):
    user=await F.current_user(request)
    async with owner_lock(user['id']):
        result=await F.S.db.ffm_team_members.update_one({'id':member_id,'owner_id':user['id'],'active':True},{'$set':{'active':False,'revoked_at':F.now().isoformat()}})
        if not result.matched_count:raise HTTPException(404,'Team member not found.')
        await audit(user['id'],user['id'],'team.revoked',member_id)
    return {'ok':True}

@router.post('/business/invitations/{invitation_id}/revoke')
async def revoke_invite(invitation_id:str,request:Request):
    user=await F.current_user(request)
    async with owner_lock(user['id']):
        result=await F.S.db.ffm_team_invites.update_one({'id':invitation_id,'owner_id':user['id'],'status':'pending'},{'$set':{'status':'revoked','revoked_at':F.now().isoformat()}})
        if not result.matched_count:raise HTTPException(404,'Invitation not found.')
        await audit(user['id'],user['id'],'invitation.revoked',invitation_id)
    return {'ok':True}

@router.patch('/business/members/{member_id}')
async def edit_member(member_id:str,data:GrantInput,request:Request):
    user=await F.current_user(request);require_business(user)
    async with owner_lock(user['id']):
        member=await F.S.db.ffm_team_members.find_one({'id':member_id,'owner_id':user['id'],'active':True},{'_id':0})
        if not member:raise HTTPException(404,'Team member not found.')
        if str(data.email).lower()!=member['email']:raise HTTPException(422,'Revoke and invite a different person to change the email.')
        await validate_grant(data,user,exclude=member_id)
        changes={'role':data.role,'scope':data.scope,'folder_ids':list(dict.fromkeys(data.folder_ids)) if data.scope=='folders' else [],'audience_access':data.audience_access,'updated_at':F.now().isoformat()}
        await F.S.db.ffm_team_members.update_one({'id':member_id,'owner_id':user['id'],'active':True},{'$set':changes})
        await audit(user['id'],user['id'],'team.permissions_updated',member_id)
    return {'ok':True}
