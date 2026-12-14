"""日期领域：Asia/Shanghai 日历日字符串，[checkIn, checkOut) 半开区间。"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from app.errors import date_out_of_range, validation_error

SHANGHAI = ZoneInfo("Asia/Shanghai")
UTC = UTC
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_SQLITE_DATETIME_RE = re.compile(r"^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$")


def _now_utc(now: datetime | None) -> datetime:
    if now is None:
        return datetime.now(UTC)
    if now.tzinfo is None:
        return now.replace(tzinfo=UTC)
    return now.astimezone(UTC)


def is_valid_date(raw: object) -> bool:
    if not isinstance(raw, str) or not _DATE_RE.fullmatch(raw):
        return False
    try:
        parsed = date.fromisoformat(raw)
    except ValueError:
        return False
    return parsed.isoformat() == raw


def parse_date(raw: str) -> date:
    """解析严格 YYYY-MM-DD；格式错误抛 VALIDATION_ERROR。"""
    if not is_valid_date(raw):
        raise validation_error("日期格式应为 YYYY-MM-DD")
    return date.fromisoformat(raw)


def parse_stay_date(raw: str) -> date:
    """解析入住/离店日期；语义错误由调用方统一映射。"""
    return parse_date(raw)


def today_shanghai(now: datetime | None = None) -> date:
    return _now_utc(now).astimezone(SHANGHAI).date()


def add_days(day: date, days: int) -> date:
    return day + timedelta(days=days)


def nights_between(check_in: date, check_out: date) -> int:
    return (check_out - check_in).days


def each_night(check_in: date, check_out: date) -> list[date]:
    if check_out <= check_in:
        return []
    return [check_in + timedelta(days=offset) for offset in range(nights_between(check_in, check_out))]


def is_weekend_night(day: date) -> bool:
    # Python: Monday=0 ... Sunday=6；周五、周六为周末夜
    return day.weekday() in (4, 5)


def _iso_millis(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.") + f"{moment.microsecond // 1000:03d}Z"


def start_of_day_utc(day: date) -> str:
    local = datetime(day.year, day.month, day.day, tzinfo=SHANGHAI)
    return _iso_millis(local)


def end_of_day_utc(day: date) -> str:
    return start_of_day_utc(add_days(day, 1))


# 详细设计中的命名别名
local_day_start_utc = start_of_day_utc
local_day_end_utc = end_of_day_utc


def validate_stay_range(
    check_in: str,
    check_out: str,
    today: date,
    window_days: int,
) -> tuple[date, date]:
    """校验 [checkIn, checkOut) 的窗口、晚数与顺序。"""
    start = parse_stay_date(check_in)
    end = parse_stay_date(check_out)
    nights = nights_between(start, end)
    if start < today:
        raise date_out_of_range("入住日期不能早于今天")
    if end <= start:
        raise date_out_of_range("离店日期必须晚于入住日期")
    if nights > 30:
        raise date_out_of_range("单笔预定最多 30 晚")
    if end > add_days(today, window_days):
        raise date_out_of_range(f"离店日期不能超过今天 +{window_days} 天")
    return start, end


def parse_timestamp(value: str) -> datetime | None:
    """解析 ISO 8601 或 SQLite datetime('now') 的 UTC 时间。"""
    raw = value.strip()
    if not raw:
        return None
    try:
        if _SQLITE_DATETIME_RE.fullmatch(raw):
            return datetime.strptime(raw, "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC)
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return parsed.replace(tzinfo=UTC)
        return parsed.astimezone(UTC)
    except ValueError:
        return None


def to_local_date(value: str) -> date | None:
    parsed = parse_timestamp(value)
    if parsed is None:
        return None
    return parsed.astimezone(SHANGHAI).date()


def is_same_day_shanghai(value: str, day: date) -> bool:
    local = to_local_date(value)
    return local == day


def iso_now(now: datetime | None = None) -> str:
    return _iso_millis(_now_utc(now))


def local_day_bounds_utc(day: date) -> tuple[str, str]:
    return start_of_day_utc(day), end_of_day_utc(day)


def nights_from_nights_list(nights: Iterable[date]) -> int:
    return len(list(nights))
