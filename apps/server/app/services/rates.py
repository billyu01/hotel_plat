"""价格日历：读取默认价/自定义价，店长批量改价与停售。"""

from __future__ import annotations

from datetime import date, datetime
from typing import Any

from app.dates import add_days, each_night, is_valid_date, iso_now
from app.db import Database
from app.errors import date_out_of_range, validation_error
from app.pricing import default_price
from app.services.audit import Actor, record_audit
from app.services.catalog import get_room_type_row
from app.validation import validate_price

MAX_RANGE_DAYS = 92


def _parse_range(
    date_from: str,
    date_to: str,
    today: date,
    window_days: int,
    *,
    future_only: bool,
) -> tuple[date, date]:
    if not is_valid_date(date_from):
        raise validation_error("开始日期格式不正确", [{"field": "from", "message": "格式为 YYYY-MM-DD"}])
    if not is_valid_date(date_to):
        raise validation_error("结束日期格式不正确", [{"field": "to", "message": "格式为 YYYY-MM-DD"}])
    start = date.fromisoformat(date_from)
    end = date.fromisoformat(date_to)
    if end < start:
        raise date_out_of_range("结束日期不能早于开始日期")
    if (end - start).days + 1 > MAX_RANGE_DAYS:
        raise date_out_of_range("日期跨度不能超过 92 天")
    if future_only:
        if start < today:
            raise date_out_of_range("只能修改今天及之后的日期")
        if end > add_days(today, window_days):
            raise date_out_of_range("日期不能超过预定窗口")
    return start, end


def get_calendar(
    db: Database,
    *,
    date_from: str,
    date_to: str,
    room_type_id: int | None,
    today: date,
    window_days: int,
) -> dict[str, Any]:
    start, end = _parse_range(date_from, date_to, today, window_days, future_only=False)
    if room_type_id is not None:
        type_rows = [get_room_type_row(db, room_type_id)]
    else:
        type_rows = db.query_all("SELECT * FROM room_types WHERE active=1 ORDER BY sort_order, id")
    type_ids = [int(row["id"]) for row in type_rows]
    if not type_ids:
        return {"from": start.isoformat(), "to": end.isoformat(), "items": []}
    placeholders = ",".join("?" for _ in type_ids)
    rows = db.query_all(
        f"""
        SELECT room_type_id, stay_date, price_cents, stop_sell, updated_by FROM room_rates
        WHERE room_type_id IN ({placeholders}) AND stay_date >= ? AND stay_date <= ?
        """,
        (*type_ids, start.isoformat(), end.isoformat()),
    )
    custom = {
        (int(row["room_type_id"]), row["stay_date"]): (
            int(row["price_cents"]),
            bool(row["stop_sell"]),
            row["updated_by"] is not None,
        )
        for row in rows
    }
    items: list[dict[str, Any]] = []
    nights = each_night(start, add_days(end, 1))
    for type_row in type_rows:
        type_id = int(type_row["id"])
        base = int(type_row["base_price_cents"])
        for night in nights:
            key = (type_id, night.isoformat())
            if key in custom:
                price, stop_sell, is_customized = custom[key]
            else:
                price, stop_sell, is_customized = default_price(base, night), False, False
            items.append(
                {
                    "roomTypeId": type_id,
                    "date": night.isoformat(),
                    "priceCents": price,
                    "stopSell": stop_sell,
                    "isWeekend": night.weekday() in (4, 5),
                    "isCustomized": is_customized,
                }
            )
    return {"from": start.isoformat(), "to": end.isoformat(), "items": items}


def update_rates(
    db: Database,
    now: datetime,
    *,
    room_type_id: int,
    date_from: str,
    date_to: str,
    price_cents: int | None,
    stop_sell: bool | None,
    today: date,
    window_days: int,
    actor: Actor,
    request_id: str | None = None,
) -> dict[str, int]:
    if price_cents is None and stop_sell is None:
        raise validation_error("价格与停售至少提供一个", [{"field": "priceCents", "message": "至少提供一个字段"}])
    if price_cents is not None:
        validate_price(price_cents)
    start, end = _parse_range(date_from, date_to, today, window_days, future_only=True)
    type_row = get_room_type_row(db, room_type_id)
    base = int(type_row["base_price_cents"])
    now_iso = iso_now(now)
    nights = each_night(start, add_days(end, 1))
    with db.transaction():
        for night in nights:
            existing = db.query_one(
                "SELECT price_cents, stop_sell FROM room_rates WHERE room_type_id=? AND stay_date=?",
                (room_type_id, night.isoformat()),
            )
            if existing is not None:
                new_price = price_cents if price_cents is not None else int(existing["price_cents"])
                new_stop = int(stop_sell) if stop_sell is not None else int(existing["stop_sell"])
            else:
                new_price = price_cents if price_cents is not None else default_price(base, night)
                new_stop = int(bool(stop_sell))
            db.execute(
                """
                INSERT INTO room_rates(room_type_id, stay_date, price_cents, stop_sell, updated_at, updated_by)
                VALUES(?,?,?,?,?,?)
                ON CONFLICT(room_type_id, stay_date) DO UPDATE SET
                    price_cents=excluded.price_cents,
                    stop_sell=excluded.stop_sell,
                    updated_at=excluded.updated_at,
                    updated_by=excluded.updated_by
                """,
                (room_type_id, night.isoformat(), new_price, new_stop, now_iso, actor.id),
            )
        record_audit(
            db,
            "rates_updated",
            actor,
            "room_type",
            str(room_type_id),
            {
                "roomTypeId": room_type_id,
                "from": start.isoformat(),
                "to": end.isoformat(),
                "priceCents": price_cents,
                "stopSell": stop_sell,
                "days": len(nights),
            },
            request_id,
        )
    return {"updated": len(nights)}