"""Unauthenticated endpoints used by the marketing site."""

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.registry import AGENTS
from app.core.database import get_db
from app.models import DemoRequest, SubscriptionPlan
from app.schemas.common import DemoRequestIn, PlanOut
from app.security.rate_limit import client_ip, limiter

router = APIRouter(prefix="/public", tags=["public"])


@router.get("/plans", response_model=list[PlanOut])
def plans(db: Session = Depends(get_db)) -> list[SubscriptionPlan]:
    return list(db.execute(
        select(SubscriptionPlan).where(SubscriptionPlan.is_public, SubscriptionPlan.is_active)
        .order_by(SubscriptionPlan.sort_order)
    ).scalars())


@router.get("/agents")
def agents() -> list[dict]:
    return [{"key": a.key, "name": a.name, "department": a.department, "icon": a.icon,
             "description": a.description, "implementation_status": a.status.value,
             "planned_phase": a.planned_phase} for a in AGENTS]


@router.post("/demo-requests", status_code=201)
def demo_request(body: DemoRequestIn, request: Request, db: Session = Depends(get_db)) -> dict:
    if not limiter.hit(f"demo:{client_ip(request)}", 5, 3600):
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, "Too many requests. Please try again later.")
    db.add(DemoRequest(**body.model_dump()))
    db.commit()
    return {"detail": "Thanks! Our team will contact you shortly."}
