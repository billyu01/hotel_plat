"""宾客手机号验证码：限时、限次、一次性消费。

设计要点：

- 数据库只保存 HMAC-SHA-256 摘要，密钥由 SESSION_SECRET 派生；
- 验证码 5 分钟有效（可配置），同一手机号重发会覆盖旧码并重置尝试次数；
- 下单成功时才写入 ``consumed_at``；库存不足等事务回滚时验证码不会被消费；
- 验证码错误只累计尝试次数，不消费验证码。
"""

from __future__ import annotations

import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from app.config import Config
from app.dates import iso_now, parse_timestamp
from app.db import Database
from app.errors import validation_error
from app.security import derive_guest_code_key, hash_guest_code
from app.sms import SmsSender
from app.validation import validate_phone

MAX_ATTEMPTS = 5
DEMO_PROVIDER = "demo"

MSG_INVALID = "验证码无效或已过期，请重新获取"
MSG_WRONG = "验证码不正确"
MSG_TOO_MANY = "验证码尝试次数过多，请重新获取"


class GuestCodeMismatch(Exception):
    """验证码不匹配；订单事务回滚后由调用方单独累计尝试次数。"""

    def __init__(self, code_hash: str) -> None:
        super().__init__("guest code mismatch")
        self.code_hash = code_hash


def _as_utc(now: datetime) -> datetime:
    if now.tzinfo is None:
        return now.replace(tzinfo=UTC)
    return now.astimezone(UTC)


def _code_hash(config: Config, code: str) -> str:
    return hash_guest_code(code, derive_guest_code_key(config.session_secret))


def _generate_code(config: Config) -> str:
    if config.sms_provider == DEMO_PROVIDER:
        return config.sms_demo_code
    return f"{secrets.randbelow(1_000_000):06d}"


def _is_six_digit(code: str) -> bool:
    return len(code) == 6 and code.isdigit()


def issue_guest_code(
    db: Database,
    config: Config,
    now: datetime,
    sender: SmsSender,
    phone: str,
) -> dict[str, Any]:
    """生成并保存验证码，然后交给短信 provider；demo provider 返回 demoCode。"""
    normalized = validate_phone(phone)
    code = _generate_code(config)
    created_at = iso_now(now)
    expires_at = iso_now(now + timedelta(seconds=config.sms_code_ttl_seconds))
    db.execute(
        """
        INSERT INTO guest_verifications(phone, code_hash, expires_at, attempts, created_at, consumed_at)
        VALUES(?,?,?,0,?,NULL)
        ON CONFLICT(phone) DO UPDATE SET
            code_hash=excluded.code_hash,
            expires_at=excluded.expires_at,
            attempts=0,
            created_at=excluded.created_at,
            consumed_at=NULL
        """,
        (normalized, _code_hash(config, code), expires_at, created_at),
    )
    sender.send_code(normalized, code)
    return {
        "expiresInSec": config.sms_code_ttl_seconds,
        "demoCode": code if config.sms_provider == DEMO_PROVIDER else None,
    }


def consume_guest_code(
    db: Database,
    config: Config,
    now: datetime,
    phone: str,
    code: str,
) -> None:
    """在订单事务内校验并一次性消费验证码。

    不匹配时抛 :class:`GuestCodeMismatch`，让订单事务回滚；
    调用方在事务外累计 attempts，避免回滚把失败次数一起撤销。
    """
    if not _is_six_digit(code):
        raise validation_error(MSG_INVALID)
    row = db.query_one(
        "SELECT code_hash, expires_at, attempts, consumed_at FROM guest_verifications WHERE phone=?",
        (phone,),
    )
    if row is None:
        raise validation_error(MSG_INVALID)
    expires = parse_timestamp(str(row["expires_at"]))
    if row["consumed_at"] is not None or expires is None or expires <= _as_utc(now):
        raise validation_error(MSG_INVALID)
    if int(row["attempts"]) >= MAX_ATTEMPTS:
        raise validation_error(MSG_TOO_MANY)
    if not hmac.compare_digest(str(row["code_hash"]), _code_hash(config, code)):
        raise GuestCodeMismatch(str(row["code_hash"]))
    cursor = db.execute(
        "UPDATE guest_verifications SET consumed_at=? WHERE phone=? AND consumed_at IS NULL",
        (iso_now(now), phone),
    )
    if cursor.rowcount != 1:
        raise validation_error(MSG_INVALID)


def record_failed_attempt(db: Database, phone: str, code_hash: str) -> int:
    """订单事务回滚后累计失败次数（独立于业务事务，不会被回滚）。

    同时匹配 ``code_hash``，避免并发重发新码时把失败次数算到新码上。
    """
    db.execute(
        """
        UPDATE guest_verifications
        SET attempts=attempts+1
        WHERE phone=? AND code_hash=? AND consumed_at IS NULL
        """,
        (phone, code_hash),
    )
    row = db.query_one("SELECT attempts FROM guest_verifications WHERE phone=?", (phone,))
    return int(row["attempts"]) if row is not None else MAX_ATTEMPTS
