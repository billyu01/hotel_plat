"""订单状态机全矩阵与日期判定。"""

from __future__ import annotations

from datetime import date

import pytest

from app.errors import AppError
from app.order_state import (
    ACTIONS,
    STATUSES,
    assert_transition,
    can_transition,
    check_in_allowed,
    check_out_allowed,
    guest_cancel_allowed,
    no_show_allowed,
    staff_cancel_allowed,
)

ALLOWED: dict[str, set[str]] = {
    "confirmed": {"check_in", "cancel", "no_show"},
    "checked_in": {"check_out"},
    "checked_out": set(),
    "cancelled": set(),
    "no_show": set(),
}


def test_status_and_action_universe() -> None:
    assert {"confirmed", "checked_in", "checked_out", "cancelled", "no_show"} == STATUSES
    assert {"check_in", "check_out", "cancel", "no_show"} == ACTIONS


@pytest.mark.parametrize("status", sorted(ALLOWED))
@pytest.mark.parametrize("action", sorted(ACTIONS))
def test_full_transition_matrix(status: str, action: str) -> None:
    expected = action in ALLOWED[status]
    assert can_transition(status, action) is expected


def test_assert_transition_raises_invalid_state() -> None:
    with pytest.raises(AppError) as exc:
        assert_transition("cancelled", "check_in")
    assert exc.value.code == "INVALID_STATE"
    assert exc.value.status_code == 409


def test_assert_transition_allows_valid_edge() -> None:
    assert_transition("confirmed", "check_in")


def test_guest_cancel_only_strictly_before_check_in() -> None:
    check_in = date(2026, 12, 20)
    assert guest_cancel_allowed("confirmed", check_in, date(2026, 12, 19)) is True
    assert guest_cancel_allowed("confirmed", check_in, check_in) is False
    assert guest_cancel_allowed("confirmed", check_in, date(2026, 12, 21)) is False
    assert guest_cancel_allowed("checked_in", check_in, date(2026, 12, 19)) is False


def test_staff_cancel_only_confirmed_before_check_in() -> None:
    check_in = date(2026, 12, 20)
    assert staff_cancel_allowed("confirmed", check_in, date(2026, 12, 19)) is True
    assert staff_cancel_allowed("confirmed", check_in, check_in) is False
    assert staff_cancel_allowed("confirmed", check_in, date(2026, 12, 21)) is False
    for status in ("checked_in", "checked_out", "cancelled", "no_show"):
        assert staff_cancel_allowed(status, check_in, date(2026, 12, 19)) is False


def test_check_in_allowed_only_on_or_after_check_in_and_before_check_out() -> None:
    check_in = date(2026, 12, 20)
    check_out = date(2026, 12, 22)
    assert check_in_allowed("confirmed", check_in, check_out, date(2026, 12, 19)) is False
    assert check_in_allowed("confirmed", check_in, check_out, check_in) is True
    assert check_in_allowed("confirmed", check_in, check_out, date(2026, 12, 21)) is True
    assert check_in_allowed("confirmed", check_in, check_out, check_out) is False
    assert check_in_allowed("checked_in", check_in, check_out, check_in) is False


def test_check_out_allowed_only_checked_in_on_or_after_check_in() -> None:
    check_in = date(2026, 12, 20)
    assert check_out_allowed("checked_in", check_in, date(2026, 12, 19)) is False
    assert check_out_allowed("checked_in", check_in, check_in) is True
    assert check_out_allowed("checked_in", check_in, date(2026, 12, 23)) is True
    assert check_out_allowed("confirmed", check_in, check_in) is False


def test_no_show_allowed_only_on_check_in_day() -> None:
    check_in = date(2026, 12, 20)
    assert no_show_allowed("confirmed", check_in, date(2026, 12, 19)) is False
    assert no_show_allowed("confirmed", check_in, check_in) is True
    assert no_show_allowed("confirmed", check_in, date(2026, 12, 21)) is False
    assert no_show_allowed("cancelled", check_in, check_in) is False
