"""订单号与幂等键领域规则。"""

from __future__ import annotations

import re
from datetime import date

from app.db import Database
from app.errors import validation_error

ORDER_NO_RE = re.compile(r"^YJ\d{8}\d{6}$")
IDEMPOTENCY_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def format_order_no(day: date, sequence: int) -> str:
    if not 1 <= sequence <= 999999:
        raise ValueError("order sequence out of range")
    return f"YJ{day:%Y%m%d}{sequence:06d}"


def normalize_order_no(raw: str | None) -> str:
    return (raw or "").strip().upper()


def is_valid_order_no(raw: str) -> bool:
    return bool(ORDER_NO_RE.fullmatch(raw))


def normalize_idempotency_key(raw: str | None) -> str | None:
    if raw is None:
        return None
    value = raw.strip()
    if not value:
        return None
    if not IDEMPOTENCY_RE.fullmatch(value):
        raise validation_error("幂等键格式不正确", [{"field": "idempotencyKey", "message": "需为 8-64 位字母数字或 -_"}])
    return value


def next_order_no(db: Database, day: date) -> str:
    """必须在写事务内调用；原子递增当日序号。"""
    row = db.query_one(
        """
        INSERT INTO daily_order_seq(day, next_seq) VALUES(?, 1)
        ON CONFLICT(day) DO UPDATE SET next_seq = next_seq + 1
        RETURNING next_seq
        """,
        (day.isoformat(),),
    )
    if row is None:
        raise RuntimeError("failed to allocate order sequence")
    return format_order_no(day, int(row["next_seq"]))
