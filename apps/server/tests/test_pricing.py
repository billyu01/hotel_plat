"""价格领域测试：周末 15%、到元取整、逐夜快照、停售标记。"""

from __future__ import annotations

from datetime import date

from app.pricing import default_price, holiday_price, quote_stay, round_yuan, weekend_price


def test_round_yuan_is_half_up_to_yuan() -> None:
    assert round_yuan(79120) == 79100
    assert round_yuan(79150) == 79200
    assert round_yuan(68800) == 68800


def test_weekend_price_matches_canonical_facts() -> None:
    assert weekend_price(68800) == 79100
    assert weekend_price(78800) == 90600
    assert weekend_price(128800) == 148100
    assert weekend_price(108800) == 125100


def test_holiday_price_rounds_to_yuan() -> None:
    assert holiday_price(68800) == 89400
    assert holiday_price(78800) == 102400


def test_default_price_weekday_is_base() -> None:
    assert default_price(68800, date(2026, 12, 17)) == 68800
    assert default_price(68800, date(2026, 12, 18)) == 79100
    assert default_price(68800, date(2026, 12, 19)) == 79100


def test_quote_stay_falls_back_to_default_prices() -> None:
    nights = [date(2026, 12, 18), date(2026, 12, 19)]
    quote = quote_stay(nights, {}, 68800, 2)
    assert quote.nightly_rates == [
        {"date": "2026-12-18", "priceCents": 79100},
        {"date": "2026-12-19", "priceCents": 79100},
    ]
    assert quote.night_total_cents == 158200
    assert quote.total_cents == 316400
    assert quote.stop_sell is False


def test_quote_stay_prefers_rate_rows() -> None:
    nights = [date(2026, 12, 17), date(2026, 12, 18)]
    rates = {date(2026, 12, 17): (72800, 0), date(2026, 12, 18): (88800, 1)}
    quote = quote_stay(nights, rates, 68800, 1)
    assert quote.nightly_rates == [
        {"date": "2026-12-17", "priceCents": 72800},
        {"date": "2026-12-18", "priceCents": 88800},
    ]
    assert quote.night_total_cents == 161600
    assert quote.total_cents == 161600
    assert quote.stop_sell is True


def test_quote_stay_mixed_custom_and_default() -> None:
    nights = [date(2026, 12, 17), date(2026, 12, 18)]
    quote = quote_stay(nights, {date(2026, 12, 17): (70000, 0)}, 68800, 1)
    assert quote.nightly_rates[0]["priceCents"] == 70000
    assert quote.nightly_rates[1]["priceCents"] == 79100
    assert quote.total_cents == 149100
