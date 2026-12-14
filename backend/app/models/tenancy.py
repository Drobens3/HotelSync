import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TenantScoped, Timestamps, UUIDPk, enum_check
from app.models.enums import PropertyType, SubscriptionStatus


class SubscriptionPlan(UUIDPk, Timestamps, Base):
    """Configurable SaaS plan. Prices are data, not code: edit rows to change pricing.
    A NULL price means "contact sales"."""

    __tablename__ = "subscription_plans"

    key: Mapped[str] = mapped_column(String(50), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(Text)
    monthly_price_minor: Mapped[int | None] = mapped_column(BigInteger)
    annual_price_minor: Mapped[int | None] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    trial_days: Mapped[int] = mapped_column(Integer, default=14)
    max_properties: Mapped[int | None] = mapped_column(Integer)  # NULL = unlimited
    max_rooms: Mapped[int | None] = mapped_column(Integer)
    max_employees: Mapped[int | None] = mapped_column(Integer)
    monthly_ai_credits: Mapped[int | None] = mapped_column(Integer)
    allowed_agents: Mapped[list[str] | None] = mapped_column(JSONB)  # NULL = all agents
    features: Mapped[dict] = mapped_column(JSONB, default=dict)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_public: Mapped[bool] = mapped_column(Boolean, default=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Organization(UUIDPk, Timestamps, Base):
    __tablename__ = "organizations"

    name: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(100), unique=True)
    billing_email: Mapped[str | None] = mapped_column(String(320))
    country: Mapped[str | None] = mapped_column(String(2))
    branding: Mapped[dict] = mapped_column(JSONB, default=dict)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    properties: Mapped[list["Property"]] = relationship(back_populates="organization")


class Subscription(UUIDPk, Timestamps, TenantScoped, Base):
    __tablename__ = "subscriptions"
    __table_args__ = (enum_check("status", SubscriptionStatus, "ck_subscriptions_status"),)

    plan_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("subscription_plans.id"))
    status: Mapped[str] = mapped_column(String(20), default=SubscriptionStatus.TRIALING)
    billing_interval: Mapped[str] = mapped_column(String(10), default="monthly")
    trial_ends_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancel_at_period_end: Mapped[bool] = mapped_column(Boolean, default=False)
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Reference in the SaaS billing provider (kept separate from guest payments).
    external_customer_ref: Mapped[str | None] = mapped_column(String(200))
    external_subscription_ref: Mapped[str | None] = mapped_column(String(200))

    plan: Mapped[SubscriptionPlan] = relationship()


class Property(UUIDPk, Timestamps, TenantScoped, Base):
    __tablename__ = "properties"
    __table_args__ = (
        UniqueConstraint("organization_id", "code", name="uq_properties_org_code"),
        enum_check("property_type", PropertyType, "ck_properties_type"),
    )

    name: Mapped[str] = mapped_column(String(200))
    code: Mapped[str] = mapped_column(String(20))
    property_type: Mapped[str] = mapped_column(String(30), default=PropertyType.HOTEL)
    timezone: Mapped[str] = mapped_column(String(64), default="UTC")
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    email: Mapped[str | None] = mapped_column(String(320))
    phone: Mapped[str | None] = mapped_column(String(40))
    address_line1: Mapped[str | None] = mapped_column(String(200))
    address_line2: Mapped[str | None] = mapped_column(String(200))
    city: Mapped[str | None] = mapped_column(String(100))
    region: Mapped[str | None] = mapped_column(String(100))
    postal_code: Mapped[str | None] = mapped_column(String(20))
    country: Mapped[str | None] = mapped_column(String(2))
    star_rating: Mapped[int | None] = mapped_column(Integer)
    check_in_time: Mapped[str] = mapped_column(String(5), default="15:00")
    check_out_time: Mapped[str] = mapped_column(String(5), default="11:00")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    organization: Mapped[Organization] = relationship(back_populates="properties")
    settings: Mapped["PropertySettings"] = relationship(back_populates="property", uselist=False)


class PropertySettings(UUIDPk, Timestamps, TenantScoped, Base):
    __tablename__ = "property_settings"

    property_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("properties.id", ondelete="CASCADE"), unique=True
    )
    # Tax rates in basis points (1000 = 10.00%). Used by deterministic billing code.
    room_tax_rate_bps: Mapped[int] = mapped_column(Integer, default=0)
    city_tax_per_night_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    cancellation_policy: Mapped[str | None] = mapped_column(Text)
    deposit_policy: Mapped[str | None] = mapped_column(Text)
    allow_overbooking: Mapped[bool] = mapped_column(Boolean, default=False)
    # Policy thresholds for human approval of AI actions (minor units).
    approval_refund_threshold_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    approval_discount_threshold_bps: Mapped[int] = mapped_column(Integer, default=1000)
    data_retention_days: Mapped[int] = mapped_column(Integer, default=2555)
    ai_agents_paused: Mapped[bool] = mapped_column(Boolean, default=False)  # emergency stop
    extra: Mapped[dict] = mapped_column(JSONB, default=dict)

    property: Mapped[Property] = relationship(back_populates="settings")
