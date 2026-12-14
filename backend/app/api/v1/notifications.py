import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select, update

from app.api.deps import AuthContext, get_auth
from app.models import Notification

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("")
def list_notifications(ctx: AuthContext = Depends(get_auth)) -> dict:
    base = select(Notification).where(Notification.user_id == ctx.user.id, Notification.organization_id == ctx.org_id)
    items = ctx.db.execute(base.order_by(Notification.created_at.desc()).limit(30)).scalars().all()
    unread = ctx.db.execute(
        select(func.count()).select_from(Notification).where(
            Notification.user_id == ctx.user.id, Notification.read_at.is_(None)
        )
    ).scalar_one()
    return {
        "unread": unread,
        "items": [
            {"id": str(n.id), "category": n.category, "title": n.title, "body": n.body, "link": n.link,
             "read": n.read_at is not None, "created_at": n.created_at.isoformat()}
            for n in items
        ],
    }


@router.post("/{notification_id}/read", status_code=204)
def mark_read(notification_id: uuid.UUID, ctx: AuthContext = Depends(get_auth)) -> Response:
    n = ctx.db.get(Notification, notification_id)
    if n is None or n.user_id != ctx.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found")
    if n.read_at is None:
        n.read_at = datetime.now(UTC)
    ctx.db.commit()
    return Response(status_code=204)


@router.post("/read-all", status_code=204)
def mark_all_read(ctx: AuthContext = Depends(get_auth)) -> Response:
    ctx.db.execute(
        update(Notification).where(Notification.user_id == ctx.user.id, Notification.read_at.is_(None))
        .values(read_at=datetime.now(UTC))
    )
    ctx.db.commit()
    return Response(status_code=204)
