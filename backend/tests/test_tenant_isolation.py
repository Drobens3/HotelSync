"""Tenant isolation at the API layer and at the database (RLS) layer."""

import uuid

import pytest
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import DBAPIError, ProgrammingError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import set_tenant
from app.models import AIAgent, AuditLog, Property
from tests.conftest import register_tenant


@pytest.fixture()
def two_tenants(client):
    return register_tenant(client, "Alpha Hotels"), register_tenant(client, "Beta Resorts")


def test_cannot_read_other_tenant_property(client, two_tenants):
    a, b = two_tenants
    hb = {"Authorization": f"Bearer {b.token}"}
    assert client.get(f"/api/v1/properties/{a.property_id}", headers=hb).status_code == 404
    ids = [p["id"] for p in client.get("/api/v1/properties", headers=hb).json()]
    assert a.property_id not in ids and b.property_id in ids


@pytest.mark.parametrize("path", ["/api/v1/dashboard/kpis", "/api/v1/dashboard/lists", "/api/v1/agents",
                                  "/api/v1/agents/billing", "/api/v1/rooms"])
def test_cannot_use_other_tenant_property_header(client, two_tenants, path):
    a, b = two_tenants
    r = client.get(path, headers={"Authorization": f"Bearer {b.token}", "X-Property-Id": a.property_id})
    assert r.status_code == 404


def test_cannot_modify_other_tenant(client, two_tenants):
    a, b = two_tenants
    hb = {"Authorization": f"Bearer {b.token}", "X-Property-Id": a.property_id}
    assert client.patch(f"/api/v1/properties/{a.property_id}", json={"name": "Hacked"}, headers=hb).status_code == 404
    assert client.patch("/api/v1/agents/billing", json={"automation_mode": "autonomous"}, headers=hb
                        ).status_code == 404
    assert client.post("/api/v1/agents/emergency-stop", json={"paused": True}, headers=hb).status_code == 404


def test_audit_logs_are_tenant_scoped(client, two_tenants):
    a, b = two_tenants
    items = client.get("/api/v1/audit-logs", headers={"Authorization": f"Bearer {b.token}"}).json()["items"]
    assert items and all(i["property_id"] in (None, b.property_id) for i in items)
    r = client.get(f"/api/v1/audit-logs?property_id={a.property_id}", headers={"Authorization": f"Bearer {b.token}"})
    assert r.status_code == 404


def _app_session() -> Session:
    return Session(create_engine(get_settings().database_url))


def test_rls_hides_rows_without_tenant(two_tenants):
    with _app_session() as db:
        db.execute(text("SELECT 1"))
        assert db.execute(select(Property)).scalars().all() == []
        assert db.execute(select(AIAgent)).scalars().all() == []


def test_rls_only_shows_current_tenant(two_tenants):
    a, b = two_tenants
    with _app_session() as db:
        set_tenant(db, uuid.UUID(b.org_id))
        props = db.execute(select(Property)).scalars().all()
        assert {str(p.id) for p in props} == {b.property_id}
        # Even an explicit filter on the other tenant returns nothing.
        assert db.execute(select(AIAgent).where(AIAgent.property_id == uuid.UUID(a.property_id))).first() is None
        assert db.execute(select(AuditLog).where(AuditLog.organization_id == uuid.UUID(a.org_id))).first() is None


def test_rls_blocks_cross_tenant_writes(two_tenants):
    a, b = two_tenants
    with _app_session() as db:
        set_tenant(db, uuid.UUID(b.org_id))
        db.add(AuditLog(organization_id=uuid.UUID(a.org_id), action="x", entity_type="y"))
        with pytest.raises((ProgrammingError, DBAPIError)):
            db.flush()


def test_app_role_cannot_rewrite_audit_or_ledger(two_tenants):
    _, b = two_tenants
    with _app_session() as db:
        set_tenant(db, uuid.UUID(b.org_id))
        with pytest.raises(ProgrammingError):
            db.execute(text("UPDATE audit_logs SET action = 'tampered'"))
        db.rollback()
        set_tenant(db, uuid.UUID(b.org_id))
        with pytest.raises(ProgrammingError):
            db.execute(text("DELETE FROM folio_transactions"))
