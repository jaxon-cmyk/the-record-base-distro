"""Company API for TRB Links. Enterprise opt-in, scoped keys and owner isolation."""
import hashlib,json,secrets,uuid,logging
from datetime import timedelta
from typing import Literal
from fastapi import APIRouter,HTTPException,Request,Depends,Query,Response
from fastapi.openapi.utils import get_openapi
from fastapi.routing import APIRoute
from fastapi.exceptions import RequestValidationError
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.responses import JSONResponse
from pydantic import BaseModel,ConfigDict,Field
from pymongo.errors import DuplicateKeyError,PyMongoError
from . import ffm_site as F,ffm_business as B,ffm_presaves as C,ffm_bio as Bio
router=APIRouter()
class ReliableRoute(APIRoute):
    def get_route_handler(self):
        handler=super().get_route_handler()
        async def run(request):
            request_id=str(uuid.uuid4())
            try:
                response=await handler(request)
            except RequestValidationError as exc:
                response=await request_validation_exception_handler(request,exc)
                response.headers['X-Request-ID']=request_id
                return response
            except HTTPException as exc:
                exc.headers={**(exc.headers or {}),'X-Request-ID':request_id}
                raise
            except (PyMongoError,TimeoutError):
                logging.getLogger(__name__).exception('Company API storage failure request_id=%s',request_id)
                return JSONResponse(status_code=503,content={'detail':'Service temporarily unavailable. Retry with backoff and the same Idempotency-Key for POST requests.','request_id':request_id},headers={'Retry-After':'5','X-Request-ID':request_id})
            response.headers['X-Request-ID']=request_id
            return response
        return run

v1=APIRouter(prefix='/v1',tags=['Enterprise company API'],route_class=ReliableRoute)
SCOPES=['links.read','links.write','folders.read','folders.write','bios.read','bios.write','analytics.read']
DEFAULT_SCOPES=['links.read','links.write','folders.read','bios.read']

def require_access(user):
    F.require_publish(user)
    if F.plan_id(user)!='enterprise' or not user.get('enterprise_api_enabled',False):
        raise HTTPException(403,'Company API access requires Enterprise and the API switch enabled by TRB.')

class KeyInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    name:str=Field(min_length=2,max_length=80)
    scopes:list[Literal['links.read','links.write','folders.read','folders.write','bios.read','bios.write','analytics.read']]=Field(default_factory=lambda:DEFAULT_SCOPES.copy(),min_length=1,max_length=7)
    workspace_ids:list[str]=Field(default_factory=list,max_length=200,description='Empty grants access to the account and its artist folders; otherwise restrict to selected artist folder IDs.')
    expires_in_days:int=Field(default=90,ge=1,le=365)

@router.get('/developer/keys')
async def keys(request:Request):
    user=await F.current_user(request)
    rows=await F.S.db.ffm_api_keys.find({'owner_id':user['id']},{'_id':0,'token_hash':0}).sort('created_at',-1).to_list(100)
    enabled=F.plan_id(user)=='enterprise' and bool(user.get('enterprise_api_enabled'))
    return {'enabled':enabled,'scopes':SCOPES,'items':rows,'rate_limit_per_minute':60,'daily_limit':10000}

@router.post('/developer/keys',status_code=201)
async def create_key(data:KeyInput,request:Request):
    user=await F.current_user(request);require_access(user)
    name=data.name.strip()
    if len(name)<2:raise HTTPException(422,'Enter a key name.')
    for key in data.workspace_ids:
        folder=await F.S.db.ffm_artist_folders.find_one({'id':key,'owner_id':user['id'],'archived':{'$ne':True}},{'id':1})
        if not folder:raise HTTPException(404,'Choose your own artist folders.')
    async with B.owner_lock(user['id']):
        if await F.S.db.ffm_api_keys.count_documents({'owner_id':user['id'],'revoked_at':{'$exists':False},'expires_at':{'$gt':F.now().isoformat()}})>=25:raise HTTPException(403,'Revoke unused keys before creating another. Maximum 25 active keys.')
        token='trb_ffm_live_'+secrets.token_urlsafe(36)
        record={'id':str(uuid.uuid4()),'owner_id':user['id'],'name':name,'prefix':token[:20],'token_hash':F.digest(token),'scopes':list(dict.fromkeys(data.scopes)),'workspace_ids':list(dict.fromkeys(data.workspace_ids)),'created_at':F.now().isoformat(),'expires_at':(F.now()+timedelta(days=data.expires_in_days)).isoformat()}
        await F.S.db.ffm_api_keys.insert_one(record)
        await B.audit(user['id'],user['id'],'api_key.created',record['id'])
        return {'id':record['id'],'key':token,'expires_at':record['expires_at'],'message':'Copy this key now. It will not be shown again.'}

@router.post('/developer/keys/{key_id}/revoke')
async def revoke_key(key_id:str,request:Request):
    user=await F.current_user(request)
    result=await F.S.db.ffm_api_keys.update_one({'id':key_id,'owner_id':user['id']},{'$set':{'revoked_at':F.now().isoformat()}})
    if not result.matched_count:raise HTTPException(404,'API key not found.')
    await B.audit(user['id'],user['id'],'api_key.revoked',key_id)
    return {'ok':True}

async def authenticate(request,scope):
    header=request.headers.get('authorization','')
    if not header.startswith('Bearer trb_ffm_live_'):raise HTTPException(401,'Use Authorization: Bearer YOUR_API_KEY.',headers={'WWW-Authenticate':'Bearer'})
    token=header[7:]
    if len(token)>150:raise HTTPException(401,'Invalid API key.',headers={'WWW-Authenticate':'Bearer'})
    key=await F.S.db.ffm_api_keys.find_one({'token_hash':F.digest(token),'revoked_at':{'$exists':False},'expires_at':{'$gt':F.now().isoformat()}},{'_id':0})
    if not key:raise HTTPException(401,'Invalid, expired or revoked API key.',headers={'WWW-Authenticate':'Bearer'})
    owner=await F.S.db.ffm_users.find_one({'id':key['owner_id']},{'_id':0})
    if not owner:raise HTTPException(401,'API key owner is unavailable.')
    require_access(owner)
    if scope not in key['scopes']:raise HTTPException(403,'API key is missing required scope: '+scope)
    workspace=request.headers.get('x-ffm-workspace','').strip() or owner['id']
    if workspace!=owner['id'] and not await F.S.db.ffm_artist_folders.find_one({'id':workspace,'owner_id':owner['id'],'archived':{'$ne':True}},{'id':1}):raise HTTPException(404,'Workspace not found.')
    if key.get('workspace_ids') and workspace not in key['workspace_ids']:raise HTTPException(403,'This API key is restricted to specific artist folders. Set X-FFM-Workspace to an allowed folder ID.')
    stamp=F.now();minute=int(stamp.timestamp())//60;remaining=0
    for bucket,limit,seconds in [('minute:'+str(minute),60,60),('day:'+stamp.date().isoformat(),10000,86400)]:
        usage_query={'_id':key['id']+':'+bucket}
        try:
            usage=await F.S.db.ffm_api_usage.find_one_and_update(usage_query,{'$inc':{'count':1},'$setOnInsert':{'expires_at':stamp+timedelta(days=2)}},upsert=True,return_document=F.ReturnDocument.AFTER)
        except DuplicateKeyError:
            # Another worker inserted this new quota bucket concurrently.
            usage=await F.S.db.ffm_api_usage.find_one_and_update(usage_query,{'$inc':{'count':1}},return_document=F.ReturnDocument.AFTER)
            if usage is None:raise HTTPException(503,'Request allowance temporarily unavailable.',headers={'Retry-After':'5'})
        if usage['count']>limit:raise HTTPException(429,'API request allowance exceeded.',headers={'Retry-After':str(seconds),'X-RateLimit-Limit':str(limit),'X-RateLimit-Remaining':'0'})
        if seconds==60:remaining=limit-usage['count']
    request.state.ffm_api_user={**owner,'_id':owner['id'],'role':'artist'}
    request.state.ffm_api_key=key
    request.state.ffm_api_workspace=workspace
    request.state.ffm_api_remaining=remaining
    await F.S.db.ffm_api_keys.update_one({'id':key['id']},{'$set':{'last_used_at':stamp.isoformat()}})
    return key

def access(scope):
    async def dependency(request:Request,response:Response):
        key=await authenticate(request,scope)
        response.headers['X-RateLimit-Limit']='60';response.headers['X-RateLimit-Remaining']=str(request.state.ffm_api_remaining)
        return key
    dependency.ffm_scope=scope
    return dependency

class LinkInput(C.CampaignInput):
    model_config=ConfigDict(extra='forbid')

class LinkOutput(BaseModel):
    model_config=ConfigDict(extra='allow')
    id:str
    slug:str
    title:str
    artist_name:str
    release_date:str
    public_url:str
    platform_links:dict[str,str]=Field(default_factory=dict)
    active:bool|None=False
    archived:bool|None=False
    upc:str|None=''
    artwork_url:str|None=''
    description:str|None=''
    page_settings:C.CampaignPageSettings|None=None
    signups:int=0
    spotify_connected:int=0
    spotify_saved:int=0

class LinkList(BaseModel):
    items:list[LinkOutput]
    total:int
    limit:int
    offset:int
    next_offset:int|None=None

class FolderOutput(BaseModel):
    model_config=ConfigDict(extra='allow')
    id:str
    name:str
    owner_id:str
    created_at:str|None=None

class FolderList(BaseModel):
    items:list[FolderOutput]
    total:int
    limit:int
    offset:int
    next_offset:int|None=None

async def idempotent(request,operation):
    token=request.headers.get('idempotency-key','')
    if not token:return await operation()
    if not 8<=len(token)<=128:raise HTTPException(422,'Idempotency-Key must contain 8–128 characters.')
    key=request.state.ffm_api_key
    identity=F.digest(key['id']+':'+request.method+':'+request.url.path+':'+request.state.ffm_api_workspace+':'+token)
    body=await request.body()
    try:body=json.dumps(json.loads(body),sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    except (ValueError,TypeError):pass
    fingerprint=hashlib.sha256(body).hexdigest()
    query={'_id':identity}
    try:await F.S.db.ffm_api_idempotency.insert_one({'_id':identity,'fingerprint':fingerprint,'status':'pending','expires_at':F.now()+timedelta(days=1)})
    except DuplicateKeyError:
        existing=await F.S.db.ffm_api_idempotency.find_one(query)
        if not existing or existing['fingerprint']!=fingerprint:raise HTTPException(409,'Idempotency-Key was already used for different request data.')
        if existing['status']!='complete':raise HTTPException(409,'This request is processing or its outcome needs verification. Keep the same key; check the resource list or contact support before creating another request.',headers={'Retry-After':'5'})
        return existing['result']
    try:
        result=await operation()
        await F.S.db.ffm_api_idempotency.update_one(query,{'$set':{'status':'complete','result':result}})
        return result
    except HTTPException as exc:
        # Only definite validation/access failures permit another attempt. An
        # uncertain storage failure must retain its marker to prevent duplicates.
        if 400<=exc.status_code<500:await F.S.db.ffm_api_idempotency.delete_one(query)
        raise

@v1.get('/links',response_model=LinkList,summary='List links in one workspace')
async def list_links(request:Request,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0,le=100000),key=Depends(access('links.read'))):
    user=await F.workspace_user(request);query={'owner_key':user['id']}
    rows=await F.S.db.ffm_presave_campaigns.find(query,{'_id':0}).sort([('created_at',-1),('id',1)]).skip(offset).limit(limit).to_list(limit)
    total=await F.S.db.ffm_presave_campaigns.count_documents(query)
    return {'items':[await C.artist_data(row) for row in rows],'total':total,'limit':limit,'offset':offset,'next_offset':offset+len(rows) if offset+len(rows)<total else None}

@v1.post('/links',status_code=201,response_model=LinkOutput,summary='Create a pre-save or released-music link')
async def create_link(data:LinkInput,request:Request,key=Depends(access('links.write'))):
    return await idempotent(request,lambda:C.create_campaign(data,request))

@v1.get('/links/{link_id}',response_model=LinkOutput,summary='Read an owned link')
async def get_link(link_id:str,request:Request,key=Depends(access('links.read'))):return await C.get_campaign(link_id,request)

@v1.put('/links/{link_id}',response_model=LinkOutput,summary='Replace editable fields of an owned link')
async def update_link(link_id:str,data:LinkInput,request:Request,key=Depends(access('links.write'))):return await C.update_campaign(link_id,data,request)

@v1.get('/folders',response_model=FolderList,summary='List accessible artist folders')
async def list_folders(request:Request,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0,le=100000),key=Depends(access('folders.read'))):
    query={'owner_id':key['owner_id'],'archived':{'$ne':True}}
    if key.get('workspace_ids'):query['id']={'$in':key['workspace_ids']}
    total=await F.S.db.ffm_artist_folders.count_documents(query)
    rows=await F.S.db.ffm_artist_folders.find(query,{'_id':0}).sort([('created_at',-1),('id',1)]).skip(offset).limit(limit).to_list(limit)
    return {'items':rows,'total':total,'limit':limit,'offset':offset,'next_offset':offset+len(rows) if offset+len(rows)<total else None}

@v1.post('/folders',status_code=201,response_model=FolderOutput,summary='Create an artist folder')
async def create_folder(data:B.FolderInput,request:Request,key=Depends(access('folders.write'))):
    if key.get('workspace_ids'):raise HTTPException(403,'A folder-restricted key cannot create new artist folders.')
    return await idempotent(request,lambda:B.create_folder(data,request))

@v1.get('/bio',summary='Read the selected workspace artist bio')
async def get_bio(request:Request,key=Depends(access('bios.read'))):return await Bio.get_my_bio_links(request)

class BioInput(Bio.BioLinksProfileUpdate):
    model_config=ConfigDict(extra='forbid')

@v1.put('/bio',summary='Update the selected workspace artist bio')
async def save_bio(data:BioInput,request:Request,key=Depends(access('bios.write'))):return await Bio.save_my_bio_links(data,request)

class SignupStats(BaseModel):
    signups:int=0
    spotify_connected:int=0
    spotify_saved:int=0

class AnalyticsOutput(BaseModel):
    model_config=ConfigDict(extra='allow')
    workspace_id:str
    generated_at:str
    visits:int
    clicks:int
    unique_visitors:int
    conversions:int
    ctr:float
    history_days:int
    plan_history_days:int
    presaves:SignupStats
    campaigns:list[dict]
    services:dict[str,int]
    referrers:dict[str,int]
    channels:dict[str,int]
    timeline:list[dict]
    bio:dict[str,int]
    totals:dict[str,int]

@v1.get('/analytics',response_model=AnalyticsOutput,summary='Read workspace or campaign traffic and pre-save statistics')
async def analytics(request:Request,days:int=Query(0,ge=0,le=3650),campaign_id:str='',key=Depends(access('analytics.read'))):
    result=await F.analytics(request,days,campaign_id)
    user=await F.workspace_user(request)
    query={'owner_key':user['id']}
    if campaign_id:query['id']=campaign_id
    since=(F.now()-timedelta(days=result['history_days'])).isoformat() if result['history_days'] else None
    conditions=[{'$eq':['$campaign_id','$$campaign']}]
    if since:conditions.append({'$gte':['$created_at',since]})
    pipeline=[{'$match':query},{'$lookup':{'from':'ffm_presave_campaign_signups','let':{'campaign':'$id'},'pipeline':[
        {'$match':{'$expr':{'$and':conditions}}},
        {'$group':{'_id':None,'signups':{'$sum':1},'spotify_connected':{'$sum':{'$cond':[{'$ifNull':['$refresh_token_encrypted',False]},1,0]}},'spotify_saved':{'$sum':{'$cond':[{'$ifNull':['$spotify_saved_at',False]},1,0]}}}}
    ],'as':'signup_stats'}},{'$project':{'_id':0,'id':1,'title':1,'signup_stats':1}}]
    rows=await F.S.db.ffm_presave_campaigns.aggregate(pipeline,maxTimeMS=15000).to_list(None)
    presaves={'signups':0,'spotify_connected':0,'spotify_saved':0}
    campaigns={row['id']:row for row in result['campaigns']}
    for row in rows:
        counts={name:int((row['signup_stats'][0] if row['signup_stats'] else {}).get(name,0)) for name in presaves}
        for name,value in counts.items():presaves[name]+=value
        item=campaigns.setdefault(row['id'],{'id':row['id'],'title':row.get('title','Campaign'),'visits':0,'clicks':0,'unique_visitors':0,'conversions':0,'ctr':0})
        item.update(counts)
    return {**result,'workspace_id':user['id'],'generated_at':F.now().isoformat(),'presaves':presaves,'campaigns':list(campaigns.values())}


@v1.get('/openapi.json',include_in_schema=False)
async def schema():
    schema=get_openapi(title='TRB Links Company API',version='1.0.0',description='Enterprise-only company automation for TRB Links. Enable the account API switch, create a scoped key in Developers, and use bearer authentication. Team and billing administration are intentionally excluded.',routes=[route for route in F.router.routes if route.path.startswith('/api/ffm/v1/')],servers=[{'url':F.ORIGIN}])
    schema.setdefault('components',{})['securitySchemes']={'CompanyApiKey':{'type':'http','scheme':'bearer','bearerFormat':'trb_ffm_live_…'}}
    for path,methods in schema['paths'].items():
        for method,operation in methods.items():
            if method not in {'get','post','put','patch','delete'}:continue
            operation['security']=[{'CompanyApiKey':[]}]
            route=next((v for v in F.router.routes if v.path==path and method.upper() in v.methods),None)
            required=next((getattr(d.call,'ffm_scope',None) for d in route.dependant.dependencies if getattr(d.call,'ffm_scope',None)),None) if route else None
            if required:operation['x-required-scope']=required
            operation.setdefault('parameters',[]).append({'name':'X-FFM-Workspace','in':'header','required':False,'description':'Owned artist folder ID. Omit for the account workspace. Required for folder-restricted keys.','schema':{'type':'string'}})
            if method=='post':operation['parameters'].append({'name':'Idempotency-Key','in':'header','required':False,'description':'8–128 characters. Repeated identical POST requests replay the same result for 24 hours.','schema':{'type':'string'}})
            for status,description in [('401','Invalid, expired or revoked key'),('403','Enterprise/API switch, scope or workspace access denied'),('404','Owned resource not found'),('409','Address conflict, locked music identity or conflicting idempotency key'),('429','Rate limit exceeded; respect Retry-After'),('503','Temporary storage failure; respect Retry-After and retain the same idempotency key')]:operation.setdefault('responses',{})[status]={'description':description}
    return schema

router.include_router(v1)
