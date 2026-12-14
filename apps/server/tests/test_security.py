"""脱敏、密码、会话令牌、证件加密回环。"""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from cryptography.exceptions import InvalidTag

from app.masks import mask_id_no, mask_name, mask_phone
from app.security import (
    create_session_token,
    decrypt_id_no,
    derive_pii_key,
    encrypt_id_no,
    hash_password,
    verify_password,
    verify_session_token,
)

SECRET = "s" * 64
NOW = datetime(2026, 12, 14, 3, 20, tzinfo=UTC)


def test_mask_phone() -> None:
    assert mask_phone("13800138000") == "138****8000"
    assert mask_phone("") == ""
    assert mask_phone("123") == "***"


def test_mask_id_no_18_digits() -> None:
    assert mask_id_no("110101199001011234") == "1101**********1234"
    assert mask_id_no("12345678") == "********"
    assert mask_id_no("") == ""


def test_mask_name() -> None:
    assert mask_name("林晚") == "林*"
    assert mask_name("欧阳娜娜") == "欧***"
    assert mask_name("") == ""


def test_password_hash_roundtrip_and_random_salt() -> None:
    first = hash_password("Frontdesk@2026")
    second = hash_password("Frontdesk@2026")
    assert first != second
    assert first.startswith("scrypt$16384$8$1$")
    assert verify_password("Frontdesk@2026", first) is True
    assert verify_password("wrong", first) is False
    assert verify_password("Frontdesk@2026", "garbage") is False


def test_session_token_roundtrip() -> None:
    token = create_session_token(
        staff_id=7,
        role="manager",
        display_name="周屿",
        secret=SECRET,
        ttl_hours=12,
        now=NOW,
    )
    payload = verify_session_token(token, SECRET, NOW)
    assert payload is not None
    assert payload["sub"] == 7
    assert payload["role"] == "manager"
    assert payload["name"] == "周屿"
    assert payload["exp"] - payload["iat"] == 12 * 3600


def test_session_token_rejects_tampered_payload() -> None:
    token = create_session_token(7, "manager", "周屿", SECRET, 12, NOW)
    body, signature = token.split(".")
    tampered = body[:-2] + ("AA" if body[-2:] != "AA" else "BB") + "." + signature
    assert verify_session_token(tampered, SECRET, NOW) is None


def test_session_token_rejects_wrong_secret() -> None:
    token = create_session_token(7, "manager", "周屿", SECRET, 12, NOW)
    assert verify_session_token(token, "x" * 64, NOW) is None


def test_session_token_expires() -> None:
    token = create_session_token(7, "manager", "周屿", SECRET, 12, NOW)
    later = datetime(2026, 12, 15, 3, 20, tzinfo=UTC)
    assert verify_session_token(token, SECRET, later) is None


def test_session_token_rejects_garbage() -> None:
    assert verify_session_token("", SECRET, NOW) is None
    assert verify_session_token("abc", SECRET, NOW) is None
    assert verify_session_token("a.b.c", SECRET, NOW) is None


def test_encrypt_decrypt_roundtrip_and_random_iv() -> None:
    key = derive_pii_key("p" * 64, SECRET)
    first = encrypt_id_no("110101199001011234", key)
    second = encrypt_id_no("110101199001011234", key)
    assert first != second
    assert first.startswith("v1.")
    assert decrypt_id_no(first, key) == "110101199001011234"
    assert decrypt_id_no(second, key) == "110101199001011234"


def test_encrypt_rejects_wrong_key() -> None:
    key = derive_pii_key("p" * 64, SECRET)
    other = derive_pii_key("q" * 64, SECRET)
    token = encrypt_id_no("110101199001011234", key)
    with pytest.raises(InvalidTag):
        decrypt_id_no(token, other)
