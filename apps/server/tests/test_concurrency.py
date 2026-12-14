"""并发正确性：最后一间房、同订单并发入住、同幂等键并发下单。"""

from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

from app.config import Config
from app.db import Database
from app.errors import AppError
from app.services import staff_orders
from app.services.audit import Actor
from app.services.catalog import sellable_rooms
from app.services.orders import create_order, create_order_result

from .helpers import issue_verification_code, seed_catalog, seed_staff

NOW = datetime(2026, 12, 14, 3, 20, tzinfo=UTC)


def _make_db() -> Database:
    database = Database(":memory:")
    database.migrate()
    return database


def _create(
    db: Database,
    config: Config,
    catalog: dict[str, Any],
    *,
    phone: str = "13800138000",
    idempotency_key: str | None = None,
    check_in: str = "2026-12-20",
    check_out: str = "2026-12-21",
    room_count: int = 1,
    verification_code: str | None = None,
) -> dict[str, Any]:
    return create_order(
        db,
        config,
        NOW,
        room_type_id=catalog["woodland_king"]["id"],
        check_in=check_in,
        check_out=check_out,
        room_count=room_count,
        adult_count=2,
        child_count=0,
        guest_name="林晚",
        phone=phone,
        verification_code=verification_code
        or issue_verification_code(db, config, NOW, phone),
        idempotency_key=idempotency_key,
    )


def test_fifty_threads_compete_for_last_room(config: Config) -> None:
    db = _make_db()
    seed_staff(db)
    catalog = seed_catalog(db, room_counts={"woodland_king": 1})
    barrier = threading.Barrier(50)
    phones = [f"138{index:08d}" for index in range(50)]
    codes = {
        phone: issue_verification_code(db, config, NOW, phone) for phone in phones
    }

    def attempt(index: int) -> str:
        barrier.wait()
        try:
            _create(
                db,
                config,
                catalog,
                phone=phones[index],
                verification_code=codes[phones[index]],
            )
            return "ok"
        except AppError as exc:
            return exc.code
        except Exception as exc:  # pragma: no cover - 失败时给出可读原因
            return f"unexpected:{type(exc).__name__}:{exc}"

    try:
        with ThreadPoolExecutor(max_workers=50) as pool:
            results = list(pool.map(attempt, range(50)))
        assert results.count("ok") == 1, results
        assert results.count("SOLD_OUT") == 49, results
        assert db.scalar("SELECT COUNT(*) FROM orders") == 1
        assert sellable_rooms(db, catalog["woodland_king"]["id"]) == 1
        available = sellable_rooms(db, catalog["woodland_king"]["id"]) - int(
            db.scalar(
                "SELECT COALESCE(SUM(room_count),0) FROM orders WHERE status IN ('confirmed','checked_in')"
            )
            or 0
        )
        assert available == 0
    finally:
        db.close()


def test_same_idempotency_key_twenty_threads_one_order(config: Config) -> None:
    db = _make_db()
    seed_staff(db)
    catalog = seed_catalog(db)
    barrier = threading.Barrier(20)
    code = issue_verification_code(db, config, NOW, "13800138000")

    def attempt(index: int) -> tuple[str, bool] | str:
        del index
        barrier.wait()
        try:
            result = create_order_result(
                db,
                config,
                NOW,
                room_type_id=catalog["woodland_king"]["id"],
                check_in="2026-12-20",
                check_out="2026-12-21",
                room_count=1,
                adult_count=2,
                child_count=0,
                guest_name="林晚",
                phone="13800138000",
                verification_code=code,
                idempotency_key="550e8400-e29b-41d4-a716-446655440000",
            )
            return result.order["orderNo"], result.replayed
        except AppError as exc:
            return f"error:{exc.code}"

    try:
        with ThreadPoolExecutor(max_workers=20) as pool:
            results = list(pool.map(attempt, range(20)))
        assert db.scalar("SELECT COUNT(*) FROM orders") == 1
        successes = [item for item in results if isinstance(item, tuple)]
        assert len(successes) == 20, results
        order_numbers = {item[0] for item in successes}
        assert len(order_numbers) == 1, results
        assert sum(1 for item in successes if not item[1]) == 1, results
        assert sum(1 for item in successes if item[1]) == 19, results
    finally:
        db.close()


def test_concurrent_check_in_only_one_succeeds(config: Config) -> None:
    db = _make_db()
    staff = seed_staff(db)
    catalog = seed_catalog(db)
    order = _create(
        db, config, catalog, check_in="2026-12-14", check_out="2026-12-15", room_count=1
    )
    room_id = catalog["woodland_king"]["room_ids"][0]
    actor = Actor.staff(staff["front_desk"], "沈知夏")
    barrier = threading.Barrier(50)

    def attempt(index: int) -> str:
        del index
        barrier.wait()
        try:
            staff_orders.check_in(
                db,
                NOW,
                order_no=order["orderNo"],
                room_ids=[room_id],
                id_type="id_card",
                id_no="110101199001011234",
                deposit_amount_cents=20000,
                deposit_method="cash",
                note=None,
                actor=actor,
                pii_key=b"k" * 32,
            )
            return "ok"
        except AppError as exc:
            return exc.code

    try:
        with ThreadPoolExecutor(max_workers=50) as pool:
            results = list(pool.map(attempt, range(50)))
        assert results.count("ok") == 1, results
        assert results.count("INVALID_STATE") == 49, results
        assert db.scalar("SELECT COUNT(*) FROM orders WHERE status='checked_in'") == 1
        assert db.scalar("SELECT COUNT(*) FROM order_rooms WHERE released_at IS NULL") == 1
        assert db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))["status"] == "occupied"
    finally:
        db.close()
