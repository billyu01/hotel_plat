"""公开接口集成测试：健康、房型、可订、下单、查单、取消。"""

from __future__ import annotations

import json
import re
from datetime import date
from typing import Any

from fastapi.testclient import TestClient

from app.config import Config
from app.db import Database

from .helpers import create_order, issue_verification_code, order_verification_code, set_rate

ORDER_NO_RE = re.compile(r"^YJ\d{14}$")


def _payload(catalog: dict[str, dict[str, Any]], code: str = "woodland_king", **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "roomTypeId": catalog[code]["id"],
        "checkIn": "2026-12-20",
        "checkOut": "2026-12-22",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "林晚",
        "phone": "13800138000",
        "email": "lin@example.com",
        "specialRequests": "希望安静楼层",
        "arrivalTime": "20:00",
    }
    payload.update(overrides)
    return payload


def test_health_reports_ok(api: TestClient) -> None:
    response = api.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["db"] == "ok"
    assert body["version"] == "1.0.0"
    assert body["uptimeSec"] >= 0
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert "Content-Security-Policy" in response.headers


def test_room_types_list(api: TestClient) -> None:
    response = api.get("/api/room-types")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "public, max-age=60"
    items = response.json()["items"]
    assert len(items) == 4
    by_code = {item["code"]: item for item in items}
    assert by_code["woodland_king"]["name"] == "栖木大床房"
    assert by_code["woodland_king"]["roomCount"] == 10
    assert by_code["harbor_twin"]["roomCount"] == 8
    assert by_code["cloud_suite"]["roomCount"] == 6
    assert by_code["courtyard_family"]["roomCount"] == 6
    assert by_code["woodland_king"]["basePriceCents"] == 68800
    assert isinstance(by_code["woodland_king"]["images"], list)
    assert isinstance(by_code["woodland_king"]["amenities"], list)


def test_room_type_detail_and_404(api: TestClient, seeded: dict[str, Any]) -> None:
    type_id = seeded["catalog"]["cloud_suite"]["id"]
    ok = api.get(f"/api/room-types/{type_id}")
    assert ok.status_code == 200
    assert ok.json()["englishName"] == "Cloud Suite"
    assert ok.json()["description"]
    missing = api.get("/api/room-types/99999")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"
    assert missing.json()["requestId"]


def test_availability_success_and_weekend_price(api: TestClient) -> None:
    response = api.get(
        "/api/availability",
        params={"checkIn": "2026-12-18", "checkOut": "2026-12-20", "adultCount": 2, "roomCount": 1},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["nights"] == 2
    assert body["currency"] == "CNY"
    assert len(body["items"]) == 4
    woodland = next(item for item in body["items"] if item["roomType"]["code"] == "woodland_king")
    assert woodland["available"] is True
    assert woodland["availableRooms"] == 10
    assert woodland["nightlyRates"] == [
        {"date": "2026-12-18", "priceCents": 79100},
        {"date": "2026-12-19", "priceCents": 79100},
    ]
    assert woodland["totalCents"] == 158200


def test_availability_reason_capacity(api: TestClient) -> None:
    response = api.get(
        "/api/availability",
        params={"checkIn": "2026-12-20", "checkOut": "2026-12-21", "roomCount": 1, "adultCount": 4},
    )
    assert response.status_code == 200
    cloud = next(item for item in response.json()["items"] if item["roomType"]["code"] == "cloud_suite")
    assert cloud["available"] is False
    assert cloud["reason"] == "CAPACITY_EXCEEDED"


def test_availability_reason_stop_sell_priority(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    woodland = seeded["catalog"]["woodland_king"]
    set_rate(db, woodland["id"], date(2026, 12, 20), 68800, stop_sell=1)
    response = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-21"})
    item = next(item for item in response.json()["items"] if item["roomType"]["code"] == "woodland_king")
    assert item["reason"] == "STOP_SELL"


def test_availability_reason_sold_out(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    harbor = seeded["catalog"]["harbor_twin"]
    for room_id in harbor["room_ids"][1:]:
        db.execute("UPDATE rooms SET status='maintenance' WHERE id=?", (room_id,))
    first = create_order(api, _payload(seeded["catalog"], "harbor_twin"))
    assert first.status_code == 201
    response = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-21"})
    item = next(item for item in response.json()["items"] if item["roomType"]["code"] == "harbor_twin")
    assert item["availableRooms"] == 0
    assert item["reason"] == "SOLD_OUT"


def test_availability_date_validation(api: TestClient) -> None:
    past = api.get("/api/availability", params={"checkIn": "2026-12-13", "checkOut": "2026-12-15"})
    assert past.status_code == 400
    assert past.json()["error"]["code"] == "DATE_OUT_OF_RANGE"
    same = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-20"})
    assert same.json()["error"]["code"] == "DATE_OUT_OF_RANGE"
    long_stay = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2027-01-20"})
    assert long_stay.json()["error"]["code"] == "DATE_OUT_OF_RANGE"
    beyond = api.get("/api/availability", params={"checkIn": "2027-12-14", "checkOut": "2028-01-10"})
    assert beyond.json()["error"]["code"] == "DATE_OUT_OF_RANGE"
    bad = api.get("/api/availability", params={"checkIn": "2026/12/20", "checkOut": "2026-12-22"})
    assert bad.status_code == 400
    assert bad.json()["error"]["code"] == "VALIDATION_ERROR"


def test_availability_count_validation(api: TestClient) -> None:
    cases = [
        {"roomCount": 4},
        {"adultCount": 7},
        {"childCount": 5},
        {"adultCount": 6, "childCount": 4},
    ]
    for extra in cases:
        params = {"checkIn": "2026-12-20", "checkOut": "2026-12-22", **extra}
        response = api.get("/api/availability", params=params)
        assert response.status_code == 400
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_create_order_success(api: TestClient, seeded: dict[str, Any]) -> None:
    response = create_order(api, _payload(seeded["catalog"]))
    assert response.status_code == 201
    order = response.json()["order"]
    assert ORDER_NO_RE.fullmatch(order["orderNo"])
    assert order["status"] == "confirmed"
    assert order["source"] == "web"
    assert order["phone"] is None
    assert order["phoneMasked"] == "138****8000"
    assert order["email"] is None
    assert order["idNoMasked"] is None
    assert order["totalCents"] == 137600
    assert order["nights"] == 2
    assert order["nightlyRates"][0]["date"] == "2026-12-20"
    assert order["canCancel"] is True
    assert any(event["type"] == "order_created" for event in order["timeline"])


def test_create_order_sold_out(db: Database, config: Config, now: Any, api: TestClient, seeded: dict[str, Any]) -> None:
    harbor = seeded["catalog"]["harbor_twin"]
    for room_id in harbor["room_ids"][1:]:
        db.execute("UPDATE rooms SET status='maintenance' WHERE id=?", (room_id,))
    first = create_order(api, _payload(seeded["catalog"], "harbor_twin"))
    assert first.status_code == 201
    second = create_order(
        api,
        _payload(seeded["catalog"], "harbor_twin", guestName="陈屿", phone="13900139000"),
    )
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "SOLD_OUT"
    assert db.scalar("SELECT COUNT(*) FROM orders") == 1


def test_create_order_stop_sell(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    woodland = seeded["catalog"]["woodland_king"]
    set_rate(db, woodland["id"], date(2026, 12, 20), 68800, stop_sell=1)
    response = create_order(api, _payload(seeded["catalog"]))
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "STOP_SELL"


def test_create_order_idempotency_replay(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    headers = {"Idempotency-Key": "550e8400-e29b-41d4-a716-446655440000"}
    payload = _payload(seeded["catalog"])
    payload["verificationCode"] = order_verification_code(api, payload["phone"])
    first = api.post("/api/orders", json=payload, headers=headers)
    second = api.post("/api/orders", json=payload, headers=headers)
    third = api.post("/api/orders", json=payload, headers=headers)
    assert first.status_code == 201
    assert "Idempotent-Replay" not in first.headers
    assert second.status_code == 200
    assert third.status_code == 200
    assert second.headers["Idempotent-Replay"] == "true"
    assert third.headers["Idempotent-Replay"] == "true"
    order_no = first.json()["order"]["orderNo"]
    assert second.json()["order"]["orderNo"] == order_no
    assert third.json()["order"]["orderNo"] == order_no
    assert db.scalar("SELECT COUNT(*) FROM orders") == 1


def test_create_order_validation(api: TestClient, seeded: dict[str, Any]) -> None:
    cases = [
        {"guestName": "林"},
        {"guestName": "林晚<script>"},
        {"phone": "12800138000"},
        {"email": "bad-email"},
        {"arrivalTime": "25:00"},
        {"arrivalTime": "07:59"},
        {"specialRequests": "x" * 301},
        {"roomCount": 0},
        {"adultCount": 0},
        {"childCount": 5},
        {"adultCount": 6, "childCount": 4},
        {"roomTypeId": 99999},
        {"checkIn": "2026-12-13"},
        {"checkIn": "2026-12-20", "checkOut": "2026-12-20"},
    ]
    for overrides in cases:
        api.app.state.rate_limiter.reset()
        payload = _payload(seeded["catalog"], **overrides)
        payload["verificationCode"] = "123456"
        response = api.post("/api/orders", json=payload)
        assert response.status_code in {400, 404}, overrides
        body = response.json()
        assert "requestId" in body
        assert body["error"]["code"] in {"VALIDATION_ERROR", "DATE_OUT_OF_RANGE", "NOT_FOUND"}


def test_create_order_invalid_idempotency_key(api: TestClient, seeded: dict[str, Any]) -> None:
    response = api.post(
        "/api/orders",
        json=_payload(seeded["catalog"], verificationCode="123456"),
        headers={"Idempotency-Key": "bad key!"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_lookup_order_success_and_masking(api: TestClient, seeded: dict[str, Any]) -> None:
    created = create_order(api, _payload(seeded["catalog"])).json()["order"]
    response = api.post(
        "/api/orders/lookup", json={"orderNo": created["orderNo"], "phone": "13800138000"}
    )
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    order = response.json()["order"]
    assert order["orderNo"] == created["orderNo"]
    assert order["phone"] is None
    assert order["phoneMasked"] == "138****8000"
    assert order["guestName"] == "林晚"


def test_lookup_order_failures_are_uniform(api: TestClient, seeded: dict[str, Any]) -> None:
    created = create_order(api, _payload(seeded["catalog"])).json()["order"]
    wrong_phone = api.post(
        "/api/orders/lookup", json={"orderNo": created["orderNo"], "phone": "13900139000"}
    )
    missing = api.post(
        "/api/orders/lookup", json={"orderNo": "YJ20260101000001", "phone": "13800138000"}
    )
    malformed = api.post("/api/orders/lookup", json={"orderNo": "bad", "phone": "13800138000"})
    for response in (wrong_phone, missing, malformed):
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "ORDER_NOT_FOUND"
        assert response.json()["error"]["message"] == "订单号或手机号不匹配"


def test_lookup_normalizes_order_no(api: TestClient, seeded: dict[str, Any]) -> None:
    created = create_order(api, _payload(seeded["catalog"])).json()["order"]
    response = api.post(
        "/api/orders/lookup",
        json={"orderNo": f"  {created['orderNo'].lower()}  ", "phone": "13800138000"},
    )
    assert response.status_code == 200


def test_guest_cancel_before_check_in_releases_inventory(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    harbor = seeded["catalog"]["harbor_twin"]
    for room_id in harbor["room_ids"][1:]:
        db.execute("UPDATE rooms SET status='maintenance' WHERE id=?", (room_id,))
    created = create_order(api, _payload(seeded["catalog"], "harbor_twin")).json()["order"]
    before = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-21"})
    before_item = next(item for item in before.json()["items"] if item["roomType"]["code"] == "harbor_twin")
    assert before_item["availableRooms"] == 0
    cancelled = api.post(
        f"/api/orders/{created['orderNo']}/cancel",
        json={"phone": "13800138000", "reason": "行程变更"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["order"]["status"] == "cancelled"
    assert cancelled.json()["order"]["cancelReason"] == "行程变更"
    after = api.get("/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-21"})
    after_item = next(item for item in after.json()["items"] if item["roomType"]["code"] == "harbor_twin")
    assert after_item["availableRooms"] == 1
    assert db.scalar("SELECT COUNT(*) FROM order_events WHERE type='order_cancelled'") == 1


def test_guest_cannot_cancel_on_check_in_day(api: TestClient, seeded: dict[str, Any]) -> None:
    order = create_order(
        api,
        _payload(seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-16"),
    ).json()["order"]
    response = api.post(
        f"/api/orders/{order['orderNo']}/cancel", json={"phone": "13800138000"}
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE"
    assert "入住当天起" in response.json()["error"]["message"]


def test_guest_cancel_failures(api: TestClient, seeded: dict[str, Any]) -> None:
    order = create_order(api, _payload(seeded["catalog"])).json()["order"]
    wrong_phone = api.post(
        f"/api/orders/{order['orderNo']}/cancel", json={"phone": "13900139000"}
    )
    assert wrong_phone.status_code == 404
    assert wrong_phone.json()["error"]["code"] == "ORDER_NOT_FOUND"
    too_long = api.post(
        f"/api/orders/{order['orderNo']}/cancel",
        json={"phone": "13800138000", "reason": "x" * 101},
    )
    assert too_long.status_code == 400
    first = api.post(f"/api/orders/{order['orderNo']}/cancel", json={"phone": "13800138000"})
    assert first.status_code == 200
    second = api.post(f"/api/orders/{order['orderNo']}/cancel", json={"phone": "13800138000"})
    assert second.status_code == 409


def test_unknown_api_returns_json_404(api: TestClient) -> None:
    response = api.get("/api/unknown")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "NOT_FOUND"
    assert body["requestId"]


def test_request_id_echo_and_unicode_body(api: TestClient, seeded: dict[str, Any]) -> None:
    response = create_order(
        api,
        _payload(seeded["catalog"]),
        headers={"X-Request-Id": "req_test_123"},
    )
    assert response.headers["X-Request-Id"] == "req_test_123"
    assert response.json()["order"]["guestName"] == "林晚"
    passed = api.get("/api/health", headers={"X-Request-Id": "bad id!!"})
    assert passed.headers["X-Request-Id"].startswith("req_")


def test_payload_too_large(api: TestClient, seeded: dict[str, Any]) -> None:
    huge = _payload(seeded["catalog"], specialRequests="x" * 300, guestName="林晚")
    huge["padding"] = "x" * (300 * 1024)
    response = api.post("/api/orders", json=huge)
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_malformed_json_error_body(api: TestClient) -> None:
    response = api.post(
        "/api/orders",
        content="{bad",
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 400
    body = response.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["requestId"]


def test_origin_validation(api: TestClient, seeded: dict[str, Any]) -> None:
    cross = api.post(
        "/api/orders",
        json=_payload(seeded["catalog"]),
        headers={"Origin": "https://evil.example"},
    )
    assert cross.status_code == 403
    assert cross.json()["error"]["code"] == "FORBIDDEN"
    same = create_order(
        api,
        _payload(seeded["catalog"]),
        headers={"Origin": "http://testserver"},
    )
    assert same.status_code == 201


def test_rate_limit_orders(
    api: TestClient, db: Database, config: Config, now: Any, seeded: dict[str, Any]
) -> None:
    for _ in range(10):
        payload = _payload(seeded["catalog"])
        payload["verificationCode"] = issue_verification_code(
            db, config, now, payload["phone"]
        )
        response = api.post("/api/orders", json=payload)
        assert response.status_code in {201, 409}
    limited = api.post("/api/orders", json=_payload(seeded["catalog"]))
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
    assert int(limited.headers["Retry-After"]) >= 1


def test_metrics_requires_token(api: TestClient) -> None:
    unauthorized = api.get("/api/metrics")
    assert unauthorized.status_code == 401
    assert unauthorized.json()["error"]["code"] == "UNAUTHORIZED"
    ok = api.get("/api/metrics", headers={"Authorization": "Bearer metrics-token-for-tests-0001"})
    assert ok.status_code == 200
    assert ok.headers["content-type"].startswith("text/plain")
    text = ok.text
    for name in (
        "yuju_http_requests_total",
        "yuju_orders_created_total",
        "yuju_checkins_total",
        "yuju_active_orders",
        "yuju_rooms",
        "yuju_db_size_bytes",
    ):
        assert name in text


def test_metrics_counts_order_creation(api: TestClient, seeded: dict[str, Any]) -> None:
    create_order(api, _payload(seeded["catalog"]))
    text = api.get(
        "/api/metrics", headers={"Authorization": "Bearer metrics-token-for-tests-0001"}
    ).text
    assert 'yuju_orders_created_total{source="web"}' in text


def test_create_order_ignores_unknown_fields(api: TestClient, seeded: dict[str, Any]) -> None:
    payload = _payload(seeded["catalog"])
    payload["unknownField"] = "ignored"
    payload["roomTypeId"] = seeded["catalog"]["woodland_king"]["id"]
    response = create_order(api, payload)
    assert response.status_code == 201


def test_write_requires_json_content_type(api: TestClient, seeded: dict[str, Any]) -> None:
    response = api.post(
        "/api/orders",
        content=json.dumps(_payload(seeded["catalog"])),
        headers={"Content-Type": "text/plain"},
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_availability_today_excludes_cleaning_rooms(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    woodland = seeded["catalog"]["woodland_king"]
    for room_id in woodland["room_ids"]:
        db.execute("UPDATE rooms SET status='cleaning' WHERE id=?", (room_id,))
    today = api.get("/api/availability", params={"checkIn": "2026-12-14", "checkOut": "2026-12-15"})
    item = next(i for i in today.json()["items"] if i["roomType"]["code"] == "woodland_king")
    assert item["available"] is False
    assert item["availableRooms"] == 0
    assert item["reason"] == "SOLD_OUT"
    blocked = create_order(
        api,
        _payload(seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15"),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "SOLD_OUT"
    future = api.get("/api/availability", params={"checkIn": "2026-12-15", "checkOut": "2026-12-16"})
    future_item = next(i for i in future.json()["items"] if i["roomType"]["code"] == "woodland_king")
    assert future_item["available"] is True
    assert future_item["availableRooms"] == 10
    for room_id in woodland["room_ids"][:3]:
        db.execute("UPDATE rooms SET status='available' WHERE id=?", (room_id,))
    partial = api.get("/api/availability", params={"checkIn": "2026-12-14", "checkOut": "2026-12-16"})
    partial_item = next(i for i in partial.json()["items"] if i["roomType"]["code"] == "woodland_king")
    assert partial_item["available"] is True
    assert partial_item["availableRooms"] == 3
    dashboard = api.get("/api/staff/dashboard")
    assert dashboard.status_code == 401


def test_availability_cleaning_does_not_change_dashboard_denominator(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    for room_id in seeded["catalog"]["woodland_king"]["room_ids"]:
        db.execute("UPDATE rooms SET status='cleaning' WHERE id=?", (room_id,))
    login_req = api.post(
        "/api/auth/login", json={"username": "frontdesk", "password": "Frontdesk@2026"}
    )
    assert login_req.status_code == 200
    dashboard = api.get("/api/staff/dashboard").json()
    assert dashboard["occupancy"]["sellableRooms"] == 30


def test_text_responses_are_gzipped(api: TestClient) -> None:
    response = api.get("/api/room-types", headers={"Accept-Encoding": "gzip"})
    assert response.status_code == 200
    assert response.headers.get("content-encoding") == "gzip"
