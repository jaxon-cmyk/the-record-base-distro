#!/usr/bin/env python3
"""Unprivileged reconciler for verified TRB Links domains; never executes user shell text."""
import asyncio,hashlib,os,subprocess,sys
from pathlib import Path
from types import SimpleNamespace
from dotenv import dotenv_values
from motor.motor_asyncio import AsyncIOMotorClient
ROOT=Path('/home/ubuntu/the-record-base-distro');sys.path.insert(0,str(ROOT))
from backend import ffm_site as F,ffm_domains as D
WEBROOT='/var/www/certbot'

def run(*args):subprocess.run(args,check=True,timeout=180,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)

async def main():
    assert os.geteuid()!=0,'Run as the application user, using the restricted root-owned domain helper.'
    cfg=dotenv_values('/etc/therecordbase/backend.env');client=AsyncIOMotorClient(cfg['MONGO_URL']);db=client[cfg['DB_NAME']];F.S=SimpleNamespace(db=db)
    try:
        rows=await db.ffm_domains.find({'status':{'$in':['dns_verified','active','removed','tls_error']}},{'_id':0}).to_list(1000)
        for row in rows:
            host=D.hostname(row['hostname']);tag='trb-links-'+hashlib.sha256(host.encode()).hexdigest()[:20]
            path=Path('/etc/nginx/sites-available')/(tag+'.conf');enabled=Path('/etc/nginx/sites-enabled')/path.name
            owner=await D.B.resolve_owner(row['workspace_id'])
            if row['status']=='removed' or not owner or F.plan_id(owner) not in D.DOMAIN_PLANS or owner.get('status')!='active':
                run('sudo','/usr/local/sbin/trb-ffm-domain','remove',host)
                continue
            if row['status']=='active' and enabled.is_symlink():continue
            if not await D.dns_proof(row):continue
            try:
                run('sudo','/usr/local/sbin/trb-ffm-domain','provision',host,row['verification_token'])
                await db.ffm_domains.update_one({'id':row['id'],'status':{'$ne':'removed'}},{'$set':{'status':'active','activated_at':F.now().isoformat(),'last_error':''}})
            except Exception:
                await db.ffm_domains.update_one({'id':row['id'],'status':{'$ne':'removed'}},{'$set':{'status':'tls_error','last_error':'Certificate setup could not finish. We will retry after the DNS records are checked.'}})
    finally:client.close()
if __name__=='__main__':asyncio.run(main())
