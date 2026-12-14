"""订单状态机：只允许契约确定的状态迁移。"""

from __future__ import annotations

from datetime import date

from app.errors import invalid_state

STATUSES = frozenset({"confirmed", "checked_in", "checked_out", "cancelled", "no_show"})
ACTIONS = frozenset({"check_in", "check_out", "cancel", "no_show"})

TRANSITIONS: dict[str, dict[str, str]] = {
    "confirmed": {"check_in": "checked_in", "cancel": "cancelled", "no_show": "no_show"},
    "checked_in": {"check_out": "checked_out"},
    "checked_out": {},
    "cancelled": {},
    "no_show": {},
}

STATUS_LABELS = {
    "confirmed": "待入住",
    "checked_in": "在住",
    "checked_out": "已退房",
    "cancelled": "已取消",
    "no_show": "未到店",
}

ACTION_LABELS = {
    "check_in": "办理入住",
    "check_out": "办理退房",
    "cancel": "取消订单",
    "no_show": "登记无到店",
}


def next_status(status: str, action: str) -> str | None:
    return TRANSITIONS.get(status, {}).get(action)


def can_transition(status: str, action: str) -> bool:
    return next_status(status, action) is not None


def assert_transition(status: str, action: str) -> str:
    target = next_status(status, action)
    if target is None:
        label = ACTION_LABELS.get(action, action)
        raise invalid_state(f"订单当前状态为「{STATUS_LABELS.get(status, status)}」，无法{label}")
    return target


def guest_cancel_allowed(status: str, check_in: date, today: date) -> bool:
    return status == "confirmed" and today < check_in


def staff_cancel_allowed(status: str, check_in: date, today: date) -> bool:
    return status == "confirmed" and today < check_in


def check_in_allowed(status: str, check_in: date, check_out: date, today: date) -> bool:
    return status == "confirmed" and check_in <= today < check_out


def check_out_allowed(status: str, check_in: date, today: date) -> bool:
    return status == "checked_in" and today >= check_in


def no_show_allowed(status: str, check_in: date, today: date) -> bool:
    return status == "confirmed" and today == check_in
