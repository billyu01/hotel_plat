"""订单服务：创建、查单、宾客取消（事务内校验库存）。"""

from __future__ import annotations

import json
import secrets
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

from app.config import Config
from app.dates import each_night, iso_now, nights_between, today_shanghai, validate_stay_range
from app.db import Database
from app.errors import (
    capacity_exceeded,
    invalid_state,
    order_not_found,
    sold_out,
    stop_sell,
    validation_error,
)
from app.identity import next_order_no, normalize_idempotency_key, normalize_order_no
from app.masks import mask_phone
from app.metrics import ORDERS_CREATED
from app.order_state import guest_cancel_allowed, staff_cancel_allowed
from app.services.audit import EVENT_LABELS, Actor, record_audit, record_order_event
from app.services.catalog import evaluate_room_type, get_room_type_row
from app.services.guest_verification import (
    MAX_ATTEMPTS,
    MSG_INVALID,
    MSG_TOO_MANY,
    MSG_WRONG,
    GuestCodeMismatch,
    consume_guest_code,
    record_failed_attempt,
)
from app.validation import (
    validate_arrival_time,
    validate_email,
    validate_guest_cancel_reason,
    validate_guest_name,
    validate_phone,
    validate_special_requests,
    validate_stay_counts,
)

CANCELLATION_POLICY = "入住日前可在线上取消；入住当天起请联系酒店前台取消。"


@dataclass(frozen=True)
class CreateOrderResult:
    order: dict[str, Any]
    replayed: bool

ORDER_SELECT = """
SELECT o.*, rt.name AS room_type_name, rt.english_name AS room_type_english_name
FROM orders o JOIN room_types rt ON rt.id = o.room_type_id
"""


def get_order_row(db: Database, order_no: str) -> sqlite3.Row | None:
    return db.query_one(f"{ORDER_SELECT} WHERE o.order_no = ?", (order_no,))


def build_order_summary(db: Database, row: sqlite3.Row) -> dict[str, Any]:
    check_in = date.fromisoformat(row["check_in"])
    check_out = date.fromisoformat(row["check_out"])
    return {
        "orderNo": row["order_no"],
        "status": row["status"],
        "source": row["source"],
        "guestName": row["guest_name"],
        "phoneMasked": mask_phone(row["phone"]),
        "roomTypeId": row["room_type_id"],
        "roomTypeName": row["room_type_name"],
        "roomTypeEnglishName": row["room_type_english_name"],
        "checkIn": row["check_in"],
        "checkOut": row["check_out"],
        "nights": nights_between(check_in, check_out),
        "roomCount": row["room_count"],
        "adultCount": row["adult_count"],
        "childCount": row["child_count"],
        "totalCents": row["total_cents"],
        "createdAt": row["created_at"],
        "checkedInAt": row["checked_in_at"],
        "checkedOutAt": row["checked_out_at"],
    }


def _nightly_rates(row: sqlite3.Row) -> list[dict[str, Any]]:
    try:
        value = json.loads(row["nightly_prices"])
    except (TypeError, ValueError):
        return []
    if not isinstance(value, list):
        return []
    result: list[dict[str, Any]] = []
    for item in value:
        if isinstance(item, dict) and "date" in item and "priceCents" in item:
            result.append({"date": str(item["date"]), "priceCents": int(item["priceCents"])})
    return result


def _assigned_rooms(db: Database, order_id: int) -> list[dict[str, Any]]:
    rows = db.query_all(
        """
        SELECT r.id, r.room_no, r.floor, r.room_type_id
        FROM order_rooms orr JOIN rooms r ON r.id = orr.room_id
        WHERE orr.order_id = ? ORDER BY orr.id
        """,
        (order_id,),
    )
    return [
        {
            "id": row["id"],
            "roomNo": row["room_no"],
            "floor": row["floor"],
            "roomTypeId": row["room_type_id"],
        }
        for row in rows
    ]


def _payments(db: Database, order_id: int, *, staff_view: bool) -> list[dict[str, Any]]:
    rows = db.query_all(
        """
        SELECT p.*, s.display_name AS created_by_name
        FROM payments p LEFT JOIN staff_users s ON s.id = p.created_by
        WHERE p.order_id = ? ORDER BY p.id
        """,
        (order_id,),
    )
    return [
        {
            "id": row["id"],
            "kind": row["kind"],
            "amountCents": row["amount_cents"],
            "method": row["method"],
            "note": row["note"] if staff_view else None,
            "createdAt": row["created_at"],
            "createdByName": row["created_by_name"] if staff_view else None,
        }
        for row in rows
    ]


def _timeline(db: Database, order_id: int, *, staff_view: bool) -> list[dict[str, Any]]:
    rows = db.query_all("SELECT * FROM order_events WHERE order_id = ? ORDER BY id", (order_id,))
    return [
        {
            "type": row["type"],
            "label": EVENT_LABELS.get(row["type"], row["type"]),
            "at": row["created_at"],
            "actorName": row["actor_name"] if staff_view else None,
            "note": row["note"] if staff_view else None,
        }
        for row in rows
    ]


def build_order_detail(
    db: Database, row: sqlite3.Row, today: date, *, staff_view: bool
) -> dict[str, Any]:
    summary = build_order_summary(db, row)
    check_in = date.fromisoformat(row["check_in"])
    can_cancel = (
        staff_cancel_allowed(row["status"], check_in, today)
        if staff_view
        else guest_cancel_allowed(row["status"], check_in, today)
    )
    summary.update(
        {
            "phone": row["phone"] if staff_view else None,
            "email": row["email"] if staff_view else None,
            "nightlyRates": _nightly_rates(row),
            "specialRequests": row["special_requests"],
            "arrivalTime": row["arrival_time"],
            "assignedRooms": _assigned_rooms(db, int(row["id"])),
            "payments": _payments(db, int(row["id"]), staff_view=staff_view),
            "timeline": _timeline(db, int(row["id"]), staff_view=staff_view),
            "canCancel": can_cancel,
            "cancellationPolicy": CANCELLATION_POLICY,
            "idType": row["guest_id_type"] if staff_view else None,
            "idNoMasked": row["guest_id_no_mask"] if staff_view else None,
            "cancelledAt": row["cancelled_at"],
            "cancelReason": row["cancel_reason"],
            "noShowAt": row["no_show_at"],
        }
    )
    return summary


def validate_create_input(
    *,
    check_in: str,
    check_out: str,
    room_count: int,
    adult_count: int,
    child_count: int,
    guest_name: str,
    phone: str,
    email: str | None,
    special_requests: str | None,
    arrival_time: str | None,
    today: date,
    booking_window_days: int,
) -> tuple[date, date, int, int, int, str, str, str | None, str | None, str | None]:
    validate_stay_counts(room_count, adult_count, child_count)
    start, end = validate_stay_range(check_in, check_out, today, booking_window_days)
    return (
        start,
        end,
        room_count,
        adult_count,
        child_count,
        validate_guest_name(guest_name),
        validate_phone(phone),
        validate_email(email),
        validate_special_requests(special_requests),
        validate_arrival_time(arrival_time),
    )


def create_order_result(
    db: Database,
    config: Config,
    now: datetime,
    *,
    room_type_id: int,
    check_in: str,
    check_out: str,
    room_count: int,
    adult_count: int,
    child_count: int,
    guest_name: str,
    phone: str,
    verification_code: str | None = None,
    email: str | None = None,
    special_requests: str | None = None,
    arrival_time: str | None = None,
    idempotency_key: str | None = None,
    source: str = "web",
    created_by: int | None = None,
    request_id: str | None = None,
) -> CreateOrderResult:
    today = today_shanghai(now)
    (
        start,
        end,
        room_count,
        adult_count,
        child_count,
        name,
        phone_value,
        email_value,
        special_value,
        arrival_value,
    ) = validate_create_input(
        check_in=check_in,
        check_out=check_out,
        room_count=room_count,
        adult_count=adult_count,
        child_count=child_count,
        guest_name=guest_name,
        phone=phone,
        email=email,
        special_requests=special_requests,
        arrival_time=arrival_time,
        today=today,
        booking_window_days=config.booking_window_days,
    )
    key = normalize_idempotency_key(idempotency_key)
    room_type = get_room_type_row(db, room_type_id)

    if key is not None:
        existing = get_order_row_by_idempotency(db, key)
        if existing is not None:
            return CreateOrderResult(
                build_order_detail(db, existing, today, staff_view=False), replayed=True
            )

    now_iso = iso_now(now)
    nights = each_night(start, end)
    try:
        with db.transaction():
            if key is not None:
                existing = get_order_row_by_idempotency(db, key)
                if existing is not None:
                    return CreateOrderResult(
                        build_order_detail(db, existing, today, staff_view=False), replayed=True
                    )
            result = evaluate_room_type(
                db, room_type, start, end, room_count, adult_count, child_count, today
            )
            if result.reason == "CAPACITY_EXCEEDED":
                raise capacity_exceeded()
            if result.reason == "STOP_SELL":
                raise stop_sell()
            if result.reason == "SOLD_OUT":
                raise sold_out()
            # 库存校验通过后才校验并一次性消费验证码；失败会随事务一起回滚。
            if source == "web":
                if not verification_code:
                    raise validation_error(MSG_INVALID)
                consume_guest_code(db, config, now, phone_value, verification_code)
            order_no = next_order_no(db, today)
            cursor = db.execute(
                """
                INSERT INTO orders(
                    order_no, status, source, guest_name, phone, email, room_type_id,
                    check_in, check_out, room_count, adult_count, child_count,
                    nightly_prices, total_cents, special_requests, arrival_time,
                    idempotency_key, created_at, updated_at, confirmed_at, created_by
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                """,
                (
                    order_no,
                    "confirmed",
                    source,
                    name,
                    phone_value,
                    email_value,
                    room_type_id,
                    start.isoformat(),
                    end.isoformat(),
                    room_count,
                    adult_count,
                    child_count,
                    json.dumps(result.quote.nightly_rates, ensure_ascii=False, separators=(",", ":")),
                    result.quote.total_cents,
                    special_value,
                    arrival_value,
                    key,
                    now_iso,
                    now_iso,
                    now_iso,
                    created_by,
                ),
            )
            order_id = int(cursor.lastrowid or 0)
            ORDERS_CREATED.labels(source=source).inc()
            record_order_event(
                db, order_id, "order_created", Actor.guest(), "预定已提交", created_at=now_iso
            )
            record_audit(
                db,
                "order_created",
                Actor.guest(),
                "order",
                order_no,
                {
                    "orderNo": order_no,
                    "roomTypeId": room_type_id,
                    "checkIn": start.isoformat(),
                    "checkOut": end.isoformat(),
                    "roomCount": room_count,
                    "totalCents": result.quote.total_cents,
                    "source": source,
                    "nights": len(nights),
                },
                request_id,
            )
            row = get_order_row(db, order_no)
            if row is None:
                raise RuntimeError("order was not persisted")
            return CreateOrderResult(
                build_order_detail(db, row, today, staff_view=False), replayed=False
            )
    except GuestCodeMismatch as exc:
        # 订单事务已回滚（验证码未消费），失败次数独立累计。
        attempts = record_failed_attempt(db, phone_value, exc.code_hash)
        raise validation_error(MSG_TOO_MANY if attempts >= MAX_ATTEMPTS else MSG_WRONG) from None
    except sqlite3.IntegrityError:
        if key is not None:
            existing = get_order_row_by_idempotency(db, key)
            if existing is not None:
                return CreateOrderResult(
                    build_order_detail(db, existing, today, staff_view=False), replayed=True
                )
        raise


def create_order(
    db: Database,
    config: Config,
    now: datetime,
    *,
    room_type_id: int,
    check_in: str,
    check_out: str,
    room_count: int,
    adult_count: int,
    child_count: int,
    guest_name: str,
    phone: str,
    verification_code: str | None = None,
    email: str | None = None,
    special_requests: str | None = None,
    arrival_time: str | None = None,
    idempotency_key: str | None = None,
    source: str = "web",
    created_by: int | None = None,
    request_id: str | None = None,
) -> dict[str, Any]:
    return create_order_result(
        db,
        config,
        now,
        room_type_id=room_type_id,
        check_in=check_in,
        check_out=check_out,
        room_count=room_count,
        adult_count=adult_count,
        child_count=child_count,
        guest_name=guest_name,
        phone=phone,
        verification_code=verification_code,
        email=email,
        special_requests=special_requests,
        arrival_time=arrival_time,
        idempotency_key=idempotency_key,
        source=source,
        created_by=created_by,
        request_id=request_id,
    ).order


def get_order_row_by_idempotency(db: Database, key: str) -> sqlite3.Row | None:
    return db.query_one(f"{ORDER_SELECT} WHERE o.idempotency_key = ?", (key,))


def lookup_order(db: Database, order_no: str, phone: str, today: date) -> dict[str, Any]:
    normalized = normalize_order_no(order_no)
    row = get_order_row(db, normalized)
    if row is None:
        raise order_not_found()
    if not secrets.compare_digest(str(row["phone"]).encode("utf-8"), phone.strip().encode("utf-8")):
        raise order_not_found()
    return build_order_detail(db, row, today, staff_view=False)


def guest_cancel(
    db: Database,
    now: datetime,
    order_no: str,
    phone: str,
    reason: str | None = None,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    normalized = normalize_order_no(order_no)
    reason_value = validate_guest_cancel_reason(reason)
    now_iso = iso_now(now)
    with db.transaction():
        row = get_order_row(db, normalized)
        if row is None or not secrets.compare_digest(
            str(row["phone"]).encode("utf-8"), phone.strip().encode("utf-8")
        ):
            raise order_not_found()
        if row["status"] != "confirmed":
            raise invalid_state("当前订单状态不允许取消")
        check_in = date.fromisoformat(row["check_in"])
        if not guest_cancel_allowed(row["status"], check_in, today):
            raise invalid_state("入住当天起请联系酒店前台取消")
        cursor = db.execute(
            """
            UPDATE orders
            SET status='cancelled', cancelled_at=?, cancel_reason=?, updated_at=?, version=version+1
            WHERE id=? AND status='confirmed'
            """,
            (now_iso, reason_value, now_iso, row["id"]),
        )
        if cursor.rowcount != 1:
            raise invalid_state("当前订单状态不允许取消")
        record_order_event(
            db, int(row["id"]), "order_cancelled", Actor.guest(), reason_value, created_at=now_iso
        )
        from app.metrics import CANCELLATIONS

        CANCELLATIONS.labels(actor="guest").inc()
        record_audit(
            db,
            "order_cancelled",
            Actor.guest(),
            "order",
            normalized,
            {"orderNo": normalized, "reason": reason_value},
            request_id,
        )
        updated = get_order_row(db, normalized)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=False)
