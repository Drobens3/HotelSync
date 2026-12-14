import secrets

import pyotp
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE, AuthContext, accessible_property_ids, get_auth
from app.core.config import get_settings
from app.core.database import get_db, set_tenant
from app.models import Organization, Property, Role, UserPropertyAccess
from app.schemas.common import (
    EmailIn,
    LoginIn,
    MeOut,
    MfaSetupOut,
    MfaVerifyIn,
    OrganizationOut,
    PasswordResetIn,
    PropertySummary,
    RegisterIn,
    TokenIn,
    TokenOut,
)
from app.security.rate_limit import auth_rate_limit
from app.security.tokens import decrypt_secret, encrypt_secret
from app.services import auth_service
from app.services.audit import record_audit

router = APIRouter(prefix="/auth", tags=["auth"])
REFRESH_PATH = "/api/v1/auth"


def _set_cookies(response: Response, tokens: auth_service.IssuedTokens) -> None:
    s = get_settings()
    common = {"secure": s.cookie_secure, "samesite": "lax", "domain": s.cookie_domain}
    response.set_cookie(ACCESS_COOKIE, tokens.access_token, httponly=True, path="/",
                        max_age=s.access_token_ttl_minutes * 60, **common)
    response.set_cookie(REFRESH_COOKIE, tokens.refresh_token, httponly=True, path=REFRESH_PATH,
                        max_age=s.refresh_token_ttl_days * 86400, **common)
    # Readable by JS on purpose: echoed in the X-CSRF-Token header (double submit).
    response.set_cookie(CSRF_COOKIE, secrets.token_urlsafe(24), httponly=False, path="/",
                        max_age=s.refresh_token_ttl_days * 86400, **common)


def _clear_cookies(response: Response) -> None:
    s = get_settings()
    response.delete_cookie(ACCESS_COOKIE, path="/", domain=s.cookie_domain)
    response.delete_cookie(REFRESH_COOKIE, path=REFRESH_PATH, domain=s.cookie_domain)
    response.delete_cookie(CSRF_COOKIE, path="/", domain=s.cookie_domain)


def _token_out(tokens: auth_service.IssuedTokens, include_refresh: bool) -> TokenOut:
    return TokenOut(
        access_token=tokens.access_token,
        expires_in=get_settings().access_token_ttl_minutes * 60,
        refresh_token=tokens.refresh_token if include_refresh else None,
    )


@router.post("/register", response_model=TokenOut, status_code=201, dependencies=[Depends(auth_rate_limit)])
def register(body: RegisterIn, request: Request, response: Response, db: Session = Depends(get_db)) -> TokenOut:
    """Create an organization, its first property and the owner account (free trial)."""
    user = auth_service.register_organization(db, request=request, **body.model_dump())
    tokens = auth_service.issue_session(db, user, request)
    db.commit()
    _set_cookies(response, tokens)
    return _token_out(tokens, include_refresh=False)


@router.post("/login", response_model=TokenOut, dependencies=[Depends(auth_rate_limit)])
def login(body: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)) -> TokenOut:
    """Sign in. Browsers get httpOnly cookies; API clients use the returned bearer token.
    If MFA is enabled the first attempt fails with 401 and `X-MFA-Required: true`."""
    user = auth_service.authenticate(db, body.email, body.password, body.mfa_code)
    tokens = auth_service.issue_session(db, user, request)
    if user.organization_id:
        set_tenant(db, user.organization_id)
        record_audit(db, organization_id=user.organization_id, action="auth.login", entity_type="user",
                     entity_id=user.id, actor_user_id=user.id, request=request)
    db.commit()
    _set_cookies(response, tokens)
    wants_refresh = request.headers.get("x-client-type") == "api"
    return _token_out(tokens, include_refresh=wants_refresh)


@router.post("/refresh", response_model=TokenOut)
def refresh(request: Request, response: Response, db: Session = Depends(get_db)) -> TokenOut:
    token = request.cookies.get(REFRESH_COOKIE) or request.headers.get("x-refresh-token")
    if not token:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    _, tokens = auth_service.rotate_refresh(db, token, request)
    db.commit()
    _set_cookies(response, tokens)
    return _token_out(tokens, include_refresh=request.headers.get("x-client-type") == "api")


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, ctx: AuthContext = Depends(get_auth)) -> Response:
    auth_service.revoke_session(ctx.db, ctx.session_id)
    record_audit(ctx.db, organization_id=ctx.org_id, action="auth.logout", entity_type="user",
                 entity_id=ctx.user.id, actor_user_id=ctx.user.id, request=request)
    ctx.db.commit()
    response.status_code = 204
    _clear_cookies(response)
    return response


@router.get("/me", response_model=MeOut)
def me(ctx: AuthContext = Depends(get_auth)) -> MeOut:
    db = ctx.db
    org = db.get(Organization, ctx.org_id)
    grants = db.execute(
        select(UserPropertyAccess, Role).join(Role, Role.id == UserPropertyAccess.role_id)
        .where(UserPropertyAccess.user_id == ctx.user.id)
    ).all()
    allowed = accessible_property_ids(db, ctx.user)
    q = select(Property).where(Property.organization_id == ctx.org_id, Property.is_active).order_by(Property.name)
    if allowed is not None:
        q = q.where(Property.id.in_(allowed))
    props = db.execute(q).scalars().all()
    return MeOut(
        id=ctx.user.id,
        email=ctx.user.email,
        full_name=ctx.user.full_name,
        job_title=ctx.user.job_title,
        email_verified=ctx.user.email_verified_at is not None,
        mfa_enabled=ctx.user.mfa_enabled,
        organization=OrganizationOut.model_validate(org),
        roles=[{"key": r.key, "name": r.name, "property_id": str(a.property_id) if a.property_id else None}
               for a, r in grants],
        org_permissions=sorted(ctx.org_permissions),
        properties=[PropertySummary.model_validate(p) for p in props],
    )


@router.post("/verify-email", status_code=204, dependencies=[Depends(auth_rate_limit)])
def verify_email(body: TokenIn, db: Session = Depends(get_db)) -> Response:
    auth_service.verify_email(db, body.token)
    db.commit()
    return Response(status_code=204)


@router.post("/resend-verification", status_code=204, dependencies=[Depends(auth_rate_limit)])
def resend_verification(ctx: AuthContext = Depends(get_auth)) -> Response:
    if ctx.user.email_verified_at is None:
        auth_service.send_verification_email(ctx.db, ctx.user)
        ctx.db.commit()
    return Response(status_code=204)


@router.post("/password-reset/request", status_code=202, dependencies=[Depends(auth_rate_limit)])
def password_reset_request(body: EmailIn, db: Session = Depends(get_db)) -> dict:
    auth_service.request_password_reset(db, body.email)
    db.commit()
    return {"detail": "If an account exists for this email, a reset link has been sent."}


@router.post("/password-reset/confirm", status_code=204, dependencies=[Depends(auth_rate_limit)])
def password_reset_confirm(body: PasswordResetIn, db: Session = Depends(get_db)) -> Response:
    auth_service.reset_password(db, body.token, body.password)
    db.commit()
    return Response(status_code=204)


@router.post("/mfa/setup", response_model=MfaSetupOut)
def mfa_setup(ctx: AuthContext = Depends(get_auth)) -> MfaSetupOut:
    """Start TOTP enrollment. MFA is not enforced until /mfa/enable confirms a code."""
    if ctx.user.mfa_enabled:
        raise HTTPException(status.HTTP_409_CONFLICT, "MFA is already enabled")
    secret = pyotp.random_base32()
    ctx.user.mfa_secret_encrypted = encrypt_secret(secret)
    ctx.db.commit()
    uri = pyotp.TOTP(secret).provisioning_uri(name=ctx.user.email, issuer_name="HotelSync")
    return MfaSetupOut(secret=secret, otpauth_uri=uri)


@router.post("/mfa/enable", status_code=204)
def mfa_enable(body: MfaVerifyIn, request: Request, ctx: AuthContext = Depends(get_auth)) -> Response:
    if not ctx.user.mfa_secret_encrypted:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Start MFA setup first")
    if not pyotp.TOTP(decrypt_secret(ctx.user.mfa_secret_encrypted)).verify(body.code, valid_window=1):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid code")
    ctx.user.mfa_enabled = True
    record_audit(ctx.db, organization_id=ctx.org_id, action="auth.mfa_enabled", entity_type="user",
                 entity_id=ctx.user.id, actor_user_id=ctx.user.id, request=request)
    ctx.db.commit()
    return Response(status_code=204)


@router.post("/mfa/disable", status_code=204)
def mfa_disable(body: MfaVerifyIn, request: Request, ctx: AuthContext = Depends(get_auth)) -> Response:
    if not ctx.user.mfa_enabled or not ctx.user.mfa_secret_encrypted:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "MFA is not enabled")
    if not pyotp.TOTP(decrypt_secret(ctx.user.mfa_secret_encrypted)).verify(body.code, valid_window=1):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid code")
    ctx.user.mfa_enabled = False
    ctx.user.mfa_secret_encrypted = None
    record_audit(ctx.db, organization_id=ctx.org_id, action="auth.mfa_disabled", entity_type="user",
                 entity_id=ctx.user.id, actor_user_id=ctx.user.id, request=request)
    ctx.db.commit()
    return Response(status_code=204)
