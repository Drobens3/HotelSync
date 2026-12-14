from enum import StrEnum


class SubscriptionStatus(StrEnum):
    TRIALING = "trialing"
    ACTIVE = "active"
    PAST_DUE = "past_due"
    CANCELLED = "cancelled"


class PropertyType(StrEnum):
    HOTEL = "hotel"
    RESORT = "resort"
    BOUTIQUE = "boutique"
    MOTEL = "motel"
    APARTMENT = "serviced_apartment"
    OTHER = "other"


class OccupancyStatus(StrEnum):
    VACANT = "vacant"
    OCCUPIED = "occupied"


class HousekeepingStatus(StrEnum):
    CLEAN = "clean"
    DIRTY = "dirty"
    CLEANING_IN_PROGRESS = "cleaning_in_progress"
    INSPECTED = "inspected"
    DO_NOT_DISTURB = "do_not_disturb"
    OUT_OF_SERVICE = "out_of_service"


class MaintenanceStatus(StrEnum):
    OK = "ok"
    MAINTENANCE_REQUIRED = "maintenance_required"
    OUT_OF_ORDER = "out_of_order"


class ReservationStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    CHECKED_IN = "checked_in"
    CHECKED_OUT = "checked_out"
    CANCELLED = "cancelled"
    NO_SHOW = "no_show"


class BookingSource(StrEnum):
    DIRECT = "direct"
    WEBSITE = "website"
    PHONE = "phone"
    WALK_IN = "walk_in"
    BOOKING_COM = "booking_com"
    EXPEDIA = "expedia"
    AIRBNB = "airbnb"
    CORPORATE = "corporate"
    TRAVEL_AGENT = "travel_agent"


class FolioStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


class TransactionType(StrEnum):
    """Folio transaction types. Amounts are signed minor units:
    charges/taxes/fees are positive, payments/discounts negative, refunds positive."""

    ROOM_CHARGE = "room_charge"
    TAX = "tax"
    FEE = "fee"
    FOOD_BEVERAGE = "food_beverage"
    OTHER_CHARGE = "other_charge"
    DISCOUNT = "discount"
    PAYMENT = "payment"
    REFUND = "refund"
    ADJUSTMENT = "adjustment"


class PaymentMethod(StrEnum):
    CARD = "card"
    CASH = "cash"
    BANK_TRANSFER = "bank_transfer"
    CITY_LEDGER = "city_ledger"
    OTHER = "other"


class PaymentStatus(StrEnum):
    PENDING = "pending"
    SUCCEEDED = "succeeded"
    FAILED = "failed"
    REFUNDED = "refunded"


class TaskPriority(StrEnum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    URGENT = "urgent"


class HousekeepingTaskType(StrEnum):
    DEPARTURE_CLEAN = "departure_clean"
    STAYOVER_CLEAN = "stayover_clean"
    INSPECTION = "inspection"
    DEEP_CLEAN = "deep_clean"
    LINEN_CHANGE = "linen_change"


class HousekeepingTaskStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class MaintenanceTicketStatus(StrEnum):
    OPEN = "open"
    IN_PROGRESS = "in_progress"
    ON_HOLD = "on_hold"
    RESOLVED = "resolved"
    CLOSED = "closed"


class BusinessDateStatus(StrEnum):
    OPEN = "open"
    CLOSED = "closed"


class AgentStatus(StrEnum):
    ACTIVE = "active"
    IDLE = "idle"
    WORKING = "working"
    AWAITING_APPROVAL = "awaiting_approval"
    PAUSED = "paused"
    ERROR = "error"
    DISABLED = "disabled"


class AutomationMode(StrEnum):
    MANUAL = "manual"
    ASSISTED = "assisted"
    AUTONOMOUS = "autonomous"


class AgentTaskStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    AWAITING_APPROVAL = "awaiting_approval"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class ApprovalStatus(StrEnum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"
    EXPIRED = "expired"


class AuthTokenPurpose(StrEnum):
    EMAIL_VERIFICATION = "email_verification"
    PASSWORD_RESET = "password_reset"  # noqa: S105
