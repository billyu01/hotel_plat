"""订单事件与审计：必须与业务写在同一事务内。"""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from app.db import Database

ORDER_EVENT_TYPES = frozenset(
    {
        "order_created",
        "order_cancelled",
        "checked_in",
        "checked_out",
        "no_show",
        "room_assigned",
        "payment_recorded",
        "note",
    }
)

EVENT_LABELS = {
    "order_created": "预定已提交",
    "order_cancelled": "订单已取消",
    "checked_in": "已办理入住",
    "checked_out": "已办理退房",
    "no_show": "登记未到店",
    "room_assigned": "已分配房间",
    "payment_recorded": "已记录支付",
    "note": "备注",
}

_SENSITIVE_KEY_PARTS = (
    "phone",
    "mobile",
    "idno",
    "id_no",
    "idnumber",
    "password",
    "token",
    "secret",
    "cookie",
    "email",
    "证件",
    "手机",
)


@dataclass(frozen=True)
class Actor:
    type: str
    id: int | None = None
    name: str | None = None

    @classmethod
    def guest(cls) -> Actor:
        return cls(type="guest")

    @classmethod
    def system(cls) -> Actor:
        return cls(type="system")

    @classmethod
    def staff(cls, staff_id: int, display_name: str) -> Actor:
        return cls(type="staff", id=staff_id, name=display_name)


def sanitize_detail(value: Any) -> Any:
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for key, item in value.items():
            lowered = str(key).lower()
            if any(part in lowered for part in _SENSITIVE_KEY_PARTS):
                continue
            cleaned[str(key)] = sanitize_detail(item)
        return cleaned
    if isinstance(value, list):
        return [sanitize_detail(item) for item in value]
    return value


def record_order_event(
    db: Database,
    order_id: int,
    event_type: str,
    actor: Actor,
    note: str | None = None,
    created_at: str | None = None,
) -> None:
    if event_type not in ORDER_EVENT_TYPES:
        raise ValueError(f"unsupported order event type: {event_type}")
    if created_at is None:
        db.execute(
            "INSERT INTO order_events(order_id, type, actor_type, actor_id, actor_name, note) "
            "VALUES(?,?,?,?,?,?)",
            (order_id, event_type, actor.type, actor.id, actor.name, note),
        )
    else:
        db.execute(
            "INSERT INTO order_events(order_id, type, actor_type, actor_id, actor_name, note, created_at) "
            "VALUES(?,?,?,?,?,?,?)",
            (order_id, event_type, actor.type, actor.id, actor.name, note, created_at),
        )


def record_audit(
    db: Database,
    action: str,
    actor: Actor,
    target_type: str | None,
    target_id: str | None,
    detail: dict[str, Any] | None = None,
    request_id: str | None = None,
    created_at: str | None = None,
) -> None:
    payload = json.dumps(sanitize_detail(detail), ensure_ascii=False, separators=(",", ":")) if detail else None
    if created_at is None:
        db.execute(
            "INSERT INTO audit_logs(action, actor_type, actor_id, actor_name, target_type, target_id, "
            "detail, request_id) VALUES(?,?,?,?,?,?,?,?)",
            (action, actor.type, actor.id, actor.name, target_type, target_id, payload, request_id),
        )
    else:
        db.execute(
            "INSERT INTO audit_logs(action, actor_type, actor_id, actor_name, target_type, target_id, "
            "detail, request_id, created_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (action, actor.type, actor.id, actor.name, target_type, target_id, payload, request_id, created_at),
        )
