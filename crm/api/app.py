from __future__ import annotations

import time

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import __version__
from .config import get_settings
from .dependencies import (
    INITIAL_PASSWORD_SETUP_CODE,
    INITIAL_PASSWORD_SETUP_DETAIL,
    InitialPasswordSetupRequired,
    SessionSecurityEpochMismatch,
)
from .models import new_uuid
from .routers import (
    audit_usage,
    auth,
    auth_lifecycle,
    billing,
    consents,
    contacts,
    conversations,
    health,
    invitations,
    integrations,
    ai,
    lead_forms,
    opportunities,
    organizations,
    pipelines,
    scheduling,
    tasks,
    workflows,
)
from .security import clear_session_cookies


settings = get_settings()

app = FastAPI(
    title="CRM API",
    summary="Independent multi-tenant CRM platform API",
    description=(
        "The standalone CRM public API. Authentication uses host-only cookies and "
        "double-submit CSRF protection; workspace identifiers are always authorized "
        "against the current CRM membership."
    ),
    version=__version__,
    docs_url="/api/crm/docs",
    redoc_url="/api/crm/redoc",
    openapi_url="/api/crm/v1/openapi.json",
)

if settings.allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )


@app.exception_handler(InitialPasswordSetupRequired)
async def initial_password_setup_required(
    _: Request, __: InitialPasswordSetupRequired
) -> JSONResponse:
    response = JSONResponse(
        status_code=428,
        content={
            "detail": INITIAL_PASSWORD_SETUP_DETAIL,
            "code": INITIAL_PASSWORD_SETUP_CODE,
        },
    )
    clear_session_cookies(response)
    return response


@app.exception_handler(SessionSecurityEpochMismatch)
async def session_security_epoch_mismatch(
    _: Request, __: SessionSecurityEpochMismatch
) -> JSONResponse:
    response = JSONResponse(
        status_code=401,
        content={"detail": "Session is no longer valid"},
    )
    clear_session_cookies(response)
    return response


@app.middleware("http")
async def request_context(request: Request, call_next):
    request_id = request.headers.get("x-request-id", "")[:100] or new_uuid()
    request.state.request_id = request_id
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        # Let FastAPI's exception machinery handle registered HTTP errors while
        # ensuring unexpected failures never expose internals.
        raise
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Cache-Control"] = "no-store"
    response.headers["Server-Timing"] = f"app;dur={(time.perf_counter() - started) * 1000:.1f}"
    return response


for api_router in (
    health.router,
    auth.router,
    auth_lifecycle.router,
    billing.router,
    integrations.router,
    ai.router,
    invitations.router,
    organizations.router,
    contacts.router,
    consents.router,
    pipelines.router,
    opportunities.router,
    tasks.router,
    lead_forms.router,
    conversations.router,
    scheduling.router,
    workflows.router,
    audit_usage.router,
):
    app.include_router(api_router, prefix="/api/crm/v1")


@app.get("/health", include_in_schema=False)
async def process_health() -> JSONResponse:
    """Process liveness only; readiness is `/api/crm/v1/health`."""

    return JSONResponse({"status": "ok", "service": "crm-api"})
