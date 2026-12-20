"""Verified public-only custom domains. No account sessions are served on customer hosts."""
import asyncio,ipaddress,re,secrets,uuid
from datetime import timedelta
from urllib.parse import quote
from fastapi import APIRouter,HTTPException,Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel,ConfigDict,Field,field_validator
from pymongo.errors import DuplicateKeyError
from . import ffm_site as F,ffm_business as B
router=APIRouter()
DOMAIN_PLANS={'pro':1,'pro_marketer':5,'enterprise':25}

def hostname(value):
    value=value.strip().rstrip('.').lower()
    try:value=value.encode('idna').decode('ascii')
    except UnicodeError:raise ValueError('Enter a valid domain name.')
    if len(value)>253 or len(value.split('.'))<2 or not all(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?',part) for part in value.split('.')):raise ValueError('Enter a hostname without https:// or a path.')
    try:ipaddress.ip_address(value);raise ValueError('Use a domain name, not an IP address.')
    except ValueError as exc:
        if str(exc).startswith('Use a domain'):raise
    if value.endswith(('.localhost','.local','.internal','.therecordbase.com')) or value in {'therecordbase.com','localhost'}:raise ValueError('Choose your own public domain.')
    return value

class DomainInput(BaseModel):
    model_config=ConfigDict(extra='forbid')
    hostname:str=Field(max_length=253)
    @field_validator('hostname')
    @classmethod
    def host(cls,value):return hostname(value)

async def eligible(request):
    actor=await F.current_user(request);F.require_publish(actor)
    if F.plan_id(actor) not in DOMAIN_PLANS:raise HTTPException(403,'Custom domains require Pro Artist, Pro Marketer or Enterprise.')
    user=await B.context(request)
    if user.get('_workspace_role','owner')!='owner' or user.get('_account_id',actor['id'])!=actor['id']:raise HTTPException(403,'Only the account owner can manage domains.')
    return actor,user

def display(row):
    return {k:v for k,v in row.items() if k in {'id','hostname','workspace_id','status','verification_token','last_error','created_at','verified_at','activated_at'}}

@router.get('/domains')
async def domains(request:Request):
    actor=await F.current_user(request)
    return {'eligible':F.plan_id(actor) in DOMAIN_PLANS,'limit':DOMAIN_PLANS.get(F.plan_id(actor),0),'items':[display(row) for row in await F.S.db.ffm_domains.find({'account_id':actor['id'],'status':{'$ne':'removed'}},{'_id':0}).sort('created_at',-1).to_list(100)]}

@router.post('/domains')
async def add_domain(data:DomainInput,request:Request):
    actor,user=await eligible(request)
    async with B.owner_lock(actor['id']):
        if await F.S.db.ffm_domains.count_documents({'account_id':actor['id'],'status':{'$ne':'removed'}})>=DOMAIN_PLANS[F.plan_id(actor)]:raise HTTPException(403,'Your custom-domain allowance is in use.')
        row={'id':uuid.uuid4().hex,'hostname':data.hostname,'workspace_id':user['id'],'account_id':actor['id'],'status':'pending_dns','verification_token':'trb-links-'+secrets.token_urlsafe(24),'created_at':F.now().isoformat()}
        try:await F.S.db.ffm_domains.insert_one(row)
        except DuplicateKeyError:raise HTTPException(409,'That domain is already registered. Contact support if ownership changed.')
    return display(row)

async def dns_proof(row):
    import dns.asyncresolver
    async def resolve(name,kind):
        try:return await dns.asyncresolver.resolve(name,kind,lifetime=5)
        except Exception:return []
    txt,cname=await asyncio.gather(resolve('_trb-links.'+row['hostname'],'TXT'),resolve(row['hostname'],'CNAME'))
    proven=any(b''.join(answer.strings).decode()==row['verification_token'] for answer in txt)
    pointed=any(str(answer.target).rstrip('.').lower()=='ffm.therecordbase.com' for answer in cname)
    return proven and pointed

@router.post('/domains/{domain_id}/verify')
async def verify_domain(domain_id:str,request:Request):
    actor,user=await eligible(request)
    row=await F.S.db.ffm_domains.find_one({'id':domain_id,'account_id':actor['id'],'status':{'$ne':'removed'}},{'_id':0})
    if not row:raise HTTPException(404,'Domain not found.')
    await F.throttle(request,'domain-verify:'+actor['id'],12,3600)
    if not await dns_proof(row):raise HTTPException(422,'The TXT verification record and CNAME to ffm.therecordbase.com are not visible yet. Check your DNS records and retry.')
    changes={'verified_at':F.now().isoformat(),'last_error':''}
    if row['status']!='active':changes['status']='dns_verified'
    await F.S.db.ffm_domains.update_one({'id':row['id'],'account_id':actor['id']},{'$set':changes})
    return {**display(row),**changes}

@router.delete('/domains/{domain_id}')
async def remove_domain(domain_id:str,request:Request):
    actor=await F.current_user(request)
    await F.S.db.ffm_domains.update_one({'id':domain_id,'account_id':actor['id']},{'$set':{'status':'removed','removed_at':F.now().isoformat()}})
    return {'ok':True}

@router.get('/public/domain/{host}/{path:path}',include_in_schema=False)
async def domain_page(host:str,path:str,request:Request):
    try:host=hostname(host)
    except ValueError:raise HTTPException(404,'Domain not found.')
    row=await F.S.db.ffm_domains.find_one({'hostname':host,'status':'active'},{'_id':0})
    owner=await B.resolve_owner(row['workspace_id']) if row else None
    if not owner or F.plan_id(owner) not in DOMAIN_PLANS or owner.get('status')!='active' or not owner.get('email_verified'):raise HTTPException(404,'This custom domain is unavailable.')
    path=path.strip('/')
    if path.startswith('p/') and path.count('/')==1:
        campaign=await F.S.db.ffm_presave_campaigns.find_one({'slug':path[2:],'owner_key':row['workspace_id'],'active':True},{'_id':0})
        if not campaign:raise HTTPException(404,'Page not found.')
        response=await F.public_page_html('campaign',campaign['slug'])
        response.body=response.body.replace(F.ORIGIN.encode(),('https://'+host).encode());response.headers['content-length']=str(len(response.body));return response
    profile=await F.S.db.ffm_bio_links.find_one({'owner_key':row['workspace_id'],'active':True},{'_id':0})
    if profile and (not path or path=='@'+profile['slug']):
        response=await F.public_page_html('bio',profile['slug'])
        response.body=response.body.replace(F.ORIGIN.encode(),('https://'+host).encode());response.headers['content-length']=str(len(response.body));return response
    raise HTTPException(404,'Page not found.')

@router.get('/public/domain-config/{host}')
async def domain_config(host:str):
    try:host=hostname(host)
    except ValueError:raise HTTPException(404,'Domain not found.')
    row=await F.S.db.ffm_domains.find_one({'hostname':host,'status':'active'},{'_id':0})
    owner=await B.resolve_owner(row['workspace_id']) if row else None
    if not owner or F.plan_id(owner) not in DOMAIN_PLANS or owner.get('status')!='active' or not owner.get('email_verified'):raise HTTPException(404,'Domain unavailable.')
    bio=await F.S.db.ffm_bio_links.find_one({'owner_key':row['workspace_id'],'active':True},{'slug':1})
    return {'bio_handle':'@'+bio['slug'] if bio else None}
