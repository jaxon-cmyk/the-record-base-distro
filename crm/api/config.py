from __future__ import annotations

import base64
from functools import lru_cache
import json
import re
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
    app_version: str = Field(
        default="development",
        min_length=1,
        max_length=128,
        alias="CRM_APP_VERSION",
    )
    database_url: str = Field(alias="CRM_DATABASE_URL")
    worker_database_url: str | None = Field(
        default=None, alias="CRM_WORKER_DATABASE_URL"
    )
    redis_url: str | None = Field(default=None, alias="CRM_REDIS_URL")
    temporal_address: str | None = Field(default=None, alias="CRM_TEMPORAL_ADDRESS")
    temporal_namespace: str = Field(default="default", alias="CRM_TEMPORAL_NAMESPACE")
    temporal_task_queue: str = Field(
        default="crm-primary", alias="CRM_TEMPORAL_TASK_QUEUE"
    )
    worker_enabled: bool = Field(default=True, alias="CRM_WORKER_ENABLED")
    jwt_secret: str = Field(min_length=32, alias="CRM_JWT_SECRET")
    refresh_secret: str = Field(min_length=32, alias="CRM_REFRESH_SECRET")
    action_token_secret: str | None = Field(
        default=None, min_length=32, alias="CRM_ACTION_TOKEN_SECRET"
    )
    integration_encryption_key: SecretStr | None = Field(
        default=None, alias="CRM_INTEGRATION_ENCRYPTION_KEY"
    )
    workspace_credential_encryption_key: SecretStr | None = Field(
        default=None, alias="CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY"
    )
    workspace_credential_encryption_key_id: str = Field(
        default="v1", alias="CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID"
    )
    workspace_credential_previous_keys_json: SecretStr | None = Field(
        default=None, alias="CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON"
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
    public_read_target_limit: int = Field(
        default=600,
        ge=120,
        le=100_000,
        alias="CRM_PUBLIC_READ_TARGET_LIMIT",
    )
    google_project_request_limit_per_minute: int = Field(
        default=600,
        ge=60,
        le=100_000,
        alias="CRM_GOOGLE_PROJECT_REQUEST_LIMIT_PER_MINUTE",
    )
    google_workspace_request_limit_per_minute: int = Field(
        default=120,
        ge=10,
        le=10_000,
        alias="CRM_GOOGLE_WORKSPACE_REQUEST_LIMIT_PER_MINUTE",
    )
    google_quota_recovery_reserve_percent: int = Field(
        default=20,
        ge=5,
        le=50,
        alias="CRM_GOOGLE_QUOTA_RECOVERY_RESERVE_PERCENT",
    )
    provider_credential_global_limit_per_minute: int = Field(
        default=120,
        ge=10,
        le=10_000,
        alias="CRM_PROVIDER_CREDENTIAL_GLOBAL_LIMIT_PER_MINUTE",
    )
    provider_credential_workspace_limit_per_hour: int = Field(
        default=12,
        ge=2,
        le=1_000,
        alias="CRM_PROVIDER_CREDENTIAL_WORKSPACE_LIMIT_PER_HOUR",
    )
    provider_credential_user_limit_per_hour: int = Field(
        default=6,
        ge=2,
        le=500,
        alias="CRM_PROVIDER_CREDENTIAL_USER_LIMIT_PER_HOUR",
    )
    provider_credential_recipient_limit_per_day: int = Field(
        default=3,
        ge=1,
        le=100,
        alias="CRM_PROVIDER_CREDENTIAL_RECIPIENT_LIMIT_PER_DAY",
    )
    provider_credential_recovery_reserve_percent: int = Field(
        default=20,
        ge=5,
        le=50,
        alias="CRM_PROVIDER_CREDENTIAL_RECOVERY_RESERVE_PERCENT",
    )

    # CRM subscription billing uses a completely independent Stripe account/key.
    billing_enabled: bool = Field(
        default=True, alias="CRM_BILLING_ENABLED"
    )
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

    # Provider platform settings. Workspace OAuth tokens and API credentials
    # must live in the CRM secret manager, not in these global values.
    resend_api_key: SecretStr | None = Field(default=None, alias="CRM_RESEND_API_KEY")
    resend_from_address: str | None = Field(default=None, alias="CRM_RESEND_FROM_ADDRESS")
    resend_webhook_secret: SecretStr | None = Field(
        default=None, alias="CRM_RESEND_WEBHOOK_SECRET"
    )
    twilio_public_base_url: str | None = Field(
        default=None, alias="CRM_TWILIO_PUBLIC_BASE_URL"
    )
    twilio_webhook_accounts_json: SecretStr | None = Field(
        default=None, alias="CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON"
    )
    stripe_connect_client_id: str | None = Field(
        default=None, alias="CRM_STRIPE_CONNECT_CLIENT_ID"
    )
    stripe_connect_return_url: str | None = Field(
        default=None, alias="CRM_STRIPE_CONNECT_RETURN_URL"
    )
    stripe_connect_refresh_url: str | None = Field(
        default=None, alias="CRM_STRIPE_CONNECT_REFRESH_URL"
    )
    google_client_id: str | None = Field(default=None, alias="CRM_GOOGLE_CLIENT_ID")
    google_client_secret: SecretStr | None = Field(
        default=None, alias="CRM_GOOGLE_CLIENT_SECRET"
    )
    google_redirect_url: str | None = Field(default=None, alias="CRM_GOOGLE_REDIRECT_URL")
    microsoft_client_id: str | None = Field(default=None, alias="CRM_MICROSOFT_CLIENT_ID")
    microsoft_client_secret: SecretStr | None = Field(
        default=None, alias="CRM_MICROSOFT_CLIENT_SECRET"
    )
    microsoft_tenant: str | None = Field(default=None, alias="CRM_MICROSOFT_TENANT")
    microsoft_redirect_url: str | None = Field(
        default=None, alias="CRM_MICROSOFT_REDIRECT_URL"
    )
    meta_app_id: str | None = Field(default=None, alias="CRM_META_APP_ID")
    meta_app_secret: SecretStr | None = Field(default=None, alias="CRM_META_APP_SECRET")
    meta_webhook_verify_token: SecretStr | None = Field(
        default=None, alias="CRM_META_WEBHOOK_VERIFY_TOKEN"
    )
    gemini_api_key: SecretStr | None = Field(
        default=None, alias="CRM_GEMINI_API_KEY"
    )
    gemini_model: str = Field(
        default="gemini-3.6-flash", alias="CRM_GEMINI_MODEL"
    )
    gemini_timeout_seconds: float = Field(
        default=30.0, gt=0, le=120, alias="CRM_GEMINI_TIMEOUT_SECONDS"
    )
    gemini_max_output_tokens: int = Field(
        default=4_096,
        ge=1,
        le=32_768,
        alias="CRM_GEMINI_MAX_OUTPUT_TOKENS",
    )
    # These are configurable estimates, not claims about Google's invoice.
    # Operators must keep them at or above the enabled model's current rates.
    gemini_input_cost_cents_per_million: int = Field(
        default=500,
        ge=1,
        le=1_000_000,
        alias="CRM_GEMINI_INPUT_COST_CENTS_PER_MILLION",
    )
    gemini_output_cost_cents_per_million: int = Field(
        default=3_000,
        ge=1,
        le=1_000_000,
        alias="CRM_GEMINI_OUTPUT_COST_CENTS_PER_MILLION",
    )
    gemini_platform_fee_percent: int = Field(
        default=20,
        ge=0,
        le=100,
        alias="CRM_GEMINI_PLATFORM_FEE_PERCENT",
    )

    @model_validator(mode="after")
    def validate_isolation(self) -> "Settings":
        self.app_version = self.app_version.strip()
        if not self.app_version or any(
            ord(character) < 32 for character in self.app_version
        ):
            raise ValueError("CRM_APP_VERSION must be a printable release identifier")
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
        if (
            self.google_workspace_request_limit_per_minute
            > self.google_project_request_limit_per_minute
        ):
            raise ValueError(
                "CRM Google workspace request limit cannot exceed the project limit"
            )
        self.workspace_credential_encryption_key_id = (
            self.workspace_credential_encryption_key_id.strip()
        )
        if not re.fullmatch(
            r"[A-Za-z0-9._-]{1,40}", self.workspace_credential_encryption_key_id
        ):
            raise ValueError(
                "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY_ID must be a safe 1-40 character identifier"
            )

        workspace_credential_keys = self.workspace_credential_encryption_keys
        if (
            self.integration_encryption_key
            and self.integration_encryption_key.get_secret_value().strip()
        ):
            encryption_key = self.integration_encryption_key.get_secret_value().strip()
            try:
                decoded_encryption_key = base64.b64decode(
                    encryption_key.encode("ascii"), altchars=b"-_", validate=True
                )
            except (UnicodeEncodeError, ValueError) as exc:
                raise ValueError(
                    "CRM_INTEGRATION_ENCRYPTION_KEY must be URL-safe base64"
                ) from exc
            if len(decoded_encryption_key) != 32:
                raise ValueError(
                    "CRM_INTEGRATION_ENCRYPTION_KEY must encode exactly 32 bytes"
                )
            if encryption_key in {
                self.jwt_secret,
                self.refresh_secret,
                self.action_token_secret,
            }:
                raise ValueError(
                    "CRM integration encryption key must be independent of signing secrets"
                )
        if (
            self.workspace_credential_encryption_key
            and self.workspace_credential_encryption_key.get_secret_value().strip()
        ):
            workspace_key = (
                self.workspace_credential_encryption_key.get_secret_value().strip()
            )
            try:
                decoded_workspace_key = base64.b64decode(
                    workspace_key.encode("ascii"), altchars=b"-_", validate=True
                )
            except (UnicodeEncodeError, ValueError) as exc:
                raise ValueError(
                    "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY must be URL-safe base64"
                ) from exc
            if len(decoded_workspace_key) != 32:
                raise ValueError(
                    "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY must encode exactly 32 bytes"
                )
        elif workspace_credential_keys:
            raise ValueError(
                "CRM_WORKSPACE_CREDENTIAL_ENCRYPTION_KEY is required when previous workspace keys are configured"
            )
        protected_key_material = {
            self.jwt_secret,
            self.refresh_secret,
            self.action_token_secret or "",
            (
                self.integration_encryption_key.get_secret_value().strip()
                if self.integration_encryption_key
                else ""
            ),
        }
        for key_id, key_value in workspace_credential_keys.items():
            if key_value in protected_key_material:
                raise ValueError(
                    f"CRM workspace credential encryption key {key_id} must be "
                    "independent of all signing and Google OAuth keys"
                )
        if len(set(workspace_credential_keys.values())) != len(
            workspace_credential_keys
        ):
            raise ValueError(
                "CRM workspace credential rotation keys must use distinct key material"
            )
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
            for key_id, key_value in workspace_credential_keys.items():
                decoded_key = base64.b64decode(
                    key_value.encode("ascii"), altchars=b"-_", validate=True
                )
                if len(set(decoded_key)) < 12:
                    raise ValueError(
                        f"CRM workspace credential encryption key {key_id} must be high entropy"
                    )
            if self.gemini_api_key:
                gemini_key = self.gemini_api_key.get_secret_value().strip()
                if (
                    len(gemini_key) < 20
                    or any(marker in gemini_key.lower() for marker in forbidden)
                ):
                    raise ValueError(
                        "CRM_GEMINI_API_KEY must be a real restricted provider key"
                    )
            google_values: tuple[object | None, ...] = (
                self.google_client_id,
                self.google_client_secret,
                self.google_redirect_url,
            )
            def configured_provider_value(value: object | None) -> bool:
                if isinstance(value, SecretStr):
                    return bool(value.get_secret_value().strip())
                return bool(isinstance(value, str) and value.strip())

            if any(configured_provider_value(value) for value in google_values):
                if not self.google_oauth_configured:
                    raise ValueError(
                        "Production Google OAuth requires client ID, client secret, "
                        "redirect URL, and CRM integration encryption key"
                    )
                google_secret = self.google_client_secret.get_secret_value()
                encryption_key = self.integration_encryption_key.get_secret_value()
                decoded_encryption_key = base64.b64decode(
                    encryption_key.encode("ascii"), altchars=b"-_", validate=True
                )
                if any(
                    marker in value.lower()
                    for value in (
                        self.google_client_id or "",
                        google_secret,
                        self.google_redirect_url or "",
                        encryption_key,
                    )
                    for marker in forbidden
                ):
                    raise ValueError("Production Google OAuth configuration contains placeholders")
                if len(set(decoded_encryption_key)) < 12:
                    raise ValueError(
                        "CRM_INTEGRATION_ENCRYPTION_KEY must be a high-entropy random key"
                    )
                google_redirect = urlparse(self.google_redirect_url or "")
                if (
                    google_redirect.scheme != "https"
                    or not google_redirect.netloc
                    or google_redirect.username
                    or google_redirect.password
                    or google_redirect.query
                    or google_redirect.fragment
                ):
                    raise ValueError("CRM_GOOGLE_REDIRECT_URL must be an exact HTTPS URL")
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
            if not self.billing_enabled:
                self.twilio_webhook_accounts
                return self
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
        # Parse at startup so a malformed secret registry never silently makes
        # Twilio callbacks unverifiable.
        self.twilio_webhook_accounts
        return self

    @property
    def gemini_configured(self) -> bool:
        return bool(
            self.gemini_api_key and self.gemini_api_key.get_secret_value().strip()
        )

    @property
    def workspace_credential_encryption_keys(self) -> dict[str, str]:
        """Return the active BYO credential key plus decrypt-only rotation keys.

        The JSON registry is intentionally parsed during settings validation so
        a malformed or duplicate key identifier cannot silently make existing
        workspace credentials unreadable after a deployment.
        """

        previous: dict[str, str] = {}
        if self.workspace_credential_previous_keys_json:
            raw_value = (
                self.workspace_credential_previous_keys_json.get_secret_value().strip()
            )
            if raw_value:
                try:
                    raw = json.loads(raw_value)
                except (TypeError, ValueError) as exc:
                    raise ValueError(
                        "CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON must be valid JSON"
                    ) from exc
                if not isinstance(raw, dict):
                    raise ValueError(
                        "CRM_WORKSPACE_CREDENTIAL_PREVIOUS_KEYS_JSON must be an object"
                    )
                for key_id, key_value in raw.items():
                    if (
                        not isinstance(key_id, str)
                        or not re.fullmatch(r"[A-Za-z0-9._-]{1,40}", key_id)
                        or not isinstance(key_value, str)
                        or not key_value.strip()
                    ):
                        raise ValueError(
                            "CRM workspace credential previous key entries are invalid"
                        )
                    if key_id == self.workspace_credential_encryption_key_id:
                        raise ValueError(
                            "The active workspace credential key ID cannot also "
                            "be a previous key"
                        )
                    candidate = key_value.strip()
                    try:
                        decoded = base64.b64decode(
                            candidate.encode("ascii"), altchars=b"-_", validate=True
                        )
                    except (UnicodeEncodeError, ValueError) as exc:
                        raise ValueError(
                            "CRM workspace credential previous keys must be "
                            "URL-safe base64"
                        ) from exc
                    if len(decoded) != 32:
                        raise ValueError(
                            "CRM workspace credential previous keys must encode "
                            "exactly 32 bytes"
                        )
                    previous[key_id] = candidate
        if self.workspace_credential_encryption_key:
            active = self.workspace_credential_encryption_key.get_secret_value().strip()
            if active:
                previous[self.workspace_credential_encryption_key_id] = active
        return previous

    @property
    def google_oauth_configured(self) -> bool:
        return bool(
            self.google_client_id
            and self.google_client_id.strip()
            and self.google_client_secret
            and self.google_client_secret.get_secret_value().strip()
            and self.google_redirect_url
            and self.google_redirect_url.strip()
            and self.integration_encryption_key
            and self.integration_encryption_key.get_secret_value().strip()
        )

    @property
    def google_scheduling_configured(self) -> bool:
        environment = self.environment.lower()
        heartbeat_ready = bool(self.redis_url or environment in {"development", "test"})
        return bool(
            self.worker_enabled
            and self.google_oauth_configured
            and self.temporal_address
            and self.temporal_address.strip()
            and heartbeat_ready
        )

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

    @property
    def twilio_webhook_accounts(self) -> dict[str, dict[str, str]]:
        if not self.twilio_webhook_accounts_json:
            return {}
        try:
            raw = json.loads(self.twilio_webhook_accounts_json.get_secret_value())
        except (TypeError, ValueError) as exc:
            raise ValueError("CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON must be valid JSON") from exc
        if not isinstance(raw, dict):
            raise ValueError("CRM_TWILIO_WEBHOOK_ACCOUNTS_JSON must be an object")
        normalized: dict[str, dict[str, str]] = {}
        for account_sid, entry in raw.items():
            if not isinstance(account_sid, str) or not account_sid.startswith("AC"):
                raise ValueError("Twilio webhook account keys must be Account SIDs")
            if not isinstance(entry, dict) or not isinstance(entry.get("auth_token"), str):
                raise ValueError("Each Twilio webhook account needs an auth_token")
            workspace_id = entry.get("workspace_id")
            if workspace_id is not None and not isinstance(workspace_id, str):
                raise ValueError("Twilio workspace_id must be a string")
            normalized[account_sid] = {
                "auth_token": entry["auth_token"],
                **({"workspace_id": workspace_id} if workspace_id else {}),
            }
        return normalized

    @property
    def provider_platform_readiness(self) -> dict[str, bool]:
        def present(value: object | None) -> bool:
            if isinstance(value, SecretStr):
                return bool(value.get_secret_value().strip())
            return bool(value)

        return {
            "stripe-billing": self.stripe_billing_configured,
            # Configuration fields are documented for the next implementation
            # slices, but readiness stays false until those callback/adapters
            # exist. Credentials alone must never create a green status.
            "stripe-connect": False,
            "twilio": bool(self.twilio_public_base_url and self.twilio_webhook_accounts),
            "resend": all(present(value) for value in (
                self.resend_api_key,
                self.resend_from_address,
                self.resend_webhook_secret,
            )),
            "google": self.google_oauth_configured,
            "microsoft": False,
            "meta": False,
            "gemini": self.gemini_configured,
            "api": True,
            "storage": False,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
