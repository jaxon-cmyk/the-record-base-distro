from __future__ import annotations

import asyncio
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession
from redis.asyncio import Redis
from redis.exceptions import RedisError

from ..config import get_settings
from ..database import get_db
from ..models import PlanVersion
from ..schemas import PlanRead


router = APIRouter(tags=["system"])


@router.get("/health", summary="CRM API readiness")
async def health(db: Annotated[AsyncSession, Depends(get_db)]) -> dict[str, str]:
    try:
        await db.execute(text("SELECT 1"))
    except Exception as exc:
        raise HTTPException(status_code=503, detail="CRM database unavailable") from exc
    result = {"status": "ok", "service": "crm-api", "database": "ok"}
    settings = get_settings()
    if settings.redis_url:
        redis = Redis.from_url(settings.redis_url, decode_responses=True)
        try:
            await asyncio.wait_for(redis.ping(), timeout=1.5)
        except (RedisError, TimeoutError) as exc:
            raise HTTPException(status_code=503, detail="CRM Redis unavailable") from exc
        finally:
            await redis.aclose()
        result["redis"] = "ok"
    return result


@router.get("/plans", response_model=list[PlanRead], summary="Current CRM plans")
async def list_plans(db: Annotated[AsyncSession, Depends(get_db)]) -> list[PlanVersion]:
    result = await db.scalars(
        select(PlanVersion)
        .where(PlanVersion.active.is_(True), PlanVersion.self_serve.is_(True))
        .order_by(PlanVersion.monthly_cents.asc())
    )
    return list(result)
