"""FastAPI 依赖：员工会话、角色、限流、客户端 IP。"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from fastapi import Request

from app.config import Config
from app.db import Database
from app.errors import forbidden, rate_limited, unauthorized
from app.logging_setup import staff_id_var
from app.masks import mask_phone
from app.security import verify_session_token
from app.services.auth import get_active_staff, session_is_active
from app.services.guest_auth import get_guest_session_phone

COOKIE_NAME = "yuju_session"
GUEST_COOKIE_NAME = "yuju_guest"


@dataclass(frozen=True)
class GuestContext:
    phone: str

    def to_dto(self) -> dict[str, str]:
        return {"phone": self.phone, "phoneMasked": mask_phone(self.phone)}


@dataclass(frozen=True)
class StaffContext:
    id: int
    username: str
    display_name: str
    role: str

    def to_dto(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "username": self.username,
            "displayName": self.display_name,
            "role": self.role,
        }


class RateLimiter:
    """内存固定窗口限流；线程安全。"""

    def __init__(
        self, clock: Callable[[], float] | None = None, disabled: bool = False
    ) -> None:
        self._clock = clock or time.monotonic
        self._lock = threading.Lock()
        self._buckets: dict[str, tuple[float, int]] = {}
        self._hits = 0
        self._disabled = disabled

    def hit(self, key: str, limit: int, window_seconds: int = 60) -> int | None:
        if self._disabled:
            return None
        now = self._clock()
        with self._lock:
            self._hits += 1
            if self._hits % 1000 == 0:
                self._prune(now, window_seconds)
            started, count = self._buckets.get(key, (now, 0))
            if now - started >= window_seconds:
                started, count = now, 0
            count += 1
            self._buckets[key] = (started, count)
            if count > limit:
                retry_after = max(1, int(window_seconds - (now - started)) + 1)
                return retry_after
            return None

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()

    def _prune(self, now: float, window_seconds: int) -> None:
        expired = [key for key, (started, _) in self._buckets.items() if now - started >= window_seconds]
        for key in expired:
            self._buckets.pop(key, None)


def get_config(request: Request) -> Config:
    return request.app.state.config


def get_db(request: Request) -> Database:
    return request.app.state.db


def get_clock(request: Request) -> Callable[[], Any]:
    return request.app.state.clock


def client_ip(request: Request, config: Config) -> str:
    if config.trust_proxy:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip() or "unknown"
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def require_staff(roles: set[str] | None = None) -> Callable[[Request], StaffContext]:
    def dependency(request: Request) -> StaffContext:
        config: Config = request.app.state.config
        db: Database = request.app.state.db
        token = request.cookies.get(COOKIE_NAME, "")
        now = request.app.state.clock()
        payload = verify_session_token(token, config.session_secret, now)
        if payload is None:
            raise unauthorized("请先登录")
        jti = str(payload.get("jti", ""))
        if not jti or not session_is_active(db, jti, now):
            raise unauthorized("会话已失效，请重新登录")
        row = get_active_staff(db, int(payload["sub"]))
        if row is None:
            raise unauthorized("会话已失效，请重新登录")
        context = StaffContext(
            id=int(row["id"]),
            username=row["username"],
            display_name=row["display_name"],
            role=row["role"],
        )
        if roles is not None and context.role not in roles:
            raise forbidden("没有权限执行该操作")
        request.state.staff = context
        staff_id_var.set(str(context.id))
        return context

    return dependency


def _guest_context(request: Request) -> GuestContext | None:
    token = request.cookies.get(GUEST_COOKIE_NAME, "")
    if not token:
        return None
    phone = get_guest_session_phone(request.app.state.db, token, request.app.state.clock())
    if phone is None:
        raise unauthorized("宾客会话已失效，请重新登录")
    context = GuestContext(phone=phone)
    request.state.guest = context
    return context


def require_guest(request: Request) -> GuestContext:
    context = _guest_context(request)
    if context is None:
        raise unauthorized("请先登录")
    return context


def optional_guest(request: Request) -> GuestContext | None:
    return _guest_context(request)


def limit_login(
    request: Request, username: str, config: Config, limiter: RateLimiter
) -> None:
    ip = client_ip(request, config)
    for key in (f"login_ip:{ip}", f"login_user:{username.lower()}"):
        retry_after = limiter.hit(key, 5, 60)
        if retry_after is not None:
            raise rate_limited(retry_after)


def limit_guest_code(request: Request, config: Config, limiter: RateLimiter) -> None:
    """宾客验证码限流：每个 IP 每分钟最多 5 次。"""
    retry_after = limiter.hit(f"guest_code_ip:{client_ip(request, config)}", 5, 60)
    if retry_after is not None:
        raise rate_limited(retry_after)


def limit_guest_login(request: Request, config: Config, limiter: RateLimiter) -> None:
    """宾客验证码登录限流：每个 IP 每分钟最多 5 次。"""
    retry_after = limiter.hit(f"guest_login_ip:{client_ip(request, config)}", 5, 60)
    if retry_after is not None:
        raise rate_limited(retry_after)
