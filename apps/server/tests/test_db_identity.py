"""数据库：schema、事务、嵌套拒绝、外键、订单号原子自增。"""

from __future__ import annotations

from datetime import date

import pytest

from app.db import Database
from app.identity import (
    format_order_no,
    is_valid_order_no,
    next_order_no,
    normalize_idempotency_key,
    normalize_order_no,
)


@pytest.fixture()
def db() -> Database:
    database = Database(":memory:")
    database.migrate()
    yield database
    database.close()


def test_migrate_creates_schema_and_user_version(db: Database) -> None:
    tables = {
        row["name"]
        for row in db.query_all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
    }
    assert {
        "staff_users",
        "room_types",
        "rooms",
        "room_rates",
        "orders",
        "order_rooms",
        "payments",
        "order_events",
        "audit_logs",
        "daily_order_seq",
        "staff_sessions",
        "guest_verifications",
        "guest_sessions",
    } <= tables
    assert db.query_one("PRAGMA user_version")[0] == 3


def test_foreign_keys_enabled(db: Database) -> None:
    assert db.query_one("PRAGMA foreign_keys")[0] == 1


def test_transaction_commit_and_rollback(db: Database) -> None:
    with db.transaction():
        db.execute(
            "INSERT INTO daily_order_seq(day, next_seq) VALUES(?, ?)",
            ("2026-12-14", 1),
        )
    assert db.query_one("SELECT next_seq FROM daily_order_seq WHERE day=?", ("2026-12-14",))[0] == 1

    with pytest.raises(RuntimeError), db.transaction():
        db.execute("UPDATE daily_order_seq SET next_seq=99 WHERE day=?", ("2026-12-14",))
        raise RuntimeError("boom")
    assert db.query_one("SELECT next_seq FROM daily_order_seq WHERE day=?", ("2026-12-14",))[0] == 1


def test_nested_transaction_is_rejected(db: Database) -> None:
    with db.transaction(), pytest.raises(RuntimeError, match="nested"), db.transaction():
        pass


def test_queries_return_rows(db: Database) -> None:
    db.execute("INSERT INTO daily_order_seq(day, next_seq) VALUES(?, ?)", ("2026-12-14", 1))
    row = db.query_one("SELECT day, next_seq FROM daily_order_seq WHERE day=?", ("2026-12-14",))
    assert row is not None
    assert row["day"] == "2026-12-14"
    assert db.query_one("SELECT 1 WHERE 0") is None
    assert len(db.query_all("SELECT * FROM daily_order_seq")) == 1


def test_order_no_format_and_validation() -> None:
    assert format_order_no(date(2026, 12, 14), 1) == "YJ20261214000001"
    assert format_order_no(date(2026, 12, 14), 123456) == "YJ20261214123456"
    assert is_valid_order_no("YJ20261214000001") is True
    assert is_valid_order_no("YJ2026121400001") is False
    assert is_valid_order_no("yj20261214000001") is False


def test_normalize_order_no() -> None:
    assert normalize_order_no("  yj20261214000001 ") == "YJ20261214000001"


def test_normalize_idempotency_key() -> None:
    assert normalize_idempotency_key(None) is None
    assert normalize_idempotency_key("") is None
    assert normalize_idempotency_key("  550e8400-e29b-41d4-a716-446655440000  ") == (
        "550e8400-e29b-41d4-a716-446655440000"
    )
    for bad in ("short", "x" * 65, "bad key!", "中文键"):
        with pytest.raises(Exception) as exc:
            normalize_idempotency_key(bad)
        assert exc.value.code == "VALIDATION_ERROR"


def test_next_order_no_increments_per_day(db: Database) -> None:
    day = date(2026, 12, 14)
    with db.transaction():
        assert next_order_no(db, day) == "YJ20261214000001"
        assert next_order_no(db, day) == "YJ20261214000002"
    with db.transaction():
        assert next_order_no(db, day) == "YJ20261214000003"
        assert next_order_no(db, date(2026, 12, 15)) == "YJ20261215000001"
