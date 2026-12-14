"""日报：按订单价格快照逐日聚合，区间 ≤92 天。"""

from __future__ import annotations

import json
from datetime import date
from typing import Any

from app.dates import add_days, each_night, is_valid_date, to_local_date
from app.db import Database
from app.errors import date_out_of_range, validation_error

MAX_REPORT_DAYS = 92
EVENT_TYPES = ("checked_in", "checked_out", "order_cancelled", "no_show")


def _parse_range(date_from: str, date_to: str) -> tuple[date, date]:
    if not is_valid_date(date_from):
        raise validation_error("开始日期格式不正确", [{"field": "from", "message": "格式为 YYYY-MM-DD"}])
    if not is_valid_date(date_to):
        raise validation_error("结束日期格式不正确", [{"field": "to", "message": "格式为 YYYY-MM-DD"}])
    start = date.fromisoformat(date_from)
    end = date.fromisoformat(date_to)
    if end < start:
        raise date_out_of_range("结束日期不能早于开始日期")
    if (end - start).days + 1 > MAX_REPORT_DAYS:
        raise date_out_of_range("日报区间不能超过 92 天")
    return start, end


def _nightly_prices(raw: str) -> dict[str, int]:
    try:
        value = json.loads(raw)
    except (TypeError, ValueError):
        return {}
    if not isinstance(value, list):
        return {}
    result: dict[str, int] = {}
    for item in value:
        if isinstance(item, dict) and "date" in item and "priceCents" in item:
            result[str(item["date"])] = int(item["priceCents"])
    return result


def get_daily_report(db: Database, date_from: str, date_to: str) -> dict[str, Any]:
    start, end = _parse_range(date_from, date_to)
    days = each_night(start, add_days(end, 1))
    sellable = int(db.scalar("SELECT COUNT(*) FROM rooms WHERE status <> 'maintenance'") or 0)

    rooms_sold = dict.fromkeys(days, 0)
    revenue = dict.fromkeys(days, 0)
    rows = db.query_all(
        """
        SELECT check_in, check_out, room_count, nightly_prices FROM orders
        WHERE status IN ('confirmed','checked_in','checked_out')
          AND check_in <= ? AND check_out > ?
        """,
        (end.isoformat(), start.isoformat()),
    )
    for row in rows:
        prices = _nightly_prices(row["nightly_prices"])
        for night in each_night(date.fromisoformat(row["check_in"]), date.fromisoformat(row["check_out"])):
            if night not in rooms_sold:
                continue
            rooms_sold[night] += int(row["room_count"])
            revenue[night] += prices.get(night.isoformat(), 0) * int(row["room_count"])

    arrivals_by_day: dict[date, int] = {}
    for row in db.query_all(
        """
        SELECT check_in AS day, COUNT(*) AS count FROM orders
        WHERE status IN ('confirmed','checked_in','checked_out')
          AND check_in >= ? AND check_in <= ?
        GROUP BY check_in
        """,
        (start.isoformat(), end.isoformat()),
    ):
        arrivals_by_day[date.fromisoformat(row["day"])] = int(row["count"])
    departures_by_day: dict[date, int] = {}
    for row in db.query_all(
        """
        SELECT check_out AS day, COUNT(*) AS count FROM orders
        WHERE status IN ('checked_in','checked_out')
          AND check_out >= ? AND check_out <= ?
        GROUP BY check_out
        """,
        (start.isoformat(), end.isoformat()),
    ):
        departures_by_day[date.fromisoformat(row["day"])] = int(row["count"])

    event_counts: dict[tuple[str, date], int] = {}
    event_rows = db.query_all(
        "SELECT type, created_at FROM order_events WHERE type IN ('order_cancelled','no_show')"
    )
    for row in event_rows:
        local = to_local_date(row["created_at"])
        if local is None or not start <= local <= end:
            continue
        key = (row["type"], local)
        event_counts[key] = event_counts.get(key, 0) + 1

    items: list[dict[str, Any]] = []
    for day in days:
        sold = rooms_sold[day]
        items.append(
            {
                "date": day.isoformat(),
                "roomsSold": sold,
                "roomRevenueCents": revenue[day],
                "occupancyRate": round(sold / sellable, 3) if sellable else 0.0,
                "sellableRooms": sellable,
                "arrivals": arrivals_by_day.get(day, 0),
                "departures": departures_by_day.get(day, 0),
                "cancellations": event_counts.get(("order_cancelled", day), 0),
                "noShows": event_counts.get(("no_show", day), 0),
            }
        )

    total_sold = sum(rooms_sold.values())
    total_revenue = sum(revenue.values())
    denominator = sellable * len(days)
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "days": items,
        "totals": {
            "roomsSold": total_sold,
            "roomRevenueCents": total_revenue,
            "occupancyRate": round(total_sold / denominator, 3) if denominator else 0.0,
            "sellableRooms": sellable,
            "arrivals": sum(arrivals_by_day.get(day, 0) for day in days),
            "departures": sum(departures_by_day.get(day, 0) for day in days),
            "cancellations": sum(event_counts.get(("order_cancelled", day), 0) for day in days),
            "noShows": sum(event_counts.get(("no_show", day), 0) for day in days),
        },
    }
