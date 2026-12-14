"""演示种子：员工、4 房型、30 房间、400 天价格、10 张覆盖全状态的订单。

仅当 staff_users 为空时执行；整个过程一个事务。
"""

from __future__ import annotations

import json
from datetime import date, datetime, time, timedelta
from typing import Any

from app.config import Config
from app.dates import SHANGHAI, add_days, each_night, iso_now
from app.db import Database
from app.errors import not_found
from app.identity import next_order_no
from app.pricing import default_price, holiday_price, weekend_price
from app.security import hash_password
from app.services.audit import Actor, record_audit, record_order_event

ROOM_TYPES: list[dict[str, Any]] = [
    {
        "code": "woodland_king",
        "name": "栖木大床房",
        "english_name": "Woodland King",
        "tagline": "把树影与晨光一起住进来",
        "description": "面向内庭的安静大床房，晨光落在原木家具上。适合独自旅行或两人短住。",
        "capacity_adults": 2,
        "capacity_children": 1,
        "bed_type": "1.8m 大床",
        "size_sqm": 32,
        "base_price_cents": 68800,
        "amenities": ["独立浴缸", "落地窗", "手冲咖啡", "蓝牙音箱"],
        "images": [{"src": "/images/rooms/woodland-1.jpg", "alt": "栖木大床房暖光下的原木床与庭院窗景"}, {"src": "/images/rooms/woodland-2.jpg", "alt": "栖木大床房落地窗边的座椅与树影"}],
        "sort_order": 1,
        "room_nos": [f"3{index:02d}" for index in range(1, 11)],
        "floor": 3,
    },
    {
        "code": "harbor_twin",
        "name": "听涛双床房",
        "english_name": "Harbor Twin",
        "tagline": "让潮声成为入睡的白噪音",
        "description": "两张独立单人床，窗外是城市水岸。适合朋友同行或亲子出行。",
        "capacity_adults": 2,
        "capacity_children": 1,
        "bed_type": "1.2m 双床",
        "size_sqm": 36,
        "base_price_cents": 78800,
        "amenities": ["双人早餐", "独立淋浴", "遮光窗帘", "行李架"],
        "images": [{"src": "/images/rooms/harbor-1.jpg", "alt": "听涛双床房明亮木色与窗外绿意"}, {"src": "/images/rooms/harbor-2.jpg", "alt": "听涛双床房双床与木地板细节"}],
        "sort_order": 2,
        "room_nos": [f"2{index:02d}" for index in range(1, 9)],
        "floor": 2,
    },
    {
        "code": "cloud_suite",
        "name": "云屿套房",
        "english_name": "Cloud Suite",
        "tagline": "在城市上空，留一片云",
        "description": "独立起居区与卧室，高楼层视野。适合长住与小型庆祝。",
        "capacity_adults": 3,
        "capacity_children": 1,
        "bed_type": "2.0m 大床 + 沙发床",
        "size_sqm": 58,
        "base_price_cents": 128800,
        "amenities": ["独立客厅", "浴缸", "迷你吧", "城市景观"],
        "images": [{"src": "/images/rooms/suite-1.jpg", "alt": "云屿套房起居区与城市景观"}, {"src": "/images/rooms/suite-2.jpg", "alt": "云屿套房卧室与阅读角"}],
        "sort_order": 3,
        "room_nos": [f"5{index:02d}" for index in range(1, 7)],
        "floor": 5,
    },
    {
        "code": "courtyard_family",
        "name": "庭院家庭房",
        "english_name": "Courtyard Family",
        "tagline": "推门是庭院，关门是家",
        "description": "一层庭院房，配双层床与独立入口。适合家庭出游与多代同行。",
        "capacity_adults": 2,
        "capacity_children": 2,
        "bed_type": "1.8m 大床 + 双层床",
        "size_sqm": 48,
        "base_price_cents": 108800,
        "amenities": ["私人庭院", "儿童用品", "洗衣机", "独立入口"],
        "images": [{"src": "/images/rooms/family-1.jpg", "alt": "庭院家庭房浅色大床与独立入口"}, {"src": "/images/rooms/family-2.jpg", "alt": "庭院家庭房卫浴与洗漱区"}],
        "sort_order": 4,
        "room_nos": [f"1{index:02d}" for index in range(1, 7)],
        "floor": 1,
    },
]

HOLIDAY_RANGES = [
    ("2026-01-01", "2026-01-03"),
    ("2026-02-16", "2026-02-22"),
    ("2026-04-04", "2026-04-06"),
    ("2026-05-01", "2026-05-05"),
    ("2026-06-19", "2026-06-21"),
    ("2026-09-25", "2026-09-27"),
    ("2026-10-01", "2026-10-07"),
    ("2027-01-01", "2027-01-03"),
    ("2027-02-05", "2027-02-11"),
    ("2027-04-03", "2027-04-05"),
    ("2027-05-01", "2027-05-05"),
    ("2027-06-09", "2027-06-11"),
    ("2027-09-15", "2027-09-17"),
    ("2027-10-01", "2027-10-07"),
    ("2028-01-01", "2028-01-03"),
]


def holiday_dates() -> set[date]:
    result: set[date] = set()
    for start_raw, end_raw in HOLIDAY_RANGES:
        start = date.fromisoformat(start_raw)
        end = date.fromisoformat(end_raw)
        current = start
        while current <= end:
            result.add(current)
            current += timedelta(days=1)
    return result


def _local_ts(day: date, hour: int = 10) -> str:
    return iso_now(datetime.combine(day, time(hour=hour), tzinfo=SHANGHAI))


def seed_if_empty(db: Database, config: Config, today: date) -> bool:
    existing = db.scalar("SELECT COUNT(*) FROM staff_users")
    if int(existing or 0) > 0:
        return False

    with db.transaction():
        front_desk_id = _insert_staff(
            db,
            "frontdesk",
            config.seed_front_desk_password,
            "沈知夏",
            "front_desk",
        )
        manager_id = _insert_staff(
            db,
            "manager",
            config.seed_manager_password,
            "周屿",
            "manager",
        )
        del front_desk_id
        type_ids = _insert_room_types(db)
        _insert_rooms(db, type_ids)
        rates = _insert_rates(db, type_ids, today)
        _insert_demo_orders(db, type_ids, rates, today, manager_id)
    return True


def _insert_staff(db: Database, username: str, password: str, display_name: str, role: str) -> int:
    password_hash = hash_password(password)
    cursor = db.execute(
        "INSERT INTO staff_users(username, password_hash, display_name, role) VALUES(?,?,?,?)",
        (username, password_hash, display_name, role),
    )
    return int(cursor.lastrowid or 0)


def _insert_room_types(db: Database) -> dict[str, int]:
    ids: dict[str, int] = {}
    for item in ROOM_TYPES:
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
                item["tagline"],
                item["description"],
                item["capacity_adults"],
                item["capacity_children"],
                item["bed_type"],
                item["size_sqm"],
                item["base_price_cents"],
                json.dumps(item["amenities"], ensure_ascii=False),
                json.dumps(item["images"], ensure_ascii=False),
                item["sort_order"],
            ),
        )
        ids[item["code"]] = int(cursor.lastrowid or 0)
    return ids


def _insert_rooms(db: Database, type_ids: dict[str, int]) -> dict[str, list[int]]:
    room_ids: dict[str, list[int]] = {code: [] for code in type_ids}
    for item in ROOM_TYPES:
        type_id = type_ids[item["code"]]
        for room_no in item["room_nos"]:
            cursor = db.execute(
                "INSERT INTO rooms(room_no, room_type_id, floor, status) VALUES(?,?,?, 'available')",
                (room_no, type_id, item["floor"]),
            )
            room_ids[item["code"]].append(int(cursor.lastrowid or 0))
    return room_ids


def _insert_rates(
    db: Database, type_ids: dict[str, int], today: date
) -> dict[tuple[str, date], int]:
    holidays = holiday_dates()
    rates: dict[tuple[str, date], int] = {}
    updated_at = _local_ts(today, 9)
    for offset in range(400):
        night = add_days(today, offset)
        for item in ROOM_TYPES:
            base = int(item["base_price_cents"])
            if night in holidays:
                price = holiday_price(base)
            elif night.weekday() in (4, 5):
                price = weekend_price(base)
            else:
                price = base
            rates[(item["code"], night)] = price
            db.execute(
                """
                INSERT INTO room_rates(room_type_id, stay_date, price_cents, stop_sell, updated_at, updated_by)
                VALUES(?,?,?,0,?,NULL)
                """,
                (type_ids[item["code"]], night.isoformat(), price, updated_at),
            )
    return rates


def _price_for(
    rates: dict[tuple[str, date], int], code: str, night: date, base_cents: int
) -> int:
    return rates.get((code, night), default_price(base_cents, night))


def _insert_demo_orders(
    db: Database,
    type_ids: dict[str, int],
    rates: dict[tuple[str, date], int],
    today: date,
    manager_id: int,
) -> None:
    staff_id = manager_id
    front_desk_id = int(db.scalar("SELECT id FROM staff_users WHERE username='frontdesk'") or manager_id)

    def price(code: str, check_in: date, check_out: date) -> tuple[str, int]:
        base = next(item["base_price_cents"] for item in ROOM_TYPES if item["code"] == code)
        nights = each_night(check_in, check_out)
        nightly: list[dict[str, Any]] = [
            {"date": night.isoformat(), "priceCents": _price_for(rates, code, night, base)}
            for night in nights
        ]
        return json.dumps(nightly, ensure_ascii=False, separators=(",", ":")), sum(
            item["priceCents"] for item in nightly
        )

    def create(
        *,
        code: str,
        status: str,
        source: str,
        guest_name: str,
        phone: str,
        check_in: date,
        check_out: date,
        room_count: int,
        adult_count: int,
        child_count: int,
        created_day: date,
        created_hour: int = 10,
        checked_in_day: date | None = None,
        checked_out_day: date | None = None,
        cancelled_day: date | None = None,
        no_show_day: date | None = None,
        cancel_reason: str | None = None,
        special_requests: str | None = None,
        arrival_time: str | None = None,
        created_by: int | None = None,
    ) -> tuple[int, str, int]:
        nightly_json, night_total = price(code, check_in, check_out)
        total = night_total * room_count
        order_no = next_order_no(db, created_day)
        created_at = _local_ts(created_day, created_hour)
        checked_in_at = _local_ts(checked_in_day, 14) if checked_in_day else None
        checked_out_at = _local_ts(checked_out_day, 12) if checked_out_day else None
        cancelled_at = _local_ts(cancelled_day, 11) if cancelled_day else None
        no_show_at = _local_ts(no_show_day, 20) if no_show_day else None
        cursor = db.execute(
            """
            INSERT INTO orders(
                order_no, status, source, guest_name, phone, email, room_type_id,
                check_in, check_out, room_count, adult_count, child_count,
                nightly_prices, total_cents, special_requests, arrival_time,
                created_at, updated_at, confirmed_at, checked_in_at, checked_out_at,
                cancelled_at, cancel_reason, no_show_at, created_by
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,
            (
                order_no,
                status,
                source,
                guest_name,
                phone,
                None,
                type_ids[code],
                check_in.isoformat(),
                check_out.isoformat(),
                room_count,
                adult_count,
                child_count,
                nightly_json,
                total,
                special_requests,
                arrival_time,
                created_at,
                created_at,
                created_at,
                checked_in_at,
                checked_out_at,
                cancelled_at,
                cancel_reason,
                no_show_at,
                created_by,
            ),
        )
        order_id = int(cursor.lastrowid or 0)
        actor = Actor.staff(staff_id, "周屿")
        record_order_event(db, order_id, "order_created", actor, None, created_at=created_at)
        record_audit(
            db,
            "order_created",
            actor,
            "order",
            order_no,
            {
                "orderNo": order_no,
                "source": source,
                "roomTypeId": type_ids[code],
                "checkIn": check_in.isoformat(),
                "checkOut": check_out.isoformat(),
                "roomCount": room_count,
                "totalCents": total,
                "seed": True,
            },
            None,
            created_at,
        )
        return order_id, order_no, total

    def assign(order_id: int, room_id: int, day: date, released: date | None = None) -> None:
        db.execute(
            "INSERT INTO order_rooms(order_id, room_id, assigned_at, released_at) VALUES(?,?,?,?)",
            (order_id, room_id, _local_ts(day, 14), _local_ts(released, 12) if released else None),
        )
        db.execute(
            "UPDATE rooms SET status='occupied', updated_at=? WHERE id=?",
            (_local_ts(day, 14), room_id),
        )
        if released is not None:
            db.execute(
                "UPDATE rooms SET status='cleaning', updated_at=? WHERE id=?",
                (_local_ts(released, 12), room_id),
            )

    def payment(order_id: int, kind: str, amount: int, method: str, day: date, actor_id: int) -> None:
        db.execute(
            """
            INSERT INTO payments(order_id, kind, amount_cents, method, note, created_at, created_by)
            VALUES(?,?,?,?,?,?,?)
            """,
            (order_id, kind, amount, method, None, _local_ts(day, 13), actor_id),
        )
        record_order_event(
            db,
            order_id,
            "payment_recorded",
            Actor.staff(actor_id, "沈知夏" if actor_id == front_desk_id else "周屿"),
            f"{kind} {amount} 分",
            created_at=_local_ts(day, 13),
        )

    # 1. 今日到店、待入住（2 间栖木）
    order1, _, _ = create(
        code="woodland_king",
        status="confirmed",
        source="web",
        guest_name="林晚",
        phone="13800138000",
        check_in=today,
        check_out=add_days(today, 2),
        room_count=2,
        adult_count=2,
        child_count=1,
        created_day=add_days(today, -1),
    )
    del order1

    # 2. 今日到店、已入住（听涛 201）
    order2, _, _ = create(
        code="harbor_twin",
        status="checked_in",
        source="web",
        guest_name="陈屿",
        phone="13900139000",
        check_in=today,
        check_out=add_days(today, 1),
        room_count=1,
        adult_count=2,
        child_count=0,
        created_day=add_days(today, -2),
        checked_in_day=today,
    )
    assign(order2, _room_id(db, "201"), today)
    record_order_event(db, order2, "room_assigned", Actor.staff(front_desk_id, "沈知夏"), "201", created_at=_local_ts(today, 14))
    record_order_event(db, order2, "checked_in", Actor.staff(front_desk_id, "沈知夏"), None, created_at=_local_ts(today, 14))
    payment(order2, "deposit", 20000, "wechat", today, front_desk_id)

    # 3. 今日离店、在住（云屿 501）
    order3, _, _ = create(
        code="cloud_suite",
        status="checked_in",
        source="web",
        guest_name="周予安",
        phone="13700137000",
        check_in=add_days(today, -1),
        check_out=today,
        room_count=1,
        adult_count=2,
        child_count=0,
        created_day=add_days(today, -3),
        checked_in_day=add_days(today, -1),
    )
    assign(order3, _room_id(db, "501"), add_days(today, -1))
    record_order_event(db, order3, "room_assigned", Actor.staff(front_desk_id, "沈知夏"), "501", created_at=_local_ts(add_days(today, -1), 14))
    record_order_event(db, order3, "checked_in", Actor.staff(front_desk_id, "沈知夏"), None, created_at=_local_ts(add_days(today, -1), 14))
    payment(order3, "deposit", 20000, "alipay", add_days(today, -1), front_desk_id)

    # 4. 明日到店、已确认
    create(
        code="woodland_king",
        status="confirmed",
        source="web",
        guest_name="许知远",
        phone="13600136000",
        check_in=add_days(today, 1),
        check_out=add_days(today, 3),
        room_count=1,
        adult_count=2,
        child_count=0,
        created_day=today,
    )

    # 5. 三天后到店、已确认（云屿 1 间）
    create(
        code="cloud_suite",
        status="confirmed",
        source="phone",
        guest_name="苏念",
        phone="13500135000",
        check_in=add_days(today, 3),
        check_out=add_days(today, 5),
        room_count=1,
        adult_count=3,
        child_count=0,
        created_day=today,
    )

    # 6. 昨日已退房（庭院，历史支付）
    order6, _, total6 = create(
        code="courtyard_family",
        status="checked_out",
        source="web",
        guest_name="何家",
        phone="13400134000",
        check_in=add_days(today, -3),
        check_out=add_days(today, -1),
        room_count=1,
        adult_count=2,
        child_count=2,
        created_day=add_days(today, -5),
        checked_in_day=add_days(today, -3),
        checked_out_day=add_days(today, -1),
    )
    assign(order6, _room_id(db, "101"), add_days(today, -3), released=add_days(today, -1))
    record_order_event(db, order6, "room_assigned", Actor.staff(front_desk_id, "沈知夏"), "101", created_at=_local_ts(add_days(today, -3), 14))
    record_order_event(db, order6, "checked_in", Actor.staff(front_desk_id, "沈知夏"), None, created_at=_local_ts(add_days(today, -3), 14))
    payment(order6, "deposit", 20000, "cash", add_days(today, -3), front_desk_id)
    payment(order6, "final", total6 - 20000, "card", add_days(today, -1), front_desk_id)
    record_order_event(db, order6, "checked_out", Actor.staff(front_desk_id, "沈知夏"), None, created_at=_local_ts(add_days(today, -1), 12))

    # 7. 已取消（后日）
    order7, _, _ = create(
        code="woodland_king",
        status="cancelled",
        source="web",
        guest_name="顾清",
        phone="13300133000",
        check_in=add_days(today, 2),
        check_out=add_days(today, 4),
        room_count=1,
        adult_count=2,
        child_count=0,
        created_day=add_days(today, -1),
        cancelled_day=today,
        cancel_reason="行程变更",
    )
    record_order_event(db, order7, "order_cancelled", Actor.guest(), "行程变更", created_at=_local_ts(today, 11))

    # 8. 无到店（昨日）
    order8, _, _ = create(
        code="harbor_twin",
        status="no_show",
        source="web",
        guest_name="陆遥",
        phone="13200132000",
        check_in=add_days(today, -1),
        check_out=add_days(today, 1),
        room_count=1,
        adult_count=2,
        child_count=0,
        created_day=add_days(today, -3),
        no_show_day=today,
    )
    record_order_event(db, order8, "no_show", Actor.staff(front_desk_id, "沈知夏"), "电话未接通", created_at=_local_ts(today, 20))

    # 9. 今日散客已入住（庭院 102）
    order9, _, _ = create(
        code="courtyard_family",
        status="checked_in",
        source="walk_in",
        guest_name="唐棠",
        phone="13100131000",
        check_in=today,
        check_out=add_days(today, 1),
        room_count=1,
        adult_count=2,
        child_count=1,
        created_day=today,
        created_hour=15,
        checked_in_day=today,
        created_by=front_desk_id,
    )
    assign(order9, _room_id(db, "102"), today)
    record_order_event(db, order9, "room_assigned", Actor.staff(front_desk_id, "沈知夏"), "102", created_at=_local_ts(today, 15))
    record_order_event(db, order9, "checked_in", Actor.staff(front_desk_id, "沈知夏"), None, created_at=_local_ts(today, 15))
    payment(order9, "deposit", 20000, "wechat", today, front_desk_id)

    # 10. 三天后满房压力（云屿 3 间，与订单 5 合计占 4/5 可售）
    create(
        code="cloud_suite",
        status="confirmed",
        source="web",
        guest_name="江野",
        phone="13000130000",
        check_in=add_days(today, 3),
        check_out=add_days(today, 5),
        room_count=3,
        adult_count=4,
        child_count=1,
        created_day=today,
    )

    # 房态：1 间维修、2 间待清洁
    db.execute(
        "UPDATE rooms SET status='maintenance', note='空调检修', updated_at=? WHERE room_no='506'",
        (_local_ts(today, 9),),
    )
    for room_no in ("303", "304"):
        db.execute(
            "UPDATE rooms SET status='cleaning', note='待清洁', updated_at=? WHERE room_no=?",
            (_local_ts(today, 9), room_no),
        )


def _room_id(db: Database, room_no: str) -> int:
    row = db.query_one("SELECT id FROM rooms WHERE room_no = ?", (room_no,))
    if row is None:
        raise not_found(f"房间 {room_no} 不存在")
    return int(row["id"])
