"""房态看板与房间状态变更。"""

from __future__ import annotations

from datetime import datetime
from typing import Any

from app.dates import add_days, each_night, iso_now, today_shanghai
from app.db import Database
from app.errors import invalid_state, not_found
from app.services.audit import Actor, record_audit
from app.services.catalog import get_overlapping_orders, sellable_rooms
from app.validation import validate_enum, validate_note

ROOM_STATUSES = {"available", "occupied", "cleaning", "maintenance"}
MANUAL_STATUSES = {"available", "cleaning", "maintenance"}


def get_board(db: Database) -> dict[str, Any]:
    rows = db.query_all(
        """
        SELECT r.*, rt.name AS room_type_name FROM rooms r
        JOIN room_types rt ON rt.id = r.room_type_id
        ORDER BY r.floor, r.room_no
        """
    )
    current = db.query_all(
        """
        SELECT orr.room_id, o.order_no, o.guest_name, o.check_in, o.check_out
        FROM order_rooms orr JOIN orders o ON o.id = orr.order_id
        WHERE orr.released_at IS NULL AND o.status = 'checked_in'
        """
    )
    current_by_room = {int(row["room_id"]): row for row in current}
    items: list[dict[str, Any]] = []
    summary = {"available": 0, "occupied": 0, "cleaning": 0, "maintenance": 0, "total": 0}
    for row in rows:
        summary[row["status"]] = summary.get(row["status"], 0) + 1
        summary["total"] += 1
        active = current_by_room.get(int(row["id"]))
        items.append(
            {
                "id": row["id"],
                "roomNo": row["room_no"],
                "floor": row["floor"],
                "status": row["status"],
                "roomTypeId": row["room_type_id"],
                "roomTypeName": row["room_type_name"],
                "note": row["note"],
                "currentOrder": (
                    {
                        "orderNo": active["order_no"],
                        "guestName": active["guest_name"],
                        "checkIn": active["check_in"],
                        "checkOut": active["check_out"],
                    }
                    if active is not None
                    else None
                ),
            }
        )
    return {"summary": summary, "items": items}


def _room_item(db: Database, room_id: int) -> dict[str, Any]:
    row = db.query_one(
        """
        SELECT r.*, rt.name AS room_type_name FROM rooms r
        JOIN room_types rt ON rt.id = r.room_type_id WHERE r.id = ?
        """,
        (room_id,),
    )
    if row is None:
        raise not_found("房间不存在")
    active = db.query_one(
        """
        SELECT o.order_no, o.guest_name, o.check_in, o.check_out
        FROM order_rooms orr JOIN orders o ON o.id = orr.order_id
        WHERE orr.room_id = ? AND orr.released_at IS NULL AND o.status = 'checked_in'
        """,
        (room_id,),
    )
    return {
        "id": row["id"],
        "roomNo": row["room_no"],
        "floor": row["floor"],
        "status": row["status"],
        "roomTypeId": row["room_type_id"],
        "roomTypeName": row["room_type_name"],
        "note": row["note"],
        "currentOrder": (
            {
                "orderNo": active["order_no"],
                "guestName": active["guest_name"],
                "checkIn": active["check_in"],
                "checkOut": active["check_out"],
            }
            if active is not None
            else None
        ),
    }


def _maintenance_conflict(
    db: Database, room_type_id: int, today: Any, window_days: int
) -> dict[str, Any] | None:
    sellable_after = sellable_rooms(db, room_type_id) - 1
    nights = each_night(today, add_days(today, window_days + 1))
    overlaps = get_overlapping_orders(
        db, room_type_id, today, add_days(today, window_days + 1), today
    )
    sold = dict.fromkeys(nights, 0)
    for count, check_in, check_out in overlaps:
        for night in each_night(check_in, check_out):
            if night in sold:
                sold[night] += count
    for night in nights:
        if sold[night] > sellable_after:
            return {
                "field": "status",
                "message": "该房型未来仍有订单占用，改为维修会超卖",
                "date": night.isoformat(),
                "sold": sold[night],
                "sellableAfter": sellable_after,
            }
    return None


def update_room_status(
    db: Database,
    now: datetime,
    room_id: int,
    status: str,
    note: str | None,
    actor: Actor,
    request_id: str | None = None,
    window_days: int = 365,
) -> dict[str, Any]:
    validate_enum(status, ROOM_STATUSES, "status", "房间状态不正确")
    if status == "occupied":
        raise invalid_state("「占用」状态只能通过办理入住产生")
    note_value = validate_note(note)
    now_iso = iso_now(now)
    with db.transaction():
        row = db.query_one("SELECT * FROM rooms WHERE id = ?", (room_id,))
        if row is None:
            raise not_found("房间不存在")
        if row["status"] == "occupied":
            raise invalid_state("占用中的房间需先办理退房")
        active = db.query_one(
            """
            SELECT 1 FROM order_rooms orr JOIN orders o ON o.id = orr.order_id
            WHERE orr.room_id = ? AND orr.released_at IS NULL AND o.status = 'checked_in'
            """,
            (room_id,),
        )
        if active is not None:
            raise invalid_state("房间仍有在住订单，需先办理退房")
        if status == "maintenance" and row["status"] != "maintenance":
            conflict = _maintenance_conflict(
                db, int(row["room_type_id"]), today_shanghai(now), window_days
            )
            if conflict is not None:
                raise invalid_state("未来库存不足以停用该房间", [conflict])
        db.execute(
            "UPDATE rooms SET status=?, note=?, updated_at=? WHERE id=?",
            (status, note_value, now_iso, room_id),
        )
        record_audit(
            db,
            "room_status_changed",
            actor,
            "room",
            str(room_id),
            {"roomNo": row["room_no"], "from": row["status"], "to": status, "note": note_value},
            request_id,
        )
        return _room_item(db, room_id)
