"""Guest folios, transactions and payments.

All money is stored as integer minor units (e.g. cents) with an ISO currency code.
Folio transactions are append-only: corrections are new ADJUSTMENT rows, never edits.
"""

import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, Date, DateTime, ForeignKey, Index, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import PropertyScoped, Timestamps, UUIDPk, enum_check
from app.models.enums import FolioStatus, PaymentMethod, PaymentStatus, TransactionType


class GuestFolio(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "guest_folios"
    __table_args__ = (
        UniqueConstraint("property_id", "folio_number", name="uq_guest_folios_number"),
        enum_check("status", FolioStatus, "ck_guest_folios_status"),
    )

    folio_number: Mapped[str] = mapped_column(String(20))
    reservation_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("reservations.id"), index=True
    )
    guest_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("guests.id"), index=True)
    status: Mapped[str] = mapped_column(String(10), default=FolioStatus.OPEN)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    transactions: Mapped[list["FolioTransaction"]] = relationship(back_populates="folio")


class FolioTransaction(UUIDPk, PropertyScoped, Base):
    __tablename__ = "folio_transactions"
    __table_args__ = (
        enum_check("transaction_type", TransactionType, "ck_folio_transactions_type"),
        Index("ix_folio_transactions_business_date", "property_id", "business_date"),
        # Idempotency: the same posting (e.g. night-audit room charge for a date)
        # can never be recorded twice.
        UniqueConstraint("property_id", "idempotency_key", name="uq_folio_transactions_idempotency"),
    )

    folio_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("guest_folios.id", ondelete="CASCADE"), index=True
    )
    transaction_type: Mapped[str] = mapped_column(String(20))
    description: Mapped[str] = mapped_column(String(255))
    amount_minor: Mapped[int] = mapped_column(BigInteger)  # signed
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    business_date: Mapped[date] = mapped_column(Date)
    room_type_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("room_types.id"))
    idempotency_key: Mapped[str | None] = mapped_column(String(120))
    posted_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    posted_by_agent_key: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    folio: Mapped[GuestFolio] = relationship(back_populates="transactions")


class Payment(UUIDPk, Timestamps, PropertyScoped, Base):
    """Guest payment (never SaaS billing). Card data is never stored: only the
    provider reference and the last four digits/brand returned by the provider."""

    __tablename__ = "payments"
    __table_args__ = (
        enum_check("method", PaymentMethod, "ck_payments_method"),
        enum_check("status", PaymentStatus, "ck_payments_status"),
    )

    folio_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("guest_folios.id"), index=True)
    folio_transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("folio_transactions.id")
    )
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    method: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), default=PaymentStatus.SUCCEEDED)
    provider: Mapped[str | None] = mapped_column(String(30))
    provider_reference: Mapped[str | None] = mapped_column(String(200))
    card_brand: Mapped[str | None] = mapped_column(String(20))
    card_last4: Mapped[str | None] = mapped_column(String(4))
    is_deposit: Mapped[bool] = mapped_column(default=False)
    notes: Mapped[str | None] = mapped_column(Text)
