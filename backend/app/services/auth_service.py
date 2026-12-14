"""Authentication workflows: sign-up, sign-in (with optional TOTP MFA),
refresh-token rotation, logout, email verification and password reset."""

import re
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pyotp
from fastapi import HTTPException, Request, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import set_tenant
from app.models import (
    AuthToken,
    Organization,
    Property,
    Role,
    Subscription,
    SubscriptionPlan,
    User,
    UserPropertyAccess,
    UserSession,
)
from app.models.enums import AuthTokenPurpose, SubscriptionStatus
from app.security.rate_limit import safe_ip
from app.security.tokens import (
    DUMMY_HASH,
    create_access_token,
    decrypt_secret,
    hash_password,
    new_opaque_token,
    sha256,
    verify_password,
)
from app.services.audit import record_audit
from app.services.email import send_email
from app.services.provisioning import provision_property

MAX_FAILED_LOGINS = 5
LOCKOUT_MINUTES = 15


@dataclass
class IssuedTokens:
    access_token: str
    refresh_token: str
    session_id: uuid.UUID


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")[:60] or "org"
    return f"{slug}-{secrets.token_hex(3)}"


def register_organization(
    db: Session,
    *,
    organization_name: str,
    full_name: str,
    email: str,
    password: str,
    property_name: str,
    timezone: str,
    currency: str,
    country: str | None,
    request: Request | None = None,
) -> User:
    email = email.strip().lower()
    if db.execute(select(User.id).where(User.email == email)).first():
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")

    org_id = uuid.uuid4()
    set_tenant(db, org_id)  # RLS: allow inserting this tenant's rows
    org = Organization(id=org_id, name=organization_name, slug=slugify(organization_name),
                       billing_email=email, country=country)
    db.add(org)
    db.flush()

    plan = db.execute(
        select(SubscriptionPlan).where(SubscriptionPlan.is_active).order_by(SubscriptionPlan.sort_order)
    ).scalars().first()
    if plan is not None:
        db.add(Subscription(
            organization_id=org.id, plan_id=plan.id, status=SubscriptionStatus.TRIALING,
            trial_ends_at=datetime.now(UTC) + timedelta(days=plan.trial_days),
        ))

    prop = Property(organization_id=org.id, name=property_name, code="MAIN", timezone=timezone,
                    currency=currency, country=country)
    db.add(prop)
    provision_property(db, prop)

    user = User(organization_id=org.id, email=email, password_hash=hash_password(password), full_name=full_name)
    db.add(user)
    db.flush()
    owner_role = db.execute(
        select(Role).where(Role.key == "organization_owner", Role.organization_id.is_(None))
    ).scalar_one()
    db.add(UserPropertyAccess(organization_id=org.id, user_id=user.id, property_id=None, role_id=owner_role.id))
    record_audit(db, organization_id=org.id, action="organization.created", entity_type="organization",
                 entity_id=org.id, actor_user_id=user.id, changes={"name": organization_name}, request=request)
    send_verification_email(db, user)
    return user


def authenticate(db: Session, email: str, password: str, mfa_code: str | None) -> User:
    email = email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is None:
        verify_password(password, DUMMY_HASH)  # constant-ish timing
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    now = datetime.now(UTC)
    if user.locked_until and user.locked_until > now:
        raise HTTPException(status.HTTP_423_LOCKED, "Account temporarily locked. Try again later.")
    if not verify_password(password, user.password_hash):
        user.failed_login_count += 1
        if user.failed_login_count >= MAX_FAILED_LOGINS:
            user.locked_until = now + timedelta(minutes=LOCKOUT_MINUTES)
            user.failed_login_count = 0
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid email or password")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is disabled")
    if user.mfa_enabled:
        if not mfa_code:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "MFA code required",
                                headers={"X-MFA-Required": "true"})
        secret = decrypt_secret(user.mfa_secret_encrypted or "")
        if not pyotp.TOTP(secret).verify(mfa_code, valid_window=1):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid MFA code",
                                headers={"X-MFA-Required": "true"})
    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now
    return user


def issue_session(db: Session, user: User, request: Request | None) -> IssuedTokens:
    refresh, digest = new_opaque_token()
    session = UserSession(
        user_id=user.id,
        refresh_token_hash=digest,
        expires_at=datetime.now(UTC) + timedelta(days=get_settings().refresh_token_ttl_days),
        user_agent=request.headers.get("user-agent", "")[:400] if request else None,
        ip_address=safe_ip(request),
    )
    db.add(session)
    db.flush()
    return IssuedTokens(create_access_token(user.id, user.organization_id, session.id), refresh, session.id)


def rotate_refresh(db: Session, refresh_token: str, request: Request | None) -> tuple[User, IssuedTokens]:
    digest = sha256(refresh_token)
    session = db.execute(select(UserSession).where(UserSession.refresh_token_hash == digest)).scalar_one_or_none()
    now = datetime.now(UTC)
    if session is None or session.expires_at < now:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    if session.revoked_at is not None:
        # A revoked token was replayed: assume theft and end every session of this user.
        db.execute(update(UserSession).where(UserSession.user_id == session.user_id, UserSession.revoked_at.is_(None))
                   .values(revoked_at=now))
        db.commit()
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    user = db.get(User, session.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Session expired")
    session.revoked_at = now
    return user, issue_session(db, user, request)


def revoke_session(db: Session, session_id: uuid.UUID) -> None:
    session = db.get(UserSession, session_id)
    if session and session.revoked_at is None:
        session.revoked_at = datetime.now(UTC)


def _issue_token(db: Session, user: User, purpose: AuthTokenPurpose, ttl: timedelta) -> str:
    db.execute(update(AuthToken).where(AuthToken.user_id == user.id, AuthToken.purpose == purpose,
                                       AuthToken.used_at.is_(None)).values(used_at=datetime.now(UTC)))
    token, digest = new_opaque_token()
    db.add(AuthToken(user_id=user.id, purpose=purpose, token_hash=digest, expires_at=datetime.now(UTC) + ttl))
    return token


def _consume_token(db: Session, token: str, purpose: AuthTokenPurpose) -> User:
    row = db.execute(select(AuthToken).where(AuthToken.token_hash == sha256(token), AuthToken.purpose == purpose)
                     ).scalar_one_or_none()
    if row is None or row.used_at is not None or row.expires_at < datetime.now(UTC):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This link is invalid or has expired")
    row.used_at = datetime.now(UTC)
    user = db.get(User, row.user_id)
    assert user is not None
    return user


def send_verification_email(db: Session, user: User) -> None:
    s = get_settings()
    token = _issue_token(db, user, AuthTokenPurpose.EMAIL_VERIFICATION, timedelta(hours=s.email_token_ttl_hours))
    link = f"{s.frontend_url}/verify-email?token={token}"
    send_email(db, to=user.email, subject="Verify your HotelSync email", template="verify_email",
               body=f"Hi {user.full_name},\n\nConfirm your email address: {link}\n\n"
                    f"This link expires in {s.email_token_ttl_hours} hours.")


def verify_email(db: Session, token: str) -> User:
    user = _consume_token(db, token, AuthTokenPurpose.EMAIL_VERIFICATION)
    if user.email_verified_at is None:
        user.email_verified_at = datetime.now(UTC)
    return user


def request_password_reset(db: Session, email: str) -> None:
    """Always succeeds from the caller's point of view (no account enumeration)."""
    user = db.execute(select(User).where(User.email == email.strip().lower())).scalar_one_or_none()
    if user is None or not user.is_active:
        return
    s = get_settings()
    token = _issue_token(db, user, AuthTokenPurpose.PASSWORD_RESET, timedelta(minutes=s.password_reset_ttl_minutes))
    link = f"{s.frontend_url}/reset-password?token={token}"
    send_email(db, to=user.email, subject="Reset your HotelSync password", template="password_reset",
               body=f"Hi {user.full_name},\n\nReset your password: {link}\n\n"
                    f"This link expires in {s.password_reset_ttl_minutes} minutes. "
                    "If you did not ask for this, ignore this email.")


def reset_password(db: Session, token: str, new_password: str) -> User:
    user = _consume_token(db, token, AuthTokenPurpose.PASSWORD_RESET)
    user.password_hash = hash_password(new_password)
    user.failed_login_count = 0
    user.locked_until = None
    # Sign out everywhere after a reset.
    db.execute(update(UserSession).where(UserSession.user_id == user.id, UserSession.revoked_at.is_(None))
               .values(revoked_at=datetime.now(UTC)))
    if user.organization_id:
        set_tenant(db, user.organization_id)
        record_audit(db, organization_id=user.organization_id, action="user.password_reset",
                     entity_type="user", entity_id=user.id, actor_user_id=user.id)
    return user


def first_property_id(db: Session, user: User) -> uuid.UUID | None:
    return db.execute(
        select(Property.id).where(Property.organization_id == user.organization_id, Property.is_active)
        .order_by(Property.created_at)
    ).scalars().first()
