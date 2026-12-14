import re

import pyotp
from sqlalchemy import select

from app.models import EmailOutbox
from tests.conftest import PASSWORD, login, register_tenant


def _last_link(admin_db, email: str, template: str) -> str:
    msg = admin_db.execute(
        select(EmailOutbox).where(EmailOutbox.to_address == email, EmailOutbox.template == template)
        .order_by(EmailOutbox.created_at.desc())
    ).scalars().first()
    assert msg is not None
    return re.search(r"token=([\w-]+)", msg.body_text).group(1)


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["database"] is True


def test_register_creates_org_property_and_owner(client, tenant):
    me = client.get("/api/v1/auth/me", headers=tenant.headers).json()
    assert me["email"] == tenant.email
    assert me["roles"][0]["key"] == "organization_owner"
    assert len(me["properties"]) == 1
    assert "properties:manage" in me["org_permissions"]
    assert me["email_verified"] is False


def test_register_duplicate_email_conflicts(client, tenant):
    r = client.post("/api/v1/auth/register", json={
        "organization_name": "X", "full_name": "Y", "email": tenant.email.upper(), "password": PASSWORD,
        "property_name": "Z", "timezone": "UTC", "currency": "USD",
    })
    assert r.status_code == 409


def test_register_validates_password_and_timezone(client):
    r = client.post("/api/v1/auth/register", json={
        "organization_name": "X", "full_name": "Y", "email": "weak@pw.example.com", "password": "short",
        "property_name": "Z", "timezone": "Mars/Base", "currency": "USD",
    })
    assert r.status_code == 422


def test_login_wrong_password_and_lockout(client, tenant):
    for _ in range(5):
        assert client.post("/api/v1/auth/login", json={"email": tenant.email, "password": "wrong-pass-1"}
                           ).status_code == 401
    r = client.post("/api/v1/auth/login", json={"email": tenant.email, "password": PASSWORD})
    assert r.status_code == 423


def test_unknown_email_same_error(client):
    r = client.post("/api/v1/auth/login", json={"email": "nobody@nowhere.example.com", "password": "whatever-123"})
    assert r.status_code == 401
    assert r.json()["detail"] == "Invalid email or password"


def test_requires_authentication(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"}).status_code == 401


def test_logout_revokes_access_token(client, tenant):
    token = login(client, tenant.email)
    h = {"Authorization": f"Bearer {token}"}
    assert client.get("/api/v1/auth/me", headers=h).status_code == 200
    assert client.post("/api/v1/auth/logout", headers=h).status_code == 204
    assert client.get("/api/v1/auth/me", headers=h).status_code == 401


def test_cookie_session_requires_csrf_for_mutations(client, tenant):
    r = client.post("/api/v1/auth/login", json={"email": tenant.email, "password": PASSWORD})
    assert r.status_code == 200
    assert "hs_access" in client.cookies and "hs_csrf" in client.cookies
    # Safe request works with the cookie alone.
    assert client.get("/api/v1/auth/me").status_code == 200
    # State change without the CSRF header is rejected.
    assert client.post("/api/v1/notifications/read-all").status_code == 403
    r = client.post("/api/v1/notifications/read-all", headers={"X-CSRF-Token": client.cookies["hs_csrf"]})
    assert r.status_code == 204
    client.cookies.clear()


def test_refresh_rotation_and_replay_detection(client, tenant):
    r = client.post("/api/v1/auth/login", json={"email": tenant.email, "password": PASSWORD},
                    headers={"X-Client-Type": "api"})
    first_refresh = r.json()["refresh_token"]
    client.cookies.clear()
    r = client.post("/api/v1/auth/refresh", headers={"X-Refresh-Token": first_refresh, "X-Client-Type": "api"})
    assert r.status_code == 200
    second = r.json()
    client.cookies.clear()
    # Replaying the rotated token is treated as theft: every session is revoked.
    assert client.post("/api/v1/auth/refresh", headers={"X-Refresh-Token": first_refresh}).status_code == 401
    client.cookies.clear()
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {second['access_token']}"}
                      ).status_code == 401


def test_email_verification(client, admin_db):
    t = register_tenant(client)
    token = _last_link(admin_db, t.email, "verify_email")
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 204
    assert client.get("/api/v1/auth/me", headers=t.headers).json()["email_verified"] is True
    # Single use.
    assert client.post("/api/v1/auth/verify-email", json={"token": token}).status_code == 400


def test_password_reset(client, admin_db, tenant):
    r = client.post("/api/v1/auth/password-reset/request", json={"email": tenant.email})
    assert r.status_code == 202
    # Unknown emails get the same response (no account enumeration).
    assert client.post("/api/v1/auth/password-reset/request", json={"email": "ghost@x.example.com"}
                       ).status_code == 202
    token = _last_link(admin_db, tenant.email, "password_reset")
    assert client.post("/api/v1/auth/password-reset/confirm",
                       json={"token": token, "password": "Brand-New-Pass-77"}).status_code == 204
    # Existing sessions were revoked.
    assert client.get("/api/v1/auth/me", headers=tenant.headers).status_code == 401
    assert client.post("/api/v1/auth/login", json={"email": tenant.email, "password": PASSWORD}).status_code == 401
    login(client, tenant.email, "Brand-New-Pass-77")


def test_mfa_enrollment_and_login(client, tenant):
    h = {"Authorization": f"Bearer {tenant.token}"}
    setup = client.post("/api/v1/auth/mfa/setup", headers=h).json()
    totp = pyotp.TOTP(setup["secret"])
    assert client.post("/api/v1/auth/mfa/enable", json={"code": "000000"}, headers=h).status_code == 400
    assert client.post("/api/v1/auth/mfa/enable", json={"code": totp.now()}, headers=h).status_code == 204
    r = client.post("/api/v1/auth/login", json={"email": tenant.email, "password": PASSWORD})
    assert r.status_code == 401 and r.headers.get("x-mfa-required") == "true"
    login(client, tenant.email, mfa_code=totp.now())


def test_rate_limit_on_auth(client, monkeypatch):
    from app.core.config import get_settings

    monkeypatch.setattr(get_settings(), "rate_limit_auth_per_minute", 3)
    codes = [client.post("/api/v1/auth/login", json={"email": "rl@x.example.com", "password": "nope-12345"}
                         ).status_code for _ in range(5)]
    assert codes[:3] == [401, 401, 401]
    assert codes[-1] == 429
