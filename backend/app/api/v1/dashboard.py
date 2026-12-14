from fastapi import APIRouter, Depends, Query

from app.api.deps import PropertyContext, require_property_permission
from app.services import dashboard

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/kpis")
def kpis(ctx: PropertyContext = Depends(require_property_permission("dashboard:view"))) -> dict:
    return dashboard.kpis(ctx.db, ctx.property)


@router.get("/charts")
def charts(
    days: int = Query(30, ge=7, le=365),
    ctx: PropertyContext = Depends(require_property_permission("dashboard:view")),
) -> dict:
    return dashboard.charts(ctx.db, ctx.property, days)


@router.get("/lists")
def lists(ctx: PropertyContext = Depends(require_property_permission("dashboard:view"))) -> dict:
    return dashboard.lists(ctx.db, ctx.property)
