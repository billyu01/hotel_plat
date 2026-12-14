#!/usr/bin/env python3
"""HTTP + 文件型 SQLite 并发防超卖验收。

每个下单请求先使用唯一手机号获取验证码（验证码一次消费），再携带验证码下单。
对隔离服务（18082）执行多轮：先把某房型某晚填到只剩 1 间，再 50 个并发下单，
断言仅 1 单成功、其余 SOLD_OUT；另做同幂等键 20 并发，断言只产生 1 单。
用法：.venv/bin/python scripts/concurrency.py [BASE_URL]
"""
from __future__ import annotations

import asyncio
import json
import sys
import uuid
from datetime import date, timedelta
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:18082").rstrip("/")
TODAY = date.today()


def d(offset: int) -> str:
    return (TODAY + timedelta(days=offset)).isoformat()


def phone() -> str:
    return "137" + uuid.uuid4().int.__str__()[-8:]


async def create(client: httpx.AsyncClient, room_type_id: int, check_in: str, check_out: str, key: str | None = None) -> httpx.Response:
    guest_phone = phone()
    code_response = await client.post("/api/auth/guest/code", json={"phone": guest_phone})
    code_response.raise_for_status()
    verification_code = code_response.json()["demoCode"]
    return await client.post(
        "/api/orders",
        json={
            "roomTypeId": room_type_id,
            "checkIn": check_in,
            "checkOut": check_out,
            "roomCount": 1,
            "adultCount": 2,
            "childCount": 0,
            "guestName": "并发验收",
            "phone": guest_phone,
            "verificationCode": verification_code,
        },
        headers={"Idempotency-Key": key or str(uuid.uuid4())},
    )


async def availability(client: httpx.AsyncClient, check_in: str, check_out: str) -> list[dict]:
    response = await client.get(
        "/api/availability",
        params={"checkIn": check_in, "checkOut": check_out, "adultCount": 2, "roomCount": 1},
    )
    response.raise_for_status()
    return response.json()["items"]


async def main() -> int:
    results = {"baseUrl": BASE, "rounds": [], "sameKeyRounds": []}
    async with httpx.AsyncClient(base_url=BASE, timeout=20, trust_env=False, limits=httpx.Limits(max_connections=80)) as client:
        health = await client.get("/api/health")
        health.raise_for_status()
        room_types = (await client.get("/api/room-types")).json()["items"]
        types = [item for item in room_types if item["roomCount"] >= 6]

        for index in range(10):
            room_type = types[index % len(types)]
            night = 100 + index
            check_in, check_out = d(night), d(night + 1)
            items = await availability(client, check_in, check_out)
            target = next(item for item in items if item["roomType"]["id"] == room_type["id"])
            # 填满到只剩 1 间
            filled = 0
            while target["availableRooms"] > 1 and filled < room_type["roomCount"] - 1:
                response = await create(client, room_type["id"], check_in, check_out)
                if response.status_code != 201:
                    break
                filled += 1
                items = await availability(client, check_in, check_out)
                target = next(item for item in items if item["roomType"]["id"] == room_type["id"])

            responses = await asyncio.gather(
                *(create(client, room_type["id"], check_in, check_out) for _ in range(50))
            )
            created = [r for r in responses if r.status_code == 201]
            sold_out = [r for r in responses if r.status_code == 409 and r.json().get("error", {}).get("code") == "SOLD_OUT"]
            after = await availability(client, check_in, check_out)
            after_item = next(item for item in after if item["roomType"]["id"] == room_type["id"])
            results["rounds"].append(
                {
                    "round": index + 1,
                    "roomType": room_type["name"],
                    "date": check_in,
                    "filledBefore": filled,
                    "created": len(created),
                    "soldOut": len(sold_out),
                    "otherStatuses": sorted({r.status_code for r in responses if r.status_code not in (201, 409)}),
                    "availableAfter": after_item["availableRooms"],
                    "pass": len(created) == 1 and len(sold_out) == 49 and after_item["availableRooms"] == 0,
                }
            )

        # 同幂等键 20 并发
        room_type = types[0]
        check_in, check_out = d(160), d(161)
        key = str(uuid.uuid4())
        responses = await asyncio.gather(
            *(create(client, room_type["id"], check_in, check_out, key) for _ in range(20))
        )
        created = [r for r in responses if r.status_code == 201]
        replayed = [r for r in responses if r.status_code == 200 and r.headers.get("Idempotent-Replay") == "true"]
        order_nos = {r.json()["order"]["orderNo"] for r in responses if r.status_code in (200, 201)}
        results["sameKeyRounds"].append(
            {
                "roomType": room_type["name"],
                "date": check_in,
                "created": len(created),
                "replayed": len(replayed),
                "uniqueOrderNos": len(order_nos),
                "pass": len(created) == 1 and len(replayed) == 19 and len(order_nos) == 1,
            }
        )

    results["pass"] = all(item["pass"] for item in results["rounds"]) and all(item["pass"] for item in results["sameKeyRounds"])
    out = ROOT / "docs/04-testing/evidence/concurrency-http.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(results, ensure_ascii=False, indent=2))
    print(json.dumps(results, ensure_ascii=False, indent=2))
    return 0 if results["pass"] else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
