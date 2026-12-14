"""库存领域测试：逐夜最大值、半开区间、停售优先、容量、总价。"""

from __future__ import annotations

from datetime import date

from app.availability import assess_stay
from app.pricing import quote_stay

NIGHTS = [date(2026, 12, 18), date(2026, 12, 19)]


def _assess(
    *,
    sellable: int = 9,
    orders: list[tuple[int, date, date]] | None = None,
    rates: dict[date, tuple[int, int]] | None = None,
    room_count: int = 1,
    adults: int = 2,
    children: int = 0,
    cap_adults: int = 2,
    cap_children: int = 1,
    cleaning: int = 0,
    today: date | None = None,
    nights: list[date] | None = None,
) -> object:
    return assess_stay(
        nights=nights or NIGHTS,
        sellable_rooms=sellable,
        overlapping_orders=orders or [],
        rate_rows=rates or {},
        base_price_cents=68800,
        room_count=room_count,
        adult_count=adults,
        child_count=children,
        capacity_adults=cap_adults,
        capacity_children=cap_children,
        cleaning_rooms=cleaning,
        today=today,
    )


def test_available_when_enough_rooms() -> None:
    result = _assess()
    assert result.available is True
    assert result.available_rooms == 9
    assert result.reason is None
    assert result.quote.total_cents == 158200


def test_per_night_max_occupancy() -> None:
    # 12-18 占 7 间，12-19 占 6 间 -> 两晚最少剩 2 间
    orders = [
        (7, date(2026, 12, 18), date(2026, 12, 19)),
        (6, date(2026, 12, 19), date(2026, 12, 20)),
    ]
    result = _assess(orders=orders)
    assert result.available_rooms == 2
    assert result.available is True


def test_sold_out_when_request_exceeds_available() -> None:
    orders = [(7, date(2026, 12, 18), date(2026, 12, 19))]
    result = _assess(orders=orders, room_count=3)
    assert result.available is False
    assert result.reason == "SOLD_OUT"
    assert result.available_rooms == 2


def test_half_open_interval_does_not_block_checkout_day() -> None:
    # 已有订单 [12-16, 12-18) 不占 12-18 夜
    orders = [(9, date(2026, 12, 16), date(2026, 12, 18))]
    result = _assess(orders=orders)
    assert result.available is True
    assert result.available_rooms == 9


def test_stop_sell_takes_priority_over_sold_out() -> None:
    rates = {date(2026, 12, 18): (68800, 1)}
    orders = [(9, date(2026, 12, 18), date(2026, 12, 20))]
    result = _assess(orders=orders, rates=rates)
    assert result.available is False
    assert result.reason == "STOP_SELL"


def test_capacity_exceeded_for_adults() -> None:
    result = _assess(adults=3, cap_adults=2)
    assert result.available is False
    assert result.reason == "CAPACITY_EXCEEDED"


def test_capacity_exceeded_for_children() -> None:
    result = _assess(children=2, cap_children=1)
    assert result.available is False
    assert result.reason == "CAPACITY_EXCEEDED"


def test_capacity_allows_multiple_rooms() -> None:
    result = _assess(room_count=2, adults=4, children=2, cap_adults=2, cap_children=1)
    assert result.available is True


def test_available_rooms_never_negative() -> None:
    orders = [(20, date(2026, 12, 18), date(2026, 12, 20))]
    result = _assess(orders=orders)
    assert result.available_rooms == 0
    assert result.reason == "SOLD_OUT"


def test_single_night_quote() -> None:
    quote = quote_stay([date(2026, 12, 14)], {}, 68800, 1)
    assert quote.total_cents == 68800


def test_cleaning_rooms_block_today_only() -> None:
    result = _assess(sellable=10, cleaning=10, today=date(2026, 12, 18))
    assert result.available is False
    assert result.available_rooms == 0
    assert result.reason == "SOLD_OUT"


def test_cleaning_rooms_do_not_block_future_dates() -> None:
    result = _assess(sellable=10, cleaning=10, today=date(2026, 12, 17))
    assert result.available is True
    assert result.available_rooms == 10


def test_cleaning_rooms_partially_reduce_today() -> None:
    result = _assess(sellable=10, cleaning=3, today=date(2026, 12, 18))
    assert result.available is True
    assert result.available_rooms == 7


def test_cleaning_rooms_today_is_bottleneck_for_multi_night() -> None:
    # 今天 cleaning 4 间，明天 10 间；已有订单明天占 8 间 -> 两晚最小值 2
    orders = [(8, date(2026, 12, 19), date(2026, 12, 20))]
    result = _assess(
        sellable=10,
        cleaning=4,
        today=date(2026, 12, 18),
        orders=orders,
        room_count=2,
    )
    assert result.available is True
    assert result.available_rooms == 2
