"""员工订单服务：检索、入住、退房、无到店、取消、散客。"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import date, datetime
from typing import Any

from app.config import Config
from app.dates import is_valid_date, iso_now, today_shanghai
from app.db import Database
from app.errors import (
    capacity_exceeded,
    invalid_state,
    not_found,
    room_unavailable,
    sold_out,
    stop_sell,
    validation_error,
)
from app.identity import is_valid_order_no, next_order_no, normalize_order_no
from app.masks import mask_id_no
from app.metrics import CANCELLATIONS, CHECKINS, CHECKOUTS, ORDERS_CREATED
from app.order_state import check_in_allowed, check_out_allowed, no_show_allowed, staff_cancel_allowed
from app.security import encrypt_id_no
from app.services.audit import Actor, record_audit, record_order_event
from app.services.catalog import evaluate_room_type, get_room_type_row
from app.services.orders import (
    ORDER_SELECT,
    build_order_detail,
    build_order_summary,
    get_order_row,
    validate_create_input,
)
from app.validation import (
    validate_cancel_reason,
    validate_deposit,
    validate_enum,
    validate_final_payment,
    validate_id_no,
    validate_note,
)

ID_TYPES = {"id_card", "passport", "other"}
PAYMENT_METHODS = {"cash", "card", "wechat", "alipay"}
STATUSES = {"confirmed", "checked_in", "checked_out", "cancelled", "no_show"}
SORTS = {
    "createdAt_desc": "o.created_at DESC, o.id DESC",
    "checkIn_asc": "o.check_in ASC, o.id ASC",
    "checkOut_asc": "o.check_out ASC, o.id ASC",
}


def _room_occupied_by_other(db: Database, room_id: int) -> bool:
    row = db.query_one(
        """
        SELECT 1 FROM order_rooms orr
        JOIN orders o ON o.id = orr.order_id
        WHERE orr.room_id = ? AND orr.released_at IS NULL AND o.status = 'checked_in'
        """,
        (room_id,),
    )
    return row is not None


def list_orders(
    db: Database,
    *,
    status: str | None = None,
    keyword: str | None = None,
    phone: str | None = None,
    check_in_from: str | None = None,
    check_in_to: str | None = None,
    page: int = 1,
    page_size: int = 20,
    sort: str = "createdAt_desc",
) -> dict[str, Any]:
    if status and status != "all":
        validate_enum(status, STATUSES, "status", "订单状态不正确")
    if not page >= 1:
        raise validation_error("页码不正确", [{"field": "page", "message": "page 从 1 开始"}])
    if not 1 <= page_size <= 50:
        raise validation_error("分页大小不正确", [{"field": "pageSize", "message": "范围 1-50"}])
    if sort not in SORTS:
        raise validation_error("排序方式不正确", [{"field": "sort", "message": "不支持的排序"}])

    clauses: list[str] = []
    params: list[Any] = []
    if status and status != "all":
        clauses.append("o.status = ?")
        params.append(status)
    if phone:
        clauses.append("o.phone = ?")
        params.append(phone)
    if keyword and keyword.strip():
        value = keyword.strip()
        if len(value) > 50:
            raise validation_error("关键词过长", [{"field": "keyword", "message": "最多 50 字符"}])
        escaped = value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        clauses.append(
            "(o.order_no LIKE ? ESCAPE '\\' OR o.guest_name LIKE ? ESCAPE '\\' "
            "OR o.phone LIKE ? ESCAPE '\\')"
        )
        params.extend([pattern, pattern, pattern])
    from_day = _parse_filter_date(check_in_from, "checkInFrom") if check_in_from else None
    to_day = _parse_filter_date(check_in_to, "checkInTo") if check_in_to else None
    if from_day is not None and to_day is not None and from_day > to_day:
        raise validation_error("日期范围不正确", [{"field": "checkInFrom", "message": "开始日期不能晚于结束日期"}])
    if from_day is not None:
        clauses.append("o.check_in >= ?")
        params.append(from_day.isoformat())
    if to_day is not None:
        clauses.append("o.check_in <= ?")
        params.append(to_day.isoformat())

    where = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    total_row = db.query_one(f"SELECT COUNT(*) AS total FROM orders o{where}", params)
    total = int(total_row["total"]) if total_row else 0
    offset = (page - 1) * page_size
    rows = db.query_all(
        f"{ORDER_SELECT}{where} ORDER BY {SORTS[sort]} LIMIT ? OFFSET ?",
        (*params, page_size, offset),
    )
    total_pages = (total + page_size - 1) // page_size if total else 0
    return {
        "items": [build_order_summary(db, row) for row in rows],
        "page": page,
        "pageSize": page_size,
        "total": total,
        "totalPages": total_pages,
    }


def _parse_filter_date(raw: str, field: str) -> date:
    if not is_valid_date(raw):
        raise validation_error("日期格式不正确", [{"field": field, "message": "格式为 YYYY-MM-DD"}])
    return date.fromisoformat(raw)


def get_staff_order(db: Database, order_no: str, today: date) -> dict[str, Any]:
    normalized = normalize_order_no(order_no)
    if not is_valid_order_no(normalized):
        raise not_found("订单不存在")
    row = get_order_row(db, normalized)
    if row is None:
        raise not_found("订单不存在")
    return build_order_detail(db, row, today, staff_view=True)


def check_in(
    db: Database,
    now: datetime,
    *,
    order_no: str,
    room_ids: list[int],
    id_type: str,
    id_no: str,
    deposit_amount_cents: int,
    deposit_method: str,
    note: str | None,
    actor: Actor,
    pii_key: bytes,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    validate_enum(id_type, ID_TYPES, "idType", "证件类型不正确")
    validate_enum(deposit_method, PAYMENT_METHODS, "depositMethod", "支付方式不正确")
    id_no_value = validate_id_no(id_type, id_no)
    validate_deposit(deposit_amount_cents)
    note_value = validate_note(note)
    if len(room_ids) != len(set(room_ids)):
        raise validation_error("房间不能重复选择", [{"field": "roomIds", "message": "请选择不同房间"}])
    now_iso = iso_now(now)
    normalized = normalize_order_no(order_no)

    with db.transaction():
        row = get_order_row(db, normalized)
        if row is None:
            raise not_found("订单不存在")
        check_in_day = date.fromisoformat(row["check_in"])
        check_out_day = date.fromisoformat(row["check_out"])
        if not check_in_allowed(row["status"], check_in_day, check_out_day, today):
            if row["status"] != "confirmed":
                raise invalid_state("该订单已办理入住或状态不允许入住")
            raise invalid_state("未到入住日期或已过离店日期，无法办理入住")
        if len(room_ids) != int(row["room_count"]):
            raise validation_error(
                "房间数量与订单不一致",
                [{"field": "roomIds", "message": f"需选择 {row['room_count']} 间房"}],
            )
        placeholders = ",".join("?" for _ in room_ids)
        room_rows = db.query_all(f"SELECT * FROM rooms WHERE id IN ({placeholders})", room_ids)
        if len(room_rows) != len(room_ids):
            raise not_found("房间不存在")
        for room in room_rows:
            if int(room["room_type_id"]) != int(row["room_type_id"]):
                raise validation_error(
                    "所选房间与订单房型不一致",
                    [{"field": "roomIds", "message": "请选择订单房型下的房间"}],
                )
            if room["status"] != "available" or _room_occupied_by_other(db, int(room["id"])):
                raise room_unavailable(f"房间 {room['room_no']} 当前不可用")

        cursor = db.execute(
            """
            UPDATE orders
            SET status='checked_in', checked_in_at=?, updated_at=?, guest_id_type=?,
                guest_id_no_enc=?, guest_id_no_mask=?, version=version+1
            WHERE id=? AND status='confirmed'
            """,
            (
                now_iso,
                now_iso,
                id_type,
                encrypt_id_no(id_no_value, pii_key),
                mask_id_no(id_no_value),
                row["id"],
            ),
        )
        if cursor.rowcount != 1:
            raise invalid_state("该订单已办理入住或状态不允许入住")

        for room in room_rows:
            room_cursor = db.execute(
                "UPDATE rooms SET status='occupied', updated_at=? WHERE id=? AND status='available'",
                (now_iso, room["id"]),
            )
            if room_cursor.rowcount != 1:
                raise room_unavailable(f"房间 {room['room_no']} 当前不可用")
            db.execute(
                "INSERT INTO order_rooms(order_id, room_id, assigned_at) VALUES(?,?,?)",
                (row["id"], room["id"], now_iso),
            )

        if deposit_amount_cents > 0:
            db.execute(
                """
                INSERT INTO payments(order_id, kind, amount_cents, method, note, created_at, created_by)
                VALUES(?,?,?,?,?,?,?)
                """,
                (
                    row["id"],
                    "deposit",
                    deposit_amount_cents,
                    deposit_method,
                    note_value,
                    now_iso,
                    actor.id,
                ),
            )
            record_order_event(
                db,
                int(row["id"]),
                "payment_recorded",
                actor,
                f"押金 {deposit_amount_cents} 分",
                created_at=now_iso,
            )
        CHECKINS.inc()
        room_numbers = "、".join(str(room["room_no"]) for room in room_rows)
        record_order_event(db, int(row["id"]), "room_assigned", actor, room_numbers, created_at=now_iso)
        record_order_event(db, int(row["id"]), "checked_in", actor, note_value, created_at=now_iso)
        record_audit(
            db,
            "order_checked_in",
            actor,
            "order",
            normalized,
            {
                "orderNo": normalized,
                "roomIds": [int(room["id"]) for room in room_rows],
                "depositAmountCents": deposit_amount_cents,
            },
            request_id,
        )
        updated = get_order_row(db, normalized)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=True)


def check_out(
    db: Database,
    now: datetime,
    *,
    order_no: str,
    final_payment_amount_cents: int,
    final_payment_method: str,
    note: str | None,
    actor: Actor,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    validate_enum(final_payment_method, PAYMENT_METHODS, "finalPaymentMethod", "支付方式不正确")
    validate_final_payment(final_payment_amount_cents)
    note_value = validate_note(note)
    now_iso = iso_now(now)
    normalized = normalize_order_no(order_no)

    with db.transaction():
        row = get_order_row(db, normalized)
        if row is None:
            raise not_found("订单不存在")
        check_in_day = date.fromisoformat(row["check_in"])
        if not check_out_allowed(row["status"], check_in_day, today):
            raise invalid_state("只有「在住」订单可以办理退房")
        cursor = db.execute(
            """
            UPDATE orders
            SET status='checked_out', checked_out_at=?, updated_at=?, version=version+1
            WHERE id=? AND status='checked_in'
            """,
            (now_iso, now_iso, row["id"]),
        )
        if cursor.rowcount != 1:
            raise invalid_state("只有「在住」订单可以办理退房")
        room_rows = db.query_all(
            "SELECT room_id FROM order_rooms WHERE order_id=? AND released_at IS NULL",
            (row["id"],),
        )
        for room_row in room_rows:
            db.execute("UPDATE rooms SET status='cleaning', updated_at=? WHERE id=?", (now_iso, room_row["room_id"]))
            db.execute(
                "UPDATE order_rooms SET released_at=? WHERE order_id=? AND room_id=? AND released_at IS NULL",
                (now_iso, row["id"], room_row["room_id"]),
            )
        if final_payment_amount_cents != 0:
            db.execute(
                """
                INSERT INTO payments(order_id, kind, amount_cents, method, note, created_at, created_by)
                VALUES(?,?,?,?,?,?,?)
                """,
                (
                    row["id"],
                    "final",
                    final_payment_amount_cents,
                    final_payment_method,
                    note_value,
                    now_iso,
                    actor.id,
                ),
            )
            record_order_event(
                db,
                int(row["id"]),
                "payment_recorded",
                actor,
                f"尾款 {final_payment_amount_cents} 分",
                created_at=now_iso,
            )
        CHECKOUTS.inc()
        record_order_event(db, int(row["id"]), "checked_out", actor, note_value, created_at=now_iso)
        record_audit(
            db,
            "order_checked_out",
            actor,
            "order",
            normalized,
            {"orderNo": normalized, "finalPaymentAmountCents": final_payment_amount_cents},
            request_id,
        )
        updated = get_order_row(db, normalized)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=True)


def mark_no_show(
    db: Database,
    now: datetime,
    *,
    order_no: str,
    note: str | None,
    actor: Actor,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    note_value = validate_note(note)
    now_iso = iso_now(now)
    normalized = normalize_order_no(order_no)
    with db.transaction():
        row = get_order_row(db, normalized)
        if row is None:
            raise not_found("订单不存在")
        check_in_day = date.fromisoformat(row["check_in"])
        if not no_show_allowed(row["status"], check_in_day, today):
            raise invalid_state("只有待入住订单在入住当天可登记无到店")
        cursor = db.execute(
            """
            UPDATE orders SET status='no_show', no_show_at=?, updated_at=?, version=version+1
            WHERE id=? AND status='confirmed'
            """,
            (now_iso, now_iso, row["id"]),
        )
        if cursor.rowcount != 1:
            raise invalid_state("只有待入住订单在入住日当天起可登记无到店")
        record_order_event(db, int(row["id"]), "no_show", actor, note_value, created_at=now_iso)
        record_audit(
            db,
            "order_no_show",
            actor,
            "order",
            normalized,
            {"orderNo": normalized},
            request_id,
        )
        updated = get_order_row(db, normalized)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=True)


def staff_cancel(
    db: Database,
    now: datetime,
    *,
    order_no: str,
    reason: str,
    actor: Actor,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    reason_value = validate_cancel_reason(reason)
    now_iso = iso_now(now)
    normalized = normalize_order_no(order_no)
    with db.transaction():
        row = get_order_row(db, normalized)
        if row is None:
            raise not_found("订单不存在")
        check_in_day = date.fromisoformat(row["check_in"])
        if not staff_cancel_allowed(row["status"], check_in_day, today):
            raise invalid_state("只有入住日之前的待入住订单可以取消；入住当天起请联系前台或先办理退房")
        cursor = db.execute(
            """
            UPDATE orders
            SET status='cancelled', cancelled_at=?, cancel_reason=?, updated_at=?, version=version+1
            WHERE id=? AND status='confirmed'
            """,
            (now_iso, reason_value, now_iso, row["id"]),
        )
        if cursor.rowcount != 1:
            raise invalid_state("只有入住日之前的待入住订单可以取消；入住当天起请联系前台或先办理退房")
        CANCELLATIONS.labels(actor="staff").inc()
        record_order_event(db, int(row["id"]), "order_cancelled", actor, reason_value, created_at=now_iso)
        record_audit(
            db,
            "order_cancelled",
            actor,
            "order",
            normalized,
            {"orderNo": normalized, "reason": reason_value, "actor": "staff"},
            request_id,
        )
        updated = get_order_row(db, normalized)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=True)


def _available_room_ids(db: Database, room_type_id: int, limit: int) -> list[int]:
    rows = db.query_all(
        """
        SELECT r.id FROM rooms r
        WHERE r.room_type_id = ? AND r.status = 'available'
          AND NOT EXISTS (
            SELECT 1 FROM order_rooms orr
            JOIN orders o ON o.id = orr.order_id
            WHERE orr.room_id = r.id AND orr.released_at IS NULL AND o.status = 'checked_in'
          )
        ORDER BY r.floor, r.room_no LIMIT ?
        """,
        (room_type_id, limit),
    )
    return [int(row["id"]) for row in rows]


def walk_in(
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
    special_requests: str | None,
    arrival_time: str | None,
    id_type: str,
    id_no: str,
    deposit_amount_cents: int,
    deposit_method: str,
    actor: Actor,
    pii_key: bytes,
    request_id: str | None = None,
) -> dict[str, Any]:
    today = today_shanghai(now)
    (
        start,
        end,
        room_count,
        adult_count,
        child_count,
        name,
        phone_value,
        _email,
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
        email=None,
        special_requests=special_requests,
        arrival_time=arrival_time,
        today=today,
        booking_window_days=config.booking_window_days,
    )
    if start != today:
        raise validation_error("散客入住日期必须为今天", [{"field": "checkIn", "message": "必须为今天"}])
    validate_enum(id_type, ID_TYPES, "idType", "证件类型不正确")
    validate_enum(deposit_method, PAYMENT_METHODS, "depositMethod", "支付方式不正确")
    id_no_value = validate_id_no(id_type, id_no)
    validate_deposit(deposit_amount_cents)
    room_type = get_room_type_row(db, room_type_id)
    now_iso = iso_now(now)
    nights = end - start

    with db.transaction():
        result = evaluate_room_type(
            db, room_type, start, end, room_count, adult_count, child_count, today
        )
        if result.reason == "CAPACITY_EXCEEDED":
            raise capacity_exceeded()
        if result.reason == "STOP_SELL":
            raise stop_sell()
        if result.reason == "SOLD_OUT":
            raise sold_out()
        room_ids = _available_room_ids(db, room_type_id, room_count)
        if len(room_ids) < room_count:
            raise room_unavailable("当前没有足够的可用房间")
        order_no = next_order_no(db, today)
        cursor = db.execute(
            """
            INSERT INTO orders(
                order_no, status, source, guest_name, phone, email, room_type_id,
                check_in, check_out, room_count, adult_count, child_count,
                nightly_prices, total_cents, special_requests, arrival_time,
                guest_id_type, guest_id_no_enc, guest_id_no_mask,
                created_at, updated_at, confirmed_at, checked_in_at, created_by
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                order_no,
                "checked_in",
                "walk_in",
                name,
                phone_value,
                None,
                room_type_id,
                start.isoformat(),
                end.isoformat(),
                room_count,
                adult_count,
                child_count,
                _json_prices(result.quote.nightly_rates),
                result.quote.total_cents,
                special_value,
                arrival_value,
                id_type,
                encrypt_id_no(id_no_value, pii_key),
                mask_id_no(id_no_value),
                now_iso,
                now_iso,
                now_iso,
                now_iso,
                actor.id,
            ),
        )
        order_id = int(cursor.lastrowid or 0)
        ORDERS_CREATED.labels(source="walk_in").inc()
        CHECKINS.inc()
        for room_id in room_ids:
            room_cursor = db.execute(
                "UPDATE rooms SET status='occupied', updated_at=? WHERE id=? AND status='available'",
                (now_iso, room_id),
            )
            if room_cursor.rowcount != 1:
                raise room_unavailable("房间已被占用")
            db.execute(
                "INSERT INTO order_rooms(order_id, room_id, assigned_at) VALUES(?,?,?)",
                (order_id, room_id, now_iso),
            )
        if deposit_amount_cents > 0:
            db.execute(
                """
                INSERT INTO payments(order_id, kind, amount_cents, method, note, created_at, created_by)
                VALUES(?,?,?,?,?,?,?)
                """,
                (order_id, "deposit", deposit_amount_cents, deposit_method, "散客入住押金", now_iso, actor.id),
            )
            record_order_event(
                db,
                order_id,
                "payment_recorded",
                actor,
                f"押金 {deposit_amount_cents} 分",
                created_at=now_iso,
            )
        record_order_event(db, order_id, "order_created", actor, "散客入住", created_at=now_iso)
        record_order_event(
            db, order_id, "room_assigned", actor, f"{room_count} 间房", created_at=now_iso
        )
        record_order_event(db, order_id, "checked_in", actor, None, created_at=now_iso)
        record_audit(
            db,
            "order_created",
            actor,
            "order",
            order_no,
            {
                "orderNo": order_no,
                "source": "walk_in",
                "roomTypeId": room_type_id,
                "checkIn": start.isoformat(),
                "checkOut": end.isoformat(),
                "roomCount": room_count,
                "totalCents": result.quote.total_cents,
                "nights": nights.days,
            },
            request_id,
        )
        record_audit(
            db,
            "order_checked_in",
            actor,
            "order",
            order_no,
            {"orderNo": order_no, "roomIds": room_ids, "source": "walk_in"},
            request_id,
        )
        updated = get_order_row(db, order_no)
        if updated is None:
            raise RuntimeError("order disappeared")
        return build_order_detail(db, updated, today, staff_view=True)


def _json_prices(rates: Sequence[Mapping[str, Any]]) -> str:
    import json

    return json.dumps(rates, ensure_ascii=False, separators=(",", ":"))
