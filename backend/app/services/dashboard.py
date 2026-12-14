"""Dashboard metrics computed from database records.

Metric definitions (also documented in docs/API.md#metric-definitions):

* Business date: the property's open hotel_business_dates row (falls back to
  the local calendar date in the property timezone).
* Revenue: sum of room charges, fees, F&B, other charges and discounts posted
  on the business date. Taxes, payments, refunds and adjustments excluded.
* Room revenue: room_charge postings only.
* Rooms available (capacity): active rooms not out of order.
* Rooms sold for night D: reservation rooms whose stay covers D
  (arrival <= D < departure) on reservations that are confirmed, checked in
  or checked out ("on the books").
* Occupancy = rooms sold / capacity. ADR = room revenue / rooms sold.
  RevPAR = room revenue / capacity.
* Outstanding balance: sum of positive folio balances on open folios.
"""

from datetime import UTC, date, datetime, timedelta
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.agents.registry import AGENTS_BY_KEY
from app.models import (
    AIAgent,
    AIAgentActivityLog,
    AIAgentApproval,
    AIAgentTask,
    Guest,
    HotelBusinessDate,
    HousekeepingTask,
    MaintenanceTicket,
    Property,
    Reservation,
    ReservationRoom,
    Room,
)
from app.models.enums import (
    AgentTaskStatus,
    ApprovalStatus,
    BusinessDateStatus,
    HousekeepingStatus,
    HousekeepingTaskStatus,
    MaintenanceStatus,
    MaintenanceTicketStatus,
    OccupancyStatus,
    ReservationStatus,
)
from app.services.provisioning import property_today

REVENUE_TYPES = ("room_charge", "fee", "food_beverage", "other_charge", "discount")
ON_BOOKS = ("confirmed", "checked_in", "checked_out")


def business_date(db: Session, prop: Property) -> date:
    bd = db.execute(
        select(HotelBusinessDate.business_date).where(
            HotelBusinessDate.property_id == prop.id, HotelBusinessDate.status == BusinessDateStatus.OPEN
        ).order_by(HotelBusinessDate.business_date.desc())
    ).scalars().first()
    return bd or property_today(prop)


def _capacity(db: Session, pid: UUID) -> int:
    return db.execute(
        select(func.count()).select_from(Room).where(
            Room.property_id == pid, Room.is_active, Room.maintenance_status != MaintenanceStatus.OUT_OF_ORDER
        )
    ).scalar_one()


def _rooms_sold(db: Session, pid: UUID, night: date) -> int:
    return db.execute(
        select(func.count()).select_from(ReservationRoom).join(Reservation).where(
            ReservationRoom.property_id == pid,
            ReservationRoom.is_active,
            ReservationRoom.arrival_date <= night,
            ReservationRoom.departure_date > night,
            Reservation.status.in_(ON_BOOKS),
        )
    ).scalar_one()


def _revenue(db: Session, pid: UUID, start: date, end: date) -> int:
    """Revenue for business dates in [start, end]."""
    total = db.execute(
        text(
            "SELECT COALESCE(SUM(amount_minor), 0) FROM folio_transactions "
            "WHERE property_id = :p AND business_date BETWEEN :s AND :e AND transaction_type = ANY(:t)"
        ),
        {"p": pid, "s": start, "e": end, "t": list(REVENUE_TYPES)},
    ).scalar_one()
    return int(total)


def kpis(db: Session, prop: Property) -> dict:
    pid = prop.id
    today = business_date(db, prop)
    month_start = today.replace(day=1)
    capacity = _capacity(db, pid)
    sold_tonight = _rooms_sold(db, pid, today)
    occupied = db.execute(
        select(func.count()).select_from(Room).where(
            Room.property_id == pid, Room.is_active, Room.occupancy_status == OccupancyStatus.OCCUPIED
        )
    ).scalar_one()

    def count_res(*conds) -> int:
        return db.execute(select(func.count()).select_from(Reservation).where(Reservation.property_id == pid, *conds)
                          ).scalar_one()

    arrivals = count_res(Reservation.check_in_date == today,
                         Reservation.status.in_((ReservationStatus.PENDING, ReservationStatus.CONFIRMED,
                                                 ReservationStatus.CHECKED_IN)))
    departures = count_res(Reservation.check_out_date == today,
                           Reservation.status.in_((ReservationStatus.CHECKED_IN, ReservationStatus.CHECKED_OUT)))
    pending = count_res(Reservation.status == ReservationStatus.PENDING)
    dirty = db.execute(
        select(func.count()).select_from(Room).where(
            Room.property_id == pid, Room.is_active, Room.housekeeping_status == HousekeepingStatus.DIRTY
        )
    ).scalar_one()
    outstanding = db.execute(
        text(
            "SELECT COALESCE(SUM(balance), 0) FROM ("
            " SELECT SUM(t.amount_minor) AS balance FROM guest_folios f"
            " JOIN folio_transactions t ON t.folio_id = f.id"
            " WHERE f.property_id = :p AND f.status = 'open' GROUP BY f.id) b WHERE balance > 0"
        ),
        {"p": pid},
    ).scalar_one()
    active_tickets = db.execute(
        select(func.count()).select_from(MaintenanceTicket).where(
            MaintenanceTicket.property_id == pid,
            MaintenanceTicket.status.in_((MaintenanceTicketStatus.OPEN, MaintenanceTicketStatus.IN_PROGRESS,
                                          MaintenanceTicketStatus.ON_HOLD)),
        )
    ).scalar_one()
    active_agents = db.execute(
        select(func.count()).select_from(AIAgent).where(AIAgent.property_id == pid, AIAgent.is_enabled)
    ).scalar_one()
    pending_approvals = db.execute(
        select(func.count()).select_from(AIAgentApproval).where(
            AIAgentApproval.property_id == pid, AIAgentApproval.status == ApprovalStatus.PENDING
        )
    ).scalar_one()
    day_start = datetime.combine(today, datetime.min.time(), tzinfo=ZoneInfo(prop.timezone))
    ai_done = db.execute(
        select(func.count()).select_from(AIAgentTask).where(
            AIAgentTask.property_id == pid, AIAgentTask.status == AgentTaskStatus.COMPLETED,
            AIAgentTask.completed_at >= day_start,
        )
    ).scalar_one()

    return {
        "business_date": today.isoformat(),
        "currency": prop.currency,
        "revenue_today_minor": _revenue(db, pid, today, today),
        "revenue_month_minor": _revenue(db, pid, month_start, today),
        "occupancy_rate": round(sold_tonight / capacity, 4) if capacity else 0.0,
        "rooms_total": capacity,
        "rooms_sold_tonight": sold_tonight,
        "available_rooms": max(capacity - sold_tonight, 0),
        "occupied_rooms": occupied,
        "arrivals_today": arrivals,
        "departures_today": departures,
        "pending_reservations": pending,
        "rooms_awaiting_cleaning": dirty,
        "outstanding_balance_minor": int(outstanding),
        "active_maintenance_tickets": active_tickets,
        "active_ai_agents": active_agents,
        "pending_ai_approvals": pending_approvals,
        "ai_tasks_completed_today": ai_done,
    }


def charts(db: Session, prop: Property, days: int = 30) -> dict:
    pid = prop.id
    today = business_date(db, prop)
    start = today - timedelta(days=days - 1)
    capacity = _capacity(db, pid) or 1

    daily = db.execute(
        text(
            """
            WITH days AS (SELECT generate_series(CAST(:s AS date), CAST(:e AS date), interval '1 day')::date AS d),
            rev AS (
              SELECT business_date AS d,
                     SUM(amount_minor) FILTER (WHERE transaction_type = ANY(:t)) AS revenue,
                     SUM(amount_minor) FILTER (WHERE transaction_type = 'room_charge') AS room_revenue
              FROM folio_transactions WHERE property_id = :p AND business_date BETWEEN :s AND :e
              GROUP BY business_date),
            sold AS (
              SELECT days.d, COUNT(rr.id) AS rooms_sold FROM days
              LEFT JOIN reservation_rooms rr ON rr.property_id = :p AND rr.is_active
                AND rr.arrival_date <= days.d AND rr.departure_date > days.d
                AND EXISTS (SELECT 1 FROM reservations r WHERE r.id = rr.reservation_id AND r.status = ANY(:ob))
              GROUP BY days.d)
            SELECT days.d, COALESCE(rev.revenue, 0), COALESCE(rev.room_revenue, 0), sold.rooms_sold
            FROM days LEFT JOIN rev ON rev.d = days.d JOIN sold ON sold.d = days.d ORDER BY days.d
            """
        ),
        {"p": pid, "s": start, "e": today, "t": list(REVENUE_TYPES), "ob": list(ON_BOOKS)},
    ).all()
    series = []
    for d, revenue, room_revenue, sold in daily:
        series.append({
            "date": d.isoformat(),
            "revenue_minor": int(revenue),
            "room_revenue_minor": int(room_revenue),
            "rooms_sold": int(sold),
            "occupancy_rate": round(sold / capacity, 4),
            "adr_minor": int(room_revenue / sold) if sold else 0,
            "revpar_minor": int(room_revenue / capacity),
        })

    by_source = db.execute(
        select(Reservation.source, func.count()).where(
            Reservation.property_id == pid, Reservation.created_at >= datetime.now(UTC) - timedelta(days=90)
        ).group_by(Reservation.source).order_by(func.count().desc())
    ).all()

    by_room_type = db.execute(
        text(
            "SELECT rt.name, COALESCE(SUM(t.amount_minor), 0) FROM room_types rt "
            "LEFT JOIN folio_transactions t ON t.room_type_id = rt.id AND t.transaction_type = 'room_charge' "
            "AND t.business_date BETWEEN :s AND :e "
            "WHERE rt.property_id = :p GROUP BY rt.name, rt.sort_order ORDER BY rt.sort_order"
        ),
        {"p": pid, "s": start, "e": today},
    ).all()

    hk_start = today - timedelta(days=13)
    hk = db.execute(
        text(
            """
            WITH days AS (SELECT generate_series(CAST(:s AS date), CAST(:e AS date), interval '1 day')::date AS d)
            SELECT days.d,
                   COUNT(h.id) FILTER (WHERE h.status = 'completed'),
                   COUNT(h.id),
                   AVG(EXTRACT(EPOCH FROM (h.completed_at - h.started_at)) / 60)
                     FILTER (WHERE h.status = 'completed' AND h.started_at IS NOT NULL)
            FROM days LEFT JOIN housekeeping_tasks h ON h.property_id = :p AND h.business_date = days.d
            GROUP BY days.d ORDER BY days.d
            """
        ),
        {"p": pid, "s": hk_start, "e": today},
    ).all()

    agent_rows = db.execute(
        text(
            "SELECT a.agent_key, "
            "COUNT(t.id) FILTER (WHERE t.status = 'completed'), COUNT(t.id) FILTER (WHERE t.status = 'failed') "
            "FROM ai_agents a LEFT JOIN ai_agent_tasks t ON t.agent_id = a.id "
            "AND t.created_at >= now() - interval '30 days' "
            "WHERE a.property_id = :p GROUP BY a.agent_key"
        ),
        {"p": pid},
    ).all()

    return {
        "currency": prop.currency,
        "daily": series,
        "reservations_by_source": [{"source": s, "count": c} for s, c in by_source],
        "revenue_by_room_type": [{"room_type": n, "revenue_minor": int(v)} for n, v in by_room_type],
        "housekeeping": [
            {"date": d.isoformat(), "completed": int(c), "total": int(t),
             "avg_minutes": round(float(a), 1) if a is not None else None}
            for d, c, t, a in hk
        ],
        "agent_performance": [
            {"agent_key": k, "name": AGENTS_BY_KEY[k].name if k in AGENTS_BY_KEY else k,
             "completed": int(c), "failed": int(f)}
            for k, c, f in agent_rows
        ],
    }


def _reservation_row(r: Reservation, g: Guest, room_numbers: str | None) -> dict:
    return {
        "id": str(r.id),
        "confirmation_number": r.confirmation_number,
        "guest_name": f"{g.first_name} {g.last_name}",
        "status": r.status,
        "source": r.source,
        "check_in_date": r.check_in_date.isoformat(),
        "check_out_date": r.check_out_date.isoformat(),
        "nights": (r.check_out_date - r.check_in_date).days,
        "rooms": room_numbers,
        "total_amount_minor": r.total_amount_minor,
        "currency": r.currency,
        "created_at": r.created_at.isoformat(),
    }


def _reservations(db: Session, pid: UUID, *conds, order=None, limit: int = 10) -> list[dict]:
    rooms_sub = (
        select(func.string_agg(Room.number, ", "))
        .select_from(ReservationRoom)
        .join(Room, Room.id == ReservationRoom.room_id)
        .where(ReservationRoom.reservation_id == Reservation.id)
        .correlate(Reservation)
        .scalar_subquery()
    )
    q = (select(Reservation, Guest, rooms_sub).join(Guest, Guest.id == Reservation.guest_id)
         .where(Reservation.property_id == pid, *conds))
    if order is not None:
        q = q.order_by(order)
    return [_reservation_row(r, g, rn) for r, g, rn in db.execute(q.limit(limit)).all()]


def lists(db: Session, prop: Property) -> dict:
    pid = prop.id
    today = business_date(db, prop)
    now = datetime.now(UTC)
    arrivals = _reservations(db, pid, Reservation.check_in_date == today,
                             Reservation.status.in_((ReservationStatus.PENDING, ReservationStatus.CONFIRMED)),
                             order=Reservation.confirmation_number, limit=8)
    departures = _reservations(db, pid, Reservation.check_out_date == today,
                               Reservation.status == ReservationStatus.CHECKED_IN,
                               order=Reservation.confirmation_number, limit=8)
    recent = _reservations(db, pid, order=Reservation.created_at.desc(), limit=8)

    activity = db.execute(
        select(AIAgentActivityLog, AIAgent.agent_key).join(AIAgent, AIAgent.id == AIAgentActivityLog.agent_id)
        .where(AIAgentActivityLog.property_id == pid).order_by(AIAgentActivityLog.created_at.desc()).limit(10)
    ).all()
    approvals = db.execute(
        select(AIAgentApproval, AIAgent.agent_key).join(AIAgent, AIAgent.id == AIAgentApproval.agent_id)
        .where(AIAgentApproval.property_id == pid, AIAgentApproval.status == ApprovalStatus.PENDING)
        .order_by(AIAgentApproval.created_at.desc()).limit(10)
    ).all()

    alerts: list[dict] = []
    urgent = db.execute(
        select(MaintenanceTicket, Room.number).outerjoin(Room, Room.id == MaintenanceTicket.room_id).where(
            MaintenanceTicket.property_id == pid, MaintenanceTicket.priority.in_(("urgent", "high")),
            MaintenanceTicket.status.in_(("open", "in_progress", "on_hold")),
        ).order_by(MaintenanceTicket.created_at)
    ).all()
    for t, room_no in urgent:
        alerts.append({
            "severity": "critical" if t.priority == "urgent" else "warning",
            "category": "maintenance",
            "title": f"{t.ticket_number}: {t.title}",
            "detail": f"Room {room_no}" if room_no else t.category,
            "link": "/app/maintenance",
        })
    overdue = db.execute(
        select(HousekeepingTask, Room.number).join(Room, Room.id == HousekeepingTask.room_id).where(
            HousekeepingTask.property_id == pid, HousekeepingTask.due_at < now,
            HousekeepingTask.status.in_((HousekeepingTaskStatus.PENDING, HousekeepingTaskStatus.IN_PROGRESS)),
        ).order_by(HousekeepingTask.due_at)
    ).all()
    if overdue:
        alerts.append({
            "severity": "warning",
            "category": "housekeeping",
            "title": f"{len(overdue)} housekeeping task{'s' if len(overdue) != 1 else ''} overdue",
            "detail": "Rooms " + ", ".join(n for _, n in overdue[:6]) + ("…" if len(overdue) > 6 else ""),
            "link": "/app/housekeeping",
        })
    unassigned = db.execute(
        select(func.count()).select_from(ReservationRoom).join(Reservation).where(
            ReservationRoom.property_id == pid, ReservationRoom.room_id.is_(None), ReservationRoom.is_active,
            Reservation.check_in_date == today,
            Reservation.status.in_((ReservationStatus.PENDING, ReservationStatus.CONFIRMED)),
        )
    ).scalar_one()
    if unassigned:
        alerts.append({
            "severity": "info",
            "category": "front_desk",
            "title": f"{unassigned} arrival{'s' if unassigned != 1 else ''} without an assigned room",
            "detail": "Assign rooms before guests arrive",
            "link": "/app/front-desk",
        })

    tasks = [
        {"type": "housekeeping", "title": f"{h.task_type.replace('_', ' ').title()} — Room {n}",
         "priority": h.priority, "status": h.status, "due_at": h.due_at.isoformat() if h.due_at else None}
        for h, n in db.execute(
            select(HousekeepingTask, Room.number).join(Room, Room.id == HousekeepingTask.room_id).where(
                HousekeepingTask.property_id == pid, HousekeepingTask.business_date == today,
                HousekeepingTask.status.in_(("pending", "in_progress")),
                HousekeepingTask.priority.in_(("high", "urgent")),
            ).order_by(HousekeepingTask.due_at).limit(6)
        ).all()
    ] + [
        {"type": "maintenance", "title": f"{t.ticket_number}: {t.title}", "priority": t.priority,
         "status": t.status, "due_at": None}
        for t in db.execute(
            select(MaintenanceTicket).where(
                MaintenanceTicket.property_id == pid, MaintenanceTicket.status == "open",
                MaintenanceTicket.assigned_to_name.is_(None),
            ).order_by(MaintenanceTicket.created_at).limit(6)
        ).scalars()
    ]

    return {
        "business_date": today.isoformat(),
        "arrivals": arrivals,
        "departures": departures,
        "recent_reservations": recent,
        "recent_ai_activity": [
            {"agent_key": k, "event": a.event, "message": a.message, "level": a.level,
             "is_simulated": a.is_simulated, "created_at": a.created_at.isoformat()}
            for a, k in activity
        ],
        "pending_approvals": [
            {"id": str(a.id), "agent_key": k, "summary": a.summary, "risk_level": a.risk_level,
             "created_at": a.created_at.isoformat()}
            for a, k in approvals
        ],
        "alerts": alerts,
        "tasks": tasks,
    }

