"""员工认证路由。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Request, Response

from app.config import Config
from app.dependencies import (
    COOKIE_NAME,
    GUEST_COOKIE_NAME,
    GuestContext,
    StaffContext,
    limit_guest_code,
    limit_guest_login,
    limit_login,
    require_guest,
    require_staff,
)
from app.errors import unauthorized
from app.schemas import GuestCodeInput, GuestLoginInput, LoginInput
from app.security import verify_session_token
from app.services.auth import authenticate, issue_session, revoke_session
from app.services.guest_auth import guest_dto, login_guest, revoke_guest_session
from app.services.guest_verification import issue_guest_code
from app.validation import validate_phone

router = APIRouter(prefix="/auth", tags=["auth"])


def _request_id(request: Request) -> str:
    return str(getattr(request.state, "request_id", ""))


@router.post("/login")
def login(payload: LoginInput, request: Request, response: Response) -> dict[str, Any]:
    config: Config = request.app.state.config
    limiter = request.app.state.rate_limiter
    username = (payload.username or "").strip()
    if not username or not payload.password:
        raise unauthorized("用户名或密码不正确")
    limit_login(request, username, config, limiter)
    user = authenticate(
        request.app.state.db,
        request.app.state.clock(),
        username,
        payload.password,
        _request_id(request),
    )
    token = issue_session(
        request.app.state.db,
        config,
        request.app.state.clock(),
        user,
        request.headers.get("user-agent"),
    )
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=config.session_ttl_hours * 3600,
        httponly=True,
        samesite="strict",
        path="/",
        secure=config.cookie_secure,
    )
    response.headers["Cache-Control"] = "no-store"
    return {"user": user}


@router.post("/guest/code")
def guest_code(payload: GuestCodeInput, request: Request, response: Response) -> dict[str, Any]:
    """发送宾客手机号验证码；demo provider 在响应中返回演示验证码。"""
    config: Config = request.app.state.config
    phone = validate_phone(payload.phone)
    limit_guest_code(request, config, request.app.state.rate_limiter)
    result = issue_guest_code(
        request.app.state.db,
        config,
        request.app.state.clock(),
        request.app.state.sms_sender,
        phone,
    )
    response.headers["Cache-Control"] = "no-store"
    return result


@router.post("/guest/login")
def guest_login(payload: GuestLoginInput, request: Request, response: Response) -> dict[str, Any]:
    config: Config = request.app.state.config
    limit_guest_login(request, config, request.app.state.rate_limiter)
    phone = validate_phone(payload.phone)
    token = login_guest(
        request.app.state.db,
        config,
        request.app.state.clock(),
        phone,
        payload.verification_code,
        request.headers.get("user-agent"),
    )
    response.set_cookie(
        key=GUEST_COOKIE_NAME,
        value=token,
        max_age=config.guest_session_ttl_hours * 3600,
        httponly=True,
        samesite="strict",
        path="/",
        secure=config.cookie_secure,
    )
    response.headers["Cache-Control"] = "no-store"
    return {"user": guest_dto(phone)}


@router.get("/guest/me")
def guest_me(guest: GuestContext = Depends(require_guest)) -> dict[str, Any]:
    return {"user": guest.to_dto()}


@router.post("/guest/logout", status_code=204)
def guest_logout(request: Request) -> Response:
    config: Config = request.app.state.config
    token = request.cookies.get(GUEST_COOKIE_NAME, "")
    if token:
        revoke_guest_session(request.app.state.db, token, request.app.state.clock())
    response = Response(status_code=204)
    response.delete_cookie(
        key=GUEST_COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="strict",
        secure=config.cookie_secure,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@router.post("/logout", status_code=204)
def logout(request: Request) -> Response:
    config: Config = request.app.state.config
    now = request.app.state.clock()
    token = request.cookies.get(COOKIE_NAME, "")
    if token:
        payload = verify_session_token(token, config.session_secret, now)
        if payload is not None and payload.get("jti"):
            revoke_session(request.app.state.db, str(payload["jti"]), now)
    response = Response(status_code=204)
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        httponly=True,
        samesite="strict",
        secure=config.cookie_secure,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@router.get("/me")
def me(staff: StaffContext = Depends(require_staff())) -> dict[str, Any]:
    return {"user": staff.to_dto()}
