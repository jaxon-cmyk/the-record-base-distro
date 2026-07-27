from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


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


class MessageResponse(BaseModel):
    message: str
