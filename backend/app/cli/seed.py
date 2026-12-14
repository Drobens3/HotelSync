"""Development seed data.

    python -m app.cli.seed            # subscription plans + demo tenants (replaces existing demo tenants)
    python -m app.cli.seed --plans    # subscription plans only

Everything created here is fictional and flagged `is_demo`. The script runs as
the schema owner (DATABASE_ADMIN_URL) and refuses to run in production.

Demo sign-ins (password for all: HotelSync-Demo-2026):
    owner@grandhotel.example.com      Organization Owner
    gm@grandhotel.example.com         Hotel General Manager
    frontdesk@grandhotel.example.com  Front Desk Employee
    housekeeping@grandhotel.example.com  Housekeeping Manager
    finance@grandhotel.example.com    Finance Manager
    analyst@grandhotel.example.com    Read-Only Analyst
    owner@seaside.example.com         Owner of a second, separate demo tenant
"""

import argparse
import random
import sys
import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, delete, insert, select
from sqlalchemy.orm import Session

import app.models  # noqa: F401
from app.core.config import get_settings
from app.models import (
    AuditLog,
    FolioTransaction,
    Guest,
    GuestFolio,
    HotelBusinessDate,
    HousekeepingTask,
    MaintenanceTicket,
    Notification,
    Organization,
    Payment,
    Property,
    PropertySettings,
    Reservation,
    ReservationHistory,
    ReservationRoom,
    Role,
    Room,
    RoomRate,
    RoomType,
    Subscription,
    SubscriptionPlan,
    User,
    UserPropertyAccess,
)
from app.security.rbac import sync_rbac
from app.security.tokens import hash_password
from app.services.provisioning import provision_property

DEMO_PASSWORD = "HotelSync-Demo-2026"

FIRST = ["James", "Mary", "Liam", "Olivia", "Noah", "Emma", "Mateo", "Sofia", "Lucas", "Amelia", "Ethan", "Mia",
         "Hiro", "Yuki", "Arjun", "Priya", "Wei", "Li", "Omar", "Layla", "Lukas", "Hannah", "Pierre", "Chloé",
         "Giulia", "Marco", "Ana", "João", "Fatima", "Kwame", "Amara", "Sven", "Ingrid", "Diego", "Valentina",
         "Daniel", "Grace", "Samuel", "Zoe", "Aisha", "Tomás", "Elena", "Noor", "Ravi", "Mei", "Oscar", "Freya"]
LAST = ["Smith", "Johnson", "Garcia", "Martinez", "Brown", "Davis", "Tanaka", "Sato", "Patel", "Sharma", "Chen",
        "Wang", "Haddad", "Rahman", "Müller", "Schmidt", "Dubois", "Moreau", "Rossi", "Bianchi", "Silva", "Santos",
        "Mensah", "Okafor", "Larsen", "Berg", "Lopez", "Hernandez", "Wilson", "Taylor", "Nguyen", "Kim", "Park",
        "Ivanova", "Novak", "Kowalski", "O'Brien", "Murphy", "Cohen", "Levi", "Fischer", "Costa", "Jensen"]
COUNTRIES = ["US"] * 10 + ["CA", "GB", "DE", "FR", "JP", "MX", "BR", "IN", "AU", "IT", "ES", "NL", "CN", "KR"]
SOURCES = [("direct", 14), ("website", 22), ("phone", 6), ("walk_in", 3), ("booking_com", 24), ("expedia", 16),
           ("airbnb", 4), ("corporate", 8), ("travel_agent", 3)]
ROOM_TYPES = [
    # code, name, count, base rate (cents), base occ, max occ, amenities
    ("STK", "Standard King", 50, 18900, 2, 2, ["King bed", "Wi-Fi", "Smart TV", "Coffee maker"]),
    ("STQ", "Standard Double Queen", 40, 19900, 2, 4, ["Two queen beds", "Wi-Fi", "Smart TV", "Coffee maker"]),
    ("DLK", "Deluxe King", 35, 25900, 2, 3, ["King bed", "City view", "Wi-Fi", "Minibar", "Work desk"]),
    ("JRS", "Junior Suite", 15, 37900, 2, 4, ["King bed", "Sofa bed", "Lounge area", "Minibar", "Bathtub"]),
    ("EXS", "Executive Suite", 10, 58900, 2, 4, ["Separate living room", "Panoramic view", "Lounge access"]),
]
PLANS = [
    {"key": "starter", "name": "Starter", "sort_order": 1, "monthly_price_minor": 14900, "annual_price_minor": 149000,
     "description": "For independent hotels getting started with AI-assisted operations.",
     "max_properties": 1, "max_rooms": 60, "max_employees": 25, "monthly_ai_credits": 2000,
     "allowed_agents": ["management", "front_desk", "reservation", "housekeeping", "communication"],
     "features": {"reports": "standard", "integrations": 2, "support": "email", "api_access": False}},
    {"key": "professional", "name": "Professional", "sort_order": 2, "monthly_price_minor": 44900,
     "annual_price_minor": 449000,
     "description": "For full-service hotels and small groups that want the complete agent team.",
     "max_properties": 5, "max_rooms": 400, "max_employees": 250, "monthly_ai_credits": 15000,
     "allowed_agents": None,
     "features": {"reports": "advanced", "integrations": 10, "support": "priority", "api_access": True}},
    {"key": "enterprise", "name": "Enterprise", "sort_order": 3, "monthly_price_minor": None,
     "annual_price_minor": None,
     "description": "For hotel chains needing custom limits, SSO, dedicated support and SLAs.",
     "max_properties": None, "max_rooms": None, "max_employees": None, "monthly_ai_credits": None,
     "allowed_agents": None,
     "features": {"reports": "advanced", "integrations": "unlimited", "support": "dedicated", "api_access": True,
                  "sso": True}},
]


def seed_plans(db: Session) -> None:
    """Upsert the three plans. Prices are development placeholders; edit the
    subscription_plans rows (or this list) to set real commercial pricing."""
    for spec in PLANS:
        plan = db.execute(select(SubscriptionPlan).where(SubscriptionPlan.key == spec["key"])).scalar_one_or_none()
        if plan is None:
            db.add(SubscriptionPlan(**spec))
        else:
            for k, v in spec.items():
                setattr(plan, k, v)
    db.flush()


def _role(db: Session, key: str) -> Role:
    return db.execute(select(Role).where(Role.key == key, Role.organization_id.is_(None))).scalar_one()


class DemoBuilder:
    def __init__(self, db: Session, seed: int = 42) -> None:
        self.db = db
        self.rng = random.Random(seed)
        self.pw_hash = hash_password(DEMO_PASSWORD)

    # ---------- tenancy ----------
    def org(self, name: str, slug: str, plan_key: str) -> Organization:
        org = Organization(name=name, slug=slug, is_demo=True, country="US", billing_email=f"billing@{slug}.example.com")
        self.db.add(org)
        self.db.flush()
        plan = self.db.execute(select(SubscriptionPlan).where(SubscriptionPlan.key == plan_key)).scalar_one()
        now = datetime.now(UTC)
        self.db.add(Subscription(organization_id=org.id, plan_id=plan.id, status="active",
                                 current_period_start=now - timedelta(days=10),
                                 current_period_end=now + timedelta(days=20)))
        return org

    def user(self, org: Organization, email: str, name: str, title: str, role_key: str,
             prop: Property | None) -> User:
        user = User(organization_id=org.id, email=email, full_name=name, job_title=title,
                    password_hash=self.pw_hash, email_verified_at=datetime.now(UTC))
        self.db.add(user)
        self.db.flush()
        self.db.add(UserPropertyAccess(organization_id=org.id, user_id=user.id,
                                       property_id=prop.id if prop else None, role_id=_role(self.db, role_key).id))
        return user

    # ---------- hotel ----------
    def property(self, org: Organization, **kwargs) -> Property:
        prop = Property(organization_id=org.id, **kwargs)
        self.db.add(prop)
        provision_property(self.db, prop)
        self.db.flush()
        settings = self.db.execute(select(PropertySettings).where(PropertySettings.property_id == prop.id)).scalar_one()
        settings.room_tax_rate_bps = 1200
        settings.cancellation_policy = "Free cancellation until 48 hours before arrival; then one night is charged."
        settings.deposit_policy = "First night is charged at booking for non-refundable rates."
        return prop

    def rooms(self, prop: Property, types: list[tuple], floors: int, per_floor: int) -> list[tuple[Room, RoomType]]:
        rts = []
        for i, (code, name, count, rate, base, mx, amen) in enumerate(types):
            rt = RoomType(organization_id=prop.organization_id, property_id=prop.id, code=code, name=name,
                          base_rate_minor=rate, base_occupancy=base, max_occupancy=mx, amenities=amen, sort_order=i)
            self.db.add(rt)
            rts.append((rt, count))
        self.db.flush()
        for rt, _ in rts:
            today = date.today()
            self.db.add(RoomRate(organization_id=prop.organization_id, property_id=prop.id, room_type_id=rt.id,
                                 name="Best Available Rate", start_date=today - timedelta(days=365),
                                 end_date=today + timedelta(days=365), amount_minor=rt.base_rate_minor))
        pool = [rt for rt, count in rts for _ in range(count)]
        rooms = []
        idx = 0
        for floor in range(1, floors + 1):
            for n in range(1, per_floor + 1):
                rt = pool[idx]
                idx += 1
                room = Room(organization_id=prop.organization_id, property_id=prop.id, room_type_id=rt.id,
                            number=f"{floor}{n:02d}", floor=floor)
                self.db.add(room)
                rooms.append((room, rt))
        self.db.flush()
        return rooms

    def guests(self, prop: Property, count: int) -> list[Guest]:
        rows, guests = [], []
        for i in range(count):
            first, last = self.rng.choice(FIRST), self.rng.choice(LAST)
            gid = uuid.uuid4()
            slug = f"{first}.{last}".lower().replace("'", "").replace("é", "e").replace("ü", "u").replace("ã", "a")
            row = {
                "id": gid, "organization_id": prop.organization_id, "property_id": prop.id,
                "first_name": first, "last_name": last, "email": f"{slug}{i}@guest.example.com",
                "phone": f"+1-555-{self.rng.randint(100, 999)}-{self.rng.randint(1000, 9999)}",
                "country": self.rng.choice(COUNTRIES), "is_demo": True,
                "marketing_consent": self.rng.random() < 0.4,
                "loyalty_tier": self.rng.choice([None, None, None, "Silver", "Gold", "Platinum"]),
                "preferences": self.rng.choice([{}, {}, {"pillow": "firm"}, {"floor": "high"},
                                                {"room": "quiet, away from elevator"}, {"dietary": "vegetarian"}]),
            }
            rows.append(row)
            guests.append(gid)
        self.db.execute(insert(Guest), rows)
        return guests

    def operations(self, prop: Property, rooms: list[tuple[Room, RoomType]], guests: list, users: dict,
                   history_days: int, future_days: int, occupancy_target: float) -> None:
        rng, db = self.rng, self.db
        tz = ZoneInfo(prop.timezone)
        today = datetime.now(tz).date()
        org_id, pid = prop.organization_id, prop.id
        start = today - timedelta(days=history_days)
        end = today + timedelta(days=future_days)
        sources = [s for s, w in SOURCES for _ in range(w)]
        out_of_order = {rooms[17][0].id, rooms[93][0].id} if len(rooms) > 100 else set()

        res_rows, rr_rows, hist_rows, folio_rows, tx_rows, pay_rows = [], [], [], [], [], []
        conf_seq, folio_seq = 100000, 500000

        def local_dt(d: date, hh: int, mm: int = 0) -> datetime:
            return datetime.combine(d, time(hh, mm), tzinfo=tz).astimezone(UTC)

        def add_reservation(room: Room | None, rt: RoomType, arrival: date, departure: date, status: str) -> dict:
            nonlocal conf_seq, folio_seq
            conf_seq += rng.randint(1, 7)
            nights = (departure - arrival).days
            # Deterministic, simple seasonal pricing for demo purposes.
            rate = int(rt.base_rate_minor * (1.15 if arrival.weekday() in (4, 5) else 1.0) * rng.choice([0.9, 1, 1, 1.1]))
            rid = uuid.uuid4()
            lead = rng.randint(0, 60)
            created = local_dt(arrival - timedelta(days=lead), rng.randint(7, 22))
            if created > datetime.now(UTC):
                created = datetime.now(UTC) - timedelta(hours=rng.randint(1, 48))
            row = {
                "id": rid, "organization_id": org_id, "property_id": pid, "confirmation_number": f"HS{conf_seq}",
                "guest_id": rng.choice(guests), "status": status, "source": rng.choice(sources),
                "check_in_date": arrival, "check_out_date": departure, "adults": rng.randint(1, min(2, rt.max_occupancy)),
                "children": rng.choice([0, 0, 0, 1, 2]) if rt.max_occupancy > 2 else 0,
                "total_amount_minor": rate * nights, "currency": prop.currency, "created_at": created,
                "special_requests": rng.choice([None] * 6 + ["Late arrival", "High floor please", "Extra towels",
                                                             "Celebrating an anniversary", "Crib needed"]),
                "checked_in_at": local_dt(arrival, rng.randint(14, 21)) if status in ("checked_in", "checked_out")
                else None,
                "checked_out_at": local_dt(departure, rng.randint(7, 11)) if status == "checked_out" else None,
                "cancelled_at": created + timedelta(days=rng.randint(1, 10)) if status == "cancelled" else None,
                "created_by_user_id": users["frontdesk"].id,
            }
            res_rows.append(row)
            active = status not in ("cancelled", "no_show")
            rr_rows.append({
                "id": uuid.uuid4(), "organization_id": org_id, "property_id": pid, "reservation_id": rid,
                "room_type_id": rt.id, "room_id": room.id if room is not None and active else None,
                "arrival_date": arrival, "departure_date": departure, "nightly_rate_minor": rate, "is_active": active,
            })
            hist_rows.append({"id": uuid.uuid4(), "organization_id": org_id, "property_id": pid,
                              "reservation_id": rid, "action": "created", "changes": {"status": "confirmed"},
                              "created_at": created})
            if status in ("checked_in", "checked_out"):
                folio_seq += 1
                fid = uuid.uuid4()
                balance = 0
                for i in range(nights):
                    night = arrival + timedelta(days=i)
                    if night >= today:
                        break  # not yet posted by a night audit
                    tax = rate * 1200 // 10000
                    for ttype, amount, desc, rtid in (("room_charge", rate, f"Room {room.number if room else ''}",
                                                       rt.id), ("tax", tax, "Occupancy tax 12%", None)):
                        tx_rows.append({"id": uuid.uuid4(), "organization_id": org_id, "property_id": pid,
                                        "folio_id": fid, "transaction_type": ttype, "description": desc.strip(),
                                        "amount_minor": amount, "currency": prop.currency, "business_date": night,
                                        "room_type_id": rtid, "idempotency_key": f"{ttype}:{rid}:{night}",
                                        "posted_by_agent_key": None, "created_at": local_dt(night + timedelta(days=1), 2)})
                        balance += amount
                    if rng.random() < 0.3:
                        fb = rng.choice([1850, 2400, 3675, 5200, 7800])
                        tx_rows.append({"id": uuid.uuid4(), "organization_id": org_id, "property_id": pid,
                                        "folio_id": fid, "transaction_type": "food_beverage",
                                        "description": rng.choice(["Restaurant", "Bar", "Room service", "Minibar"]),
                                        "amount_minor": fb, "currency": prop.currency, "business_date": night,
                                        "room_type_id": None, "idempotency_key": None,
                                        "created_at": local_dt(night, 20)})
                        balance += fb
                if status == "checked_in" and rng.random() < 0.35:
                    # Today's incidental charge for an in-house guest.
                    fb = rng.choice([1450, 2200, 3900])
                    tx_rows.append({"id": uuid.uuid4(), "organization_id": org_id, "property_id": pid, "folio_id": fid,
                                    "transaction_type": "food_beverage", "description": "Breakfast",
                                    "amount_minor": fb, "currency": prop.currency, "business_date": today,
                                    "room_type_id": None, "idempotency_key": None, "created_at": local_dt(today, 8)})
                    balance += fb
                # A few recent departures leave an unpaid balance (city ledger follow-up).
                closed = status == "checked_out" and not (departure > today - timedelta(days=10) and rng.random() < 0.08)
                paid = balance if status == "checked_out" and closed else (
                    rate if status == "checked_in" and rng.random() < 0.6 else 0)
                pay_date = departure if status == "checked_out" else arrival
                if paid:
                    tx_id = uuid.uuid4()
                    tx_rows.append({"id": tx_id, "organization_id": org_id, "property_id": pid, "folio_id": fid,
                                    "transaction_type": "payment", "description": "Card payment",
                                    "amount_minor": -paid, "currency": prop.currency, "business_date": pay_date,
                                    "room_type_id": None, "idempotency_key": f"payment:{rid}",
                                    "created_at": local_dt(pay_date, 10)})
                    pay_rows.append({"id": uuid.uuid4(), "organization_id": org_id, "property_id": pid,
                                     "folio_id": fid, "folio_transaction_id": tx_id, "amount_minor": paid,
                                     "currency": prop.currency, "method": rng.choice(["card"] * 8 + ["cash", "bank_transfer"]),
                                     "status": "succeeded", "provider": "sandbox",
                                     "provider_reference": f"demo_{uuid.uuid4().hex[:16]}",
                                     "card_brand": rng.choice(["visa", "mastercard", "amex"]),
                                     "card_last4": f"{rng.randint(0, 9999):04d}", "is_deposit": status == "checked_in"})
                folio_rows.append({"id": fid, "organization_id": org_id, "property_id": pid,
                                   "folio_number": f"F{folio_seq}", "reservation_id": rid, "guest_id": row["guest_id"],
                                   "status": "closed" if closed else "open", "currency": prop.currency,
                                   "closed_at": row["checked_out_at"] if closed else None})
            return row

        departing_today_rooms, in_house_rooms = set(), set()
        for room, rt in rooms:
            d = start - timedelta(days=rng.randint(0, 4))
            while d < end:
                if room.id in out_of_order and d >= today - timedelta(days=3):
                    break
                gap = 0 if rng.random() < occupancy_target else rng.randint(1, 3)
                d += timedelta(days=gap)
                nights = rng.choice([1, 1, 2, 2, 2, 3, 3, 4, 5, 7])
                arrival, departure = d, d + timedelta(days=nights)
                if departure > end:
                    break
                if departure <= today:
                    status = "checked_out"
                elif arrival < today:
                    status = "checked_in"
                elif arrival == today:
                    status = "checked_in" if rng.random() < 0.35 else "confirmed"
                else:
                    status = "pending" if rng.random() < 0.03 else "confirmed"
                if departure == today and rng.random() < 0.45:
                    status = "checked_in"  # due out, not checked out yet
                if status == "checked_out" and rng.random() < 0.02:
                    status = "no_show"
                assigned = room if (status != "confirmed" or arrival <= today + timedelta(days=3) or rng.random() < 0.5) \
                    else None
                if arrival == today and status == "confirmed" and rng.random() < 0.2:
                    assigned = None
                add_reservation(assigned, rt, arrival, departure, status)
                if status == "checked_in":
                    if departure == today:
                        departing_today_rooms.add(room.id)
                    else:
                        in_house_rooms.add(room.id)
                    room.occupancy_status = "occupied"
                if status == "checked_out" and departure == today:
                    departing_today_rooms.add(room.id)
                d = departure
        # Cancellations outside the room timeline.
        for _ in range(int(len(res_rows) * 0.07)):
            room, rt = rng.choice(rooms)
            arrival = start + timedelta(days=rng.randint(0, history_days + future_days - 7))
            add_reservation(None, rt, arrival, arrival + timedelta(days=rng.randint(1, 4)), "cancelled")

        db.execute(insert(Reservation), res_rows)
        db.execute(insert(ReservationRoom), rr_rows)
        db.execute(insert(ReservationHistory), hist_rows)
        db.execute(insert(GuestFolio), folio_rows)
        for i in range(0, len(tx_rows), 5000):
            db.execute(insert(FolioTransaction), tx_rows[i:i + 5000])
        if pay_rows:
            db.execute(insert(Payment), pay_rows)

        # ---------- room statuses + housekeeping ----------
        housekeepers = ["Maria Lopez", "Chen Wei", "Fatima Rahman", "John Okafor", "Ana Silva", "Lukas Berg"]
        hk_rows = []

        def soon() -> datetime:
            return datetime.now(UTC) + timedelta(minutes=rng.randint(45, 300))

        for room, _rt in rooms:
            if room.id in out_of_order:
                room.maintenance_status = "out_of_order"
                room.housekeeping_status = "out_of_service"
                continue
            if room.id in departing_today_rooms:
                stage = rng.random()
                if room.occupancy_status == "occupied":
                    room.housekeeping_status = "dirty"
                    hk_status, started, completed = "pending", None, None
                elif stage < 0.4:
                    room.housekeeping_status = "dirty"
                    hk_status, started, completed = "pending", None, None
                elif stage < 0.65:
                    room.housekeeping_status = "cleaning_in_progress"
                    hk_status, started, completed = "in_progress", local_dt(today, 10, rng.randint(0, 59)), None
                else:
                    room.housekeeping_status = rng.choice(["clean", "inspected"])
                    s = local_dt(today, 9, rng.randint(0, 59))
                    hk_status, started, completed = "completed", s, s + timedelta(minutes=rng.randint(22, 48))
                hk_rows.append({"room": room, "task_type": "departure_clean", "status": hk_status,
                                "priority": "high", "due_at": soon(), "started_at": started,
                                "completed_at": completed})
            elif room.id in in_house_rooms:
                if rng.random() < 0.08:
                    room.housekeeping_status = "do_not_disturb"
                    continue
                done = rng.random() < 0.5
                room.housekeeping_status = "clean" if done else "dirty"
                s = local_dt(today, 10, rng.randint(0, 59))
                hk_rows.append({"room": room, "task_type": "stayover_clean",
                                "status": "completed" if done else "pending", "priority": "normal",
                                "due_at": soon(), "started_at": s if done else None,
                                "completed_at": s + timedelta(minutes=rng.randint(12, 25)) if done else None})
            else:
                room.housekeeping_status = rng.choice(["clean"] * 3 + ["inspected"] * 2)
        # Make a few pending tasks overdue for the alerts panel.
        for row in [r for r in hk_rows if r["status"] == "pending"][:4]:
            row["due_at"] = datetime.now(UTC) - timedelta(minutes=rng.randint(15, 90))
            row["priority"] = "urgent"
        for row in hk_rows:
            room = row.pop("room")
            db.add(HousekeepingTask(organization_id=org_id, property_id=pid, room_id=room.id, business_date=today,
                                    assigned_employee_name=rng.choice(housekeepers), **row))
        # History for the housekeeping performance chart.
        for back in range(1, 14):
            day = today - timedelta(days=back)
            for room, _ in rng.sample(rooms, int(len(rooms) * rng.uniform(0.35, 0.55))):
                s = local_dt(day, rng.randint(9, 14), rng.randint(0, 59))
                db.add(HousekeepingTask(
                    organization_id=org_id, property_id=pid, room_id=room.id, business_date=day,
                    task_type=rng.choice(["departure_clean", "stayover_clean", "stayover_clean", "inspection"]),
                    status="completed", priority="normal", assigned_employee_name=rng.choice(housekeepers),
                    started_at=s, completed_at=s + timedelta(minutes=rng.randint(15, 50)),
                ))

        # ---------- maintenance ----------
        issues = [
            ("Air conditioning not cooling", "hvac"), ("Leaking bathroom faucet", "plumbing"),
            ("TV remote not working", "electronics"), ("Door lock battery low", "security"),
            ("Shower drain slow", "plumbing"), ("Light fixture flickering", "electrical"),
            ("Wi-Fi access point offline on floor", "it"), ("Carpet stain needs extraction", "housekeeping"),
            ("Minibar fridge too warm", "appliances"), ("Window seal draft", "building"),
            ("Toilet running continuously", "plumbing"), ("Hair dryer missing", "amenities"),
        ]
        statuses = ["open"] * 5 + ["in_progress"] * 4 + ["on_hold"] + ["resolved"] * 8 + ["closed"] * 6
        techs = ["Carlos Mendes", "Dave Kim", "Sergei Novak", None]
        oo_rooms = [r for r, _ in rooms if r.id in out_of_order]
        for i in range(28):
            status = rng.choice(statuses)
            room = oo_rooms[i] if i < len(oo_rooms) else rng.choice(rooms)[0]
            title, cat = ("Water damage — ceiling repair", "building") if i < len(oo_rooms) else rng.choice(issues)
            created = datetime.now(UTC) - timedelta(days=rng.randint(0, 25), hours=rng.randint(0, 23))
            if i < len(oo_rooms):
                status, priority = "in_progress", "urgent"
            else:
                priority = rng.choice(["low", "normal", "normal", "normal", "high", "urgent"])
            db.add(MaintenanceTicket(
                organization_id=org_id, property_id=pid, ticket_number=f"MT-{1001 + i}", room_id=room.id,
                title=title, category=cat, priority=priority, status=status,
                description="Reported by housekeeping during room check." if rng.random() < 0.5 else
                "Reported by guest via front desk.",
                assigned_to_name=None if status == "open" and rng.random() < 0.6 else rng.choice(techs[:3]),
                reported_by_user_id=users["frontdesk"].id, created_at=created,
                resolved_at=created + timedelta(hours=rng.randint(2, 72)) if status in ("resolved", "closed") else None,
            ))
            if status in ("open", "in_progress") and priority == "urgent" and room.id not in out_of_order:
                room.maintenance_status = "maintenance_required"

        # ---------- business dates ----------
        open_bd = db.execute(select(HotelBusinessDate).where(HotelBusinessDate.property_id == pid)).scalar_one()
        open_bd.business_date = today
        for back in range(1, 31):
            db.add(HotelBusinessDate(organization_id=org_id, property_id=pid, business_date=today - timedelta(days=back),
                                     status="closed", closed_at=local_dt(today - timedelta(days=back - 1), 2, 30)))
        db.flush()


def seed_demo(db: Session) -> None:
    for org in db.execute(select(Organization).where(Organization.is_demo)).scalars():
        db.execute(delete(Organization).where(Organization.id == org.id))
    db.execute(delete(User).where(User.email.like("%@grandhotel.example.com") | User.email.like("%@seaside.example.com")))
    db.flush()

    b = DemoBuilder(db)
    # --- Tenant 1: HotelSync Grand Hotel ---
    org = b.org("HotelSync Demo Hospitality", "hotelsync-demo", "professional")
    prop = b.property(org, name="HotelSync Grand Hotel", code="GRAND", property_type="hotel",
                      timezone="America/New_York", currency="USD", email="frontdesk@grandhotel.example.com",
                      phone="+1-555-010-0150", address_line1="150 Example Avenue", city="New York", region="NY",
                      postal_code="10001", country="US", star_rating=4)
    users = {
        "owner": b.user(org, "owner@grandhotel.example.com", "Olivia Bennett", "Owner", "organization_owner", None),
        "gm": b.user(org, "gm@grandhotel.example.com", "Marcus Hale", "General Manager", "general_manager", prop),
        "frontdesk": b.user(org, "frontdesk@grandhotel.example.com", "Sofia Reyes", "Front Desk Agent",
                            "front_desk_employee", prop),
        "housekeeping": b.user(org, "housekeeping@grandhotel.example.com", "Maria Lopez", "Executive Housekeeper",
                               "housekeeping_manager", prop),
        "finance": b.user(org, "finance@grandhotel.example.com", "Daniel Park", "Finance Manager",
                          "finance_manager", prop),
        "analyst": b.user(org, "analyst@grandhotel.example.com", "Priya Shah", "Analyst", "read_only_analyst", None),
    }
    rooms = b.rooms(prop, ROOM_TYPES, floors=10, per_floor=15)
    guests = b.guests(prop, 700)
    b.operations(prop, rooms, guests, users, history_days=120, future_days=60, occupancy_target=0.72)
    for u in (users["owner"], users["gm"]):
        db.add_all([
            Notification(organization_id=org.id, property_id=prop.id, user_id=u.id, category="system",
                         title="Welcome to the HotelSync demo",
                         body="This tenant contains fictional demo data. AI agents are configured but not yet active.",
                         link="/app/agents"),
            Notification(organization_id=org.id, property_id=prop.id, user_id=u.id, category="maintenance",
                         title="2 rooms out of order", body="Rooms are blocked for ceiling repair.",
                         link="/app/rooms"),
        ])
    db.add(AuditLog(organization_id=org.id, action="demo.seeded", entity_type="organization", entity_id=str(org.id),
                    changes={"note": "Demo data generated by app.cli.seed"}))

    # --- Tenant 2: a separate organization, used to demonstrate isolation ---
    org2 = b.org("Seaside Boutique Group", "seaside-demo", "starter")
    prop2 = b.property(org2, name="Seaside Boutique Hotel", code="SEA", property_type="boutique",
                       timezone="America/Los_Angeles", currency="USD", city="Santa Monica", region="CA",
                       country="US", star_rating=4)
    users2 = {"frontdesk": b.user(org2, "owner@seaside.example.com", "Noah Fischer", "Owner",
                                  "organization_owner", None)}
    rooms2 = b.rooms(prop2, [("OCV", "Ocean View King", 12, 32900, 2, 2, ["Ocean view", "Balcony"]),
                             ("GDN", "Garden Queen", 8, 21900, 2, 2, ["Garden view"])], floors=2, per_floor=10)
    guests2 = b.guests(prop2, 120)
    b.operations(prop2, rooms2, guests2, users2, history_days=60, future_days=30, occupancy_target=0.6)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--plans", action="store_true", help="only upsert subscription plans")
    args = parser.parse_args()
    settings = get_settings()
    if settings.is_production and not args.plans:
        sys.exit("Refusing to create demo data in a production environment.")
    engine = create_engine(settings.database_admin_url)
    with Session(engine) as db:
        sync_rbac(db.connection())
        seed_plans(db)
        if not args.plans:
            seed_demo(db)
        db.commit()
    print("Seed complete." if not args.plans else "Plans seeded.")
    if not args.plans:
        print(f"Demo sign-in: owner@grandhotel.example.com / {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
