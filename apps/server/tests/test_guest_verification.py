"""宾客手机号验证码：发送、限流、过期、尝试上限、一次性消费与幂等重放。"""

from __future__ import annotations

import dataclasses
import logging
import re
from datetime import date, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Config, ConfigError
from app.db import Database
from app.services.guest_verification import MAX_ATTEMPTS
from app.sms import build_sms_sender

from .helpers import create_order, order_verification_code, set_rate

CODE_RE = re.compile(r"^\d{6}$")


def _payload(
    catalog: dict[str, dict[str, Any]],
    code: str = "woodland_king",
    **overrides: Any,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "roomTypeId": catalog[code]["id"],
        "checkIn": "2026-12-20",
        "checkOut": "2026-12-21",
        "roomCount": 1,
        "adultCount": 2,
        "childCount": 0,
        "guestName": "林晚",
        "phone": "13800138000",
    }
    payload.update(overrides)
    return payload


def test_send_code_returns_demo_code_and_ttl(api: TestClient) -> None:
    response = api.post("/api/auth/guest/code", json={"phone": "13800138000"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body == {"expiresInSec": 300, "demoCode": "123456"}
    assert response.headers["Cache-Control"] == "no-store"


def test_send_code_rejects_invalid_phone(api: TestClient) -> None:
    for phone in ("123", "12800138000", "abcdefghijk", ""):
        response = api.post("/api/auth/guest/code", json={"phone": phone})
        assert response.status_code == 400, phone
        assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_send_code_rate_limited_per_ip(api: TestClient) -> None:
    for _ in range(5):
        assert (
            api.post("/api/auth/guest/code", json={"phone": "13800138000"}).status_code
            == 200
        )
    limited = api.post("/api/auth/guest/code", json={"phone": "13800138000"})
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
    assert int(limited.headers["Retry-After"]) >= 1


def test_order_without_verification_code_rejected(
    api: TestClient, seeded: dict[str, Any]
) -> None:
    response = api.post("/api/orders", json=_payload(seeded["catalog"]))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_order_with_wrong_code_rejected(api: TestClient, db: Database, seeded: dict[str, Any]) -> None:
    code = order_verification_code(api, "13800138000")
    assert code == "123456"
    response = api.post(
        "/api/orders",
        json=_payload(seeded["catalog"], verificationCode="000000"),
    )
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["error"]["message"] == "验证码不正确"
    row = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert row is not None
    assert row["attempts"] == 1
    assert row["consumed_at"] is None


def test_order_with_correct_code_succeeds(api: TestClient, seeded: dict[str, Any]) -> None:
    payload = _payload(seeded["catalog"])
    code = order_verification_code(api, payload["phone"])
    payload["verificationCode"] = code
    response = api.post("/api/orders", json=payload)
    assert response.status_code == 201, response.text
    assert response.json()["order"]["status"] == "confirmed"


def test_code_can_only_be_consumed_once(api: TestClient, seeded: dict[str, Any]) -> None:
    payload = _payload(seeded["catalog"])
    code = order_verification_code(api, payload["phone"])
    first = api.post("/api/orders", json={**payload, "verificationCode": code})
    assert first.status_code == 201
    second = api.post(
        "/api/orders",
        json={**payload, "checkOut": "2026-12-22", "verificationCode": code},
    )
    assert second.status_code == 400
    assert second.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_expired_code_rejected(
    api: TestClient, seeded: dict[str, Any], now: Any
) -> None:
    payload = _payload(seeded["catalog"])
    code = order_verification_code(api, payload["phone"])
    api.app.state.clock = lambda: now + timedelta(seconds=301)
    response = api.post("/api/orders", json={**payload, "verificationCode": code})
    assert response.status_code == 400
    assert response.json()["error"]["message"] == "验证码无效或已过期，请重新获取"


def test_too_many_wrong_attempts(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    payload = _payload(seeded["catalog"], verificationCode="000000")
    order_verification_code(api, payload["phone"])
    for _ in range(MAX_ATTEMPTS - 1):
        response = api.post("/api/orders", json=payload)
        assert response.status_code == 400
        assert response.json()["error"]["message"] == "验证码不正确"
    blocked = api.post("/api/orders", json=payload)
    assert blocked.status_code == 400
    assert blocked.json()["error"]["message"] == "验证码尝试次数过多，请重新获取"
    row = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert row is not None
    assert row["attempts"] == MAX_ATTEMPTS
    assert row["consumed_at"] is None
    # 达到上限后，即使拿对码也不能通过。
    correct = api.post(
        "/api/orders",
        json=_payload(seeded["catalog"], verificationCode="123456"),
    )
    assert correct.status_code == 400
    assert correct.json()["error"]["message"] == "验证码尝试次数过多，请重新获取"


def test_reissue_resets_attempts_and_consumed(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    payload = _payload(seeded["catalog"], verificationCode="000000")
    order_verification_code(api, payload["phone"])
    assert api.post("/api/orders", json=payload).status_code == 400
    assert db.scalar("SELECT attempts FROM guest_verifications") == 1
    fresh = order_verification_code(api, payload["phone"])
    row = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert row is not None
    assert row["attempts"] == 0
    assert row["consumed_at"] is None
    response = api.post(
        "/api/orders",
        json=_payload(seeded["catalog"], verificationCode=fresh),
    )
    assert response.status_code == 201, response.text
    assert db.scalar("SELECT consumed_at FROM guest_verifications") is not None
    # 已消费后重发：consumed_at 清空，新码可以再下一单。
    again = order_verification_code(api, payload["phone"])
    reset = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert reset is not None
    assert reset["attempts"] == 0
    assert reset["consumed_at"] is None
    second = api.post(
        "/api/orders",
        json=_payload(
            seeded["catalog"],
            checkIn="2026-12-22",
            checkOut="2026-12-23",
            verificationCode=again,
        ),
    )
    assert second.status_code == 201, second.text


def test_idempotency_replay_needs_no_fresh_code(
    api: TestClient, seeded: dict[str, Any]
) -> None:
    headers = {"Idempotency-Key": "550e8400-e29b-41d4-a716-446655440001"}
    payload = _payload(seeded["catalog"])
    payload["verificationCode"] = order_verification_code(api, payload["phone"])
    first = api.post("/api/orders", json=payload, headers=headers)
    assert first.status_code == 201
    replay = api.post("/api/orders", json=payload, headers=headers)
    assert replay.status_code == 200
    assert replay.headers["Idempotent-Replay"] == "true"
    assert replay.json()["order"]["orderNo"] == first.json()["order"]["orderNo"]


def test_stock_failure_does_not_consume_code(
    api: TestClient, db: Database, seeded: dict[str, Any]
) -> None:
    woodland = seeded["catalog"]["woodland_king"]
    day = date(2026, 12, 20)
    set_rate(db, woodland["id"], day, 68800, stop_sell=1)
    payload = _payload(seeded["catalog"])
    payload["verificationCode"] = order_verification_code(api, payload["phone"])
    blocked = api.post("/api/orders", json=payload)
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "STOP_SELL"
    row = db.query_one("SELECT attempts, consumed_at FROM guest_verifications")
    assert row is not None
    assert row["attempts"] == 0
    assert row["consumed_at"] is None
    set_rate(db, woodland["id"], day, 68800, stop_sell=0)
    retried = api.post("/api/orders", json=payload)
    assert retried.status_code == 201, retried.text
    assert db.scalar("SELECT consumed_at FROM guest_verifications") is not None


def test_code_never_stored_or_logged_in_plaintext(
    api: TestClient, db: Database, seeded: dict[str, Any], caplog: Any
) -> None:
    caplog.set_level(logging.DEBUG)
    payload = _payload(seeded["catalog"])
    code = order_verification_code(api, payload["phone"])
    created = create_order(
        api, payload, verification_code=code
    )
    assert created.status_code == 201, created.text
    row = db.query_one("SELECT * FROM guest_verifications")
    assert row is not None
    assert CODE_RE.fullmatch(str(row["code_hash"])) is None
    assert len(str(row["code_hash"])) == 64
    assert row["code_hash"] != code
    for column in ("phone", "expires_at", "created_at", "consumed_at"):
        assert code not in str(row[column])
    assert "123456" not in caplog.text


def test_unknown_sms_provider_is_rejected(config: Config) -> None:
    bad = dataclasses.replace(config, sms_provider="aliyun")
    with pytest.raises(ConfigError):
        build_sms_sender(bad)
