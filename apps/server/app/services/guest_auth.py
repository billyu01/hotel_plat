"""宾客手机号会话：随机令牌、数据库仅存 SHA-256 摘要。"""

from __future__ import annotations

import hashlib
import secrets
from datetime import datetime, timedelta
from typing import Any

from app.config import Config
from app.dates import iso_now, parse_timestamp
from app.db import Database
from app.errors import validation_error
from app.services.guest_verification import (
    MAX_ATTEMPTS,
    MSG_TOO_MANY,
    MSG_WRONG,
    GuestCodeMismatch,
    consume_guest_code,
    record_failed_attempt,
)
from app.validation import validate_phone

MSG_SESSION_EXPIRED = "宾客会话已失效，请重新登录"


def hash_guest_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def guest_dto(phone: str) -> dict[str, Any]:
    from app.masks import mask_phone

    return {"phone": phone, "phoneMasked": mask_phone(phone)}


def login_guest(
    db: Database,
    config: Config,
    now: datetime,
    phone: str,
    code: str,
    user_agent: str | None,
) -> str:
    """消费一次性验证码并创建会话；成功返回明文令牌（只用于 Cookie）。"""
    normalized = validate_phone(phone)
    token = secrets.token_urlsafe(32)
    token_hash = hash_guest_token(token)
    expires_at = iso_now(now + timedelta(hours=config.guest_session_ttl_hours))
    try:
        with db.transaction():
            consume_guest_code(db, config, now, normalized, code)
            db.execute(
                """
                INSERT INTO guest_sessions(token_hash, phone, created_at, expires_at, user_agent)
                VALUES(?,?,?,?,?)
                """,
                (
                    token_hash,
                    normalized,
                    iso_now(now),
                    expires_at,
                    (user_agent or "")[:200] or None,
                ),
            )
    except GuestCodeMismatch as exc:
        attempts = record_failed_attempt(db, normalized, exc.code_hash)
        raise validation_error(MSG_TOO_MANY if attempts >= MAX_ATTEMPTS else MSG_WRONG) from None
    return token


def get_guest_session_phone(db: Database, token: str, now: datetime) -> str | None:
    if not token:
        return None
    row = db.query_one(
        "SELECT phone, expires_at, revoked_at FROM guest_sessions WHERE token_hash=?",
        (hash_guest_token(token),),
    )
    if row is None or row["revoked_at"] is not None:
        return None
    expires = parse_timestamp(str(row["expires_at"]))
    if expires is None:
        return None
    now_utc = now if now.tzinfo is not None else now.replace(tzinfo=expires.tzinfo)
    if expires <= now_utc.astimezone(expires.tzinfo):
        return None
    return str(row["phone"])


def revoke_guest_session(db: Database, token: str, now: datetime) -> None:
    if not token:
        return
    with db.transaction():
        db.execute(
            "UPDATE guest_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL",
            (iso_now(now), hash_guest_token(token)),
        )
