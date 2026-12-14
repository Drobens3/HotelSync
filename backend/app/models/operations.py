import uuid
from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID as PGUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import PropertyScoped, Timestamps, UUIDPk, enum_check
from app.models.enums import (
    BusinessDateStatus,
    HousekeepingTaskStatus,
    HousekeepingTaskType,
    MaintenanceTicketStatus,
    TaskPriority,
)
from app.models.hotel import Room


class HousekeepingTask(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "housekeeping_tasks"
    __table_args__ = (
        enum_check("task_type", HousekeepingTaskType, "ck_hk_tasks_type"),
        enum_check("status", HousekeepingTaskStatus, "ck_hk_tasks_status"),
        enum_check("priority", TaskPriority, "ck_hk_tasks_priority"),
    )

    room_id: Mapped[uuid.UUID] = mapped_column(PGUUID(as_uuid=True), ForeignKey("rooms.id"), index=True)
    task_type: Mapped[str] = mapped_column(String(30))
    status: Mapped[str] = mapped_column(String(20), default=HousekeepingTaskStatus.PENDING)
    priority: Mapped[str] = mapped_column(String(10), default=TaskPriority.NORMAL)
    assigned_employee_name: Mapped[str | None] = mapped_column(String(200))
    business_date: Mapped[date] = mapped_column(Date)
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    notes: Mapped[str | None] = mapped_column(Text)

    room: Mapped[Room] = relationship()


class MaintenanceTicket(UUIDPk, Timestamps, PropertyScoped, Base):
    __tablename__ = "maintenance_tickets"
    __table_args__ = (
        UniqueConstraint("property_id", "ticket_number", name="uq_maintenance_ticket_number"),
        enum_check("status", MaintenanceTicketStatus, "ck_maintenance_status"),
        enum_check("priority", TaskPriority, "ck_maintenance_priority"),
    )

    ticket_number: Mapped[str] = mapped_column(String(20))
    room_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("rooms.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str | None] = mapped_column(Text)
    category: Mapped[str] = mapped_column(String(40), default="general")
    priority: Mapped[str] = mapped_column(String(10), default=TaskPriority.NORMAL)
    status: Mapped[str] = mapped_column(String(20), default=MaintenanceTicketStatus.OPEN)
    assigned_to_name: Mapped[str | None] = mapped_column(String(200))
    reported_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    room: Mapped[Room | None] = relationship()


class HotelBusinessDate(UUIDPk, Timestamps, PropertyScoped, Base):
    """The property's accounting day. Exactly one OPEN date per property; the
    night audit closes it and opens the next one (Phase 4)."""

    __tablename__ = "hotel_business_dates"
    __table_args__ = (
        UniqueConstraint("property_id", "business_date", name="uq_business_dates_property_date"),
        enum_check("status", BusinessDateStatus, "ck_business_dates_status"),
    )

    business_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(10), default=BusinessDateStatus.OPEN)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(PGUUID(as_uuid=True), ForeignKey("users.id"))
    rooms_sold: Mapped[int | None] = mapped_column(Integer)
