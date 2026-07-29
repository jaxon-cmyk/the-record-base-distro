from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


def _as_utc(value: datetime | None) -> datetime | None:
    """Keep the public timestamp contract explicit even when SQLite drops tzinfo."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class VersionedRead(ORMModel):
    id: str
    version: int
    created_at: datetime
    updated_at: datetime


class UserRead(VersionedRead):
    email: EmailStr
    full_name: str
    email_verified_at: datetime | None
    is_active: bool
    is_platform_owner: bool
    password_setup_required: bool


class OrganizationRead(VersionedRead):
    name: str
    slug: str
    plan_code: str
    plan_version: int
    trial_ends_at: datetime | None
    status: str
    active_contact_count: int


class WorkspaceRead(VersionedRead):
    organization_id: str
    name: str
    slug: str
    timezone: str
    currency: str


class IntegrationStatusRead(BaseModel):
    provider: str
    name: str
    implementation: Literal["live", "foundation", "setup_only"]
    platform_configured: bool
    connection_status: Literal[
        "not_connected", "pending", "connected", "degraded", "disconnected"
    ]
    external_account_hint: str | None = None
    scopes: list[str] = Field(default_factory=list)
    capabilities: dict[str, Any] = Field(default_factory=dict)
    last_health_at: datetime | None = None
    last_event_at: datetime | None = None
    last_error_code: str | None = None


class IntegrationCredentialFieldRead(BaseModel):
    name: str
    label: str
    input_type: Literal["text", "password", "email"]
    required: bool = True
    placeholder: str = ""
    help: str = ""


class IntegrationCredentialConfigurationRead(BaseModel):
    provider: Literal["twilio", "resend", "gemini"]
    name: str
    configured: bool
    connection_status: Literal[
        "not_connected", "pending", "connected", "degraded", "disconnected"
    ]
    account_hint: str | None = None
    configured_fields: list[str] = Field(default_factory=list)
    verification_mode: Literal["read_only", "controlled_send"]
    requires_test_recipient: bool = False
    fields: list[IntegrationCredentialFieldRead] = Field(default_factory=list)
    last_health_at: datetime | None = None
    last_error_code: str | None = None


class _IntegrationCredentialWrite(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TwilioCredentialWrite(_IntegrationCredentialWrite):
    provider: Literal["twilio"]
    account_sid: str = Field(min_length=34, max_length=34)
    api_key_sid: str = Field(min_length=34, max_length=34)
    api_key_secret: SecretStr = Field(min_length=20, max_length=512)
    messaging_service_sid: str = Field(min_length=34, max_length=34)


class ResendCredentialWrite(_IntegrationCredentialWrite):
    provider: Literal["resend"]
    api_key: SecretStr = Field(min_length=20, max_length=512)
    from_address: str = Field(min_length=3, max_length=320)
    test_recipient: EmailStr


class GeminiCredentialWrite(_IntegrationCredentialWrite):
    provider: Literal["gemini"]
    api_key: SecretStr = Field(min_length=20, max_length=512)
    model: str = Field(
        default="gemini-3.6-flash",
        min_length=1,
        max_length=80,
        pattern=r"^[A-Za-z0-9._-]+$",
    )


IntegrationCredentialWrite = Annotated[
    TwilioCredentialWrite | ResendCredentialWrite | GeminiCredentialWrite,
    Field(discriminator="provider"),
]


class IntegrationCredentialTestRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    test_recipient: EmailStr | None = None


class OAuthAuthorizationRead(BaseModel):
    authorization_url: str
    expires_at: datetime


class GoogleCalendarSummary(BaseModel):
    id: str
    summary: str
    primary: bool = False
    access_role: str
    timezone: str | None = None


class GoogleConnectionTestRead(BaseModel):
    provider: Literal["google"] = "google"
    connected: bool
    account_hint: str | None = None
    calendars: list[GoogleCalendarSummary] = Field(default_factory=list)
    checked_at: datetime


class IntegrationDisconnectRead(BaseModel):
    provider: str
    connection_status: Literal["disconnected"] = "disconnected"
    revoked: bool
    local_access_disabled: bool = True
    cleanup_pending: bool = False


class AIPolicyUpdate(BaseModel):
    version: int = Field(ge=1)
    mode: Literal["observe", "draft", "autopilot"] = "observe"
    kill_switch: bool = False
    business_name: str = Field(default="", max_length=160)
    business_summary: str = Field(default="", max_length=4_000)
    offering_summary: str = Field(default="", max_length=6_000)
    ideal_customer_profile: str = Field(default="", max_length=4_000)
    tone: str = Field(default="clear, helpful, and concise", min_length=1, max_length=200)
    qualification_questions: list[str] = Field(default_factory=list, max_length=20)
    prohibited_claims: list[str] = Field(default_factory=list, max_length=20)
    max_daily_runs: int = Field(default=50, ge=1, le=10_000)


class AIPolicyRead(VersionedRead):
    workspace_id: str
    mode: str
    kill_switch: bool
    business_name: str
    business_summary: str
    offering_summary: str
    ideal_customer_profile: str
    tone: str
    qualification_questions: list[str]
    prohibited_claims: list[str]
    max_daily_runs: int
    provider: str = "gemini"
    model: str
    provider_configured: bool
    usage_budget_required: bool = True
    provider_side_spend_cap: bool = False
    cost_estimate_only: bool = True
    input_cost_cents_per_million: int
    output_cost_cents_per_million: int
    platform_fee_percent: int


class AISalesAgentRequest(BaseModel):
    contact_id: str
    task: Literal["observe", "draft"] = "draft"
    channel: Literal["email", "sms"] = "email"
    goal: str = Field(default="Qualify the lead and recommend the next best step.", min_length=1, max_length=500)


class AISalesAgentOutput(BaseModel):
    summary: str = Field(max_length=2_000)
    lead_score: int = Field(ge=0, le=100)
    qualification_state: Literal["unqualified", "nurture", "qualified", "customer", "unknown"]
    next_best_action: str = Field(max_length=1_000)
    draft_message: str | None = Field(default=None, max_length=5_000)
    qualification_questions: list[str] = Field(default_factory=list, max_length=5)
    evidence: list[str] = Field(default_factory=list, max_length=8)
    risk_flags: list[str] = Field(default_factory=list, max_length=8)
    requires_human_approval: bool = True


class AIAgentRunRead(BaseModel):
    id: str
    workspace_id: str
    contact_id: str
    provider: str
    model: str
    mode: str
    task: str
    channel: str
    goal: str
    status: str
    output: AISalesAgentOutput | None
    input_tokens: int
    output_tokens: int
    total_tokens: int
    error_code: str | None
    created_at: datetime
    completed_at: datetime | None


class MembershipRead(VersionedRead):
    user_id: str
    organization_id: str
    workspace_id: str | None
    role: str
    permissions: list[str]


class PlanRead(ORMModel):
    code: str
    version: int
    display_name: str
    monthly_cents: int
    annual_cents: int
    trial_days: int
    self_serve: bool
    entitlements: dict[str, Any]
    effective_from: datetime


class SignupRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=10, max_length=256)
    full_name: str = Field(min_length=1, max_length=160)
    organization_name: str = Field(min_length=1, max_length=160)
    workspace_name: str = Field(min_length=1, max_length=160)
    plan_code: str = Field(default="starter", min_length=1, max_length=32)

    @field_validator("password")
    @classmethod
    def password_complexity(cls, value: str) -> str:
        if not any(character.isalpha() for character in value):
            raise ValueError("password must include a letter")
        if not any(character.isdigit() for character in value):
            raise ValueError("password must include a number")
        return value


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=256)


class SessionResponse(BaseModel):
    user: UserRead
    organization: OrganizationRead
    workspace: WorkspaceRead
    membership: MembershipRead
    access_expires_at: datetime


class OrganizationAccess(BaseModel):
    organization: OrganizationRead
    membership: MembershipRead
    workspaces: list[WorkspaceRead]


class MeResponse(BaseModel):
    user: UserRead
    organizations: list[OrganizationAccess]


class WorkspaceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    slug: str | None = Field(default=None, min_length=2, max_length=100)
    timezone: str = Field(default="America/New_York", min_length=1, max_length=64)
    currency: str = Field(default="USD", min_length=3, max_length=3)

    @field_validator("currency")
    @classmethod
    def uppercase_currency(cls, value: str) -> str:
        return value.upper()


RoleName = Literal[
    "organization_owner",
    "organization_admin",
    "billing_admin",
    "workspace_admin",
    "sales",
    "marketing",
    "support",
    "operations",
    "analyst",
    "viewer",
    "portal_customer",
]


class MemberCreate(BaseModel):
    email: EmailStr
    role: RoleName
    permissions: list[str] = Field(default_factory=list, max_length=100)


class ContactCreate(BaseModel):
    first_name: str = Field(default="", max_length=100)
    last_name: str = Field(default="", max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    company_name: str | None = Field(default=None, max_length=160)
    status: str = Field(default="lead", min_length=1, max_length=40)
    owner_user_id: str | None = None
    tags: list[str] = Field(default_factory=list, max_length=100)
    custom_fields: dict[str, Any] = Field(default_factory=dict)

    @field_validator("first_name", "last_name", "phone", "company_name")
    @classmethod
    def trim_optional_text(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class ContactUpdate(BaseModel):
    version: int = Field(ge=1)
    first_name: str | None = Field(default=None, max_length=100)
    last_name: str | None = Field(default=None, max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    company_name: str | None = Field(default=None, max_length=160)
    status: str | None = Field(default=None, min_length=1, max_length=40)
    owner_user_id: str | None = None
    tags: list[str] | None = Field(default=None, max_length=100)
    custom_fields: dict[str, Any] | None = None


class ContactRead(VersionedRead):
    workspace_id: str
    first_name: str
    last_name: str
    email: EmailStr | None
    phone: str | None
    company_name: str | None
    status: str
    owner_user_id: str | None
    tags: list[str]
    custom_fields: dict[str, Any]


class ContactPage(BaseModel):
    items: list[ContactRead]
    next_cursor: str | None


class PipelineCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    is_default: bool = False


class PipelineUpdate(BaseModel):
    version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    is_default: bool | None = None


class StageCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    position: int = Field(ge=0, le=10_000)
    probability: int = Field(default=0, ge=0, le=100)
    color: str = Field(default="#64748b", pattern=r"^#[0-9a-fA-F]{6}$")


class StageUpdate(BaseModel):
    version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    position: int | None = Field(default=None, ge=0, le=10_000)
    probability: int | None = Field(default=None, ge=0, le=100)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class StageRead(VersionedRead):
    workspace_id: str
    pipeline_id: str
    name: str
    position: int
    probability: int
    color: str


class PipelineRead(VersionedRead):
    workspace_id: str
    name: str
    is_default: bool
    stages: list[StageRead] = Field(default_factory=list)


class OpportunityCreate(BaseModel):
    pipeline_id: str
    stage_id: str
    name: str = Field(min_length=1, max_length=180)
    contact_id: str | None = None
    owner_user_id: str | None = None
    status: Literal["open", "won", "lost"] = "open"
    value_cents: int = Field(default=0, ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    expected_close_at: datetime | None = None


class OpportunityUpdate(BaseModel):
    version: int = Field(ge=1)
    name: str | None = Field(default=None, min_length=1, max_length=180)
    contact_id: str | None = None
    owner_user_id: str | None = None
    status: Literal["open", "won", "lost"] | None = None
    value_cents: int | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    expected_close_at: datetime | None = None


class OpportunityMove(BaseModel):
    stage_id: str
    version: int = Field(ge=1)


class OpportunityRead(VersionedRead):
    workspace_id: str
    pipeline_id: str
    stage_id: str
    contact_id: str | None
    owner_user_id: str | None
    name: str
    status: str
    value_cents: int
    currency: str
    expected_close_at: datetime | None
    closed_at: datetime | None


class OpportunityPage(BaseModel):
    items: list[OpportunityRead]
    next_cursor: str | None


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str | None = None
    status: Literal["open", "in_progress", "completed", "cancelled"] = "open"
    priority: Literal["low", "normal", "high", "urgent"] = "normal"
    due_at: datetime | None = None
    assignee_user_id: str | None = None
    contact_id: str | None = None
    opportunity_id: str | None = None


class TaskUpdate(BaseModel):
    version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=1, max_length=240)
    description: str | None = None
    priority: Literal["low", "normal", "high", "urgent"] | None = None
    due_at: datetime | None = None
    assignee_user_id: str | None = None
    contact_id: str | None = None
    opportunity_id: str | None = None


class TaskStatusUpdate(BaseModel):
    status: Literal["open", "in_progress", "completed", "cancelled"]
    version: int = Field(ge=1)


class TaskRead(VersionedRead):
    workspace_id: str
    title: str
    description: str | None
    status: str
    priority: str
    due_at: datetime | None
    assignee_user_id: str | None
    contact_id: str | None
    opportunity_id: str | None
    completed_at: datetime | None


class TaskPage(BaseModel):
    items: list[TaskRead]
    next_cursor: str | None


class AuditEventRead(ORMModel):
    id: str
    organization_id: str
    workspace_id: str | None
    actor_user_id: str | None
    action: str
    target_type: str
    target_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None
    request_id: str | None
    created_at: datetime


class AuditPage(BaseModel):
    items: list[AuditEventRead]
    next_cursor: str | None


class UsageCategorySummary(BaseModel):
    category: str
    customer_cost_cents: int
    provider_cost_cents: int
    platform_fee_cents: int


class UsageSummary(BaseModel):
    workspace_id: str
    period_start: datetime
    period_end: datetime
    budget_cents: int
    spent_cents: int
    remaining_cents: int
    hard_limit: bool
    auto_replenish_cents: int
    categories: list[UsageCategorySummary]
    plan_code: str
    plan_entitlements: dict[str, Any]


class UsageBudgetRead(BaseModel):
    id: str | None
    workspace_id: str
    period_start: datetime
    period_end: datetime
    version: int
    budget_cents: int
    spent_cents: int
    remaining_cents: int
    hard_limit: bool
    auto_replenish_cents: int
    created_at: datetime | None
    updated_at: datetime | None


class UsageBudgetUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    version: int = Field(ge=0)
    budget_cents: int = Field(ge=0, le=100_000_000)
    hard_limit: Literal[True] = True


BillingInterval = Literal["monthly", "annual"]


class BillingPlanOption(BaseModel):
    code: str
    display_name: str
    monthly_cents: int
    annual_cents: int
    checkout_available: bool
    sales_assisted: bool


class BillingSubscriptionRead(VersionedRead):
    plan_code: str
    plan_version: int
    billing_interval: str
    status: str
    cancel_at_period_end: bool
    current_period_start: datetime | None
    current_period_end: datetime | None
    trial_start: datetime | None
    trial_end: datetime | None
    canceled_at: datetime | None
    ended_at: datetime | None
    currency: str
    unit_amount_cents: int


class BillingSummary(BaseModel):
    organization_id: str
    plan_code: str
    plan_version: int
    organization_status: str
    trial_ends_at: datetime | None
    stripe_configured: bool
    enterprise_sales_url: str | None
    subscription: BillingSubscriptionRead | None
    plans: list[BillingPlanOption]


class CheckoutSessionCreate(BaseModel):
    plan_code: Literal["starter", "pro", "agency"]
    billing_interval: BillingInterval


class CheckoutSessionRead(BaseModel):
    session_id: str
    url: str
    expires_at: datetime | None


class PortalSessionRead(BaseModel):
    session_id: str
    url: str


class BillingInvoiceRead(ORMModel):
    id: str
    status: str
    currency: str
    subtotal_cents: int
    total_cents: int
    amount_due_cents: int
    amount_paid_cents: int
    amount_remaining_cents: int
    hosted_invoice_url: str | None
    invoice_pdf_url: str | None
    period_start: datetime | None
    period_end: datetime | None
    due_at: datetime | None
    paid_at: datetime | None
    created_at: datetime


class BillingInvoicePage(BaseModel):
    items: list[BillingInvoiceRead]
    next_cursor: str | None


class OrganizationUsageSummary(BaseModel):
    organization_id: str
    period_start: datetime
    period_end: datetime
    customer_cost_cents: int
    provider_cost_cents: int
    platform_fee_cents: int
    workspace_count: int


class PlatformBillingOverview(BaseModel):
    organizations_total: int
    subscriptions_total: int
    active_subscriptions: int
    trialing_subscriptions: int
    past_due_subscriptions: int
    canceled_subscriptions: int
    monthly_recurring_revenue_cents: int
    annualized_recurring_revenue_cents: int
    invoice_revenue_cents: int
    outstanding_cents: int
    currency: str


class PlatformSubscriptionRead(BillingSubscriptionRead):
    organization_id: str
    organization_name: str
    stripe_customer_id: str | None
    stripe_subscription_id: str | None


class PlatformSubscriptionPage(BaseModel):
    items: list[PlatformSubscriptionRead]
    next_cursor: str | None


class PlatformTransactionRead(BillingInvoiceRead):
    organization_id: str
    organization_name: str
    stripe_invoice_id: str


class PlatformTransactionPage(BaseModel):
    items: list[PlatformTransactionRead]
    next_cursor: str | None


class PlatformCustomerRead(BaseModel):
    organization_id: str
    organization_name: str
    organization_slug: str
    organization_status: str
    plan_code: str
    owner_email: EmailStr | None
    members_count: int
    workspaces_count: int
    active_contacts: int
    subscription_status: str | None
    stripe_customer_id: str | None
    created_at: datetime


class PlatformCustomerPage(BaseModel):
    items: list[PlatformCustomerRead]
    next_cursor: str | None


class PlatformUserRead(BaseModel):
    user_id: str
    email: EmailStr
    full_name: str
    is_active: bool
    is_platform_owner: bool
    organization_names: list[str]
    roles: list[str]
    created_at: datetime


class PlatformUserPage(BaseModel):
    items: list[PlatformUserRead]
    next_cursor: str | None


class PlatformUserStatusUpdate(BaseModel):
    is_active: bool
    reason: str = Field(min_length=8, max_length=500)
    confirmation: Literal["UPDATE_USER_ACCESS"]


class PlatformOrganizationPlanUpdate(BaseModel):
    plan_code: Literal["starter", "pro", "agency", "enterprise"]
    reason: str = Field(min_length=8, max_length=500)
    confirmation: Literal["UPDATE_UNBILLED_PLAN"]


class EnterpriseSubscriptionProvision(BaseModel):
    organization_id: str = Field(min_length=36, max_length=36)
    stripe_subscription_id: str = Field(min_length=5, max_length=100, pattern=r"^sub_")
    confirmation: Literal["LINK_APPROVED_ENTERPRISE_SUBSCRIPTION"]


class StripeWebhookResponse(BaseModel):
    received: bool = True
    duplicate: bool = False


class MessageResponse(BaseModel):
    message: str


class EmailRequest(BaseModel):
    email: EmailStr | None = None


class TokenConfirm(BaseModel):
    token: str = Field(min_length=32, max_length=500)


class PasswordResetConfirm(TokenConfirm):
    password: str = Field(min_length=10, max_length=256)

    @field_validator("password")
    @classmethod
    def password_complexity(cls, value: str) -> str:
        if not any(character.isalpha() for character in value):
            raise ValueError("password must include a letter")
        if not any(character.isdigit() for character in value):
            raise ValueError("password must include a number")
        return value


class InitialPasswordSetupConfirm(TokenConfirm):
    # Operator-provided first-login passwords may be shorter than generated
    # action tokens, but still follow the platform's 12-character minimum.
    token: str = Field(min_length=12, max_length=500)
    password: str = Field(min_length=12, max_length=256)

    @field_validator("password")
    @classmethod
    def password_complexity(cls, value: str) -> str:
        if not any(character.isalpha() for character in value):
            raise ValueError("password must include a letter")
        if not any(character.isdigit() for character in value):
            raise ValueError("password must include a number")
        return value


class DevelopmentMessage(MessageResponse):
    development_token: str | None = None


class InvitationCreate(BaseModel):
    email: EmailStr
    role: RoleName
    workspace_ids: list[str] = Field(default_factory=list, max_length=100)
    permissions: list[str] = Field(default_factory=list, max_length=100)


class InvitationAccept(BaseModel):
    token: str = Field(min_length=32, max_length=500)
    full_name: str | None = Field(default=None, min_length=1, max_length=160)
    password: str | None = Field(default=None, min_length=10, max_length=256)

    @field_validator("password")
    @classmethod
    def optional_password_complexity(cls, value: str | None) -> str | None:
        if value is not None and (
            not any(character.isalpha() for character in value)
            or not any(character.isdigit() for character in value)
        ):
            raise ValueError("password must include a letter and a number")
        return value


class InvitationRead(ORMModel):
    id: str
    organization_id: str
    email: EmailStr
    role: str
    workspace_ids: list[str]
    permissions: list[str]
    status: str
    expires_at: datetime
    accepted_at: datetime | None
    created_at: datetime
    development_token: str | None = None


ConsentChannel = Literal["email", "sms", "voice", "whatsapp"]
ConsentStatus = Literal["opted_in", "opted_out"]


class ConsentCreate(BaseModel):
    channel: ConsentChannel
    status: ConsentStatus
    source: str = Field(min_length=1, max_length=80)
    evidence: dict[str, Any] = Field(default_factory=dict)
    legal_basis: str | None = Field(default=None, max_length=80)


class ConsentRead(ORMModel):
    id: str
    workspace_id: str
    contact_id: str
    channel: str
    status: str
    source: str
    evidence: dict[str, Any]
    legal_basis: str | None
    recorded_by_user_id: str | None
    created_at: datetime


class LeadFormCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    slug: str | None = Field(default=None, min_length=2, max_length=120)
    fields: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    pipeline_id: str | None = None
    stage_id: str | None = None
    create_opportunity: bool = False
    opportunity_name: str = Field(default="New lead", min_length=1, max_length=180)


class LeadFormRead(VersionedRead):
    workspace_id: str
    name: str
    slug: str
    status: str
    fields: list[dict[str, Any]]
    pipeline_id: str | None
    stage_id: str | None
    create_opportunity: bool
    opportunity_name: str


class PublicLeadForm(BaseModel):
    name: str
    slug: str
    fields: list[dict[str, Any]]


class PublicLeadSubmission(BaseModel):
    first_name: str = Field(default="", max_length=100)
    last_name: str = Field(default="", max_length=100)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=40)
    company_name: str | None = Field(default=None, max_length=160)
    custom_fields: dict[str, Any] = Field(default_factory=dict)
    consents: dict[ConsentChannel, bool] = Field(default_factory=dict)

    @field_validator("phone")
    @classmethod
    def trim_phone(cls, value: str | None) -> str | None:
        return value.strip() if value else value


class LeadSubmissionResponse(BaseModel):
    submission_id: str
    contact_id: str
    contact_created: bool
    opportunity_id: str | None


class ConversationCreate(BaseModel):
    contact_id: str
    channel: ConsentChannel = "email"


class ConversationRead(VersionedRead):
    workspace_id: str
    contact_id: str
    channel: str
    status: str
    last_message_at: datetime | None


class ConversationPage(BaseModel):
    items: list[ConversationRead]
    next_cursor: str | None


class ConversationMessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=20_000)
    channel: ConsentChannel | None = None


class ConversationMessageRead(ORMModel):
    id: str
    workspace_id: str
    conversation_id: str
    contact_id: str
    channel: str
    direction: str
    body: str
    status: str
    sent_by_user_id: str | None
    created_at: datetime


class MessagePage(BaseModel):
    items: list[ConversationMessageRead]
    next_cursor: str | None


class CalendarCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    slug: str | None = Field(default=None, min_length=2, max_length=120)
    timezone: str = Field(default="America/New_York", min_length=1, max_length=64)
    duration_minutes: int = Field(default=30, ge=5, le=480)
    availability: dict[str, list[dict[str, str]]] = Field(default_factory=dict)
    provider: Literal["crm", "google"] = "crm"
    provider_calendar_id: str | None = Field(default=None, min_length=1, max_length=1024)


class CalendarRead(VersionedRead):
    workspace_id: str
    name: str
    slug: str
    timezone: str
    duration_minutes: int
    availability: dict[str, Any]
    is_active: bool
    provider: str
    provider_calendar_id: str | None
    provider_calendar_name: str | None
    provider_status: str


class PublicCalendar(BaseModel):
    name: str
    slug: str
    timezone: str
    duration_minutes: int
    provider: str
    provider_status: str


class AvailabilitySlots(BaseModel):
    date: str
    timezone: str
    slots: list[datetime]


class BookingCreate(BaseModel):
    start_at: datetime
    first_name: str = Field(default="", max_length=100)
    last_name: str = Field(default="", max_length=100)
    email: EmailStr = Field(max_length=320)
    phone: str | None = Field(default=None, max_length=40)
    timezone: str | None = Field(default=None, max_length=64)


class AppointmentRead(VersionedRead):
    workspace_id: str
    calendar_id: str
    contact_id: str
    start_at: datetime
    end_at: datetime
    timezone: str
    status: str
    provider: str
    provider_event_id: str | None
    provider_event_url: str | None
    provider_sync_status: str
    provider_last_error_code: str | None
    provider_synced_at: datetime | None

    @field_validator("start_at", "end_at", "provider_synced_at")
    @classmethod
    def normalize_appointment_timestamps(cls, value: datetime | None) -> datetime | None:
        return _as_utc(value)


class AppointmentPage(BaseModel):
    items: list[AppointmentRead]
    next_cursor: str | None


class BookingResponse(BaseModel):
    appointment_id: str
    contact_id: str
    start_at: datetime
    end_at: datetime
    status: str
    provider: str
    provider_sync_status: str
    provider_event_url: str | None = None

    @field_validator("start_at", "end_at")
    @classmethod
    def normalize_booking_timestamps(cls, value: datetime) -> datetime:
        normalized = _as_utc(value)
        assert normalized is not None
        return normalized


WorkflowTrigger = Literal["lead.created"]


class WorkflowCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    trigger: WorkflowTrigger = "lead.created"
    actions: list[dict[str, Any]] = Field(default_factory=list, max_length=100)


class WorkflowRead(VersionedRead):
    workspace_id: str
    name: str
    trigger: str
    actions: list[dict[str, Any]]
    status: str
    published_version: int | None
    run_count: int = 0


class WorkflowSimulateRequest(BaseModel):
    contact_id: str | None = None


class WorkflowSimulation(BaseModel):
    trigger: str
    actions: list[dict[str, Any]]
    actions_count: int
    estimated_cost_cents: int


class WorkflowRunRequest(BaseModel):
    contact_id: str
    event: WorkflowTrigger = "lead.created"


class WorkflowRunRead(BaseModel):
    run_id: str
    status: str
    actions_executed: int
