"""Rooms, guests and reservations."""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import DATERANGE, JSONB
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import PropertyScoped, Timestamps, UUIDPk, enum_check
from app.models.enums import (
    BookingSource,
    HousekeepingStatus,
    MaintenanceStatus,
    OccupancyStatus,
    ReservationStatus,
)


class RoomType(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "room_types"
    __table_args__ = (UniqueConstraint("property_id", "code", name="uq_room_types_property_code"),)

    code: Mapped[str] = mapped_column(String(20))
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(Text)
    base_occupancy: Mapped[int] = mapped_column(Integer, default=2)
    max_occupancy: Mapped[int] = mapped_column(Integer, default=2)
    base_rate_minor: Mapped[int] = mapped_column(BigInteger)
    amenities: Mapped[list[str]] = mapped_column(JSONB, default=list)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)


class RoomRate(UUIDPk, Timestamps, PropertyScoped, Base):
    """Date-ranged rate for a room type (BAR, seasonal...). end_date is exclusive."""

    __tablename__ = "room_rates"
    __table_args__ = (CheckConstraint("end_date > start_date", name="ck_room_rates_dates"),)

    room_type_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("room_types.id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(100))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Room(UUIDPk, Timestamps, PropertyScoped, Base):
    """Occupancy, housekeeping and maintenance are independent status fields."""

    __tablename__ = "rooms"
    __table_args__ = (
        UniqueConstraint("property_id", "number", name="uq_rooms_property_number"),
        enum_check("occupancy_status", OccupancyStatus, "ck_rooms_occupancy"),
        enum_check("housekeeping_status", HousekeepingStatus, "ck_rooms_housekeeping"),
        enum_check("maintenance_status", MaintenanceStatus, "ck_rooms_maintenance"),
    )

    room_type_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("room_types.id"), index=True
    )
    number: Mapped[str] = mapped_column(String(10))
    floor: Mapped[int] = mapped_column(Integer)
    occupancy_status: Mapped[str] = mapped_column(String(20), default=OccupancyStatus.VACANT)
    housekeeping_status: Mapped[str] = mapped_column(String(30), default=HousekeepingStatus.CLEAN)
    maintenance_status: Mapped[str] = mapped_column(String(30), default=MaintenanceStatus.OK)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    notes: Mapped[str | None] = mapped_column(Text)

    room_type: Mapped[RoomType] = relationship()


class Guest(UUIDPk, Timestamps, PropertyScoped, Base):
    """Guest profile. Deliberately no ID document numbers or card data."""

    __tablename__ = "guests"
    __table_args__ = (
        Index("ix_guests_email_lower", "property_id", "email"),
        Index("ix_guests_name", "property_id", "last_name", "first_name"),
    )

    first_name: Mapped[str] = mapped_column(String(100))
    last_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str | None] = mapped_column(String(320))
    phone: Mapped[str | None] = mapped_column(String(40))
    country: Mapped[str | None] = mapped_column(String(2))
    address: Mapped[str | None] = mapped_column(Text)
    preferences: Mapped[dict] = mapped_column(JSONB, default=dict)
    loyalty_tier: Mapped[str | None] = mapped_column(String(30))
    loyalty_number: Mapped[str | None] = mapped_column(String(40))
    notes: Mapped[str | None] = mapped_column(Text)
    marketing_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False)


class Reservation(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "reservations"
    __table_args__ = (
        UniqueConstraint("property_id", "confirmation_number", name="uq_reservations_confirmation"),
        CheckConstraint("check_out_date > check_in_date", name="ck_reservations_dates"),
        enum_check("status", ReservationStatus, "ck_reservations_status"),
        enum_check("source", BookingSource, "ck_reservations_source"),
        Index("ix_reservations_property_dates", "property_id", "check_in_date", "check_out_date"),
    )

    confirmation_number: Mapped[str] = mapped_column(String(20))
    guest_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("guests.id"), index=True)
    status: Mapped[str] = mapped_column(String(20), default=ReservationStatus.PENDING)
    source: Mapped[str] = mapped_column(String(20), default=BookingSource.DIRECT)
    check_in_date: Mapped[date] = mapped_column(Date)
    check_out_date: Mapped[date] = mapped_column(Date)
    adults: Mapped[int] = mapped_column(Integer, default=1)
    children: Mapped[int] = mapped_column(Integer, default=0)
    total_amount_minor: Mapped[int] = mapped_column(BigInteger, default=0)
    currency: Mapped[str] = mapped_column(String(3), default="USD")
    special_requests: Mapped[str | None] = mapped_column(Text)
    group_code: Mapped[str | None] = mapped_column(String(40))
    checked_in_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    checked_out_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    cancelled_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))

    guest: Mapped[Guest] = relationship()
    rooms: Mapped[list["ReservationRoom"]] = relationship(back_populates="reservation")


class ReservationRoom(UUIDPk, Timestamps, PropertyScoped, Base):
    """One room on a reservation. A GiST exclusion constraint (see migration
    0001) makes it impossible to store two active, overlapping stays for the
    same room, whoever writes the row."""

    __tablename__ = "reservation_rooms"
    __table_args__ = (CheckConstraint("departure_date > arrival_date", name="ck_reservation_rooms_dates"),)

    reservation_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("reservations.id", ondelete="CASCADE"), index=True
    )
    room_type_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("room_types.id"))
    room_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("rooms.id"), index=True)
    arrival_date: Mapped[date] = mapped_column(Date)
    departure_date: Mapped[date] = mapped_column(Date)
    nightly_rate_minor: Mapped[int] = mapped_column(BigInteger)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    stay_range = mapped_column(
        DATERANGE, Computed("daterange(arrival_date, departure_date, '[)')", persisted=True)
    )

    reservation: Mapped[Reservation] = relationship(back_populates="rooms")
    room: Mapped[Room | None] = relationship()
    room_type: Mapped[RoomType] = relationship()


class ReservationHistory(UUIDPk, PropertyScoped, Base):
    __tablename__ = "reservation_history"

    reservation_id: Mapped[uuid.UUID] = mapped_column(
        PGUUID(as_uuid=True), ForeignKey("reservations.id", ondelete="CASCADE"), index=True
    )
    action: Mapped[str] = mapped_column(String(50))
    changes: Mapped[dict] = mapped_column(JSONB, default=dict)
    actor_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    actor_agent_key: Mapped[str | None] = mapped_column(String(50))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
