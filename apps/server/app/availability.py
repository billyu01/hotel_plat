"""可订库存纯函数：逐夜最大占用、停售优先、容量校验。"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from app.dates import each_night
from app.pricing import Quote, quote_stay

SOLD_OUT = "SOLD_OUT"
STOP_SELL = "STOP_SELL"
CAPACITY_EXCEEDED = "CAPACITY_EXCEEDED"


@dataclass(frozen=True)
class AvailabilityResult:
    available: bool
    available_rooms: int
    reason: str | None
    quote: Quote


def assess_stay(
    nights: Sequence[date],
    sellable_rooms: int,
    overlapping_orders: Sequence[tuple[int, date, date]],
    rate_rows: Mapping[date, tuple[int, int]],
    base_price_cents: int,
    room_count: int,
    adult_count: int,
    child_count: int,
    capacity_adults: int,
    capacity_children: int,
    cleaning_rooms: int = 0,
    today: date | None = None,
) -> AvailabilityResult:
    quote = quote_stay(nights, rate_rows, base_price_cents, room_count)

    occupied = dict.fromkeys(nights, 0)
    for count, check_in, check_out in overlapping_orders:
        for night in each_night(check_in, check_out):
            if night in occupied:
                occupied[night] += count

    # 待清洁房计入未来可售，但当天入住不可分配：今天的可售量扣除 cleaning。
    available_by_night: list[int] = []
    for night in nights:
        night_sellable = sellable_rooms
        if today is not None and night == today:
            night_sellable -= cleaning_rooms
        available_by_night.append(max(0, night_sellable - occupied[night]))
    available_rooms = min(available_by_night) if available_by_night else 0

    if adult_count > room_count * capacity_adults or child_count > room_count * capacity_children:
        reason: str | None = CAPACITY_EXCEEDED
    elif quote.stop_sell:
        reason = STOP_SELL
    elif available_rooms < room_count:
        reason = SOLD_OUT
    else:
        reason = None

    return AvailabilityResult(
        available=reason is None,
        available_rooms=available_rooms,
        reason=reason,
        quote=quote,
    )
