from __future__ import annotations

from functools import lru_cache
from urllib.parse import urlparse

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """CRM-only configuration.

    Required credentials deliberately have no defaults and do not reference any
    TRB environment variables.  Starting the service without an isolated CRM
    database and signing keys is therefore a hard failure.
    """

    model_config = SettingsConfigDict(
        env_file=".env.crm",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    environment: str = Field(default="development", alias="CRM_ENVIRONMENT")
    database_url: str = Field(alias="CRM_DATABASE_URL")
    redis_url: str | None = Field(default=None, alias="CRM_REDIS_URL")
    jwt_secret: str = Field(min_length=32, alias="CRM_JWT_SECRET")
    refresh_secret: str = Field(min_length=32, alias="CRM_REFRESH_SECRET")

    cookie_secure: bool = Field(default=True, alias="CRM_COOKIE_SECURE")
    cookie_samesite: str = Field(default="lax", alias="CRM_COOKIE_SAMESITE")
    access_token_ttl_seconds: int = Field(
        default=900, ge=300, le=86_400, alias="CRM_ACCESS_TOKEN_TTL_SECONDS"
    )
    refresh_token_ttl_seconds: int = Field(
        default=2_592_000,
        ge=86_400,
        le=31_536_000,
        alias="CRM_REFRESH_TOKEN_TTL_SECONDS",
    )
    allowed_origins_csv: str = Field(default="", alias="CRM_ALLOWED_ORIGINS")
    login_attempt_limit: int = Field(
        default=8, ge=2, le=100, alias="CRM_LOGIN_ATTEMPT_LIMIT"
    )
    login_ip_attempt_limit: int = Field(
        default=60, ge=5, le=1_000, alias="CRM_LOGIN_IP_ATTEMPT_LIMIT"
    )
    login_window_seconds: int = Field(
        default=900, ge=60, le=86_400, alias="CRM_LOGIN_WINDOW_SECONDS"
    )
    signup_attempt_limit: int = Field(
        default=5, ge=1, le=100, alias="CRM_SIGNUP_ATTEMPT_LIMIT"
    )
    signup_window_seconds: int = Field(
        default=3_600, ge=60, le=86_400, alias="CRM_SIGNUP_WINDOW_SECONDS"
    )
    password_hash_concurrency: int = Field(
        default=4, ge=1, le=16, alias="CRM_PASSWORD_HASH_CONCURRENCY"
    )

    @model_validator(mode="after")
    def validate_isolation(self) -> "Settings":
        allowed_samesite = {"lax", "strict", "none"}
        self.cookie_samesite = self.cookie_samesite.lower()
        if self.cookie_samesite not in allowed_samesite:
            raise ValueError("CRM_COOKIE_SAMESITE must be lax, strict, or none")
        if self.cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("SameSite=None cookies must be secure")
        if self.environment.lower() != "test" and not self.database_url.startswith(
            "postgresql+asyncpg://"
        ):
            raise ValueError(
                "CRM_DATABASE_URL must use postgresql+asyncpg outside the test environment"
            )
        if self.jwt_secret == self.refresh_secret:
            raise ValueError("CRM signing secrets must be different")
        if self.environment.lower() == "production":
            if not self.cookie_secure:
                raise ValueError("CRM_COOKIE_SECURE must be true in production")
            if not self.redis_url:
                raise ValueError("CRM_REDIS_URL is required in production")
            forbidden = ("replace", "change_me", "placeholder", "example")
            for secret in (self.jwt_secret, self.refresh_secret):
                lowered = secret.lower()
                if any(marker in lowered for marker in forbidden) or len(set(secret)) < 12:
                    raise ValueError(
                        "Production CRM signing secrets must be high-entropy generated values"
                    )
            for origin in self.allowed_origins:
                parsed = urlparse(origin)
                if (
                    origin == "*"
                    or parsed.scheme != "https"
                    or not parsed.netloc
                    or parsed.username
                    or parsed.password
                    or parsed.path not in {"", "/"}
                    or parsed.params
                    or parsed.query
                    or parsed.fragment
                ):
                    raise ValueError(
                        "Production CRM CORS origins must be explicit HTTPS origins"
                    )
        return self

    @property
    def allowed_origins(self) -> list[str]:
        return [
            value.strip()
            for value in self.allowed_origins_csv.split(",")
            if value.strip()
        ]


@lru_cache
def get_settings() -> Settings:
    return Settings()
