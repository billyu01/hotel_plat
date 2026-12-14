"""PII 脱敏：手机号、证件号、姓名。所有函数不抛异常、不泄露原文。"""

from __future__ import annotations


def mask_phone(phone: str | None) -> str:
    if not phone:
        return ""
    digits = phone.strip()
    if len(digits) < 7:
        return "*" * len(digits)
    return f"{digits[:3]}****{digits[-4:]}"


def mask_id_no(id_no: str | None) -> str:
    if not id_no:
        return ""
    value = id_no.strip()
    if len(value) <= 8:
        return "*" * len(value)
    return f"{value[:4]}{'*' * (len(value) - 8)}{value[-4:]}"


def mask_name(name: str | None) -> str:
    if not name:
        return ""
    value = name.strip()
    if len(value) <= 1:
        return value or "*"
    return value[0] + "*" * (len(value) - 1)
