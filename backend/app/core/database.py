"""Database engine, sessions and tenant context.

Tenant isolation is enforced twice:

1. Every repository/service query filters by ``organization_id``.
2. PostgreSQL row-level security (RLS) policies on every tenant table compare
   ``organization_id`` with the ``app.current_org_id`` setting. The API connects
   as a non-owner role, so these policies always apply. If no tenant is set, the
   policies match no rows (fail closed).
"""

from collections.abc import Iterator
from uuid import UUID

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

TENANT_KEY = "tenant_org_id"


class Base(DeclarativeBase):
    pass


_settings = get_settings()
engine = create_engine(_settings.database_url, pool_pre_ping=True, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def _apply_tenant(session: Session, connection) -> None:
    org_id = session.info.get(TENANT_KEY)
    connection.execute(
        text("SELECT set_config('app.current_org_id', :org, true)"),
        {"org": str(org_id) if org_id else ""},
    )


@event.listens_for(Session, "after_begin")
def _after_begin(session: Session, transaction, connection) -> None:  # noqa: ARG001
    # Re-apply the tenant on every new transaction (set_config(..., true) is
    # transaction-local, so it never leaks to another pooled request).
    if TENANT_KEY in session.info:
        _apply_tenant(session, connection)


def set_tenant(session: Session, org_id: UUID | None) -> None:
    """Bind the session (and its current transaction) to one organization."""
    session.info[TENANT_KEY] = org_id
    session.execute(
        text("SELECT set_config('app.current_org_id', :org, true)"),
        {"org": str(org_id) if org_id else ""},
    )


def get_db() -> Iterator[Session]:
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()
