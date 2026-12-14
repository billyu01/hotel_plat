"""测试数据构造工具（不参与生产代码）。"""

from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any

from app.config import Config
from app.db import Database
from app.security import hash_password
from app.services.guest_verification import issue_guest_code
from app.services.orders import create_order as create_order_service
from app.sms import build_sms_sender

FRONT_DESK_PASSWORD = "Frontdesk@2026"
MANAGER_PASSWORD = "Manager@2026"
TEST_SECRET = "s" * 64
TEST_METRICS_TOKEN = "metrics-token-for-tests-0001"
TEST_PII_KEY = "p" * 64

ROOM_TYPE_DEFS = [
    {
        "code": "woodland_king",
        "name": "栖木大床房",
        "english_name": "Woodland King",
        "capacity_adults": 2,
        "capacity_children": 1,
        "base_price_cents": 68800,
        "room_nos": [f"3{index:02d}" for index in range(1, 11)],
        "floor": 3,
    },
    {
        "code": "harbor_twin",
        "name": "听涛双床房",
        "english_name": "Harbor Twin",
        "capacity_adults": 2,
        "capacity_children": 1,
        "base_price_cents": 78800,
        "room_nos": [f"2{index:02d}" for index in range(1, 9)],
        "floor": 2,
    },
    {
        "code": "cloud_suite",
        "name": "云屿套房",
        "english_name": "Cloud Suite",
        "capacity_adults": 3,
        "capacity_children": 1,
        "base_price_cents": 128800,
        "room_nos": [f"5{index:02d}" for index in range(1, 7)],
        "floor": 5,
    },
    {
        "code": "courtyard_family",
        "name": "庭院家庭房",
        "english_name": "Courtyard Family",
        "capacity_adults": 2,
        "capacity_children": 2,
        "base_price_cents": 108800,
        "room_nos": [f"1{index:02d}" for index in range(1, 7)],
        "floor": 1,
    },
]


def seed_staff(db: Database) -> dict[str, int]:
    front_desk = db.execute(
        "INSERT INTO staff_users(username, password_hash, display_name, role) VALUES(?,?,?,?)",
        ("frontdesk", hash_password(FRONT_DESK_PASSWORD), "沈知夏", "front_desk"),
    )
    manager = db.execute(
        "INSERT INTO staff_users(username, password_hash, display_name, role) VALUES(?,?,?,?)",
        ("manager", hash_password(MANAGER_PASSWORD), "周屿", "manager"),
    )
    return {
        "front_desk": int(front_desk.lastrowid or 0),
        "manager": int(manager.lastrowid or 0),
    }


def seed_catalog(db: Database, room_counts: dict[str, int] | None = None) -> dict[str, dict[str, Any]]:
    catalog: dict[str, dict[str, Any]] = {}
    for index, item in enumerate(ROOM_TYPE_DEFS):
        cursor = db.execute(
            """
            INSERT INTO room_types(
                code, name, english_name, tagline, description, capacity_adults,
                capacity_children, bed_type, size_sqm, base_price_cents, amenities,
                images, sort_order, active
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)
            """,
            (
                item["code"],
                item["name"],
                item["english_name"],
                f"{item['name']}的主张",
                f"{item['name']}的详细描述",
                item["capacity_adults"],
                item["capacity_children"],
                "1.8m 大床",
                32 + index,
                item["base_price_cents"],
                json.dumps(["独立浴缸", "落地窗"], ensure_ascii=False),
                json.dumps([{"src": f"/images/{item['code']}.jpg", "alt": item["name"]}], ensure_ascii=False),
                index,
            ),
        )
        type_id = int(cursor.lastrowid or 0)
        room_nos = item["room_nos"]
        if room_counts and item["code"] in room_counts:
            room_nos = room_nos[: room_counts[item["code"]]]
        room_ids: list[int] = []
        for room_no in room_nos:
            room = db.execute(
                "INSERT INTO rooms(room_no, room_type_id, floor, status) VALUES(?,?,?, 'available')",
                (room_no, type_id, item["floor"]),
            )
            room_ids.append(int(room.lastrowid or 0))
        catalog[item["code"]] = {
            "id": type_id,
            "room_ids": room_ids,
            "base": item["base_price_cents"],
            "name": item["name"],
            "englishName": item["english_name"],
            "capacityAdults": item["capacity_adults"],
            "capacityChildren": item["capacity_children"],
        }
    return catalog


def set_rate(db: Database, room_type_id: int, day: date, price: int, stop_sell: int = 0) -> None:
    db.execute(
        """
        INSERT INTO room_rates(room_type_id, stay_date, price_cents, stop_sell, updated_at)
        VALUES(?,?,?,?,?)
        ON CONFLICT(room_type_id, stay_date) DO UPDATE SET
            price_cents=excluded.price_cents, stop_sell=excluded.stop_sell
        """,
        (room_type_id, day.isoformat(), price, stop_sell, "2026-12-14T02:00:00.000Z"),
    )


def order_verification_code(api: Any, phone: str) -> str:
    """通过真实接口获取演示验证码，供下单测试复用。"""
    response = api.post("/api/auth/guest/code", json={"phone": phone})
    assert response.status_code == 200, response.text
    demo_code = response.json().get("demoCode")
    assert isinstance(demo_code, str) and len(demo_code) == 6, response.text
    return demo_code


def create_order(
    api: Any,
    payload: dict[str, Any],
    *,
    headers: dict[str, str] | None = None,
    verification_code: str | None = None,
) -> Any:
    """带验证码的下单封装；payload 已带码时直接使用（便于幂等重放测试）。"""
    body = dict(payload)
    if not body.get("verificationCode"):
        body["verificationCode"] = verification_code or order_verification_code(
            api, str(body["phone"])
        )
    return api.post("/api/orders", json=body, headers=headers or {})


def issue_verification_code(
    db: Database, config: Config, now: datetime, phone: str = "13800138000"
) -> str:
    """绕过 HTTP 直接签发验证码，用于验证服务层或限流测试。"""
    result = issue_guest_code(db, config, now, build_sms_sender(config), phone)
    demo_code = result.get("demoCode")
    assert isinstance(demo_code, str)
    return demo_code


def create_web_order(
    db: Database,
    config: Config,
    now: datetime,
    catalog: dict[str, dict[str, Any]],
    code: str = "woodland_king",
    *,
    check_in: str = "2026-12-20",
    check_out: str = "2026-12-22",
    room_count: int = 1,
    adult_count: int = 2,
    child_count: int = 0,
    guest_name: str = "林晚",
    phone: str = "13800138000",
    idempotency_key: str | None = None,
) -> dict[str, Any]:
    return create_order_service(
        db,
        config,
        now,
        room_type_id=catalog[code]["id"],
        check_in=check_in,
        check_out=check_out,
        room_count=room_count,
        adult_count=adult_count,
        child_count=child_count,
        guest_name=guest_name,
        phone=phone,
        verification_code=issue_verification_code(db, config, now, phone),
        idempotency_key=idempotency_key,
    )


def make_room_available(db: Database, room_id: int) -> None:
    db.execute("UPDATE rooms SET status='available' WHERE id=?", (room_id,))


def login(
    client: Any, username: str = "frontdesk", password: str = FRONT_DESK_PASSWORD
) -> Any:
    return client.post("/api/auth/login", json={"username": username, "password": password})


def seed_inactive_user(db: Database, username: str = "retired") -> None:
    db.execute(
        "INSERT INTO staff_users(username, password_hash, display_name, role, active) VALUES(?,?,?,?,0)",
        (username, hash_password(FRONT_DESK_PASSWORD), "离职员工", "front_desk"),
    )
