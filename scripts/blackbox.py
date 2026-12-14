#!/usr/bin/env python3
"""屿居酒店管理系统 · 黑盒验收脚本

对运行中的服务执行真实 HTTP 调用，覆盖：公开查询、手机号验证码、下单、幂等、查单、取消、
员工登录与权限、看板、入住、退房、无到店、员工取消、散客入住、价格日历与停售、
健康检查、指标鉴权、SPA 回落。

用法：.venv/bin/python scripts/blackbox.py [BASE_URL]
默认 http://127.0.0.1:8080，metrics token 从环境变量或 .env 读取。
"""
from __future__ import annotations

import os
import random
import sys
import time
import uuid
from datetime import date, timedelta
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = (sys.argv[1] if len(sys.argv) > 1 else os.getenv("BASE_URL", "http://127.0.0.1:8080")).rstrip("/")
TODAY = date.today()
PASS: list[str] = []
FAIL: list[tuple[str, str]] = []


def load_env() -> dict[str, str]:
    env = dict(os.environ)
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env.setdefault(k.strip(), v.strip())
    return env


ENV = load_env()


def phone() -> str:
    return "139" + "".join(random.choice("0123456789") for _ in range(8))


def d(offset: int) -> str:
    return (TODAY + timedelta(days=offset)).isoformat()


def check(name: str, condition: bool, detail: str = "") -> None:
    if condition:
        PASS.append(name)
        print(f"  PASS  {name}")
    else:
        FAIL.append((name, detail))
        print(f"  FAIL  {name}  {detail}")


def wait_health(client: httpx.Client, timeout: float = 15) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if client.get("/api/health", timeout=2).status_code == 200:
                return True
        except httpx.HTTPError:
            pass
        time.sleep(0.5)
    return False


def json_body(resp: httpx.Response) -> dict:
    try:
        data = resp.json()
        return data if isinstance(data, dict) else {}
    except ValueError:
        return {}


def err_code(resp: httpx.Response) -> str:
    return json_body(resp).get("error", {}).get("code", "")


def guest_code(client: httpx.Client, phone_value: str) -> httpx.Response:
    return client.post("/api/auth/guest/code", json={"phone": phone_value})


def demo_code(client: httpx.Client, phone_value: str) -> str:
    resp = guest_code(client, phone_value)
    resp.raise_for_status()
    return json_body(resp).get("demoCode") or ""


def make_order(client: httpx.Client, room_type_id: int, check_in: str, check_out: str) -> dict:
    payload = {
        "roomTypeId": room_type_id,
        "checkIn": check_in,
        "checkOut": check_out,
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "黑盒测试",
        "phone": phone(),
        "email": "blackbox@example.com",
        "specialRequests": "自动化验收",
        "arrivalTime": "18:00",
    }
    payload["verificationCode"] = demo_code(client, payload["phone"])
    resp = client.post("/api/orders", json=payload, headers={"Idempotency-Key": str(uuid.uuid4())})
    return {"resp": resp, "payload": payload}


def main() -> int:
    print(f"黑盒验收：{BASE_URL}  日期基准 {TODAY.isoformat()}")
    guest = httpx.Client(base_url=BASE_URL, timeout=15, trust_env=False)
    staff = httpx.Client(base_url=BASE_URL, timeout=15, trust_env=False)
    manager = httpx.Client(base_url=BASE_URL, timeout=15, trust_env=False)
    created_orders: list[tuple[httpx.Client, str, str]] = []

    try:
        if not wait_health(guest):
            print("服务不可达或健康检查失败，终止。")
            return 2

        # ---------- 公开：房型与可订 ----------
        print("\n[1] 房型与可订")
        resp = guest.get("/api/room-types")
        body = json_body(resp)
        items = body.get("items", [])
        check("房型列表 200", resp.status_code == 200, str(resp.status_code))
        check("4 个房型", len(items) == 4, str(len(items)))
        counts = {i["name"]: i["roomCount"] for i in items}
        check("房量 10/8/6/6", sorted(counts.values()) == [6, 6, 8, 10], str(counts))
        prices = {i["name"]: i["basePriceCents"] for i in items}
        check("基准价正确", prices == {"栖木大床房": 68800, "听涛双床房": 78800, "云屿套房": 128800, "庭院家庭房": 108800}, str(prices))
        if not items:
            print("无房型，无法继续")
            return 2

        far_in, far_out = d(45), d(47)
        resp = guest.get("/api/availability", params={"checkIn": far_in, "checkOut": far_out, "adultCount": 2, "roomCount": 1})
        avail = json_body(resp)
        check("可订查询 200", resp.status_code == 200, str(resp.status_code))
        check("逐夜价格 2 晚", all(len(i.get("nightlyRates", [])) == 2 for i in avail.get("items", [])), "")
        rt = next((i for i in avail.get("items", []) if i.get("available")), None)
        if not rt:
            print("远程日期无可订房型，终止")
            return 2
        room_type_id = rt["roomType"]["id"]

        resp = guest.get("/api/availability", params={"checkIn": d(-1), "checkOut": d(1), "adultCount": 2, "roomCount": 1})
        check("过去日期 400", resp.status_code == 400 and err_code(resp) == "DATE_OUT_OF_RANGE", f"{resp.status_code} {err_code(resp)}")

        resp = guest.get("/api/availability", params={"checkIn": d(2), "checkOut": d(2), "adultCount": 2, "roomCount": 1})
        check("离店<=入住 400", resp.status_code == 400 and err_code(resp) == "DATE_OUT_OF_RANGE", f"{resp.status_code} {err_code(resp)}")

        resp = guest.get("/api/availability", params={"checkIn": far_in, "checkOut": far_out, "adultCount": 9, "roomCount": 1})
        check("人数越界 400", resp.status_code == 400, str(resp.status_code))

        # ---------- 验证码 ----------
        print("\n[2] 手机号验证码")
        bad_code = guest_code(guest, "12800138000")
        check("手机号非法 400", bad_code.status_code == 400 and err_code(bad_code) == "VALIDATION_ERROR", f"{bad_code.status_code} {err_code(bad_code)}")

        # ---------- 下单 / 幂等 / 查单 / 取消 ----------
        print("\n[3] 下单、幂等、查单、取消")
        key = str(uuid.uuid4())
        payload = {
            "roomTypeId": room_type_id,
            "checkIn": far_in,
            "checkOut": far_out,
            "roomCount": 1,
            "adultCount": 2,
            "childCount": 0,
            "guestName": "黑盒测试",
            "phone": phone(),
            "email": "blackbox@example.com",
            "specialRequests": "自动化验收",
            "arrivalTime": "18:00",
        }
        code_resp = guest_code(guest, payload["phone"])
        code_body = json_body(code_resp)
        check("发送验证码 200", code_resp.status_code == 200, f"{code_resp.status_code} {code_body}")
        check("演示验证码 123456", code_body.get("demoCode") == "123456", str(code_body.get("demoCode")))
        check("验证码 TTL 300 秒", code_body.get("expiresInSec") == 300, str(code_body.get("expiresInSec")))
        check("验证码响应 no-store", code_resp.headers.get("Cache-Control") == "no-store", code_resp.headers.get("Cache-Control", ""))
        payload["verificationCode"] = code_body.get("demoCode", "")

        no_code = {k: v for k, v in payload.items() if k != "verificationCode"}
        resp = guest.post("/api/orders", json=no_code, headers={"Idempotency-Key": str(uuid.uuid4())})
        check("缺少验证码下单 400", resp.status_code == 400 and err_code(resp) == "VALIDATION_ERROR", f"{resp.status_code} {err_code(resp)}")

        resp = guest.post("/api/orders", json=payload, headers={"Idempotency-Key": key})
        order = json_body(resp).get("order", {})
        check("创建订单 201", resp.status_code == 201, f"{resp.status_code} {json_body(resp)}")
        check("订单状态 confirmed", order.get("status") == "confirmed", str(order.get("status")))
        check("订单号格式", isinstance(order.get("orderNo"), str) and order["orderNo"].startswith("YJ") and len(order["orderNo"]) == 16, str(order.get("orderNo")))
        nightly = order.get("nightlyRates", [])
        check("逐夜快照 2 晚", len(nightly) == 2, str(nightly))
        check("总价=夜价合计×1", order.get("totalCents") == sum(x["priceCents"] for x in nightly), str(order.get("totalCents")))
        check("公开视图手机号脱敏", order.get("phone") is None and "****" in (order.get("phoneMasked") or ""), str(order.get("phoneMasked")))
        order_no = order.get("orderNo", "")
        created_orders.append((guest, order_no, payload["phone"]))

        resp2 = guest.post("/api/orders", json=payload, headers={"Idempotency-Key": key})
        check("幂等重放 200 且同一订单", resp2.status_code == 200 and resp2.headers.get("Idempotent-Replay") == "true" and json_body(resp2).get("order", {}).get("orderNo") == order_no, f"{resp2.status_code} {resp2.headers.get('Idempotent-Replay')} {json_body(resp2).get('order', {}).get('orderNo')}")

        resp = guest.post("/api/orders/lookup", json={"orderNo": order_no, "phone": payload["phone"]})
        check("正确查单 200", resp.status_code == 200, str(resp.status_code))
        resp = guest.post("/api/orders/lookup", json={"orderNo": order_no, "phone": "13000000000"})
        check("错误手机号 404 统一", resp.status_code == 404 and err_code(resp) == "ORDER_NOT_FOUND", f"{resp.status_code} {err_code(resp)}")

        resp = guest.post(f"/api/orders/{order_no}/cancel", json={"phone": payload["phone"], "reason": "黑盒取消"})
        check("入住日前取消 200", resp.status_code == 200 and json_body(resp).get("order", {}).get("status") == "cancelled", f"{resp.status_code} {json_body(resp)}")
        resp = guest.post(f"/api/orders/{order_no}/cancel", json={"phone": payload["phone"]})
        check("重复取消 409", resp.status_code == 409 and err_code(resp) == "INVALID_STATE", f"{resp.status_code} {err_code(resp)}")

        # ---------- 鉴权与权限 ----------
        print("\n[4] 登录与权限")
        resp = staff.get("/api/staff/dashboard")
        check("未登录员工接口 401", resp.status_code == 401, str(resp.status_code))
        resp = staff.post("/api/auth/login", json={"username": "frontdesk", "password": ENV.get("SEED_FRONT_DESK_PASSWORD", "Frontdesk@2026")})
        check("前台登录 200", resp.status_code == 200 and json_body(resp).get("user", {}).get("role") == "front_desk", f"{resp.status_code} {json_body(resp)}")
        check("会话 Cookie HttpOnly", "httponly" in resp.headers.get("set-cookie", "").lower(), resp.headers.get("set-cookie", ""))
        resp = staff.get("/api/staff/rates", params={"from": d(0), "to": d(3)})
        check("前台访问店长接口 403", resp.status_code == 403, str(resp.status_code))
        resp = manager.post("/api/auth/login", json={"username": "manager", "password": ENV.get("SEED_MANAGER_PASSWORD", "Manager@2026")})
        check("店长登录 200", resp.status_code == 200 and json_body(resp).get("user", {}).get("role") == "manager", f"{resp.status_code} {json_body(resp)}")

        resp = staff.get("/api/staff/dashboard")
        dash = json_body(resp)
        check("看板 200", resp.status_code == 200, str(resp.status_code))
        check("看板字段齐全", all(k in dash for k in ["arrivals", "departures", "inHouse", "occupancy", "roomStatus", "trend"]), str(list(dash.keys())))

        # ---------- 价格日历 ----------
        print("\n[5] 价格日历与停售")
        rate_day = d(60)
        resp = manager.get("/api/staff/rates", params={"from": rate_day, "to": rate_day, "roomTypeId": room_type_id})
        cells = json_body(resp).get("items", [])
        check("价格日历 200", resp.status_code == 200 and len(cells) == 1, f"{resp.status_code} {len(cells)}")
        original_price = cells[0]["priceCents"] if cells else 68800
        resp = manager.put("/api/staff/rates", json={"roomTypeId": room_type_id, "from": rate_day, "to": rate_day, "priceCents": 99900})
        check("改价 200", resp.status_code == 200 and json_body(resp).get("updated") == 1, f"{resp.status_code} {json_body(resp)}")
        resp = guest.get("/api/availability", params={"checkIn": rate_day, "checkOut": d(61), "adultCount": 2, "roomCount": 1})
        target = next((i for i in json_body(resp).get("items", []) if i["roomType"]["id"] == room_type_id), {})
        check("新价即时生效", any(n["priceCents"] == 99900 for n in target.get("nightlyRates", [])), str(target.get("nightlyRates")))
        resp = manager.put("/api/staff/rates", json={"roomTypeId": room_type_id, "from": rate_day, "to": rate_day, "stopSell": True})
        check("停售 200", resp.status_code == 200, str(resp.status_code))
        resp = guest.get("/api/availability", params={"checkIn": rate_day, "checkOut": d(61), "adultCount": 2, "roomCount": 1})
        target = next((i for i in json_body(resp).get("items", []) if i["roomType"]["id"] == room_type_id), {})
        check("停售不可订", target.get("available") is False and target.get("reason") == "STOP_SELL", str(target))
        manager.put("/api/staff/rates", json={"roomTypeId": room_type_id, "from": rate_day, "to": rate_day, "priceCents": original_price, "stopSell": False})

        # ---------- 入住 / 退房 ----------
        print("\n[6] 办理入住与退房")
        today_avail = json_body(guest.get("/api/availability", params={"checkIn": d(0), "checkOut": d(1), "adultCount": 2, "roomCount": 1}))
        today_rt = next((i for i in today_avail.get("items", []) if i.get("available")), None)
        if not today_rt:
            check("今日存在可订房型", False, "无法创建当日订单")
        else:
            tid = today_rt["roomType"]["id"]
            made = make_order(guest, tid, d(0), d(1))
            check("创建当日订单 201", made["resp"].status_code == 201, f"{made['resp'].status_code} {json_body(made['resp'])}")
            today_order = json_body(made["resp"]).get("order", {})
            no = today_order.get("orderNo", "")
            created_orders.append((guest, no, made["payload"]["phone"]))
            rooms = json_body(staff.get("/api/staff/rooms")).get("items", [])
            candidates = [r for r in rooms if r["roomTypeId"] == tid and r["status"] == "available"]
            check("存在可分配房间", len(candidates) > 0, f"{len(candidates)}")
            if candidates:
                rid = candidates[0]["id"]
                resp = staff.post(f"/api/staff/orders/{no}/check-in", json={
                    "roomIds": [rid], "idType": "id_card", "idNo": "110101199001011234",
                    "depositAmountCents": 20000, "depositMethod": "wechat", "note": "黑盒入住",
                })
                check("办理入住 200", resp.status_code == 200 and json_body(resp).get("order", {}).get("status") == "checked_in", f"{resp.status_code} {json_body(resp)}")
                detail = json_body(resp).get("order", {})
                check("入住分配房间", len(detail.get("assignedRooms", [])) == 1, str(detail.get("assignedRooms")))
                check("押金流水", any(p["kind"] == "deposit" for p in detail.get("payments", [])), str(detail.get("payments")))
                resp2 = staff.post(f"/api/staff/orders/{no}/check-in", json={
                    "roomIds": [rid], "idType": "id_card", "idNo": "110101199001011234",
                    "depositAmountCents": 0, "depositMethod": "cash",
                })
                check("重复入住 409", resp2.status_code == 409, str(resp2.status_code))
                due = detail.get("totalCents", 0) - 20000
                resp = staff.post(f"/api/staff/orders/{no}/check-out", json={"finalPaymentAmountCents": due, "finalPaymentMethod": "card", "note": "黑盒退房"})
                check("办理退房 200", resp.status_code == 200 and json_body(resp).get("order", {}).get("status") == "checked_out", f"{resp.status_code} {json_body(resp)}")
                rooms_after = json_body(staff.get("/api/staff/rooms")).get("items", [])
                r = next((x for x in rooms_after if x["id"] == rid), {})
                check("退房后房间待清洁", r.get("status") == "cleaning", str(r.get("status")))

        # ---------- 员工取消 / 无到店 / 散客 ----------
        print("\n[7] 员工取消、无到店、散客入住")
        made = make_order(guest, room_type_id, d(70), d(71))
        no = json_body(made["resp"]).get("order", {}).get("orderNo", "")
        check("员工取消前置订单创建", bool(no), f"{made['resp'].status_code} {json_body(made['resp'])}")
        if no:
            created_orders.append((guest, no, made["payload"]["phone"]))
            resp = staff.post(f"/api/staff/orders/{no}/cancel", json={"reason": "黑盒员工取消"})
            check("员工取消 200", resp.status_code == 200 and json_body(resp).get("order", {}).get("status") == "cancelled", f"{resp.status_code} {json_body(resp)}")

        made = make_order(guest, room_type_id, d(0), d(1))
        no = json_body(made["resp"]).get("order", {}).get("orderNo", "")
        check("无到店前置订单创建", bool(no), f"{made['resp'].status_code} {json_body(made['resp'])}")
        if no:
            created_orders.append((guest, no, made["payload"]["phone"]))
            resp = staff.post(f"/api/staff/orders/{no}/no-show", json={"note": "黑盒无到店"})
            check("无到店 200", resp.status_code == 200 and json_body(resp).get("order", {}).get("status") == "no_show", f"{resp.status_code} {json_body(resp)}")

        walk_rt = None
        for i in today_avail.get("items", []):
            if i.get("available"):
                walk_rt = i["roomType"]["id"]
                break
        if not walk_rt:
            check("散客入住前置可订房型", False, "今日无可订房型")
        if walk_rt:
            resp = staff.post("/api/staff/walk-in", json={
                "roomTypeId": walk_rt, "checkIn": d(0), "checkOut": d(1), "roomCount": 1,
                "adultCount": 2, "childCount": 0, "guestName": "散客测试", "phone": phone(),
                "idType": "id_card", "idNo": "110101199001011234",
                "depositAmountCents": 20000, "depositMethod": "cash",
            })
            check("散客入住 201", resp.status_code == 201 and json_body(resp).get("order", {}).get("status") == "checked_in", f"{resp.status_code} {json_body(resp)}")
            if resp.status_code == 201:
                walk = json_body(resp).get("order", {})
                check("散客来源 walk_in", walk.get("source") == "walk_in", str(walk.get("source")))
                created_orders.append((staff, walk.get("orderNo", ""), ""))

        # ---------- 可观测与静态 ----------
        print("\n[8] 可观测与静态资源")
        resp = guest.get("/api/health")
        check("健康检查 ok", resp.status_code == 200 and json_body(resp).get("status") == "ok", f"{resp.status_code} {json_body(resp)}")
        resp = guest.get("/api/metrics")
        check("指标无 token 401", resp.status_code == 401, str(resp.status_code))
        token = ENV.get("METRICS_TOKEN", "")
        if token:
            resp = guest.get("/api/metrics", headers={"Authorization": f"Bearer {token}"})
            text = resp.text
            check("指标 200 且格式正确", resp.status_code == 200 and "yuju_http_requests_total" in text and "# TYPE" in text, f"{resp.status_code} len={len(text)}")
        resp = guest.get("/staff/orders")
        check("SPA 回落 200", resp.status_code == 200 and "text/html" in resp.headers.get("content-type", ""), f"{resp.status_code} {resp.headers.get('content-type')}")
        resp = guest.get("/api/not-exist")
        check("未知 API 404 JSON", resp.status_code == 404 and resp.headers.get("content-type", "").startswith("application/json"), f"{resp.status_code} {resp.headers.get('content-type')}")
        resp = guest.get("/")
        csp = resp.headers.get("content-security-policy", "")
        check("安全响应头", resp.status_code == 200 and "default-src" in csp and resp.headers.get("x-frame-options") == "DENY", f"{resp.status_code} csp={bool(csp)}")

        # ---------- 清理 ----------
        print("\n[9] 清理演示订单")
        for client, order_no, ph in created_orders:
            if not order_no:
                continue
            try:
                detail = json_body(client.post("/api/orders/lookup", json={"orderNo": order_no, "phone": ph})) if ph else {}
                order = detail.get("order") or {}
                if order.get("status") == "confirmed":
                    client.post(f"/api/orders/{order_no}/cancel", json={"phone": ph})
            except Exception:
                pass

    except httpx.HTTPError as exc:
        FAIL.append(("HTTP 异常", str(exc)))
        print(f"HTTP 异常：{exc}")
    finally:
        guest.close()
        staff.close()
        manager.close()

    total = len(PASS) + len(FAIL)
    print("\n" + "=" * 60)
    print(f"结果：{len(PASS)}/{total} 通过，{len(FAIL)} 失败")
    if FAIL:
        for name, detail in FAIL:
            print(f"  ✗ {name}  {detail}")
        return 1
    print("全部黑盒用例通过。")
    return 0


if __name__ == "__main__":
    sys.exit(main())
