"""Read-only room inventory (room editing and status workflows arrive in Phase 2)."""

from fastapi import APIRouter, Depends
from sqlalchemy import select

from app.api.deps import PropertyContext, require_property_permission
from app.models import Guest, Reservation, ReservationRoom, Room, RoomType
from app.models.enums import ReservationStatus
from app.services.dashboard import business_date

router = APIRouter(prefix="/rooms", tags=["rooms"])


@router.get("/types")
def room_types(ctx: PropertyContext = Depends(require_property_permission("rooms:view"))) -> list[dict]:
    rows = ctx.db.execute(
        select(RoomType).where(RoomType.property_id == ctx.property_id).order_by(RoomType.sort_order)
    ).scalars()
    return [
        {"id": str(t.id), "code": t.code, "name": t.name, "description": t.description,
         "base_occupancy": t.base_occupancy, "max_occupancy": t.max_occupancy,
         "base_rate_minor": t.base_rate_minor, "amenities": t.amenities}
        for t in rows
    ]


@router.get("")
def list_rooms(ctx: PropertyContext = Depends(require_property_permission("rooms:view"))) -> list[dict]:
    db = ctx.db
    in_house = {
        rid: f"{g.first_name} {g.last_name}"
        for rid, g in db.execute(
            select(ReservationRoom.room_id, Guest)
            .join(Reservation, Reservation.id == ReservationRoom.reservation_id)
            .join(Guest, Guest.id == Reservation.guest_id)
            .where(ReservationRoom.property_id == ctx.property_id, ReservationRoom.is_active,
                   Reservation.status == ReservationStatus.CHECKED_IN)
        ).all()
    }
    today = business_date(db, ctx.property)
    reserved = set(db.execute(
        select(ReservationRoom.room_id).join(Reservation, Reservation.id == ReservationRoom.reservation_id)
        .where(ReservationRoom.property_id == ctx.property_id, ReservationRoom.is_active,
               ReservationRoom.arrival_date == today,
               Reservation.status.in_((ReservationStatus.PENDING, ReservationStatus.CONFIRMED)))
    ).scalars())
    rows = db.execute(
        select(Room, RoomType).join(RoomType, RoomType.id == Room.room_type_id)
        .where(Room.property_id == ctx.property_id, Room.is_active).order_by(Room.floor, Room.number)
    ).all()
    return [
        {"id": str(r.id), "number": r.number, "floor": r.floor, "room_type": t.name, "room_type_code": t.code,
         "max_occupancy": t.max_occupancy, "base_rate_minor": t.base_rate_minor,
         "occupancy_status": r.occupancy_status, "housekeeping_status": r.housekeeping_status,
         "maintenance_status": r.maintenance_status, "current_guest": in_house.get(r.id),
         "reserved_today": r.id in reserved}
        for r, t in rows
    ]
