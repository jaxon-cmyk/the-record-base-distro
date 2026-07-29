from __future__ import annotations

import re
import time

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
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

_SAFE_VALIDATION_TOKEN = re.compile(r"^[A-Za-z0-9_.-]{1,100}$")
_SAFE_VALIDATION_ROOTS = frozenset(
    {"body", "query", "path", "header", "cookie", "response"}
)


def _safe_validation_location(value: object, *, index: int) -> str | int:
    """Return a bounded location without reflecting user-controlled map keys.

    Pydantic locations can contain arbitrary submitted keys for nested mappings
    and forbidden extra fields. Only the top-level request source is safe to
    preserve; every schema/key token below it is intentionally generic.
    """

    if isinstance(value, int) and not isinstance(value, bool):
        return value if 0 <= value <= 1_000_000 else 0
    if index == 0 and isinstance(value, str) and value in _SAFE_VALIDATION_ROOTS:
        return value
    return "field"


def _safe_validation_message(error_type: str) -> str:
    """Map Pydantic error types to fixed messages with no submitted content."""

    if error_type == "missing":
        return "Field required"
    if error_type == "json_invalid":
        return "Invalid JSON"
    if error_type == "extra_forbidden":
        return "Unexpected field"
    if error_type.endswith("_too_long"):
        return "Value is too long"
    if error_type.endswith("_too_short"):
        return "Value is too short"
    return "Invalid value"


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
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )


@app.exception_handler(RequestValidationError)
async def request_validation_error(
    _: Request, exc: RequestValidationError
) -> JSONResponse:
    """Return validation metadata without Pydantic's raw input or context.

    Pydantic validation details can retain a rejected value under ``input`` and
    constraint data under ``ctx``. Integration credentials and passwords are
    write-only, so neither may cross the API response boundary even when the
    request is malformed.
    """

    errors: list[dict[str, object]] = []
    for error in exc.errors():
        raw_type = error.get("type")
        error_type = (
            raw_type
            if isinstance(raw_type, str)
            and _SAFE_VALIDATION_TOKEN.fullmatch(raw_type)
            else "validation_error"
        )
        raw_location = error.get("loc")
        location = (
            [
                _safe_validation_location(item, index=index)
                for index, item in enumerate(raw_location[:12])
            ]
            if isinstance(raw_location, (list, tuple))
            else ["body"]
        )
        errors.append(
            {
                "loc": location,
                "type": error_type,
                "msg": _safe_validation_message(error_type),
            }
        )
    return JSONResponse(status_code=422, content={"detail": errors})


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
