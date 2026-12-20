import os
from dataclasses import dataclass, fields
from pathlib import Path
from urllib.parse import urlparse


@dataclass
class Settings:
    environment: str = 'development'
    database_url: str = 'sqlite+aiosqlite:///./.runtime/assistant.db'
    public_url: str = 'http://127.0.0.1:8097'
    demo: bool = False
    encryption_key: str = ''
    twilio_account_sid: str = ''
    twilio_auth_token: str = ''
    twilio_number: str = ''
    sendblue_key: str = ''
    sendblue_secret: str = ''
    sendblue_webhook_secret: str = ''
    sendblue_webhook_header: str = 'sb-signing-secret'
    sendblue_number: str = ''
    openai_key: str = ''
    openai_model: str = 'gpt-6-luna'
    openai_verified: bool = False
    google_client_id: str = ''
    google_client_secret: str = ''
    sms_registered: bool = False
    backup_configured: bool = False
    integrations_reviewed: bool = False

    @classmethod
    def from_env(cls):
        settings = cls()
        for field in fields(settings):
            value = os.getenv('ASSISTANT_' + field.name.upper())
            if value is not None:
                setattr(settings, field.name, value.lower() == 'true' if field.type is bool else value)
        settings.public_url = settings.public_url.rstrip('/')
        settings.validate()
        return settings

    def validate(self):
        if self.openai_model != 'gpt-6-luna':
            raise ValueError('Changing the approved model requires a pricing and adapter review')
        if self.encryption_key:
            from cryptography.fernet import Fernet
            Fernet(self.encryption_key.encode())
        if self.demo and any((self.openai_key, self.twilio_auth_token, self.sendblue_secret, self.google_client_secret)):
            raise ValueError('Demo mode cannot be combined with live provider credentials')
        if self.environment == 'production':
            if self.demo or not self.encryption_key:
                raise ValueError('Production requires encryption and forbids demo mode')
            if not self.database_url.startswith('postgresql+asyncpg://'):
                raise ValueError('Production requires PostgreSQL')
            if urlparse(self.public_url).scheme != 'https':
                raise ValueError('Production requires an HTTPS public URL')
        if self.database_url.startswith('sqlite'):
            Path('.runtime').mkdir(exist_ok=True)

