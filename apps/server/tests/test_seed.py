"""种子数据：数量、状态覆盖、价格规则、支付自洽、幂等。"""

from __future__ import annotations

import json
import re
from datetime import date

from app.config import Config
from app.db import Database
from app.seed import holiday_dates, seed_if_empty

ORDER_NO_RE = re.compile(r"^YJ\d{14}$")


def test_seed_creates_canonical_dataset(db: Database, config: Config, today: date) -> None:
    assert seed_if_empty(db, config, today) is True

    assert db.scalar("SELECT COUNT(*) FROM staff_users") == 2
    assert db.scalar("SELECT COUNT(*) FROM room_types") == 4
    assert db.scalar("SELECT COUNT(*) FROM rooms") == 30
    assert db.scalar("SELECT COUNT(*) FROM room_rates") == 4 * 400
    assert db.scalar("SELECT COUNT(*) FROM orders") == 10

    types = {
        row["code"]: row for row in db.query_all("SELECT code, name, base_price_cents FROM room_types")
    }
    assert types["woodland_king"]["name"] == "栖木大床房"
    assert types["woodland_king"]["base_price_cents"] == 68800
    assert types["harbor_twin"]["base_price_cents"] == 78800
    assert types["cloud_suite"]["base_price_cents"] == 128800
    assert types["courtyard_family"]["base_price_cents"] == 108800

    room_nos = {row["room_no"] for row in db.query_all("SELECT room_no FROM rooms")}
    assert {"301", "310", "201", "208", "501", "506", "101", "106"} <= room_nos
    assert len(room_nos) == 30

    statuses = {row["status"] for row in db.query_all("SELECT status FROM orders")}
    assert statuses == {"confirmed", "checked_in", "checked_out", "cancelled", "no_show"}
    assert all(ORDER_NO_RE.fullmatch(row["order_no"]) for row in db.query_all("SELECT order_no FROM orders"))


def test_seed_price_calendar_weekend_and_holiday(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    woodland = db.query_one("SELECT id FROM room_types WHERE code='woodland_king'")
    assert woodland is not None
    friday = db.query_one(
        "SELECT price_cents FROM room_rates WHERE room_type_id=? AND stay_date='2026-12-18'",
        (woodland["id"],),
    )
    assert friday is not None and friday["price_cents"] == 79100
    monday = db.query_one(
        "SELECT price_cents FROM room_rates WHERE room_type_id=? AND stay_date='2026-12-14'",
        (woodland["id"],),
    )
    assert monday is not None and monday["price_cents"] == 68800
    new_year = db.query_one(
        "SELECT price_cents FROM room_rates WHERE room_type_id=? AND stay_date='2027-01-01'",
        (woodland["id"],),
    )
    assert new_year is not None and new_year["price_cents"] == 89400
    assert date(2027, 1, 1) in holiday_dates()


def test_seed_payments_and_events_are_consistent(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    for order in db.query_all("SELECT * FROM orders"):
        events = db.query_all(
            "SELECT type FROM order_events WHERE order_id=? ORDER BY id", (order["id"],)
        )
        types = [row["type"] for row in events]
        assert "order_created" in types
        prices = json.loads(order["nightly_prices"])
        assert sum(item["priceCents"] for item in prices) * order["room_count"] == order["total_cents"]
        if order["status"] == "checked_out":
            payments = db.query_all("SELECT kind, amount_cents FROM payments WHERE order_id=?", (order["id"],))
            kinds = {row["kind"] for row in payments}
            assert kinds == {"deposit", "final"}
            paid = sum(row["amount_cents"] for row in payments)
            assert paid == order["total_cents"]
    assert db.scalar("SELECT COUNT(*) FROM audit_logs") >= 10


def test_seed_room_status_distribution(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    counts = {row["status"]: row["count"] for row in db.query_all("SELECT status, COUNT(*) AS count FROM rooms GROUP BY status")}
    assert counts["maintenance"] == 1
    assert counts["occupied"] == 3
    assert counts["cleaning"] >= 3
    assert counts["available"] + counts["occupied"] + counts["cleaning"] + counts["maintenance"] == 30
    assert db.query_one("SELECT note FROM rooms WHERE room_no='506'")["note"] == "空调检修"


def test_seed_is_idempotent(db: Database, config: Config, today: date) -> None:
    assert seed_if_empty(db, config, today) is True
    before = db.scalar("SELECT COUNT(*) FROM orders")
    assert seed_if_empty(db, config, today) is False
    assert db.scalar("SELECT COUNT(*) FROM orders") == before
    assert db.scalar("SELECT COUNT(*) FROM staff_users") == 2
