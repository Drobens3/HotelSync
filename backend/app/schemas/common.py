import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints, field_validator

Str200 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Currency = Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
Country = Annotated[str, StringConstraints(pattern=r"^[A-Z]{2}$")]
PropertyCode = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, pattern=r"^[A-Za-z0-9_-]{2,20}$")]


def _check_tz(value: str) -> str:
    from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

    try:
        ZoneInfo(value)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError("Unknown timezone") from None
    return value


def _check_password(value: str) -> str:
    if len(value) < 10:
        raise ValueError("Password must be at least 10 characters")
    if not any(c.isalpha() for c in value) or not any(c.isdigit() for c in value):
        raise ValueError("Password must contain letters and numbers")
    return value


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth ----------
class RegisterIn(BaseModel):
    organization_name: Str200
    full_name: Str200
    email: EmailStr
    password: str = Field(max_length=128)
    property_name: Str200
    timezone: str = "UTC"
    currency: Currency = "USD"
    country: Country | None = None

    _tz = field_validator("timezone")(classmethod(lambda _cls, v: _check_tz(v)))
    _pw = field_validator("password")(classmethod(lambda _cls, v: _check_password(v)))


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(max_length=128)
    mfa_code: str | None = Field(default=None, max_length=10)


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"  # noqa: S105
    expires_in: int
    refresh_token: str | None = None  # only returned to non-browser clients


class EmailIn(BaseModel):
    email: EmailStr


class TokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class PasswordResetIn(TokenIn):
    password: str = Field(max_length=128)
    _pw = field_validator("password")(classmethod(lambda _cls, v: _check_password(v)))


class MfaVerifyIn(BaseModel):
    code: str = Field(min_length=6, max_length=10)


class MfaSetupOut(BaseModel):
    secret: str
    otpauth_uri: str


# ---------- identity ----------
class RoleOut(ORM):
    key: str
    name: str
    scope: str


class OrganizationOut(ORM):
    id: uuid.UUID
    name: str
    slug: str
    country: str | None
    is_demo: bool
    branding: dict


class PropertySummary(ORM):
    id: uuid.UUID
    name: str
    code: str
    timezone: str
    currency: str
    city: str | None
    country: str | None


class MeOut(BaseModel):
    id: uuid.UUID
    email: str
    full_name: str
    job_title: str | None
    email_verified: bool
    mfa_enabled: bool
    organization: OrganizationOut
    roles: list[dict]
    org_permissions: list[str]
    properties: list[PropertySummary]


# ---------- properties ----------
class PropertyBase(BaseModel):
    name: Str200
    code: PropertyCode
    property_type: str = "hotel"
    timezone: str = "UTC"
    currency: Currency = "USD"
    email: EmailStr | None = None
    phone: Annotated[str, StringConstraints(max_length=40)] | None = None
    address_line1: Annotated[str, StringConstraints(max_length=200)] | None = None
    address_line2: Annotated[str, StringConstraints(max_length=200)] | None = None
    city: Annotated[str, StringConstraints(max_length=100)] | None = None
    region: Annotated[str, StringConstraints(max_length=100)] | None = None
    postal_code: Annotated[str, StringConstraints(max_length=20)] | None = None
    country: Country | None = None
    star_rating: int | None = Field(default=None, ge=1, le=7)
    check_in_time: Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")] = "15:00"
    check_out_time: Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")] = "11:00"

    _tz = field_validator("timezone")(classmethod(lambda _cls, v: _check_tz(v)))

    @field_validator("property_type")
    @classmethod
    def _type(cls, v: str) -> str:
        from app.models.enums import PropertyType

        if v not in {p.value for p in PropertyType}:
            raise ValueError("Invalid property type")
        return v


class PropertyCreate(PropertyBase):
    pass


class PropertyUpdate(PropertyBase):
    name: Str200 | None = None  # type: ignore[assignment]
    code: PropertyCode | None = None  # type: ignore[assignment]
    is_active: bool | None = None


class PropertyOut(ORM):
    id: uuid.UUID
    name: str
    code: str
    property_type: str
    timezone: str
    currency: str
    email: str | None
    phone: str | None
    address_line1: str | None
    address_line2: str | None
    city: str | None
    region: str | None
    postal_code: str | None
    country: str | None
    star_rating: int | None
    check_in_time: str
    check_out_time: str
    is_active: bool
    created_at: datetime
    room_count: int = 0
    business_date: date | None = None


# ---------- public ----------
class PlanOut(ORM):
    key: str
    name: str
    description: str | None
    monthly_price_minor: int | None
    annual_price_minor: int | None
    currency: str
    trial_days: int
    max_properties: int | None
    max_rooms: int | None
    max_employees: int | None
    monthly_ai_credits: int | None
    allowed_agents: list[str] | None
    features: dict


class DemoRequestIn(BaseModel):
    full_name: Str200
    email: EmailStr
    company: Str200
    phone: Annotated[str, StringConstraints(max_length=40)] | None = None
    property_count: Annotated[str, StringConstraints(max_length=20)] | None = None
    room_count: Annotated[str, StringConstraints(max_length=20)] | None = None
    message: Annotated[str, StringConstraints(max_length=2000)] | None = None
    kind: Annotated[str, StringConstraints(pattern=r"^(demo|contact)$")] = "demo"


class Page[T](BaseModel):
    items: list[T]
    total: int
    limit: int
    offset: int
