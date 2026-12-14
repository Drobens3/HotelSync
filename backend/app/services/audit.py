"""Audit logging. Rows are append-only (the app role cannot UPDATE/DELETE them)."""

import uuid
from typing import Any

from fastapi import Request
from sqlalchemy.orm import Session

from app.models import AuditLog
from app.security.rate_limit import safe_ip


def record_audit(
    db: Session,
    *,
    organization_id: uuid.UUID,
    action: str,
    entity_type: str,
    entity_id: Any = None,
    actor_user_id: uuid.UUID | None = None,
    actor_agent_key: str | None = None,
    property_id: uuid.UUID | None = None,
    changes: dict | None = None,
    request: Request | None = None,
) -> AuditLog:
    entry = AuditLog(
        organization_id=organization_id,
        property_id=property_id,
        actor_user_id=actor_user_id,
        actor_agent_key=actor_agent_key,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id) if entity_id is not None else None,
        changes=_jsonable(changes or {}),
        ip_address=safe_ip(request),
        user_agent=(request.headers.get("user-agent", "")[:400] if request else None),
    )
    db.add(entry)
    return entry


def _jsonable(value: Any) -> Any:
    if isinstance(value, dict):
        return {k: _jsonable(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_jsonable(v) for v in value]
    if isinstance(value, str | int | float | bool) or value is None:
        return value
    return str(value)
