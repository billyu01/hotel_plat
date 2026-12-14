"""房型目录与可订查询。"""

from __future__ import annotations

import json
import sqlite3
from datetime import date, timedelta
from typing import Any

from app.availability import AvailabilityResult, assess_stay
from app.dates import each_night, validate_stay_range
from app.db import Database
from app.errors import not_found, validation_error
from app.validation import validate_stay_counts


def _json_list(raw: str | None) -> list[Any]:
    try:
        value = json.loads(raw or "[]")
    except (TypeError, ValueError):
        return []
    return value if isinstance(value, list) else []


def room_type_dto(row: sqlite3.Row, room_count: int) -> dict[str, Any]:
    return {
        "id": row["id"],
        "code": row["code"],
        "name": row["name"],
        "englishName": row["english_name"],
        "tagline": row["tagline"],
        "description": row["description"],
        "capacityAdults": row["capacity_adults"],
        "capacityChildren": row["capacity_children"],
        "bedType": row["bed_type"],
        "sizeSqm": row["size_sqm"],
        "basePriceCents": row["base_price_cents"],
        "images": _json_list(row["images"]),
        "amenities": _json_list(row["amenities"]),
        "roomCount": room_count,
    }


def list_room_types(db: Database) -> list[dict[str, Any]]:
    rows = db.query_all(
        """
        SELECT rt.*, (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id) AS room_count
        FROM room_types rt
        WHERE rt.active = 1
        ORDER BY rt.sort_order, rt.id
        """
    )
    return [room_type_dto(row, int(row["room_count"])) for row in rows]


def get_room_type(db: Database, room_type_id: int) -> dict[str, Any]:
    row = db.query_one(
        """
        SELECT rt.*, (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id) AS room_count
        FROM room_types rt WHERE rt.id = ? AND rt.active = 1
        """,
        (room_type_id,),
    )
    if row is None:
        raise not_found("房型不存在")
    return room_type_dto(row, int(row["room_count"]))


def get_room_type_row(db: Database, room_type_id: int) -> sqlite3.Row:
    row = db.query_one("SELECT * FROM room_types WHERE id = ? AND active = 1", (room_type_id,))
    if row is None:
        raise not_found("房型不存在")
    return row


def get_rate_rows(db: Database, room_type_id: int, start: date, end: date) -> dict[date, tuple[int, int]]:
    rows = db.query_all(
        """
        SELECT stay_date, price_cents, stop_sell FROM room_rates
        WHERE room_type_id = ? AND stay_date >= ? AND stay_date < ?
        """,
        (room_type_id, start.isoformat(), end.isoformat()),
    )
    return {
        date.fromisoformat(row["stay_date"]): (int(row["price_cents"]), int(row["stop_sell"]))
        for row in rows
    }


def get_all_rate_rows(
    db: Database, room_type_ids: list[int], start: date, end: date
) -> dict[int, dict[date, tuple[int, int]]]:
    if not room_type_ids:
        return {}
    placeholders = ",".join("?" for _ in room_type_ids)
    rows = db.query_all(
        f"""
        SELECT room_type_id, stay_date, price_cents, stop_sell FROM room_rates
        WHERE room_type_id IN ({placeholders}) AND stay_date >= ? AND stay_date < ?
        """,
        (*room_type_ids, start.isoformat(), end.isoformat()),
    )
    result: dict[int, dict[date, tuple[int, int]]] = {room_type_id: {} for room_type_id in room_type_ids}
    for row in rows:
        result[int(row["room_type_id"])][date.fromisoformat(row["stay_date"])] = (
            int(row["price_cents"]),
            int(row["stop_sell"]),
        )
    return result


def _effective_check_out(status: str, check_out: date, today: date) -> date:
    """逾期在住订单仍占今天：check_out <= today 的 checked_in 视为今天+1 退房。"""
    if status == "checked_in" and check_out <= today:
        return today + timedelta(days=1)
    return check_out


def get_overlapping_orders(
    db: Database,
    room_type_id: int,
    start: date,
    end: date,
    today: date,
    exclude_order_id: int | None = None,
) -> list[tuple[int, date, date]]:
    sql = """
        SELECT status, room_count, check_in, check_out FROM orders
        WHERE room_type_id = ?
          AND status IN ('confirmed','checked_in')
          AND check_in <= ?
          AND (check_out > ? OR (status = 'checked_in' AND check_out <= ?))
    """
    params: list[Any] = [room_type_id, end.isoformat(), start.isoformat(), today.isoformat()]
    if exclude_order_id is not None:
        sql += " AND id <> ?"
        params.append(exclude_order_id)
    rows = db.query_all(sql, params)
    return [
        (
            int(row["room_count"]),
            date.fromisoformat(row["check_in"]),
            _effective_check_out(row["status"], date.fromisoformat(row["check_out"]), today),
        )
        for row in rows
    ]


def get_all_overlapping_orders(
    db: Database, room_type_ids: list[int], start: date, end: date, today: date
) -> dict[int, list[tuple[int, date, date]]]:
    result: dict[int, list[tuple[int, date, date]]] = {room_type_id: [] for room_type_id in room_type_ids}
    if not room_type_ids:
        return result
    placeholders = ",".join("?" for _ in room_type_ids)
    rows = db.query_all(
        f"""
        SELECT room_type_id, status, room_count, check_in, check_out FROM orders
        WHERE room_type_id IN ({placeholders})
          AND status IN ('confirmed','checked_in')
          AND check_in <= ?
          AND (check_out > ? OR (status = 'checked_in' AND check_out <= ?))
        """,
        (*room_type_ids, end.isoformat(), start.isoformat(), today.isoformat()),
    )
    for row in rows:
        result[int(row["room_type_id"])].append(
            (
                int(row["room_count"]),
                date.fromisoformat(row["check_in"]),
                _effective_check_out(row["status"], date.fromisoformat(row["check_out"]), today),
            )
        )
    return result


def sellable_rooms(db: Database, room_type_id: int) -> int:
    value = db.scalar(
        "SELECT COUNT(*) FROM rooms WHERE room_type_id = ? AND status <> 'maintenance'",
        (room_type_id,),
    )
    return int(value or 0)


def cleaning_rooms(db: Database, room_type_id: int) -> int:
    value = db.scalar(
        "SELECT COUNT(*) FROM rooms WHERE room_type_id = ? AND status = 'cleaning'",
        (room_type_id,),
    )
    return int(value or 0)


def evaluate_room_type(
    db: Database,
    room_type_row: sqlite3.Row,
    check_in: date,
    check_out: date,
    room_count: int,
    adult_count: int,
    child_count: int,
    today: date,
    exclude_order_id: int | None = None,
) -> AvailabilityResult:
    nights = each_night(check_in, check_out)
    return assess_stay(
        nights=nights,
        sellable_rooms=sellable_rooms(db, int(room_type_row["id"])),
        overlapping_orders=get_overlapping_orders(
            db,
            int(room_type_row["id"]),
            check_in,
            check_out,
            today,
            exclude_order_id=exclude_order_id,
        ),
        rate_rows=get_rate_rows(db, int(room_type_row["id"]), check_in, check_out),
        base_price_cents=int(room_type_row["base_price_cents"]),
        room_count=room_count,
        adult_count=adult_count,
        child_count=child_count,
        capacity_adults=int(room_type_row["capacity_adults"]),
        capacity_children=int(room_type_row["capacity_children"]),
        cleaning_rooms=cleaning_rooms(db, int(room_type_row["id"])),
        today=today,
    )


def get_availability(
    db: Database,
    check_in: str,
    check_out: str,
    room_count: int,
    adult_count: int,
    child_count: int,
    today: date,
    booking_window_days: int,
) -> dict[str, Any]:
    validate_stay_counts(room_count, adult_count, child_count)
    start, end = validate_stay_range(check_in, check_out, today, booking_window_days)
    nights = each_night(start, end)
    if not 1 <= len(nights) <= 30:
        raise validation_error("住宿晚数需在 1-30 之间")

    type_rows = db.query_all(
        """
        SELECT rt.*, (SELECT COUNT(*) FROM rooms r WHERE r.room_type_id = rt.id) AS room_count
        FROM room_types rt WHERE rt.active = 1 ORDER BY rt.sort_order, rt.id
        """
    )
    type_ids = [int(row["id"]) for row in type_rows]
    all_rates = get_all_rate_rows(db, type_ids, start, end)
    all_orders = get_all_overlapping_orders(db, type_ids, start, end, today)

    items: list[dict[str, Any]] = []
    for row in type_rows:
        room_type_id = int(row["id"])
        sellable = sellable_rooms(db, room_type_id)
        result = assess_stay(
            nights=nights,
            sellable_rooms=sellable,
            overlapping_orders=all_orders[room_type_id],
            rate_rows=all_rates[room_type_id],
            base_price_cents=int(row["base_price_cents"]),
            room_count=room_count,
            adult_count=adult_count,
            child_count=child_count,
            capacity_adults=int(row["capacity_adults"]),
            capacity_children=int(row["capacity_children"]),
            cleaning_rooms=cleaning_rooms(db, room_type_id),
            today=today,
        )
        items.append(
            {
                "roomType": room_type_dto(row, int(row["room_count"] or 0)),
                "available": result.available,
                "availableRooms": result.available_rooms,
                "reason": result.reason,
                "nightlyRates": result.quote.nightly_rates,
                "totalCents": result.quote.total_cents,
            }
        )

    return {
        "checkIn": start.isoformat(),
        "checkOut": end.isoformat(),
        "nights": len(nights),
        "roomCount": room_count,
        "adultCount": adult_count,
        "childCount": child_count,
        "currency": "CNY",
        "items": items,
    }
