"""员工接口集成测试：看板、订单、入住退房、房态、价格、日报。"""

from __future__ import annotations

import json
from datetime import date
from typing import Any

from fastapi.testclient import TestClient

from app.db import Database

from .helpers import create_order, login

ID_NO = "110101199001011234"
MASKED_ID = "1101**********1234"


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
    response = create_order(api, _order_payload(catalog, code, **overrides))
    assert response.status_code == 201, response.text
    return response.json()["order"]


def _check_in(
    api: TestClient,
    order_no: str,
    room_ids: list[int],
    *,
    id_type: str = "id_card",
    id_no: str = ID_NO,
    deposit: int = 20000,
    method: str = "wechat",
    note: str | None = "客人要求加床",
) -> Any:
    return api.post(
        f"/api/staff/orders/{order_no}/check-in",
        json={
            "roomIds": room_ids,
            "idType": id_type,
            "idNo": id_no,
            "depositAmountCents": deposit,
            "depositMethod": method,
            "note": note,
        },
    )


def test_staff_endpoints_require_login(api: TestClient) -> None:
    assert api.get("/api/staff/dashboard").status_code == 401
    assert api.get("/api/staff/orders").status_code == 401
    assert api.get("/api/staff/rooms").status_code == 401
    assert api.post("/api/staff/walk-in", json={}).status_code == 401


def test_check_in_success_with_pii_protection(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=2)
    rooms = seeded["catalog"]["woodland_king"]["room_ids"][:2]
    response = _check_in(api, order["orderNo"], rooms)
    assert response.status_code == 200, response.text
    checked = response.json()["order"]
    assert checked["status"] == "checked_in"
    assert checked["phone"] == "13800138000"
    assert checked["idType"] == "id_card"
    assert checked["idNoMasked"] == MASKED_ID
    assert checked["checkedInAt"]
    assert {room["roomNo"] for room in checked["assignedRooms"]} == {"301", "302"}
    assert checked["payments"][0]["kind"] == "deposit"
    assert checked["payments"][0]["amountCents"] == 20000
    event_types = {event["type"] for event in checked["timeline"]}
    assert {"checked_in", "room_assigned", "payment_recorded"} <= event_types

    row = db.query_one("SELECT * FROM orders WHERE order_no=?", (order["orderNo"],))
    assert row is not None
    assert row["guest_id_no_enc"].startswith("v1.")
    assert ID_NO not in row["guest_id_no_enc"]
    rooms_in_db = db.query_all(
        "SELECT status FROM rooms WHERE id IN (?,?)", (rooms[0], rooms[1])
    )
    assert all(item["status"] == "occupied" for item in rooms_in_db)
    audits = db.query_all("SELECT detail FROM audit_logs WHERE action='order_checked_in'")
    assert audits
    for audit in audits:
        assert "13800138000" not in (audit["detail"] or "")
        assert ID_NO not in (audit["detail"] or "")


def test_check_in_rejects_second_attempt(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    rooms = seeded["catalog"]["woodland_king"]["room_ids"][:1]
    assert _check_in(api, order["orderNo"], rooms).status_code == 200
    repeated = _check_in(api, order["orderNo"], rooms)
    assert repeated.status_code == 409
    assert repeated.json()["error"]["code"] == "INVALID_STATE"


def test_check_in_before_check_in_day_rejected(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(
        api, seeded["catalog"], checkIn="2026-12-18", checkOut="2026-12-20", roomCount=1
    )
    rooms = seeded["catalog"]["woodland_king"]["room_ids"][:1]
    response = _check_in(api, order["orderNo"], rooms)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE"


def test_check_in_room_validation(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    wrong_type = _check_in(api, order["orderNo"], [seeded["catalog"]["harbor_twin"]["room_ids"][0]])
    assert wrong_type.status_code == 400
    assert wrong_type.json()["error"]["code"] == "VALIDATION_ERROR"
    too_many = _check_in(
        api, order["orderNo"], seeded["catalog"]["woodland_king"]["room_ids"][:2]
    )
    assert too_many.status_code == 400
    duplicate = _check_in(
        api, order["orderNo"], [seeded["catalog"]["woodland_king"]["room_ids"][0]] * 2
    )
    assert duplicate.status_code == 400
    bad_id = _check_in(
        api, order["orderNo"], seeded["catalog"]["woodland_king"]["room_ids"][:1], id_no="123"
    )
    assert bad_id.status_code == 400
    bad_deposit = _check_in(
        api, order["orderNo"], seeded["catalog"]["woodland_king"]["room_ids"][:1], deposit=1_000_001
    )
    assert bad_deposit.status_code == 400


def test_check_in_unavailable_room(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    db.execute("UPDATE rooms SET status='maintenance' WHERE id=?", (room_id,))
    response = _check_in(api, order["orderNo"], [room_id])
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "ROOM_UNAVAILABLE"


def test_check_out_success(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    assert _check_in(api, order["orderNo"], [room_id]).status_code == 200
    final_amount = order["totalCents"] - 20000
    response = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={"finalPaymentAmountCents": final_amount, "finalPaymentMethod": "card", "note": "押金抵扣后刷卡"},
    )
    assert response.status_code == 200, response.text
    checked_out = response.json()["order"]
    assert checked_out["status"] == "checked_out"
    assert checked_out["checkedOutAt"]
    assert [payment["kind"] for payment in checked_out["payments"]] == ["deposit", "final"]
    room = db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))
    assert room is not None and room["status"] == "cleaning"
    assigned = db.query_all("SELECT released_at FROM order_rooms WHERE room_id=?", (room_id,))
    assert assigned and assigned[0]["released_at"]
    repeated = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={"finalPaymentAmountCents": 0, "finalPaymentMethod": "cash"},
    )
    assert repeated.status_code == 409


def test_check_out_requires_checked_in(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"])
    response = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={"finalPaymentAmountCents": 0, "finalPaymentMethod": "cash"},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "INVALID_STATE"


def test_no_show_rules(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    today_order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    ok = api.post(f"/api/staff/orders/{today_order['orderNo']}/no-show", json={"note": "电话未接通"})
    assert ok.status_code == 200
    assert ok.json()["order"]["status"] == "no_show"
    repeated = api.post(f"/api/staff/orders/{today_order['orderNo']}/no-show", json={})
    assert repeated.status_code == 409
    future_order = _create(
        api, seeded["catalog"], checkIn="2026-12-18", checkOut="2026-12-19", guestName="陈屿",
        phone="13900139000",
    )
    future = api.post(f"/api/staff/orders/{future_order['orderNo']}/no-show", json={})
    assert future.status_code == 409


def test_staff_cancel_rules(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], checkIn="2026-12-20", checkOut="2026-12-22")
    response = api.post(
        f"/api/staff/orders/{order['orderNo']}/cancel", json={"reason": "客人电话取消"}
    )
    assert response.status_code == 200
    assert response.json()["order"]["status"] == "cancelled"
    assert response.json()["order"]["cancelReason"] == "客人电话取消"
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='order_cancelled'") == 1
    repeated = api.post(f"/api/staff/orders/{order['orderNo']}/cancel", json={"reason": "重复取消"})
    assert repeated.status_code == 409
    today_order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    on_arrival_day = api.post(
        f"/api/staff/orders/{today_order['orderNo']}/cancel", json={"reason": "客人电话取消"}
    )
    assert on_arrival_day.status_code == 409
    short_reason = api.post(
        f"/api/staff/orders/{_create(api, seeded['catalog'], checkIn='2026-12-18', checkOut='2026-12-19', guestName='陈屿', phone='13900139000')['orderNo']}/cancel",
        json={"reason": "短"},
    )
    assert short_reason.status_code == 400


def test_walk_in_success(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    payload = {
        "roomTypeId": seeded["catalog"]["harbor_twin"]["id"],
        "checkIn": "2026-12-14",
        "checkOut": "2026-12-15",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "唐棠",
        "phone": "13100131000",
        "idType": "passport",
        "idNo": "E12345678",
        "depositAmountCents": 20000,
        "depositMethod": "wechat",
        "specialRequests": "高楼层",
        "arrivalTime": "18:00",
    }
    response = api.post("/api/staff/walk-in", json=payload)
    assert response.status_code == 201, response.text
    order = response.json()["order"]
    assert order["status"] == "checked_in"
    assert order["source"] == "walk_in"
    assert order["idNoMasked"] == "E123*5678"
    assert len(order["assignedRooms"]) == 1
    assert order["payments"][0]["kind"] == "deposit"
    assert order["phone"] == "13100131000"
    room_id = order["assignedRooms"][0]["id"]
    assert db.query_one("SELECT status FROM rooms WHERE id=?", (room_id,))["status"] == "occupied"


def test_walk_in_requires_today(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    payload = {
        "roomTypeId": seeded["catalog"]["harbor_twin"]["id"],
        "checkIn": "2026-12-15",
        "checkOut": "2026-12-16",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "唐棠",
        "phone": "13100131000",
        "idType": "id_card",
        "idNo": ID_NO,
        "depositAmountCents": 20000,
        "depositMethod": "cash",
    }
    response = api.post("/api/staff/walk-in", json=payload)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_orders_list_filters_and_masking(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    first = _create(api, seeded["catalog"], guestName="林晚", phone="13800138000")
    second = _create(
        api, seeded["catalog"], checkIn="2026-12-18", checkOut="2026-12-19",
        guestName="陈屿", phone="13900139000",
    )
    api.post(f"/api/staff/orders/{second['orderNo']}/cancel", json={"reason": "客人电话取消"})
    response = api.get("/api/staff/orders", params={"status": "confirmed"})
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["items"][0]["orderNo"] == first["orderNo"]
    assert body["items"][0]["phoneMasked"] == "138****8000"
    assert "phone" not in body["items"][0]
    by_keyword = api.get("/api/staff/orders", params={"keyword": "陈屿"})
    assert by_keyword.json()["total"] == 1
    by_phone = api.get("/api/staff/orders", params={"keyword": "13900139000"})
    assert by_phone.json()["total"] == 1
    by_date = api.get(
        "/api/staff/orders",
        params={"checkInFrom": "2026-12-18", "checkInTo": "2026-12-18"},
    )
    assert by_date.json()["total"] == 1
    paged = api.get("/api/staff/orders", params={"page": 2, "pageSize": 1})
    assert paged.json()["page"] == 2
    assert paged.json()["pageSize"] == 1
    assert paged.json()["total"] == 2
    assert paged.json()["totalPages"] == 2
    invalid = api.get("/api/staff/orders", params={"status": "bogus"})
    assert invalid.status_code == 400
    bad_date = api.get("/api/staff/orders", params={"checkInFrom": "2026/12/18"})
    assert bad_date.status_code == 400


def test_staff_order_detail_has_plaintext_phone(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"])
    response = api.get(f"/api/staff/orders/{order['orderNo']}")
    assert response.status_code == 200
    detail = response.json()["order"]
    assert detail["phone"] == "13800138000"
    assert detail["email"] is None
    missing = api.get("/api/staff/orders/YJ20260101000001")
    assert missing.status_code == 404


def test_dashboard_shape_and_counts(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api)
    confirmed = _create(api, seeded["catalog"], roomCount=2)
    in_house = _create(
        api, seeded["catalog"], "harbor_twin", checkIn="2026-12-14", checkOut="2026-12-15",
        guestName="陈屿", phone="13900139000",
    )
    room_id = seeded["catalog"]["harbor_twin"]["room_ids"][0]
    assert _check_in(api, in_house["orderNo"], [room_id]).status_code == 200
    response = api.get("/api/staff/dashboard")
    assert response.status_code == 200
    body = response.json()
    assert body["date"] == "2026-12-14"
    assert body["arrivals"]["expected"] == 2
    assert body["arrivals"]["checkedIn"] == 1
    assert body["arrivals"]["expected"] >= body["arrivals"]["checkedIn"]
    assert body["arrivals"]["list"]
    assert body["inHouse"]["roomCount"] == 1
    assert body["inHouse"]["guestCount"] == 2
    assert body["occupancy"]["occupiedRooms"] == 1
    assert body["occupancy"]["sellableRooms"] == 30
    assert body["revenueTodayCents"] == 20000
    assert body["bookingsToday"] == 2
    assert body["roomStatus"]["occupied"] == 1
    assert len(body["trend"]) == 7
    assert body["trend"][-1]["date"] == "2026-12-14"
    assert confirmed["status"] == "confirmed"


def test_room_board_and_status_updates(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    board = api.get("/api/staff/rooms")
    assert board.status_code == 200
    body = board.json()
    assert body["summary"]["total"] == 30
    assert len(body["items"]) == 30
    order = _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-15")
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    assert _check_in(api, order["orderNo"], [room_id]).status_code == 200
    board = api.get("/api/staff/rooms").json()
    occupied = next(item for item in board["items"] if item["id"] == room_id)
    assert occupied["status"] == "occupied"
    assert occupied["currentOrder"]["orderNo"] == order["orderNo"]
    manual = api.patch(f"/api/staff/rooms/{room_id}/status", json={"status": "available"})
    assert manual.status_code == 409
    manual_occupied = api.patch(
        f"/api/staff/rooms/{seeded['catalog']['woodland_king']['room_ids'][1]}/status",
        json={"status": "occupied"},
    )
    assert manual_occupied.status_code == 409
    free_room = seeded["catalog"]["woodland_king"]["room_ids"][1]
    maintenance = api.patch(
        f"/api/staff/rooms/{free_room}/status", json={"status": "maintenance", "note": "空调检修"}
    )
    assert maintenance.status_code == 200
    assert maintenance.json()["status"] == "maintenance"
    cleaned = api.patch(f"/api/staff/rooms/{free_room}/status", json={"status": "available"})
    assert cleaned.status_code == 200
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='room_status_changed'") == 2
    missing = api.patch("/api/staff/rooms/99999/status", json={"status": "available"})
    assert missing.status_code == 404


def test_rate_calendar_and_update(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api, "manager", "Manager@2026")
    woodland = seeded["catalog"]["woodland_king"]
    response = api.get(
        "/api/staff/rates",
        params={"from": "2026-12-14", "to": "2026-12-20", "roomTypeId": woodland["id"]},
    )
    assert response.status_code == 200
    body = response.json()
    cells = body["items"]
    assert len(cells) == 7
    friday = next(cell for cell in cells if cell["date"] == "2026-12-18")
    assert friday["isWeekend"] is True
    assert friday["priceCents"] == 79100
    assert friday["isCustomized"] is False
    update = api.put(
        "/api/staff/rates",
        json={
            "roomTypeId": woodland["id"],
            "from": "2026-12-18",
            "to": "2026-12-19",
            "priceCents": 72800,
        },
    )
    assert update.status_code == 200
    assert update.json()["updated"] == 2
    after = api.get(
        "/api/staff/rates",
        params={"from": "2026-12-18", "to": "2026-12-19", "roomTypeId": woodland["id"]},
    ).json()["items"]
    assert all(cell["priceCents"] == 72800 and cell["isCustomized"] for cell in after)
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='rates_updated'") == 1


def test_rate_stop_sell_affects_availability(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api, "manager", "Manager@2026")
    woodland = seeded["catalog"]["woodland_king"]
    response = api.put(
        "/api/staff/rates",
        json={
            "roomTypeId": woodland["id"],
            "from": "2026-12-20",
            "to": "2026-12-20",
            "stopSell": True,
        },
    )
    assert response.status_code == 200
    availability = api.get(
        "/api/availability", params={"checkIn": "2026-12-20", "checkOut": "2026-12-21"}
    ).json()
    item = next(item for item in availability["items"] if item["roomType"]["code"] == "woodland_king")
    assert item["reason"] == "STOP_SELL"


def test_rate_validation(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api, "manager", "Manager@2026")
    woodland = seeded["catalog"]["woodland_king"]
    far_to = (date(2026, 12, 14) + date.resolution * 93).isoformat()
    cases = [
        {"roomTypeId": woodland["id"], "from": "2026-12-14", "to": far_to, "priceCents": 70000},
        {"roomTypeId": woodland["id"], "from": "2026-12-13", "to": "2026-12-20", "priceCents": 70000},
        {"roomTypeId": woodland["id"], "from": "2026-12-14", "to": "2027-03-20", "priceCents": 70000},
        {"roomTypeId": woodland["id"], "from": "2026-12-14", "to": "2026-12-15", "priceCents": 9999},
        {"roomTypeId": woodland["id"], "from": "2026-12-14", "to": "2026-12-15", "priceCents": 1000001},
        {"roomTypeId": woodland["id"], "from": "2026-12-14", "to": "2026-12-15"},
        {"roomTypeId": 99999, "from": "2026-12-14", "to": "2026-12-15", "priceCents": 70000},
    ]
    for payload in cases:
        api.app.state.rate_limiter.reset()
        response = api.put("/api/staff/rates", json=payload)
        assert response.status_code in {400, 404}, (payload, response.text)


def test_daily_report_shape_and_totals(api: TestClient, seeded: dict[str, Any]) -> None:
    login(api, "manager", "Manager@2026")
    _create(api, seeded["catalog"], checkIn="2026-12-14", checkOut="2026-12-16", roomCount=2)
    _create(
        api, seeded["catalog"], "harbor_twin", checkIn="2026-12-15", checkOut="2026-12-17",
        guestName="陈屿", phone="13900139000",
    )
    response = api.get("/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-16"})
    assert response.status_code == 200
    body = response.json()
    assert body["from"] == "2026-12-14"
    assert len(body["days"]) == 3
    assert body["totals"]["roomsSold"] == 6
    assert body["totals"]["roomRevenueCents"] > 0
    assert body["totals"]["occupancyRate"] > 0
    assert body["days"][0]["roomsSold"] == 2
    assert body["days"][1]["roomsSold"] == 3


def test_daily_report_validation_and_past(api: TestClient) -> None:
    login(api, "manager", "Manager@2026")
    past = api.get("/api/staff/reports/daily", params={"from": "2025-01-01", "to": "2025-01-02"})
    assert past.status_code == 200
    assert past.json()["totals"]["roomsSold"] == 0
    too_long = api.get("/api/staff/reports/daily", params={"from": "2026-01-01", "to": "2026-06-01"})
    assert too_long.status_code == 400
    reversed_range = api.get(
        "/api/staff/reports/daily", params={"from": "2026-12-20", "to": "2026-12-14"}
    )
    assert reversed_range.status_code == 400


def test_audit_does_not_contain_pii(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1, phone="13800138000")
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    assert _check_in(api, order["orderNo"], [room_id]).status_code == 200
    for row in db.query_all("SELECT detail, actor_name FROM audit_logs"):
        text = json.dumps(dict(row), ensure_ascii=False)
        assert "13800138000" not in text
        assert ID_NO not in text


def test_body_limit_rejected(api: TestClient) -> None:
    response = api.post(
        "/api/staff/orders/X/cancel",
        content="x" * (300 * 1024),
        headers={"Content-Type": "application/json"},
    )
    assert response.status_code == 413


def test_check_out_allows_negative_final_payment_refund(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    login(api)
    order = _create(api, seeded["catalog"], roomCount=1)
    room_id = seeded["catalog"]["woodland_king"]["room_ids"][0]
    assert _check_in(api, order["orderNo"], [room_id], deposit=200000).status_code == 200
    response = api.post(
        f"/api/staff/orders/{order['orderNo']}/check-out",
        json={
            "finalPaymentAmountCents": -41800,
            "finalPaymentMethod": "cash",
            "note": "退还押金差额",
        },
    )
    assert response.status_code == 200, response.text
    order_detail = response.json()["order"]
    assert order_detail["status"] == "checked_out"
    final = [payment for payment in order_detail["payments"] if payment["kind"] == "final"]
    assert final and final[0]["amountCents"] == -41800
    assert final[0]["note"] == "退还押金差额"


def test_public_lookup_hides_staff_notes_and_payment_metadata(
    api: TestClient, seeded: dict[str, Any]
) -> None:
    login(api, "frontdesk", "Frontdesk@2026")
    order = _create(api, seeded["catalog"])
    rooms = api.get("/api/staff/rooms").json()["items"]
    room = next(
        item
        for item in rooms
        if item["roomTypeId"] == seeded["catalog"]["woodland_king"]["id"]
        and item["status"] == "available"
    )
    response = _check_in(
        api,
        order["orderNo"],
        [room["id"]],
        note="客人手机号 13800138000，请勿外传",
    )
    assert response.status_code == 200, response.text

    public = api.post(
        "/api/orders/lookup",
        json={"orderNo": order["orderNo"], "phone": "13800138000"},
    )
    assert public.status_code == 200
    body = public.json()["order"]
    assert all(item["note"] is None and item["actorName"] is None for item in body["timeline"])
    assert all(
        item["note"] is None and item["createdByName"] is None for item in body["payments"]
    )

    login(api, "frontdesk", "Frontdesk@2026")
    staff = api.get(f"/api/staff/orders/{order['orderNo']}")
    assert staff.status_code == 200
    assert any(
        item["note"] and "13800138000" in item["note"] for item in staff.json()["order"]["timeline"]
    )
