from __future__ import annotations

from functools import lru_cache
from urllib.parse import urlparse

from pydantic import Field, SecretStr, model_validator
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
    action_token_secret: str | None = Field(
        default=None, min_length=32, alias="CRM_ACTION_TOKEN_SECRET"
    )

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
    public_write_window_seconds: int = Field(
        default=3_600, ge=60, le=86_400, alias="CRM_PUBLIC_WRITE_WINDOW_SECONDS"
    )
    public_write_ip_limit: int = Field(
        default=30, ge=1, le=10_000, alias="CRM_PUBLIC_WRITE_IP_LIMIT"
    )
    public_write_identity_limit: int = Field(
        default=6, ge=1, le=1_000, alias="CRM_PUBLIC_WRITE_IDENTITY_LIMIT"
    )

    # CRM subscription billing uses a completely independent Stripe account/key.
    # SecretStr prevents accidental disclosure through settings repr/debug output.
    stripe_restricted_key: SecretStr | None = Field(
        default=None, alias="CRM_STRIPE_RESTRICTED_KEY"
    )
    stripe_webhook_secret: SecretStr | None = Field(
        default=None, alias="CRM_STRIPE_WEBHOOK_SECRET"
    )
    stripe_api_version: str = Field(
        default="2026-06-24.dahlia", alias="CRM_STRIPE_API_VERSION"
    )
    stripe_product_starter: str | None = Field(
        default=None, alias="CRM_STRIPE_PRODUCT_STARTER"
    )
    stripe_product_pro: str | None = Field(default=None, alias="CRM_STRIPE_PRODUCT_PRO")
    stripe_product_agency: str | None = Field(
        default=None, alias="CRM_STRIPE_PRODUCT_AGENCY"
    )
    stripe_product_enterprise: str | None = Field(
        default=None, alias="CRM_STRIPE_PRODUCT_ENTERPRISE"
    )
    stripe_price_starter_monthly: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_STARTER_MONTHLY"
    )
    stripe_price_starter_annual: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_STARTER_ANNUAL"
    )
    stripe_price_pro_monthly: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_PRO_MONTHLY"
    )
    stripe_price_pro_annual: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_PRO_ANNUAL"
    )
    stripe_price_agency_monthly: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_AGENCY_MONTHLY"
    )
    stripe_price_agency_annual: str | None = Field(
        default=None, alias="CRM_STRIPE_PRICE_AGENCY_ANNUAL"
    )
    stripe_checkout_success_url: str | None = Field(
        default=None, alias="CRM_STRIPE_CHECKOUT_SUCCESS_URL"
    )
    stripe_checkout_cancel_url: str | None = Field(
        default=None, alias="CRM_STRIPE_CHECKOUT_CANCEL_URL"
    )
    stripe_portal_return_url: str | None = Field(
        default=None, alias="CRM_STRIPE_PORTAL_RETURN_URL"
    )
    stripe_enterprise_sales_url: str | None = Field(
        default=None, alias="CRM_STRIPE_ENTERPRISE_SALES_URL"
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
        if self.stripe_api_version != "2026-06-24.dahlia":
            raise ValueError("CRM_STRIPE_API_VERSION must be 2026-06-24.dahlia")

        configured_products = [
            value for value in self.stripe_product_ids.values() if value is not None
        ]
        configured_prices = [
            value for value in self.stripe_price_ids.values() if value is not None
        ]
        if len(configured_products) != len(set(configured_products)):
            raise ValueError("CRM Stripe product IDs must be unique")
        if len(configured_prices) != len(set(configured_prices)):
            raise ValueError("CRM Stripe price IDs must be unique")
        if self.environment.lower() == "production":
            if not self.cookie_secure:
                raise ValueError("CRM_COOKIE_SECURE must be true in production")
            if not self.redis_url:
                raise ValueError("CRM_REDIS_URL is required in production")
            if not self.action_token_secret:
                raise ValueError("CRM_ACTION_TOKEN_SECRET is required in production")
            if self.action_token_secret in {self.jwt_secret, self.refresh_secret}:
                raise ValueError("CRM action token signing secret must be independent")
            forbidden = ("replace", "change_me", "placeholder", "example")
            for secret in (
                self.jwt_secret,
                self.refresh_secret,
                self.action_token_secret or "",
            ):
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
            if not self.stripe_billing_configured:
                raise ValueError(
                    "Production CRM Stripe billing credentials, catalog IDs, and URLs are required"
                )
            stripe_key = self.stripe_restricted_key.get_secret_value()
            webhook_secret = self.stripe_webhook_secret.get_secret_value()
            stripe_values = [
                stripe_key,
                webhook_secret,
                *configured_products,
                *configured_prices,
                *self.stripe_return_urls,
            ]
            if any(
                marker in value.lower()
                for value in stripe_values
                for marker in forbidden
            ):
                raise ValueError("Production CRM Stripe configuration contains placeholders")
            if not stripe_key.startswith("rk_live_"):
                raise ValueError("Production CRM Stripe billing must use a live restricted key")
            if not webhook_secret.startswith("whsec_"):
                raise ValueError("CRM_STRIPE_WEBHOOK_SECRET must be a Stripe signing secret")
            for product_id in configured_products:
                if not product_id.startswith("prod_"):
                    raise ValueError("CRM Stripe product IDs must start with prod_")
            for price_id in configured_prices:
                if not price_id.startswith("price_"):
                    raise ValueError("CRM Stripe price IDs must start with price_")
            for url in self.stripe_return_urls:
                parsed = urlparse(url)
                if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password:
                    raise ValueError("Production CRM Stripe return URLs must be HTTPS URLs")
        elif self.stripe_restricted_key and self.stripe_restricted_key.get_secret_value().startswith(
            "rk_live_"
        ):
            raise ValueError("Live Stripe keys are forbidden outside production")
        return self

    @property
    def allowed_origins(self) -> list[str]:
        return [
            value.strip()
            for value in self.allowed_origins_csv.split(",")
            if value.strip()
        ]

    @property
    def stripe_product_ids(self) -> dict[str, str | None]:
        return {
            "starter": self.stripe_product_starter,
            "pro": self.stripe_product_pro,
            "agency": self.stripe_product_agency,
            "enterprise": self.stripe_product_enterprise,
        }

    @property
    def stripe_price_ids(self) -> dict[tuple[str, str], str | None]:
        return {
            ("starter", "monthly"): self.stripe_price_starter_monthly,
            ("starter", "annual"): self.stripe_price_starter_annual,
            ("pro", "monthly"): self.stripe_price_pro_monthly,
            ("pro", "annual"): self.stripe_price_pro_annual,
            ("agency", "monthly"): self.stripe_price_agency_monthly,
            ("agency", "annual"): self.stripe_price_agency_annual,
        }

    @property
    def stripe_return_urls(self) -> list[str]:
        return [
            value
            for value in (
                self.stripe_checkout_success_url,
                self.stripe_checkout_cancel_url,
                self.stripe_portal_return_url,
                self.stripe_enterprise_sales_url,
            )
            if value is not None
        ]

    @property
    def stripe_billing_configured(self) -> bool:
        required: list[object | None] = [
            self.stripe_restricted_key,
            self.stripe_webhook_secret,
            *self.stripe_product_ids.values(),
            *self.stripe_price_ids.values(),
            self.stripe_checkout_success_url,
            self.stripe_checkout_cancel_url,
            self.stripe_portal_return_url,
            self.stripe_enterprise_sales_url,
        ]
        def configured(value: object | None) -> bool:
            if isinstance(value, SecretStr):
                return bool(value.get_secret_value().strip())
            if isinstance(value, str):
                return bool(value.strip())
            return value is not None

        return all(configured(value) for value in required)


@lru_cache
def get_settings() -> Settings:
    return Settings()
