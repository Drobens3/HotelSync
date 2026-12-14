"""Test fixtures.

Tests run against a real PostgreSQL database (default: hotelsync_test) because
tenant isolation relies on PostgreSQL row-level security and exclusion
constraints. The schema is rebuilt from the Alembic migrations once per run.
"""

import os
import uuid

os.environ.setdefault("DATABASE_URL", "postgresql+psycopg://hotelsync_app:hotelsync_app@localhost:5432/hotelsync_test")
os.environ.setdefault("DATABASE_ADMIN_URL", "postgresql+psycopg://hotelsync:hotelsync@localhost:5432/hotelsync_test")
os.environ["ENVIRONMENT"] = "test"
os.environ["REDIS_URL"] = ""
os.environ["RATE_LIMIT_AUTH_PER_MINUTE"] = "10000"
os.environ["RATE_LIMIT_DEFAULT_PER_MINUTE"] = "100000"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine, select, text  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import get_settings  # noqa: E402
from app.models import Role, Subscription, SubscriptionPlan, User, UserPropertyAccess  # noqa: E402
from app.security.tokens import hash_password  # noqa: E402

PASSWORD = "Correct-Horse-42"
BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.fixture(scope="session")
def admin_engine():
    settings = get_settings()
    engine = create_engine(settings.database_admin_url)
    with engine.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    cfg = Config(os.path.join(BACKEND_DIR, "alembic.ini"))
    cfg.set_main_option("script_location", os.path.join(BACKEND_DIR, "migrations"))
    cfg.attributes["url"] = settings.database_admin_url
    command.upgrade(cfg, "head")
    from app.cli.seed import seed_plans

    with Session(engine) as db:
        seed_plans(db)
        db.commit()
    yield engine
    engine.dispose()


@pytest.fixture()
def admin_db(admin_engine):
    """Owner connection (bypasses RLS) for arranging test data."""
    with Session(admin_engine) as db:
        yield db


@pytest.fixture()
def client(admin_engine):  # noqa: ARG001
    from app.main import app
    from app.security.rate_limit import limiter

    limiter.reset()
    with TestClient(app) as c:
        yield c


class Tenant:
    def __init__(self, client: TestClient, email: str, token: str, property_id: str, org_id: str):
        self.client = client
        self.email = email
        self.token = token
        self.property_id = property_id
        self.org_id = org_id

    @property
    def headers(self) -> dict:
        return {"Authorization": f"Bearer {self.token}", "X-Property-Id": self.property_id}


def register_tenant(client: TestClient, name: str | None = None) -> Tenant:
    suffix = uuid.uuid4().hex[:8]
    email = f"owner-{suffix}@hotel-{suffix}.example.com"
    r = client.post("/api/v1/auth/register", json={
        "organization_name": name or f"Hotel Group {suffix}",
        "full_name": "Test Owner",
        "email": email,
        "password": PASSWORD,
        "property_name": f"Test Hotel {suffix}",
        "timezone": "Europe/Lisbon",
        "currency": "EUR",
        "country": "PT",
    })
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"}).json()
    client.cookies.clear()
    return Tenant(client, email, token, me["properties"][0]["id"], me["organization"]["id"])


@pytest.fixture()
def tenant(client) -> Tenant:
    return register_tenant(client)


def add_user(admin_db: Session, tenant: Tenant, role_key: str, property_scoped: bool = True) -> str:
    """Create a user with one role in the tenant; returns the email."""
    email = f"{role_key}-{uuid.uuid4().hex[:8]}@staff.example.com"
    user = User(organization_id=uuid.UUID(tenant.org_id), email=email, full_name=role_key.title(),
                password_hash=hash_password(PASSWORD))
    admin_db.add(user)
    admin_db.flush()
    role = admin_db.execute(select(Role).where(Role.key == role_key, Role.organization_id.is_(None))).scalar_one()
    admin_db.add(UserPropertyAccess(organization_id=user.organization_id, user_id=user.id, role_id=role.id,
                                    property_id=uuid.UUID(tenant.property_id) if property_scoped else None))
    admin_db.commit()
    return email


def login(client: TestClient, email: str, password: str = PASSWORD, **extra) -> str:
    r = client.post("/api/v1/auth/login", json={"email": email, "password": password, **extra})
    assert r.status_code == 200, r.text
    client.cookies.clear()
    return r.json()["access_token"]


def set_plan(admin_db: Session, tenant: Tenant, plan_key: str) -> None:
    plan = admin_db.execute(select(SubscriptionPlan).where(SubscriptionPlan.key == plan_key)).scalar_one()
    sub = admin_db.execute(select(Subscription).where(Subscription.organization_id == uuid.UUID(tenant.org_id))
                           ).scalar_one()
    sub.plan_id = plan.id
    admin_db.commit()
