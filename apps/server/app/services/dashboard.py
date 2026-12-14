"""今日经营看板。"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from app.dates import add_days, each_night, is_same_day_shanghai, to_local_date, today_shanghai
from app.db import Database
from app.masks import mask_phone


def _ref(row: Any) -> dict[str, Any]:
    return {
        "orderNo": row["order_no"],
        "guestName": row["guest_name"],
        "roomTypeName": row["room_type_name"],
        "checkIn": row["check_in"],
        "checkOut": row["check_out"],
        "roomCount": row["room_count"],
        "status": row["status"],
        "phoneMasked": mask_phone(row["phone"]),
    }


def _orders_on_day(db: Database, field: str, day: date) -> list[Any]:
    return db.query_all(
        f"""
        SELECT o.*, rt.name AS room_type_name FROM orders o
        JOIN room_types rt ON rt.id = o.room_type_id
        WHERE o.{field} = ? ORDER BY o.id
        """,
        (day.isoformat(),),
    )


def _sellable_rooms(db: Database) -> int:
    value = db.scalar("SELECT COUNT(*) FROM rooms WHERE status <> 'maintenance'")
    return int(value or 0)


def _events_by_type_and_day(db: Database) -> dict[tuple[str, date], int]:
    result: dict[tuple[str, date], int] = {}
    rows = db.query_all("SELECT type, created_at FROM order_events")
    for row in rows:
        local = to_local_date(row["created_at"])
        if local is None:
            continue
        key = (row["type"], local)
        result[key] = result.get(key, 0) + 1
    return result


def _payments_by_day(db: Database) -> dict[date, int]:
    result: dict[date, int] = {}
    rows = db.query_all("SELECT amount_cents, created_at FROM payments")
    for row in rows:
        amount = int(row["amount_cents"])
        if amount <= 0:
            continue
        local = to_local_date(row["created_at"])
        if local is None:
            continue
        result[local] = result.get(local, 0) + amount
    return result


def _rooms_sold_by_day(db: Database, start: date, end: date) -> dict[date, int]:
    result = {add_days(start, offset): 0 for offset in range((end - start).days + 1)}
    rows = db.query_all(
        """
        SELECT check_in, check_out, room_count FROM orders
        WHERE status IN ('confirmed','checked_in','checked_out')
          AND check_in <= ? AND check_out > ?
        """,
        (end.isoformat(), start.isoformat()),
    )
    for row in rows:
        for night in each_night(date.fromisoformat(row["check_in"]), date.fromisoformat(row["check_out"])):
            if night in result:
                result[night] += int(row["room_count"])
    return result


def _arrived_today(row: Any, today: date) -> bool:
    checked_in_at = row["checked_in_at"]
    if checked_in_at:
        return is_same_day_shanghai(checked_in_at, today)
    return row["status"] in {"checked_in", "checked_out"}


def _departed_today(row: Any, today: date) -> bool:
    checked_out_at = row["checked_out_at"]
    if checked_out_at:
        return is_same_day_shanghai(checked_out_at, today)
    return row["status"] == "checked_out"


def get_dashboard(db: Database, now: datetime) -> dict[str, Any]:
    today = today_shanghai(now)
    sellable = _sellable_rooms(db)
    events = _events_by_type_and_day(db)
    payments = _payments_by_day(db)

    arrival_rows = _orders_on_day(db, "check_in", today)
    arrival_list = [
        row for row in arrival_rows if row["status"] in {"confirmed", "checked_in", "checked_out"}
    ]
    departures_rows = _orders_on_day(db, "check_out", today)
    departure_list = [row for row in departures_rows if row["status"] in {"checked_in", "checked_out"}]
    in_house_rows = db.query_all(
        """
        SELECT o.*, rt.name AS room_type_name FROM orders o
        JOIN room_types rt ON rt.id = o.room_type_id
        WHERE o.status = 'checked_in' ORDER BY o.check_in, o.id
        """
    )
    in_house_rooms = sum(int(row["room_count"]) for row in in_house_rows)
    in_house_guests = sum(int(row["adult_count"]) + int(row["child_count"]) for row in in_house_rows)

    occupied = int(db.scalar("SELECT COUNT(*) FROM rooms WHERE status = 'occupied'") or 0)
    room_rows = db.query_all("SELECT status, COUNT(*) AS count FROM rooms GROUP BY status")
    room_counts = {row["status"]: int(row["count"]) for row in room_rows}

    trend: list[dict[str, Any]] = []
    trend_start = add_days(today, -6)
    sold_by_day = _rooms_sold_by_day(db, trend_start, today)
    for offset in range(7):
        day = add_days(trend_start, offset)
        sold = sold_by_day.get(day, 0)
        trend.append(
            {
                "date": day.isoformat(),
                "occupancyRate": round(sold / sellable, 3) if sellable else 0.0,
                "revenueCents": payments.get(day, 0),
            }
        )

    booked_today = 0
    for row in db.query_all("SELECT created_at FROM orders"):
        if to_local_date(row["created_at"]) == today:
            booked_today += 1

    return {
        "date": today.isoformat(),
        "arrivals": {
            "expected": len(arrival_list),
            "checkedIn": sum(1 for row in arrival_list if _arrived_today(row, today)),
            "list": [_ref(row) for row in arrival_list],
        },
        "departures": {
            "expected": len(departure_list),
            "checkedOut": sum(1 for row in departure_list if _departed_today(row, today)),
            "list": [_ref(row) for row in departure_list],
        },
        "inHouse": {
            "roomCount": in_house_rooms,
            "guestCount": in_house_guests,
            "list": [_ref(row) for row in in_house_rows],
        },
        "occupancy": {
            "occupiedRooms": occupied,
            "sellableRooms": sellable,
            "rate": round(occupied / sellable, 3) if sellable else 0.0,
        },
        "revenueTodayCents": payments.get(today, 0),
        "bookingsToday": booked_today,
        "cancellationsToday": events.get(("order_cancelled", today), 0),
        "noShowsToday": events.get(("no_show", today), 0),
        "roomStatus": {
            "available": room_counts.get("available", 0),
            "occupied": room_counts.get("occupied", 0),
            "cleaning": room_counts.get("cleaning", 0),
            "maintenance": room_counts.get("maintenance", 0),
        },
        "trend": trend,
    }
