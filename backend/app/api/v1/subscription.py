from fastapi import APIRouter, Depends
from sqlalchemy import func, select

from app.api.deps import AuthContext, get_auth
from app.models import AIAgent, Property, Room, Subscription, SubscriptionPlan, User
from app.schemas.common import PlanOut

router = APIRouter(prefix="/subscription", tags=["subscription"])


@router.get("")
def current_subscription(ctx: AuthContext = Depends(get_auth)) -> dict:
    """Current plan, status and usage against plan limits (read-only in Phase 1)."""
    db = ctx.db
    sub = db.execute(select(Subscription).where(Subscription.organization_id == ctx.org_id)
                     .order_by(Subscription.created_at.desc())).scalars().first()
    plan = db.get(SubscriptionPlan, sub.plan_id) if sub else None

    def count(model, *conds) -> int:
        return db.execute(select(func.count()).select_from(model).where(*conds)).scalar_one()

    return {
        "subscription": None if sub is None else {
            "status": sub.status,
            "billing_interval": sub.billing_interval,
            "trial_ends_at": sub.trial_ends_at.isoformat() if sub.trial_ends_at else None,
            "current_period_end": sub.current_period_end.isoformat() if sub.current_period_end else None,
            "cancel_at_period_end": sub.cancel_at_period_end,
        },
        "plan": PlanOut.model_validate(plan).model_dump() if plan else None,
        "usage": {
            "properties": count(Property, Property.organization_id == ctx.org_id),
            "rooms": count(Room, Room.organization_id == ctx.org_id, Room.is_active),
            "users": count(User, User.organization_id == ctx.org_id, User.is_active),
            "enabled_agents": count(AIAgent, AIAgent.organization_id == ctx.org_id, AIAgent.is_enabled),
        },
    }
