"""宾客登录会话与「我的预定」：登录、会话、列表、详情、取消、调整。"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient

from app.config import Config
from app.db import Database

from .helpers import create_web_order

PHONE_A = "13800138000"
PHONE_B = "13900139000"
MASKED_A = "138****8000"


def _payload(catalog: dict[str, Any], code: str = "woodland_king", **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "roomTypeId": catalog[code]["id"],
        "checkIn": "2026-12-20",
        "checkOut": "2026-12-22",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "林晚",
        "phone": PHONE_A,
    }
    payload.update(overrides)
    return payload


def _guest_code(api: TestClient, phone: str = PHONE_A) -> str:
    response = api.post("/api/auth/guest/code", json={"phone": phone})
    assert response.status_code == 200, response.text
    code = response.json()["demoCode"]
    assert isinstance(code, str)
    return code


def _guest_login(api: TestClient, phone: str = PHONE_A) -> Any:
    code = _guest_code(api, phone)
    return api.post(
        "/api/auth/guest/login",
        json={"phone": phone, "verificationCode": code},
    )


def _make_order(
    db: Database,
    config: Config,
    now: datetime,
    seeded: dict[str, Any],
    *,
    phone: str = PHONE_A,
    code: str = "woodland_king",
    check_in: str = "2026-12-20",
    check_out: str = "2026-12-22",
    room_count: int = 1,
    adult_count: int = 2,
    child_count: int = 0,
) -> dict[str, Any]:
    return create_web_order(
        db,
        config,
        now,
        seeded["catalog"],
        code,
        check_in=check_in,
        check_out=check_out,
        room_count=room_count,
        adult_count=adult_count,
        child_count=child_count,
        phone=phone,
        guest_name="林晚" if phone == PHONE_A else "陈屿",
    )


def test_guest_login_success_and_session_storage(api: TestClient, db: Database) -> None:
    code = _guest_code(api)
    response = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": code},
    )
    assert response.status_code == 200, response.text
    assert response.json() == {"user": {"phone": PHONE_A, "phoneMasked": MASKED_A}}
    cookie = response.headers["set-cookie"]
    assert "yuju_guest=" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=strict" in cookie
    assert "Path=/" in cookie
    assert "Max-Age=2592000" in cookie
    token = api.cookies.get("yuju_guest")
    assert token
    row = db.query_one("SELECT * FROM guest_sessions")
    assert row is not None
    assert row["phone"] == PHONE_A
    assert row["token_hash"] == hashlib.sha256(token.encode("utf-8")).hexdigest()
    assert row["token_hash"] != token
    assert row["revoked_at"] is None


def test_guest_login_wrong_code_and_one_time_use(api: TestClient, db: Database) -> None:
    code = _guest_code(api)
    wrong = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": "000000"},
    )
    assert wrong.status_code == 400
    assert wrong.json()["error"]["message"] == "验证码不正确"
    row = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert row is not None and row["attempts"] == 1 and row["consumed_at"] is None
    ok = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": code},
    )
    assert ok.status_code == 200
    reused = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": code},
    )
    assert reused.status_code == 400
    assert reused.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_guest_me_logout_and_revoked_cookie(api: TestClient) -> None:
    assert api.get("/api/auth/guest/me").status_code == 401
    assert api.post("/api/auth/guest/logout").status_code == 204
    assert _guest_login(api).status_code == 200
    assert api.get("/api/auth/guest/me").json()["user"]["phone"] == PHONE_A
    old_token = api.cookies.get("yuju_guest")
    assert old_token
    logout = api.post("/api/auth/guest/logout")
    assert logout.status_code == 204
    assert api.get("/api/auth/guest/me").status_code == 401
    old = api.get(
        "/api/auth/guest/me", headers={"Cookie": f"yuju_guest={old_token}"}
    )
    assert old.status_code == 401


def test_guest_session_expired(api: TestClient, db: Database) -> None:
    assert _guest_login(api).status_code == 200
    db.execute("UPDATE guest_sessions SET expires_at='2026-12-13T00:00:00.000Z'")
    assert api.get("/api/auth/guest/me").status_code == 401


def test_guest_login_rate_limited(api: TestClient) -> None:
    for _ in range(5):
        response = api.post(
            "/api/auth/guest/login",
            json={"phone": PHONE_A, "verificationCode": "000000"},
        )
        assert response.status_code == 400
    limited = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": "000000"},
    )
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"


def test_guest_order_list_only_own_and_pagination(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    first = _make_order(db, config, now, seeded, check_in="2026-12-20", check_out="2026-12-21")
    second = _make_order(db, config, now, seeded, check_in="2026-12-22", check_out="2026-12-23")
    _make_order(
        db, config, now, seeded, phone=PHONE_B, check_in="2026-12-20", check_out="2026-12-21"
    )
    assert _guest_login(api).status_code == 200
    listing = api.get("/api/guest/orders")
    assert listing.status_code == 200
    body = listing.json()
    assert body["total"] == 2
    assert {item["orderNo"] for item in body["items"]} == {
        first["orderNo"],
        second["orderNo"],
    }
    assert all(item["phoneMasked"] == MASKED_A for item in body["items"])
    assert all("phone" not in item for item in body["items"])
    paged = api.get("/api/guest/orders", params={"page": 1, "pageSize": 1})
    assert paged.json()["totalPages"] == 2
    filtered = api.get("/api/guest/orders", params={"status": "confirmed"})
    assert filtered.json()["total"] == 2
    cancelled = api.post(
        f"/api/guest/orders/{first['orderNo']}/cancel",
        json={"reason": "行程变更"},
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["order"]["status"] == "cancelled"
    assert api.get("/api/guest/orders", params={"status": "confirmed"}).json()["total"] == 1
    assert api.get("/api/guest/orders", params={"status": "cancelled"}).json()["total"] == 1


def test_guest_order_detail_hides_notes_and_checks_owner(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    mine = _make_order(db, config, now, seeded)
    other = _make_order(db, config, now, seeded, phone=PHONE_B)
    order_id = int(db.scalar("SELECT id FROM orders WHERE order_no=?", (mine["orderNo"],)))
    db.execute(
        """
        INSERT INTO payments(order_id, kind, amount_cents, method, note, created_at)
        VALUES(?, 'deposit', 20000, 'cash', '员工备注-押金', '2026-12-14T03:20:00.000Z')
        """,
        (order_id,),
    )
    db.execute(
        """
        INSERT INTO order_events(order_id, type, actor_type, actor_name, note, created_at)
        VALUES(?, 'note', 'staff', '沈知夏', '员工备注-事件', '2026-12-14T03:20:00.000Z')
        """,
        (order_id,),
    )
    assert _guest_login(api).status_code == 200
    detail = api.get(f"/api/guest/orders/{mine['orderNo']}")
    assert detail.status_code == 200
    order = detail.json()["order"]
    assert order["phone"] is None
    assert order["phoneMasked"] == MASKED_A
    assert all(payment["note"] is None for payment in order["payments"])
    assert all(event["note"] is None for event in order["timeline"])
    forbidden = api.get(f"/api/guest/orders/{other['orderNo']}")
    assert forbidden.status_code == 404


def test_order_with_guest_session_and_phone_match(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    assert _guest_login(api).status_code == 200
    payload = _payload(seeded["catalog"])
    created = api.post("/api/orders", json=payload)
    assert created.status_code == 201, created.text
    assert created.json()["order"]["phoneMasked"] == MASKED_A
    mismatched = api.post("/api/orders", json={**payload, "phone": PHONE_B, "checkOut": "2026-12-23"})
    assert mismatched.status_code == 403
    assert mismatched.json()["error"]["code"] == "FORBIDDEN"
    assert api.post("/api/auth/guest/logout").status_code == 204
    no_code = api.post("/api/orders", json={**payload, "checkOut": "2026-12-24"})
    assert no_code.status_code == 400
    assert no_code.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_guest_adjust_dates_and_room_count_recalculates_price(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(db, config, now, seeded)
    assert order["totalCents"] == 137600
    assert _guest_login(api).status_code == 200
    adjusted = api.patch(
        f"/api/guest/orders/{order['orderNo']}",
        json={"checkIn": "2026-12-18", "checkOut": "2026-12-20"},
    )
    assert adjusted.status_code == 200, adjusted.text
    detail = adjusted.json()["order"]
    assert detail["checkIn"] == "2026-12-18"
    assert detail["checkOut"] == "2026-12-20"
    assert detail["totalCents"] == 158200
    assert detail["nightlyRates"] == [
        {"date": "2026-12-18", "priceCents": 79100},
        {"date": "2026-12-19", "priceCents": 79100},
    ]
    more_rooms = api.patch(
        f"/api/guest/orders/{order['orderNo']}", json={"roomCount": 2}
    )
    assert more_rooms.status_code == 200
    assert more_rooms.json()["order"]["totalCents"] == 316400
    events = db.query_all("SELECT type, note FROM order_events WHERE order_id=(SELECT id FROM orders WHERE order_no=?)", (order["orderNo"],))
    assert any(row["type"] == "note" and "调整预定" in (row["note"] or "") for row in events)
    audit = db.query_one("SELECT detail FROM audit_logs WHERE action='order_adjusted' ORDER BY id DESC")
    assert audit is not None and "316400" in audit["detail"]


def test_guest_adjust_same_values_is_noop_without_audit(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(db, config, now, seeded)
    assert _guest_login(api).status_code == 200
    before = db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='order_adjusted'")
    response = api.patch(
        f"/api/guest/orders/{order['orderNo']}",
        json={"checkIn": order["checkIn"], "checkOut": order["checkOut"], "roomCount": 1},
    )
    assert response.status_code == 200
    assert response.json()["order"]["totalCents"] == order["totalCents"]
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='order_adjusted'") == before


def test_guest_adjust_capacity_exceeded(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(
        db,
        config,
        now,
        seeded,
        code="cloud_suite",
        room_count=2,
        adult_count=6,
    )
    assert _guest_login(api).status_code == 200
    response = api.patch(f"/api/guest/orders/{order['orderNo']}", json={"roomCount": 1})
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "CAPACITY_EXCEEDED"
    row = db.query_one("SELECT room_count FROM orders WHERE order_no=?", (order["orderNo"],))
    assert row["room_count"] == 2


def test_guest_adjust_sold_out_excludes_self(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    mine = _make_order(db, config, now, seeded, code="harbor_twin")
    for count in (3, 3, 1):
        _make_order(
            db,
            config,
            now,
            seeded,
            phone=PHONE_B,
            code="harbor_twin",
            room_count=count,
        )
    assert _guest_login(api).status_code == 200
    response = api.patch(f"/api/guest/orders/{mine['orderNo']}", json={"roomCount": 2})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "SOLD_OUT"
    row = db.query_one("SELECT room_count FROM orders WHERE order_no=?", (mine["orderNo"],))
    assert row["room_count"] == 1


def test_guest_adjust_date_and_state_validation(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(db, config, now, seeded)
    assert _guest_login(api).status_code == 200
    no_fields = api.patch(f"/api/guest/orders/{order['orderNo']}", json={})
    assert no_fields.status_code == 400
    bad_date = api.patch(
        f"/api/guest/orders/{order['orderNo']}", json={"checkIn": "2026/12/20"}
    )
    assert bad_date.status_code == 400
    long_stay = api.patch(
        f"/api/guest/orders/{order['orderNo']}",
        json={"checkIn": "2026-12-20", "checkOut": "2027-01-20"},
    )
    assert long_stay.status_code == 400
    db.execute(
        "UPDATE orders SET check_in='2026-12-14', check_out='2026-12-16' WHERE order_no=?",
        (order["orderNo"],),
    )
    passed = api.patch(f"/api/guest/orders/{order['orderNo']}", json={"roomCount": 2})
    assert passed.status_code == 409
    assert passed.json()["error"]["code"] == "INVALID_STATE"


def test_guest_cancel_rules_and_ownership(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    mine = _make_order(db, config, now, seeded)
    other = _make_order(db, config, now, seeded, phone=PHONE_B)
    assert _guest_login(api).status_code == 200
    foreign = api.post(f"/api/guest/orders/{other['orderNo']}/cancel", json={})
    assert foreign.status_code == 404
    cancelled = api.post(
        f"/api/guest/orders/{mine['orderNo']}/cancel", json={"reason": "行程变更"}
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["order"]["status"] == "cancelled"
    assert cancelled.json()["order"]["cancelReason"] == "行程变更"
    repeated = api.post(f"/api/guest/orders/{mine['orderNo']}/cancel", json={})
    assert repeated.status_code == 409
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='order_cancelled'") == 1


def test_guest_endpoints_require_session(api: TestClient) -> None:
    assert api.get("/api/guest/orders").status_code == 401
    assert api.get("/api/guest/orders/YJ20261214000001").status_code == 401
    assert api.patch("/api/guest/orders/YJ20261214000001", json={}).status_code == 401
    assert api.post("/api/guest/orders/YJ20261214000001/cancel", json={}).status_code == 401


def test_guest_adjust_checked_in_order_rejected(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(db, config, now, seeded)
    db.execute("UPDATE orders SET status='checked_in' WHERE order_no=?", (order["orderNo"],))
    assert _guest_login(api).status_code == 200
    response = api.patch(f"/api/guest/orders/{order['orderNo']}", json={"roomCount": 2})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE"


def test_guest_cancel_on_check_in_day_rejected(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    order = _make_order(
        db, config, now, seeded, check_in="2026-12-14", check_out="2026-12-15"
    )
    assert _guest_login(api).status_code == 200
    response = api.post(f"/api/guest/orders/{order['orderNo']}/cancel", json={})
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE"


def test_guest_login_invalid_phone_and_expired_code(
    api: TestClient, now: datetime
) -> None:
    invalid = api.post(
        "/api/auth/guest/login",
        json={"phone": "12800138000", "verificationCode": "123456"},
    )
    assert invalid.status_code == 400
    code = _guest_code(api)
    api.app.state.clock = lambda: now + timedelta(seconds=301)
    expired = api.post(
        "/api/auth/guest/login",
        json={"phone": PHONE_A, "verificationCode": code},
    )
    assert expired.status_code == 400
    assert expired.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_guest_adjust_self_exclusion_allows_reducing_rooms(
    api: TestClient, db: Database, config: Config, now: datetime, seeded: dict[str, Any]
) -> None:
    mine = _make_order(db, config, now, seeded, code="harbor_twin", room_count=3)
    _make_order(
        db, config, now, seeded, phone=PHONE_B, code="harbor_twin", room_count=3
    )
    _make_order(
        db, config, now, seeded, phone=PHONE_B, code="harbor_twin", room_count=2
    )
    assert _guest_login(api).status_code == 200
    response = api.patch(f"/api/guest/orders/{mine['orderNo']}", json={"roomCount": 2})
    assert response.status_code == 200, response.text
    assert response.json()["order"]["roomCount"] == 2
