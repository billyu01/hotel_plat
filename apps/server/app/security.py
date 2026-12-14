"""安全原语：scrypt 密码、HMAC 会话令牌、AES-256-GCM 证件加密。"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
from datetime import UTC, datetime
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.errors import unauthorized

_SCRYPT_N = 16384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 64
_TOKEN_SEP = "."
_PII_SALT = b"yuju-pii-v1"
_PII_AAD = b"yuju-id-v1"
_GUEST_CODE_SALT = b"yuju-guest-code-v1"


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64decode(raw: str) -> bytes:
    padding = "=" * (-len(raw) % 4)
    return base64.urlsafe_b64decode(raw + padding)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${_b64encode(salt)}${_b64encode(digest)}"


def verify_password(password: str, encoded: str) -> bool:
    try:
        scheme, n_raw, r_raw, p_raw, salt_raw, digest_raw = encoded.split("$")
        if scheme != "scrypt":
            return False
        n, r, p = int(n_raw), int(r_raw), int(p_raw)
        salt = _b64decode(salt_raw)
        expected = _b64decode(digest_raw)
        actual = hashlib.scrypt(
            password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=len(expected)
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def _now_timestamp(now: datetime | None) -> int:
    if now is None:
        return int(datetime.now(UTC).timestamp())
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    return int(now.timestamp())


def create_session_token(
    staff_id: int,
    role: str,
    display_name: str,
    secret: str,
    ttl_hours: int,
    now: datetime | None = None,
    jti: str | None = None,
) -> str:
    issued = _now_timestamp(now)
    payload = {
        "sub": staff_id,
        "role": role,
        "name": display_name,
        "iat": issued,
        "exp": issued + ttl_hours * 3600,
        "jti": jti or secrets.token_urlsafe(18),
    }
    body = _b64encode(json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    signature = _b64encode(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    return f"{body}{_TOKEN_SEP}{signature}"


def verify_session_token(token: str, secret: str, now: datetime | None = None) -> dict[str, Any] | None:
    if not token or token.count(_TOKEN_SEP) != 1:
        return None
    body, signature = token.split(_TOKEN_SEP)
    expected = _b64encode(hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
    if not hmac.compare_digest(signature, expected):
        return None
    try:
        payload = json.loads(_b64decode(body))
    except (ValueError, TypeError):
        return None
    if not isinstance(payload, dict):
        return None
    subject = payload.get("sub")
    role = payload.get("role")
    expires = payload.get("exp")
    issued = payload.get("iat")
    if not isinstance(subject, int) or not isinstance(role, str):
        return None
    if not isinstance(expires, int) or not isinstance(issued, int):
        return None
    if not isinstance(payload.get("jti"), str) or not payload["jti"]:
        return None
    if expires <= _now_timestamp(now):
        return None
    return payload


def require_token(token: str, secret: str, now: datetime | None = None) -> dict[str, Any]:
    payload = verify_session_token(token, secret, now)
    if payload is None:
        raise unauthorized("会话已失效，请重新登录")
    return payload


def derive_guest_code_key(session_secret: str) -> bytes:
    """从 SESSION_SECRET 派生验证码 HMAC 密钥，避免直接复用会话密钥。"""
    return hmac.new(session_secret.encode("utf-8"), _GUEST_CODE_SALT, hashlib.sha256).digest()


def hash_guest_code(code: str, key: bytes) -> str:
    """HMAC-SHA-256 摘要；数据库不保存明文验证码。"""
    return hmac.new(key, code.encode("ascii"), hashlib.sha256).hexdigest()


def derive_pii_key(pii_key: str, session_secret: str) -> bytes:
    material = (pii_key or session_secret).encode("utf-8")
    return hashlib.scrypt(material, salt=_PII_SALT, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=32)


def encrypt_id_no(plain: str, key: bytes) -> str:
    nonce = os.urandom(12)
    sealed = AESGCM(key).encrypt(nonce, plain.encode("utf-8"), _PII_AAD)
    cipher, tag = sealed[:-16], sealed[-16:]
    return f"v1.{_b64encode(nonce)}.{_b64encode(tag)}.{_b64encode(cipher)}"


def decrypt_id_no(token: str, key: bytes) -> str:
    version, nonce_raw, tag_raw, cipher_raw = token.split(".")
    if version != "v1":
        raise ValueError("unsupported ciphertext version")
    nonce = _b64decode(nonce_raw)
    sealed = _b64decode(cipher_raw) + _b64decode(tag_raw)
    plain = AESGCM(key).decrypt(nonce, sealed, _PII_AAD)
    return plain.decode("utf-8")
