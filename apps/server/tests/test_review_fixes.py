"""评审修正回归：会话撤销、维修守卫、日期规则、UTC 边界、权限与种子语义。"""

from __future__ import annotations

import json
import sqlite3
import stat
from datetime import UTC, date, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Config
from app.db import Database
from app.main import create_app
from app.security import create_session_token, derive_pii_key
from app.seed import seed_if_empty
from app.services import staff_orders
from app.services.audit import ORDER_EVENT_TYPES, Actor, record_order_event
from app.services.catalog import sellable_rooms
from app.services.orders import create_order

from .helpers import create_order as create_order_api
from .helpers import issue_verification_code, login, order_verification_code

ID_NO = "110101199001011234"


def _order_payload(catalog: dict[str, Any], code: str = "woodland_king", **overrides: Any) -> dict[str, Any]:
    payload = {
        "roomTypeId": catalog[code]["id"],
        "checkIn": "2026-12-14",
        "checkOut": "2026-12-16",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "林晚",
        "phone": "13800138000",
    }
    payload.update(overrides)
    return payload


def _create(api: TestClient, catalog: dict[str, Any], code: str = "woodland_king", **overrides: Any) -> dict[str, Any]:
    response = create_order_api(api, _order_payload(catalog, code, **overrides))
    assert response.status_code == 201, response.text
    return response.json()["order"]


def _new_client(config: Config, db: Database, clock: Any) -> TestClient:
    return TestClient(create_app(config, db, clock))


# ---------- P0-1 会话可撤销 ----------


def test_logout_revokes_old_cookie(api: TestClient, db: Database) -> None:
    login(api)
    old_token = api.cookies.get("yuju_session")
    assert old_token
    assert db.scalar("SELECT COUNT(*) FROM staff_sessions WHERE revoked_at IS NULL") == 1
    assert api.post("/api/auth/logout").status_code == 204
    revoked = api.get("/api/auth/me", headers={"Cookie": f"yuju_session={old_token}"})
    assert revoked.status_code == 401
    row = db.query_one("SELECT revoked_at FROM staff_sessions")
    assert row is not None and row["revoked_at"]


def test_token_without_session_row_rejected(api: TestClient, config: Config, now: Any) -> None:
    token = create_session_token(
        1, "front_desk", "沈知夏", config.session_secret, 12, now, jti="unknown-jti"
    )
    response = api.get("/api/auth/me", headers={"Cookie": f"yuju_session={token}"})
    assert response.status_code == 401


def test_role_change_takes_effect_immediately(api: TestClient, db: Database) -> None:
    login(api)
    assert api.get("/api/staff/rates", params={"from": "2026-12-14", "to": "2026-12-15"}).status_code == 403
    db.execute("UPDATE staff_users SET role='manager' WHERE username='frontdesk'")
    assert api.get("/api/staff/rates", params={"from": "2026-12-14", "to": "2026-12-15"}).status_code == 200


def test_disabled_staff_session_rejected(api: TestClient, db: Database) -> None:
    login(api)
    db.execute("UPDATE staff_users SET active=0 WHERE username='frontdesk'")
    assert api.get("/api/auth/me").status_code == 401
    assert api.get("/api/staff/dashboard").status_code == 401


# ---------- P0-2 维修房库存守卫 ----------


def _fill_harbor(api: TestClient, catalog: dict[str, Any]) -> None:
    for count, guest, phone in ((3, "甲乙", "13800000001"), (3, "丙丁", "13800000002"), (2, "戊己", "13800000003")):
        _create(
            api,
            catalog,
            "harbor_twin",
            checkIn="2026-12-20",
            checkOut="2026-12-22",
            roomCount=count,
            guestName=guest,
            phone=phone,
        )


def test_maintenance_guard_rejects_when_future_sold_out(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    _fill_harbor(api, seeded["catalog"])
    room_id = seeded["catalog"]["harbor_twin"]["room_ids"][0]
    response = api.patch(
        f"/api/staff/rooms/{room_id}/status", json={"status": "maintenance", "note": "空调检修"}
    )
    assert response.status_code == 409
    body = response.json()
    assert body["error"]["code"] == "INVALID_STATE"
    detail = body["error"]["details"][0]
    assert detail["date"] == "2026-12-20"
    assert detail["sold"] == 8
    assert detail["sellableAfter"] == 7
    room = db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))
    assert room is not None and room["status"] == "available"


def test_cleaning_to_maintenance_also_guarded(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    _fill_harbor(api, seeded["catalog"])
    room_id = seeded["catalog"]["harbor_twin"]["room_ids"][0]
    cleaned = api.patch(f"/api/staff/rooms/{room_id}/status", json={"status": "cleaning"})
    assert cleaned.status_code == 200
    blocked = api.patch(f"/api/staff/rooms/{room_id}/status", json={"status": "maintenance"})
    assert blocked.status_code == 409
    room = db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))
    assert room is not None and room["status"] == "cleaning"


def test_maintenance_allowed_when_inventory_sufficient(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    response = api.patch(
        f"/api/staff/rooms/{room_id}/status", json={"status": "maintenance", "note": "检修"}
    )
    assert response.status_code == 200
    assert db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))["status"] == "maintenance"
    assert sellable_rooms(db, seeded["catalog"]["woodland_king"]["id"]) == 9


# ---------- P0-3 日期规则与逾期占用 ----------


def test_overdue_check_in_occupies_today_and_checkout_releases(
    api: TestClient, db: Database, config: Config, seeded: dict[str, Any]
) -> None:
    previous = datetime(2026, 12, 11, 3, 20, tzinfo=UTC)
    order = create_order(
        db,
        config,
        previous,
        room_type_id=seeded["catalog"]["woodland_king"]["id"],
        check_in="2026-12-11",
        check_out="2026-12-13",
        room_count=1,
        adult_count=2,
        child_count=0,
        guest_name="逾期客人",
        phone="13800138000",
        verification_code=issue_verification_code(db, config, previous, "13800138000"),
    )
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    actor = Actor.staff(int(seeded["staff"]["front_desk"]), "沈知夏")
    staff_orders.check_in(
        db,
        previous,
        order_no=order["orderNo"],
        room_ids=[room_id],
        id_type="id_card",
        id_no=ID_NO,
        deposit_amount_cents=20000,
        deposit_method="cash",
        note=None,
        actor=actor,
        pii_key=derive_pii_key(config.pii_key, config.session_secret),
    )
    before = api.get("/api/availability", params={"checkIn": "2026-12-14", "checkOut": "2026-12-15"}).json()
    woodland = next(item for item in before["items"] if item["roomType"]["code"] == "woodland_king")
    assert woodland["availableRooms"] == 9
    login(api)
    checked_out = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={"finalPaymentAmountCents": 0, "finalPaymentMethod": "cash"},
    )
    assert checked_out.status_code == 200
    assert checked_out.json()["order"]["status"] == "checked_out"
    after = api.get("/api/availability", params={"checkIn": "2026-12-14", "checkOut": "2026-12-15"}).json()
    woodland_after = next(item for item in after["items"] if item["roomType"]["code"] == "woodland_king")
    # 退房后房间变 cleaning，当天仍不可分配；未来可售恢复
    assert woodland_after["availableRooms"] == 9
    room = db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))
    assert room is not None and room["status"] == "cleaning"
    db.execute("UPDATE rooms SET status='available' WHERE id=?", (room_id,))
    cleaned = api.get("/api/availability", params={"checkIn": "2026-12-14", "checkOut": "2026-12-15"}).json()
    woodland_cleaned = next(item for item in cleaned["items"] if item["roomType"]["code"] == "woodland_king")
    assert woodland_cleaned["availableRooms"] == 10


def test_no_show_only_on_check_in_day(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    today_order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    future_order = _create(
        api, seeded["catalog"], checkIn="2026-12-18", checkOut="2026-12-19",
        guestName="陈屿", phone="13900139000",
    )
    assert api.post(f"/api/staff/orders/{today_order['orderNo']}/no-show", json={}).status_code == 200
    future = api.post(f"/api/staff/orders/{future_order['orderNo']}/no-show", json={})
    assert future.status_code == 409


def test_staff_cancel_on_arrival_day_rejected(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    response = api.post(
        f"/api/staff/orders/{order['orderNo']}/cancel", json={"reason": "客人电话取消"}
    )
    assert response.status_code == 409


# ---------- P0-4 入住率分母与日报 ----------


def test_dashboard_and_report_denominator_excludes_maintenance(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    db.execute("UPDATE rooms SET status='maintenance' WHERE id=?", (seeded["catalog"]["cloud_suite"]["room_ids"][0],))
    dashboard = api.get("/api/staff/dashboard").json()
    assert dashboard["occupancy"]["sellableRooms"] == 29
    login(api, "manager", "Manager@2026")
    api.app.state.rate_limiter.reset()
    report = api.get(
        "/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-15"}
    ).json()
    assert report["totals"]["sellableRooms"] == 29
    assert all(day["sellableRooms"] == 29 for day in report["days"])


# ---------- P1 数据与语义 ----------


def test_active_order_room_unique_index(db: Database, config: Config, seeded: dict[str, Any], now: Any) -> None:
    first = create_order(
        db,
        config,
        now,
        room_type_id=seeded["catalog"]["woodland_king"]["id"],
        check_in="2026-12-20",
        check_out="2026-12-21",
        room_count=1,
        adult_count=2,
        child_count=0,
        guest_name="林晚",
        phone="13800138000",
        verification_code=issue_verification_code(db, config, now, "13800138000"),
    )
    second = create_order(
        db,
        config,
        now,
        room_type_id=seeded["catalog"]["woodland_king"]["id"],
        check_in="2026-12-20",
        check_out="2026-12-21",
        room_count=1,
        adult_count=2,
        child_count=0,
        guest_name="陈屿",
        phone="13900139000",
        verification_code=issue_verification_code(db, config, now, "13900139000"),
    )
    first_id = int(db.scalar("SELECT id FROM orders WHERE order_no=?", (first["orderNo"],)))
    second_id = int(db.scalar("SELECT id FROM orders WHERE order_no=?", (second["orderNo"],)))
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    db.execute("INSERT INTO order_rooms(order_id, room_id) VALUES(?,?)", (first_id, room_id))
    with pytest.raises(sqlite3.IntegrityError):
        db.execute("INSERT INTO order_rooms(order_id, room_id) VALUES(?,?)", (second_id, room_id))


def test_seed_event_types_are_exhaustive(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    types = {row["type"] for row in db.query_all("SELECT type FROM order_events")}
    assert types
    assert types <= ORDER_EVENT_TYPES


def test_seed_rate_rows_are_not_customized(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    client = _new_client(config, db, lambda: datetime(2026, 12, 14, 3, 20, tzinfo=UTC))
    with client:
        assert login(client, "manager", "Manager@2026").status_code == 200
        before = client.get(
            "/api/staff/rates", params={"from": "2026-12-18", "to": "2026-12-18"}
        ).json()["items"]
        woodland = next(cell for cell in before if cell["roomTypeId"] == 1)
        assert woodland["priceCents"] == 79100
        assert woodland["isCustomized"] is False
        client.put(
            "/api/staff/rates",
            json={"roomTypeId": 1, "from": "2026-12-18", "to": "2026-12-18", "priceCents": 72800},
        )
        after = client.get(
            "/api/staff/rates", params={"from": "2026-12-18", "to": "2026-12-18"}
        ).json()["items"]
        assert after[0]["priceCents"] == 72800
        assert after[0]["isCustomized"] is True


def test_database_file_and_directory_permissions(tmp_path: Any) -> None:
    path = tmp_path / "private" / "hotel.db"
    database = Database(path)
    try:
        database.migrate()
        assert stat.S_IMODE(path.parent.stat().st_mode) == 0o700
        assert stat.S_IMODE(path.stat().st_mode) == 0o600
    finally:
        database.close()


def test_health_live_and_ready(api: TestClient) -> None:
    live = api.get("/api/health/live")
    assert live.status_code == 200
    assert live.json()["status"] == "ok"
    assert live.json()["db"] == "ok"
    ready = api.get("/api/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ok"


def test_login_input_length_limits(api: TestClient) -> None:
    too_long_user = api.post(
        "/api/auth/login", json={"username": "u" * 65, "password": "x"}
    )
    assert too_long_user.status_code == 400
    assert too_long_user.json()["error"]["code"] == "VALIDATION_ERROR"
    too_long_password = api.post(
        "/api/auth/login", json={"username": "frontdesk", "password": "x" * 129}
    )
    assert too_long_password.status_code == 400


def test_utc_boundary_counts_next_local_day(
    api: TestClient, db: Database, config: Config, seeded: dict[str, Any]
) -> None:
    login(api)
    order = _create(api, seeded["catalog"])
    order_id = int(db.scalar("SELECT id FROM orders WHERE order_no=?", (order["orderNo"],)))
    boundary = "2026-12-14T16:30:00.000Z"  # 上海 2026-12-15 00:30
    record_order_event(db, order_id, "order_cancelled", Actor.guest(), None, created_at=boundary)
    db.execute(
        """
        INSERT INTO payments(order_id, kind, amount_cents, method, created_at)
        VALUES(?, 'deposit', 12345, 'cash', ?)
        """,
        (order_id, boundary),
    )
    boundary_clock = lambda: datetime(2026, 12, 14, 16, 30, tzinfo=UTC)  # noqa: E731
    client = _new_client(config, db, boundary_clock)
    with client:
        assert login(client, "manager", "Manager@2026").status_code == 200
        dashboard = client.get("/api/staff/dashboard").json()
        assert dashboard["date"] == "2026-12-15"
        assert dashboard["cancellationsToday"] == 1
        assert dashboard["revenueTodayCents"] == 12345
        report_15 = client.get(
            "/api/staff/reports/daily", params={"from": "2026-12-15", "to": "2026-12-15"}
        ).json()
        assert report_15["totals"]["cancellations"] == 1
        report_14 = client.get(
            "/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-14"}
        ).json()
        assert report_14["totals"]["cancellations"] == 0


def test_timestamps_are_iso_utc_with_z(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    assert order["createdAt"].endswith("Z")
    assert "T" in order["createdAt"]
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    checked = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-in",
        json={
            "roomIds": [room_id],
            "idType": "id_card",
            "idNo": ID_NO,
            "depositAmountCents": 20000,
            "depositMethod": "cash",
        },
    ).json()["order"]
    assert checked["checkedInAt"].endswith("Z")
    assert checked["payments"][0]["createdAt"].endswith("Z")
    assert all(event["at"].endswith("Z") for event in checked["timeline"])


def test_report_arrivals_follow_check_in_date(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api, "manager", "Manager@2026")
    _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-16")
    report = api.get(
        "/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-14"}
    ).json()
    assert report["days"][0]["arrivals"] == 1
    assert report["days"][0]["departures"] == 0


def test_missing_rate_falls_back_without_error(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    woodland = seeded["catalog"]["woodland_king"]
    db.execute(
        "DELETE FROM room_rates WHERE room_type_id=? AND stay_date=?",
        (woodland["id"], "2026-12-18"),
    )
    response = api.get(
        "/api/availability", params={"checkIn": "2026-12-18", "checkOut": "2026-12-19"}
    )
    assert response.status_code == 200
    item = next(item for item in response.json()["items"] if item["roomType"]["code"] == "woodland_king")
    assert item["nightlyRates"][0]["priceCents"] == 79100


def test_names_are_not_masked(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], guestName="欧阳娜娜")
    staff_detail = api.get(f"/api/staff/orders/{order['orderNo']}").json()["order"]
    assert staff_detail["guestName"] == "欧阳娜娜"
    lookup = api.post(
        "/api/orders/lookup", json={"orderNo": order["orderNo"], "phone": "13800138000"}
    ).json()["order"]
    assert lookup["guestName"] == "欧阳娜娜"


def test_event_payload_is_json_serializable(db: Database, config: Config, today: date) -> None:
    seed_if_empty(db, config, today)
    for row in db.query_all("SELECT detail FROM audit_logs WHERE detail IS NOT NULL"):
        assert isinstance(json.loads(row["detail"]), dict)


def test_health_degrades_when_database_closed(api: TestClient, db: Database) -> None:
    db.close()
    health = api.get("/api/health")
    assert health.status_code == 503
    assert health.json()["status"] == "degraded"
    assert health.json()["db"] == "error"
    live = api.get("/api/health/live")
    assert live.status_code == 200
    ready = api.get("/api/health/ready")
    assert ready.status_code == 503


def test_secure_cookie_when_configured(
    db: Database, config: Config, clock: Any, seeded: dict[str, Any]
) -> None:
    import dataclasses

    del seeded
    secure_config = dataclasses.replace(config, cookie_secure=True)
    client = _new_client(secure_config, db, clock)
    with client:
        response = login(client)
        assert response.status_code == 200
        assert "Secure" in response.headers["set-cookie"]


def test_dashboard_arrivals_expected_includes_checked_in_and_same_day_checkout(
    api: TestClient, seeded: dict[str, Any]
) -> None:
    login(api)
    order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    checked_in = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-in",
        json={
            "roomIds": [room_id],
            "idType": "id_card",
            "idNo": ID_NO,
            "depositAmountCents": 0,
            "depositMethod": "cash",
        },
    )
    assert checked_in.status_code == 200
    dashboard = api.get("/api/staff/dashboard").json()
    assert dashboard["arrivals"]["expected"] >= dashboard["arrivals"]["checkedIn"] >= 1
    checked_out = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={"finalPaymentAmountCents": 0, "finalPaymentMethod": "cash"},
    )
    assert checked_out.status_code == 200
    dashboard = api.get("/api/staff/dashboard").json()
    assert dashboard["arrivals"]["expected"] == 1
    assert dashboard["arrivals"]["checkedIn"] == 1
    assert dashboard["arrivals"]["list"][0]["orderNo"] == order["orderNo"]


def test_rate_calendar_allows_past_view_with_default_price(
    api: TestClient, seeded: dict[str, Any]
) -> None:
    login(api, "manager", "Manager@2026")
    response = api.get(
        "/api/staff/rates",
        params={"from": "2026-12-01", "to": "2026-12-02", "roomTypeId": seeded["catalog"]["woodland_king"]["id"]},
    )
    assert response.status_code == 200
    cells = response.json()["items"]
    assert len(cells) == 2
    assert all(cell["isCustomized"] is False for cell in cells)
    assert cells[0]["priceCents"] == 68800


def test_rate_limit_disabled_in_development(db: Database, config: Config, clock: Any, seeded: dict[str, Any]) -> None:
    import dataclasses

    del seeded
    dev_config = dataclasses.replace(config, env="development", rate_limit_disabled=True)
    client = _new_client(dev_config, db, clock)
    with client:
        assert client.app.state.rate_limit_disabled is True
        for _ in range(7):
            assert login(client, password="wrong").status_code == 401
        for _ in range(305):
            assert client.get("/api/room-types").status_code == 200
        # 下单桶同样不受限：11 次请求不出现 429
        for _ in range(11):
            response = client.post(
                "/api/orders",
                json={
                    "roomTypeId": 1,
                    "checkIn": "2026-12-20",
                    "checkOut": "2026-12-21",
                    "roomCount": 1,
                    "adultCount": 2,
                    "childCount": 0,
                    "guestName": "林晚",
                    "phone": "13800138000",
                    "verificationCode": order_verification_code(client, "13800138000"),
                },
            )
            assert response.status_code in {201, 409, 404}, response.text


def test_rate_limit_cannot_be_disabled_in_production(
    db: Database, config: Config, clock: Any, seeded: dict[str, Any], caplog: Any
) -> None:
    import dataclasses

    del seeded
    prod_config = dataclasses.replace(config, env="production", rate_limit_disabled=True)
    client = _new_client(prod_config, db, clock)
    with client:
        assert client.app.state.rate_limit_disabled is False
        for _ in range(5):
            assert login(client, password="wrong").status_code == 401
        limited = login(client, password="Frontdesk@2026")
        assert limited.status_code == 429
    assert any("RATE_LIMIT_DISABLED" in record.message for record in caplog.records)


def test_csp_contains_required_directives(api: TestClient) -> None:
    csp = api.get("/api/health").headers["Content-Security-Policy"]
    for directive in ("font-src 'self'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"):
        assert directive in csp
