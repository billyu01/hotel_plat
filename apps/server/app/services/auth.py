"""员工认证服务：scrypt 校验、登录审计。"""

from __future__ import annotations

import secrets
import sqlite3
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Any

from app.config import Config
from app.dates import iso_now
from app.db import Database
from app.errors import forbidden, unauthorized
from app.security import create_session_token, hash_password, verify_password
from app.services.audit import Actor, record_audit


@lru_cache(maxsize=1)
def _dummy_hash() -> str:
    return hash_password("yuju-dummy-password-for-timing")


def staff_dto(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "username": row["username"],
        "displayName": row["display_name"],
        "role": row["role"],
    }


def authenticate(
    db: Database,
    now: datetime,
    username: str,
    password: str,
    request_id: str | None = None,
) -> dict[str, Any]:
    row = db.query_one("SELECT * FROM staff_users WHERE username = ?", (username.strip(),))
    if row is None:
        verify_password(password, _dummy_hash())
        raise unauthorized("用户名或密码不正确")
    if not verify_password(password, row["password_hash"]):
        raise unauthorized("用户名或密码不正确")
    if not int(row["active"]):
        raise forbidden("账号已停用")
    now_iso = iso_now(now)
    with db.transaction():
        db.execute("UPDATE staff_users SET last_login_at = ? WHERE id = ?", (now_iso, row["id"]))
        record_audit(
            db,
            "staff_login",
            Actor.staff(int(row["id"]), row["display_name"]),
            "staff",
            str(row["id"]),
            {"username": row["username"], "role": row["role"]},
            request_id,
        )
    refreshed = db.query_one("SELECT * FROM staff_users WHERE id = ?", (row["id"],))
    if refreshed is None:
        raise unauthorized("用户名或密码不正确")
    return staff_dto(refreshed)


def issue_session(
    db: Database,
    config: Config,
    now: datetime,
    user: dict[str, Any],
    user_agent: str | None,
) -> str:
    jti = secrets.token_urlsafe(18)
    token = create_session_token(
        staff_id=int(user["id"]),
        role=str(user["role"]),
        display_name=str(user["displayName"]),
        secret=config.session_secret,
        ttl_hours=config.session_ttl_hours,
        now=now,
        jti=jti,
    )
    expires = (now if now.tzinfo else now.replace(tzinfo=UTC)) + timedelta(
        hours=config.session_ttl_hours
    )
    with db.transaction():
        db.execute(
            """
            INSERT INTO staff_sessions(jti, staff_id, role, issued_at, expires_at, user_agent)
            VALUES(?,?,?,?,?,?)
            """,
            (
                jti,
                int(user["id"]),
                str(user["role"]),
                iso_now(now),
                iso_now(expires),
                (user_agent or "")[:200] or None,
            ),
        )
    return token


def revoke_session(db: Database, jti: str, now: datetime) -> None:
    with db.transaction():
        db.execute(
            "UPDATE staff_sessions SET revoked_at=? WHERE jti=? AND revoked_at IS NULL",
            (iso_now(now), jti),
        )


def session_is_active(db: Database, jti: str, now: datetime) -> bool:
    row = db.query_one(
        "SELECT 1 FROM staff_sessions WHERE jti=? AND revoked_at IS NULL AND expires_at > ?",
        (jti, iso_now(now)),
    )
    return row is not None


def get_active_staff(db: Database, staff_id: int) -> sqlite3.Row | None:
    return db.query_one("SELECT * FROM staff_users WHERE id = ? AND active = 1", (staff_id,))
