"""Request authentication, tenant binding and authorization dependencies.

Every authenticated request:
  1. resolves the user from the access token (Bearer header or httpOnly cookie),
  2. checks the server-side session is still valid (logout revokes immediately),
  3. binds the DB session to the user's organization (enables RLS filtering),
  4. for property endpoints, checks the user's grants for that property and the
     permission the endpoint requires.
"""

import builtins
import secrets
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db, set_tenant
from app.models import Permission, Property, RolePermission, User, UserPropertyAccess, UserSession
from app.security.tokens import decode_access_token

ACCESS_COOKIE = "hs_access"
REFRESH_COOKIE = "hs_refresh"
CSRF_COOKIE = "hs_csrf"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


@dataclass
class AuthContext:
    db: Session
    user: User
    org_id: uuid.UUID
    session_id: uuid.UUID
    org_permissions: set[str] = field(default_factory=set)

    def has_org(self, perm: str) -> bool:
        return perm in self.org_permissions


@dataclass
class PropertyContext(AuthContext):
    property: Property | None = None
    permissions: set[str] = field(default_factory=set)

    @builtins.property
    def property_id(self) -> uuid.UUID:
        assert self.property is not None
        return self.property.id


def _unauthorized(detail: str = "Not authenticated") -> HTTPException:
    return HTTPException(status.HTTP_401_UNAUTHORIZED, detail, headers={"WWW-Authenticate": "Bearer"})


def permissions_for(db: Session, user_id: uuid.UUID, property_id: uuid.UUID | None) -> set[str]:
    """Union of permissions from org-wide grants and (if given) grants on the property."""
    cond = UserPropertyAccess.property_id.is_(None)
    if property_id is not None:
        cond = cond | (UserPropertyAccess.property_id == property_id)
    rows = db.execute(
        select(Permission.key)
        .join(RolePermission, RolePermission.permission_id == Permission.id)
        .join(UserPropertyAccess, UserPropertyAccess.role_id == RolePermission.role_id)
        .where(UserPropertyAccess.user_id == user_id, cond)
        .distinct()
    ).scalars()
    return set(rows)


def accessible_property_ids(db: Session, user: User) -> list[uuid.UUID] | None:
    """None means every property of the organization (user has an org-wide grant)."""
    grants = db.execute(
        select(UserPropertyAccess.property_id).where(UserPropertyAccess.user_id == user.id)
    ).scalars().all()
    if any(g is None for g in grants):
        return None
    return [g for g in grants if g is not None]


def get_auth(
    request: Request,
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
) -> AuthContext:
    token: str | None = None
    via_cookie = False
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif request.cookies.get(ACCESS_COOKIE):
        token = request.cookies[ACCESS_COOKIE]
        via_cookie = True
    if not token:
        raise _unauthorized()

    # Cookie-authenticated state changes must carry the double-submit CSRF token.
    if via_cookie and request.method not in SAFE_METHODS:
        header = request.headers.get("x-csrf-token", "")
        cookie = request.cookies.get(CSRF_COOKIE, "")
        if not header or not cookie or not secrets.compare_digest(header, cookie):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "CSRF token missing or invalid")

    try:
        payload = decode_access_token(token)
        user_id = uuid.UUID(payload["sub"])
        session_id = uuid.UUID(payload["sid"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise _unauthorized("Invalid or expired token") from None

    sess = db.get(UserSession, session_id)
    now = datetime.now(UTC)
    if sess is None or sess.user_id != user_id or sess.revoked_at is not None or sess.expires_at < now:
        raise _unauthorized("Session expired")
    user = db.get(User, user_id)
    if user is None or not user.is_active or user.organization_id is None:
        raise _unauthorized("Account disabled")

    set_tenant(db, user.organization_id)
    ctx = AuthContext(db=db, user=user, org_id=user.organization_id, session_id=session_id)
    ctx.org_permissions = permissions_for(db, user.id, None)
    return ctx


def require_org_permission(perm: str) -> Callable[..., AuthContext]:
    def dep(ctx: AuthContext = Depends(get_auth)) -> AuthContext:
        if perm not in ctx.org_permissions:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Missing permission: {perm}")
        return ctx

    return dep


def load_property_context(ctx: AuthContext, property_id: uuid.UUID) -> PropertyContext:
    prop = ctx.db.execute(
        select(Property).where(Property.id == property_id, Property.organization_id == ctx.org_id)
    ).scalar_one_or_none()
    if prop is None:
        # Same response whether the property is in another tenant or doesn't exist.
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    allowed = accessible_property_ids(ctx.db, ctx.user)
    if allowed is not None and prop.id not in allowed:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    return PropertyContext(
        db=ctx.db,
        user=ctx.user,
        org_id=ctx.org_id,
        session_id=ctx.session_id,
        org_permissions=ctx.org_permissions,
        property=prop,
        permissions=permissions_for(ctx.db, ctx.user.id, prop.id),
    )


def require_property_permission(perm: str) -> Callable[..., PropertyContext]:
    """Property endpoints take the property from the `X-Property-Id` header."""

    def dep(
        ctx: AuthContext = Depends(get_auth),
        x_property_id: str | None = Header(default=None, alias="X-Property-Id"),
    ) -> PropertyContext:
        if not x_property_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "X-Property-Id header is required")
        try:
            pid = uuid.UUID(x_property_id)
        except ValueError:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid X-Property-Id") from None
        pctx = load_property_context(ctx, pid)
        if perm not in pctx.permissions:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Missing permission: {perm}")
        return pctx

    return dep
