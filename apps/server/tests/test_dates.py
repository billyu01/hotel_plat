"""日期领域测试：格式、时区、逐夜、周末、窗口边界。"""

from __future__ import annotations

from datetime import UTC, date, datetime

import pytest

from app.dates import (
    add_days,
    each_night,
    end_of_day_utc,
    is_same_day_shanghai,
    is_valid_date,
    is_weekend_night,
    iso_now,
    nights_between,
    start_of_day_utc,
    to_local_date,
    today_shanghai,
    validate_stay_range,
)
from app.errors import AppError


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("2026-12-14", True),
        ("2026-02-29", False),  # 2026 不是闰年
        ("2028-02-29", True),  # 2028 是闰年
        ("2026-02-30", False),
        ("2026-13-01", False),
        ("20261214", False),
        ("2026-12-14T00:00:00Z", False),
        ("2026/12/14", False),
        ("", False),
    ],
)
def test_is_valid_date(raw: str, expected: bool) -> None:
    assert is_valid_date(raw) is expected


def test_today_shanghai_uses_hotel_timezone() -> None:
    # UTC 2026-12-13 16:30 == 上海 2026-12-14 00:30
    now = datetime(2026, 12, 13, 16, 30, tzinfo=UTC)
    assert today_shanghai(now) == date(2026, 12, 14)


def test_naive_datetime_is_treated_as_utc() -> None:
    now = datetime(2026, 12, 13, 16, 30)
    assert today_shanghai(now) == date(2026, 12, 14)


def test_add_days_crosses_month_and_year() -> None:
    assert add_days(date(2026, 12, 31), 1) == date(2027, 1, 1)
    assert add_days(date(2026, 3, 1), -1) == date(2026, 2, 28)


def test_nights_between_is_calendar_days() -> None:
    assert nights_between(date(2026, 12, 18), date(2026, 12, 20)) == 2
    assert nights_between(date(2026, 12, 18), date(2026, 12, 18)) == 0


def test_each_night_is_half_open() -> None:
    assert each_night(date(2026, 12, 18), date(2026, 12, 21)) == [
        date(2026, 12, 18),
        date(2026, 12, 19),
        date(2026, 12, 20),
    ]


@pytest.mark.parametrize(
    ("day", "weekend"),
    [
        (date(2026, 12, 17), False),  # 周四
        (date(2026, 12, 18), True),  # 周五
        (date(2026, 12, 19), True),  # 周六
        (date(2026, 12, 20), False),  # 周日
    ],
)
def test_is_weekend_night(day: date, weekend: bool) -> None:
    assert is_weekend_night(day) is weekend


def test_validate_stay_range_accepts_window_edges() -> None:
    today = date(2026, 12, 14)
    # 入住日可等于今天；离店日可等于今天 +365，同时受最多 30 晚约束
    assert validate_stay_range("2026-12-14", "2027-01-13", today, 365) == (
        date(2026, 12, 14),
        date(2027, 1, 13),
    )
    assert validate_stay_range("2027-11-14", "2027-12-14", today, 365) == (
        date(2027, 11, 14),
        date(2027, 12, 14),
    )


def test_validate_stay_range_accepts_thirty_nights() -> None:
    today = date(2026, 12, 14)
    assert validate_stay_range("2026-12-14", "2027-01-13", today, 365)


@pytest.mark.parametrize(
    ("check_in", "check_out"),
    [
        ("2026-12-13", "2026-12-15"),  # 过去
        ("2026-12-14", "2026-12-14"),  # 零晚
        ("2026-12-20", "2026-12-19"),  # 倒序
        ("2026-12-14", "2028-01-14"),  # 超窗口
        ("2026-12-14", "2027-01-14"),  # 31 晚
    ],
)
def test_validate_stay_range_rejects_invalid(check_in: str, check_out: str) -> None:
    today = date(2026, 12, 14)
    with pytest.raises(AppError) as exc:
        validate_stay_range(check_in, check_out, today, 365)
    assert exc.value.code == "DATE_OUT_OF_RANGE"


@pytest.mark.parametrize(
    ("check_in", "check_out"),
    [
        ("2026-02-30", "2027-01-01"),  # 非真实日期
        ("2026-12-14T00:00:00Z", "2026-12-16"),
        ("2026/12/14", "2026-12-16"),
    ],
)
def test_validate_stay_range_rejects_bad_format(check_in: str, check_out: str) -> None:
    with pytest.raises(AppError) as exc:
        validate_stay_range(check_in, check_out, date(2026, 12, 14), 365)
    assert exc.value.code == "VALIDATION_ERROR"
    assert exc.value.status_code == 400


def test_local_day_boundaries_in_utc() -> None:
    assert start_of_day_utc(date(2026, 12, 14)) == "2026-12-13T16:00:00.000Z"
    assert end_of_day_utc(date(2026, 12, 14)) == "2026-12-14T16:00:00.000Z"


def test_same_day_shanghai() -> None:
    assert is_same_day_shanghai("2026-12-13T16:30:00.000Z", date(2026, 12, 14)) is True
    assert is_same_day_shanghai("2026-12-14T16:30:00.000Z", date(2026, 12, 14)) is False
    assert is_same_day_shanghai("not-a-timestamp", date(2026, 12, 14)) is False


def test_to_local_date_handles_sqlite_datetime() -> None:
    assert to_local_date("2026-12-13 16:30:00") == date(2026, 12, 14)
    assert to_local_date("2026-12-14T03:20:00.000Z") == date(2026, 12, 14)


def test_iso_now_format() -> None:
    now = datetime(2026, 12, 14, 3, 20, tzinfo=UTC)
    assert iso_now(now) == "2026-12-14T03:20:00.000Z"
