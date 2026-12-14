import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select

from app.api.deps import AuthContext, get_auth, load_property_context
from app.models import AuditLog, User

router = APIRouter(prefix="/audit-logs", tags=["audit"])


@router.get("")
def list_audit_logs(
    property_id: uuid.UUID | None = None,
    action: str | None = Query(default=None, max_length=80),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    ctx: AuthContext = Depends(get_auth),
) -> dict:
    """Organization-wide logs need audit:view on an org-wide role; property logs
    need audit:view on that property."""
    q = select(AuditLog, User.full_name).outerjoin(User, User.id == AuditLog.actor_user_id).where(
        AuditLog.organization_id == ctx.org_id
    )
    if property_id is not None:
        pctx = load_property_context(ctx, property_id)
        if "audit:view" not in pctx.permissions:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing permission: audit:view")
        q = q.where(AuditLog.property_id == property_id)
    elif "audit:view" not in ctx.org_permissions:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Missing permission: audit:view")
    if action:
        q = q.where(AuditLog.action.ilike(f"{action}%"))
    total = ctx.db.execute(select(func.count()).select_from(q.subquery())).scalar_one()
    rows = ctx.db.execute(q.order_by(AuditLog.created_at.desc()).limit(limit).offset(offset)).all()
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {"id": str(a.id), "action": a.action, "entity_type": a.entity_type, "entity_id": a.entity_id,
             "actor": name or (f"agent:{a.actor_agent_key}" if a.actor_agent_key else "system"),
             "property_id": str(a.property_id) if a.property_id else None, "changes": a.changes,
             "ip_address": str(a.ip_address) if a.ip_address else None, "created_at": a.created_at.isoformat()}
            for a, name in rows
        ],
    }
