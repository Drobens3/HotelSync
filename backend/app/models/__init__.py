"""Import every model so Alembic and SQLAlchemy see the full metadata."""

from app.models.agents import (
    AIAgent,
    AIAgentActivityLog,
    AIAgentApproval,
    AIAgentConfiguration,
    AIAgentPermission,
    AIAgentTask,
    AIUsageRecord,
)
from app.models.finance import FolioTransaction, GuestFolio, Payment
from app.models.hotel import Guest, Reservation, ReservationHistory, ReservationRoom, Room, RoomRate, RoomType
from app.models.identity import AuthToken, Permission, Role, RolePermission, User, UserPropertyAccess, UserSession
from app.models.operations import HotelBusinessDate, HousekeepingTask, MaintenanceTicket
from app.models.system import AuditLog, DemoRequest, EmailOutbox, Notification
from app.models.tenancy import Organization, Property, PropertySettings, Subscription, SubscriptionPlan

__all__ = [
    "AIAgent", "AIAgentActivityLog", "AIAgentApproval", "AIAgentConfiguration", "AIAgentPermission",
    "AIAgentTask", "AIUsageRecord", "AuditLog", "AuthToken", "DemoRequest", "EmailOutbox", "FolioTransaction",
    "Guest", "GuestFolio", "HotelBusinessDate", "HousekeepingTask", "MaintenanceTicket", "Notification",
    "Organization", "Payment", "Permission", "Property", "PropertySettings", "Reservation", "ReservationHistory",
    "ReservationRoom", "Role", "RolePermission", "Room", "RoomRate", "RoomType", "Subscription",
    "SubscriptionPlan", "User", "UserPropertyAccess", "UserSession",
]

# Tables protected by row-level security, keyed on organization_id.
RLS_TABLES = [
    "organizations", "subscriptions", "properties", "property_settings", "user_property_access",
    "room_types", "room_rates", "rooms", "guests", "reservations", "reservation_rooms",
    "reservation_history", "guest_folios", "folio_transactions", "payments", "housekeeping_tasks",
    "maintenance_tickets", "hotel_business_dates", "ai_agents", "ai_agent_configurations",
    "ai_agent_permissions", "ai_agent_tasks", "ai_agent_activity_logs", "ai_agent_approvals",
    "ai_usage_records", "audit_logs", "notifications",
]
