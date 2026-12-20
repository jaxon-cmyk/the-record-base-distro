import argparse
import asyncio
import getpass
from cryptography.fernet import Fernet
from sqlalchemy import select
from .config import Settings
from .core import passwords, valid_email
from .models import Base, User, database
from .providers import Providers


async def execute(args):
    cfg = Settings.from_env()
    if args.command == 'verify-model':
        if not cfg.openai_key:
            raise SystemExit('Set ASSISTANT_OPENAI_KEY in the isolated app environment first')
        remote = Providers(cfg)
        try:
            result = await remote.http.get('https://api.openai.com/v1/models/' + cfg.openai_model,
                headers={'Authorization': 'Bearer ' + cfg.openai_key})
            if result.status_code != 200 or result.json().get('id') != cfg.openai_model:
                raise SystemExit('Approved model is unavailable; live AI remains disabled')
            print('Model access verified. Set ASSISTANT_OPENAI_VERIFIED=true. A live contract smoke test is still required before beta access.')
        finally:
            await remote.close()
        return
    engine, factory = database(cfg.database_url)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        async with factory() as s:
            if (await s.execute(select(User).where(User.admin == True))).scalars().first():
                raise SystemExit('An owner already exists; no credentials were changed')
            password = getpass.getpass('Owner password (12+ characters): ')
            if len(password) < 12 or password != getpass.getpass('Confirm password: '):
                raise SystemExit('Passwords must match and contain at least 12 characters')
            s.add(User(email=valid_email(args.email), name=args.name, password=passwords.hash(password), admin=True))
            await s.commit()
            print('Owner created. Sign in through the portal.')
    finally:
        await engine.dispose()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest='command', required=True)
    owner = sub.add_parser('create-owner')
    owner.add_argument('--email', required=True)
    owner.add_argument('--name', default='Owner')
    sub.add_parser('verify-model')
    asyncio.run(execute(parser.parse_args()))
