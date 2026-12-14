"""价格领域：整数分、周末 +15%、节假日 +30%、逐夜快照。"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from typing import TypedDict

from app.dates import is_weekend_night


class NightlyRate(TypedDict):
    date: str
    priceCents: int


@dataclass(frozen=True)
class Quote:
    nightly_rates: list[NightlyRate]
    night_total_cents: int
    total_cents: int
    stop_sell: bool


def round_yuan(cents: int) -> int:
    """四舍五入到元（100 分），全整数运算。"""
    return (int(cents) + 50) // 100 * 100


def weekend_price(base_cents: int) -> int:
    return round_yuan(base_cents * 115 // 100)


def holiday_price(base_cents: int) -> int:
    return round_yuan(base_cents * 130 // 100)


def default_price(base_cents: int, night: date) -> int:
    if is_weekend_night(night):
        return weekend_price(base_cents)
    return base_cents


def quote_stay(
    nights: Sequence[date],
    rate_rows: Mapping[date, tuple[int, int]],
    base_price_cents: int,
    room_count: int,
) -> Quote:
    """按逐夜价格生成报价；rate_rows 值为 (price_cents, stop_sell)。"""
    nightly_rates: list[NightlyRate] = []
    stop_sell = False
    night_total = 0
    for night in nights:
        row = rate_rows.get(night)
        if row is None:
            price = default_price(base_price_cents, night)
        else:
            price = row[0]
            stop_sell = stop_sell or bool(row[1])
        nightly_rates.append({"date": night.isoformat(), "priceCents": price})
        night_total += price
    return Quote(
        nightly_rates=nightly_rates,
        night_total_cents=night_total,
        total_cents=night_total * room_count,
        stop_sell=stop_sell,
    )
