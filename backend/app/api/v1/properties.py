import uuid

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.api.deps import AuthContext, accessible_property_ids, get_auth, load_property_context, require_org_permission
from app.models import HotelBusinessDate, Property, Room, Subscription, SubscriptionPlan
from app.models.enums import BusinessDateStatus
from app.schemas.common import PropertyCreate, PropertyOut, PropertyUpdate
from app.services.audit import record_audit
from app.services.provisioning import provision_property

router = APIRouter(prefix="/properties", tags=["properties"])


def _out(ctx: AuthContext, prop: Property) -> PropertyOut:
    out = PropertyOut.model_validate(prop)
    out.room_count = ctx.db.execute(
        select(func.count()).select_from(Room).where(Room.property_id == prop.id, Room.is_active)
    ).scalar_one()
    out.business_date = ctx.db.execute(
        select(HotelBusinessDate.business_date).where(
            HotelBusinessDate.property_id == prop.id, HotelBusinessDate.status == BusinessDateStatus.OPEN
        ).order_by(HotelBusinessDate.business_date.desc())
    ).scalars().first()
    return out


@router.get("", response_model=list[PropertyOut])
def list_properties(ctx: AuthContext = Depends(get_auth)) -> list[PropertyOut]:
    """Properties the caller can access (all of them for organization-wide roles)."""
    q = select(Property).where(Property.organization_id == ctx.org_id).order_by(Property.name)
    allowed = accessible_property_ids(ctx.db, ctx.user)
    if allowed is not None:
        q = q.where(Property.id.in_(allowed))
    return [_out(ctx, p) for p in ctx.db.execute(q).scalars()]


@router.get("/{property_id}", response_model=PropertyOut)
def get_property(property_id: uuid.UUID, ctx: AuthContext = Depends(get_auth)) -> PropertyOut:
    pctx = load_property_context(ctx, property_id)
    if "properties:view" not in pctx.permissions:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing permission: properties:view")
    return _out(ctx, pctx.property)


@router.post("", response_model=PropertyOut, status_code=201)
def create_property(
    body: PropertyCreate, request: Request, ctx: AuthContext = Depends(require_org_permission("properties:manage"))
) -> PropertyOut:
    db = ctx.db
    sub = db.execute(select(Subscription).where(Subscription.organization_id == ctx.org_id)).scalars().first()
    if sub is not None:
        plan = db.get(SubscriptionPlan, sub.plan_id)
        if plan and plan.max_properties is not None:
            count = db.execute(
                select(func.count()).select_from(Property).where(Property.organization_id == ctx.org_id)
            ).scalar_one()
            if count >= plan.max_properties:
                raise HTTPException(
                    status.HTTP_402_PAYMENT_REQUIRED,
                    f"Your {plan.name} plan allows {plan.max_properties} properties. Upgrade to add more.",
                )
    prop = Property(organization_id=ctx.org_id, **body.model_dump())
    db.add(prop)
    try:
        provision_property(db, prop)
        record_audit(db, organization_id=ctx.org_id, property_id=prop.id, action="property.created",
                     entity_type="property", entity_id=prop.id, actor_user_id=ctx.user.id,
                     changes=body.model_dump(), request=request)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A property with this code already exists") from None
    return _out(ctx, prop)


@router.patch("/{property_id}", response_model=PropertyOut)
def update_property(
    property_id: uuid.UUID,
    body: PropertyUpdate,
    request: Request,
    ctx: AuthContext = Depends(require_org_permission("properties:manage")),
) -> PropertyOut:
    prop = load_property_context(ctx, property_id).property
    assert prop is not None
    data = body.model_dump(exclude_unset=True)
    changes = {}
    for key, value in data.items():
        if getattr(prop, key) != value:
            changes[key] = {"from": getattr(prop, key), "to": value}
            setattr(prop, key, value)
    if changes:
        record_audit(ctx.db, organization_id=ctx.org_id, property_id=prop.id, action="property.updated",
                     entity_type="property", entity_id=prop.id, actor_user_id=ctx.user.id, changes=changes,
                     request=request)
    try:
        ctx.db.commit()
    except IntegrityError:
        ctx.db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "A property with this code already exists") from None
    return _out(ctx, prop)
