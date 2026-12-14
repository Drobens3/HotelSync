"""Dashboard metrics against hand-built data, and database-level booking rules."""

import uuid
from datetime import date, timedelta

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import set_tenant
from app.models import (
    FolioTransaction,
    Guest,
    GuestFolio,
    HotelBusinessDate,
    Reservation,
    ReservationRoom,
    Room,
    RoomType,
)


def _build(admin_db: Session, tenant) -> dict:
    org, pid = uuid.UUID(tenant.org_id), uuid.UUID(tenant.property_id)
    today = admin_db.execute(
        select(HotelBusinessDate.business_date).where(HotelBusinessDate.property_id == pid)
    ).scalar_one()
    rt = RoomType(organization_id=org, property_id=pid, code="STD", name="Standard", base_rate_minor=10000)
    admin_db.add(rt)
    admin_db.flush()
    rooms = [Room(organization_id=org, property_id=pid, room_type_id=rt.id, number=str(100 + i), floor=1)
             for i in range(4)]
    rooms[3].maintenance_status = "out_of_order"
    rooms[0].occupancy_status = "occupied"
    rooms[1].housekeeping_status = "dirty"
    admin_db.add_all(rooms)
    guest = Guest(organization_id=org, property_id=pid, first_name="Ada", last_name="Test")
    admin_db.add(guest)
    admin_db.flush()

    def reserve(room, arrival, departure, status, conf):
        r = Reservation(organization_id=org, property_id=pid, guest_id=guest.id, confirmation_number=conf,
                        status=status, source="website", check_in_date=arrival, check_out_date=departure,
                        currency="EUR")
        admin_db.add(r)
        admin_db.flush()
        admin_db.add(ReservationRoom(organization_id=org, property_id=pid, reservation_id=r.id,
                                     room_type_id=rt.id, room_id=room.id if room else None, arrival_date=arrival,
                                     departure_date=departure, nightly_rate_minor=10000,
                                     is_active=status not in ("cancelled", "no_show")))
        return r

    inhouse = reserve(rooms[0], today - timedelta(days=1), today + timedelta(days=2), "checked_in", "T1")
    reserve(rooms[1], today, today + timedelta(days=1), "confirmed", "T2")  # arrival today
    reserve(None, today, today + timedelta(days=3), "cancelled", "T3")  # ignored
    reserve(rooms[2], today + timedelta(days=5), today + timedelta(days=6), "pending", "T4")
    folio = GuestFolio(organization_id=org, property_id=pid, folio_number="F1", reservation_id=inhouse.id,
                       guest_id=guest.id, currency="EUR")
    admin_db.add(folio)
    admin_db.flush()
    for ttype, amount, day in [
        ("room_charge", 10000, today - timedelta(days=1)),
        ("tax", 1200, today - timedelta(days=1)),
        ("food_beverage", 2500, today),
        ("fee", 500, today),
        ("discount", -1000, today),
        ("payment", -5000, today),
        ("tax", 300, today),
    ]:
        admin_db.add(FolioTransaction(organization_id=org, property_id=pid, folio_id=folio.id,
                                      transaction_type=ttype, description=ttype, amount_minor=amount,
                                      currency="EUR", business_date=day,
                                      room_type_id=rt.id if ttype == "room_charge" else None))
    admin_db.commit()
    return {"today": today, "rooms": rooms, "room_type": rt}


def test_kpis_are_computed_from_records(client, admin_db, tenant):
    data = _build(admin_db, tenant)
    k = client.get("/api/v1/dashboard/kpis", headers=tenant.headers).json()
    assert k["business_date"] == data["today"].isoformat()
    assert k["currency"] == "EUR"
    assert k["rooms_total"] == 3  # out-of-order room excluded
    assert k["rooms_sold_tonight"] == 2  # in-house + arrival; cancelled ignored
    assert k["occupancy_rate"] == round(2 / 3, 4)
    assert k["available_rooms"] == 1
    assert k["occupied_rooms"] == 1
    assert k["arrivals_today"] == 1
    assert k["pending_reservations"] == 1
    assert k["rooms_awaiting_cleaning"] == 1
    # Revenue today: F&B 2500 + fee 500 - discount 1000 (tax and payments excluded).
    assert k["revenue_today_minor"] == 2000
    # Balance: 10000 + 1200 + 2500 + 500 - 1000 - 5000 + 300
    assert k["outstanding_balance_minor"] == 8500
    assert k["active_ai_agents"] == 0 and k["pending_ai_approvals"] == 0


def test_charts_adr_and_revpar(client, admin_db, tenant):
    data = _build(admin_db, tenant)
    charts = client.get("/api/v1/dashboard/charts?days=7", headers=tenant.headers).json()
    yesterday = next(d for d in charts["daily"] if d["date"] == (data["today"] - timedelta(days=1)).isoformat())
    assert yesterday["room_revenue_minor"] == 10000
    assert yesterday["rooms_sold"] == 1
    assert yesterday["adr_minor"] == 10000
    assert yesterday["revpar_minor"] == 10000 // 3
    assert charts["revenue_by_room_type"] == [{"room_type": "Standard", "revenue_minor": 10000}]
    assert {"source": "website", "count": 4} in charts["reservations_by_source"]
    assert len(charts["agent_performance"]) == 15


def test_lists(client, admin_db, tenant):
    _build(admin_db, tenant)
    lists = client.get("/api/v1/dashboard/lists", headers=tenant.headers).json()
    assert [r["confirmation_number"] for r in lists["arrivals"]] == ["T2"]
    assert lists["recent_ai_activity"] == [] and lists["pending_approvals"] == []


def test_rooms_endpoint(client, admin_db, tenant):
    _build(admin_db, tenant)
    rooms = client.get("/api/v1/rooms", headers=tenant.headers).json()
    assert len(rooms) == 4
    assert rooms[0]["current_guest"] == "Ada Test"


@pytest.fixture()
def app_db(tenant):
    engine = create_engine(get_settings().database_url)
    with Session(engine) as db:
        set_tenant(db, uuid.UUID(tenant.org_id))
        yield db
    engine.dispose()


def _stay(tenant, data, room, arrival, departure, active=True):
    org, pid = uuid.UUID(tenant.org_id), uuid.UUID(tenant.property_id)
    guest_id = uuid.uuid4()
    res_id = uuid.uuid4()
    return [
        Guest(id=guest_id, organization_id=org, property_id=pid, first_name="G", last_name="H"),
        Reservation(id=res_id, organization_id=org, property_id=pid, guest_id=guest_id,
                    confirmation_number=uuid.uuid4().hex[:10], status="confirmed", check_in_date=arrival,
                    check_out_date=departure),
        ReservationRoom(organization_id=org, property_id=pid, reservation_id=res_id,
                        room_type_id=data["room_type"].id, room_id=room.id, arrival_date=arrival,
                        departure_date=departure, nightly_rate_minor=100, is_active=active),
    ]


def test_overlapping_stays_in_same_room_are_rejected(admin_db, app_db, tenant):
    data = _build(admin_db, tenant)
    room = data["rooms"][2]
    start = date(2030, 1, 10)
    app_db.add_all(_stay(tenant, data, room, start, start + timedelta(days=3)))
    app_db.flush()
    # Back-to-back stays share a changeover day and are fine.
    app_db.add_all(_stay(tenant, data, room, start + timedelta(days=3), start + timedelta(days=5)))
    app_db.flush()
    # Inactive (cancelled) rows do not block inventory.
    app_db.add_all(_stay(tenant, data, room, start + timedelta(days=1), start + timedelta(days=2), active=False))
    app_db.flush()
    app_db.add_all(_stay(tenant, data, room, start + timedelta(days=2), start + timedelta(days=4)))
    with pytest.raises(IntegrityError, match="ex_reservation_rooms_no_overlap"):
        app_db.flush()


def test_invalid_dates_rejected(admin_db, app_db, tenant):
    data = _build(admin_db, tenant)
    app_db.add_all(_stay(tenant, data, data["rooms"][2], date(2030, 2, 5), date(2030, 2, 5)))
    with pytest.raises(IntegrityError):
        app_db.flush()


def test_folio_postings_are_idempotent(admin_db, app_db, tenant):
    data = _build(admin_db, tenant)
    folio = admin_db.execute(select(GuestFolio).where(GuestFolio.property_id == uuid.UUID(tenant.property_id))
                             ).scalar_one()
    org, pid = uuid.UUID(tenant.org_id), uuid.UUID(tenant.property_id)
    for _ in range(2):
        app_db.add(FolioTransaction(organization_id=org, property_id=pid, folio_id=folio.id,
                                    transaction_type="room_charge", description="Night", amount_minor=10000,
                                    business_date=data["today"], idempotency_key=f"room:{folio.id}:{data['today']}"))
    with pytest.raises(IntegrityError, match="uq_folio_transactions_idempotency"):
        app_db.flush()


def test_public_plans_and_demo_request(client):
    plans = client.get("/api/v1/public/plans").json()
    assert [p["key"] for p in plans] == ["starter", "professional", "enterprise"]
    assert plans[2]["monthly_price_minor"] is None  # "contact sales"
    ok = client.post("/api/v1/public/demo-requests", json={"full_name": "Jo", "email": "jo@hotel.example.com",
                                                           "company": "Jo's Inn", "message": "Hi"})
    assert ok.status_code == 201
    bad = client.post("/api/v1/public/demo-requests", json={"full_name": "", "email": "nope", "company": "x"})
    assert bad.status_code == 422
