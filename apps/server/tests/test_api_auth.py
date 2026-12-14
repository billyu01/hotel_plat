"""认证与权限集成测试：Cookie、签名、过期、角色、限流、Origin。"""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from fastapi.testclient import TestClient

from app.config import Config
from app.db import Database
from app.security import create_session_token

from .helpers import (
    FRONT_DESK_PASSWORD,
    MANAGER_PASSWORD,
    TEST_SECRET,
    login,
    seed_inactive_user,
)


def test_login_success_sets_secure_cookie(api: TestClient, db: Database) -> None:
    response = login(api)
    assert response.status_code == 200
    body = response.json()
    assert body["user"]["username"] == "frontdesk"
    assert body["user"]["displayName"] == "沈知夏"
    assert body["user"]["role"] == "front_desk"
    cookie = response.headers["set-cookie"]
    assert "yuju_session=" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=strict" in cookie
    assert "Path=/" in cookie
    assert "Max-Age=43200" in cookie
    assert "Secure" not in cookie
    row = db.query_one("SELECT last_login_at FROM staff_users WHERE username='frontdesk'")
    assert row is not None and row["last_login_at"]
    assert db.scalar("SELECT COUNT(*) FROM audit_logs WHERE action='staff_login'") == 1


def test_login_failure_is_uniform(api: TestClient) -> None:
    wrong = login(api, password="wrong-password")
    assert wrong.status_code == 401
    assert wrong.json()["error"]["code"] == "UNAUTHORIZED"
    assert wrong.json()["error"]["message"] == "用户名或密码不正确"
    missing = login(api, username="nobody", password="whatever")
    assert missing.status_code == 401
    assert missing.json()["error"]["message"] == "用户名或密码不正确"


def test_inactive_account_cannot_login(api: TestClient, db: Database) -> None:
    seed_inactive_user(db)
    response = login(api, username="retired", password=FRONT_DESK_PASSWORD)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "FORBIDDEN"


def test_me_requires_session(api: TestClient) -> None:
    response = api.get("/api/auth/me")
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHORIZED"


def test_me_after_login(api: TestClient) -> None:
    login(api)
    response = api.get("/api/auth/me")
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "front_desk"


def test_logout_is_idempotent_and_clears_cookie(api: TestClient) -> None:
    login(api)
    response = api.post("/api/auth/logout")
    assert response.status_code == 204
    assert "yuju_session=" in response.headers["set-cookie"]
    assert "Max-Age=0" in response.headers["set-cookie"]
    assert api.get("/api/auth/me").status_code == 401
    anonymous = api.post("/api/auth/logout")
    assert anonymous.status_code == 204


def test_tampered_token_rejected(api: TestClient) -> None:
    response = api.get("/api/auth/me", headers={"Cookie": "yuju_session=abc.def"})
    assert response.status_code == 401
    login(api)
    token = api.cookies.get("yuju_session")
    assert token is not None
    body, signature = token.split(".")
    tampered = body[:-2] + ("AA" if body[-2:] != "AA" else "BB") + "." + signature
    response = api.get("/api/auth/me", headers={"Cookie": f"yuju_session={tampered}"})
    assert response.status_code == 401


def test_expired_token_rejected(api: TestClient, config: Config, now: Any) -> None:
    expired = create_session_token(
        1,
        "front_desk",
        "沈知夏",
        config.session_secret,
        12,
        now - timedelta(hours=13),
    )
    response = api.get("/api/auth/me", headers={"Cookie": f"yuju_session={expired}"})
    assert response.status_code == 401


def test_cookie_signed_with_other_secret_rejected(api: TestClient, now: Any) -> None:
    token = create_session_token(1, "front_desk", "沈知夏", "x" * 64, 12, now)
    assert token.split(".") and TEST_SECRET != "x" * 64
    response = api.get("/api/auth/me", headers={"Cookie": f"yuju_session={token}"})
    assert response.status_code == 401


def test_role_enforcement(api: TestClient) -> None:
    login(api)
    assert api.get("/api/staff/dashboard").status_code == 200
    assert api.get("/api/staff/rates", params={"from": "2026-12-14", "to": "2026-12-20"}).status_code == 403
    assert api.get("/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-20"}).status_code == 403
    api.post("/api/auth/logout")
    login(api, "manager", MANAGER_PASSWORD)
    assert api.get("/api/staff/rates", params={"from": "2026-12-14", "to": "2026-12-20"}).status_code == 200
    assert api.get("/api/staff/reports/daily", params={"from": "2026-12-14", "to": "2026-12-20"}).status_code == 200


def test_login_rate_limit_by_username(api: TestClient) -> None:
    for _ in range(5):
        assert login(api, password="wrong").status_code == 401
    limited = login(api, password=FRONT_DESK_PASSWORD)
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "RATE_LIMITED"
    assert int(limited.headers["Retry-After"]) >= 1


def test_login_rate_limit_by_ip(api: TestClient) -> None:
    for index in range(5):
        assert login(api, username=f"user{index}", password="wrong").status_code == 401
    limited = login(api, username="another", password="wrong")
    assert limited.status_code == 429


def test_login_cross_origin_rejected(api: TestClient) -> None:
    response = api.post(
        "/api/auth/login",
        json={"username": "frontdesk", "password": FRONT_DESK_PASSWORD},
        headers={"Origin": "https://evil.example"},
    )
    assert response.status_code == 403


def test_security_headers_on_login(api: TestClient) -> None:
    response = login(api)
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert "Permissions-Policy" in response.headers
    assert response.headers["X-Request-Id"]
