"""请求字段校验：统一返回 VALIDATION_ERROR 与 camelCase 字段名。"""

from __future__ import annotations

import re

from app.errors import validation_error

GUEST_NAME_RE = re.compile(r"^[\u4e00-\u9fa5A-Za-z· ]{2,30}$")
PHONE_RE = re.compile(r"^1[3-9]\d{9}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
ARRIVAL_RE = re.compile(r"^(?:0[89]|1\d|2[0-3]):[0-5]\d$")
ID_CARD_RE = re.compile(r"^\d{17}[\dXx]$")
GENERIC_ID_RE = re.compile(r"^[A-Za-z0-9]{6,30}$")


def _detail(field: str, message: str) -> list[dict[str, str]]:
    return [{"field": field, "message": message}]


def validate_guest_name(raw: str) -> str:
    value = (raw or "").strip()
    if not GUEST_NAME_RE.fullmatch(value):
        raise validation_error("姓名格式不正确", _detail("guestName", "姓名需 2-30 位中英文、空格或·"))
    return value


def validate_phone(raw: str) -> str:
    value = (raw or "").strip()
    if not PHONE_RE.fullmatch(value):
        raise validation_error("手机号格式不正确", _detail("phone", "请输入 11 位手机号"))
    return value


def validate_email(raw: str | None) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if len(value) > 120 or not EMAIL_RE.fullmatch(value):
        raise validation_error("邮箱格式不正确", _detail("email", "请输入合法邮箱，最长 120 字符"))
    return value


def validate_special_requests(raw: str | None) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if len(value) > 300:
        raise validation_error("特殊需求过长", _detail("specialRequests", "最多 300 字符"))
    return value


def validate_arrival_time(raw: str | None) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if not ARRIVAL_RE.fullmatch(value):
        raise validation_error("到店时间格式不正确", _detail("arrivalTime", "格式为 HH:mm，范围 08:00-23:59"))
    return value


def validate_enum(value: str, allowed: set[str], field: str, message: str) -> str:
    if value not in allowed:
        raise validation_error(message, _detail(field, message))
    return value


def validate_id_no(id_type: str, raw: str) -> str:
    value = (raw or "").strip()
    if id_type == "id_card":
        if not ID_CARD_RE.fullmatch(value):
            raise validation_error("证件号格式不正确", _detail("idNo", "身份证号需为 18 位"))
        return value.upper()
    if not GENERIC_ID_RE.fullmatch(value):
        raise validation_error("证件号格式不正确", _detail("idNo", "证件号需为 6-30 位字母或数字"))
    return value.upper()


def validate_deposit(amount: int) -> int:
    if not isinstance(amount, int) or isinstance(amount, bool) or not 0 <= amount <= 1_000_000:
        raise validation_error(
            "押金金额超出范围", _detail("depositAmountCents", "范围 0-1000000 分")
        )
    return amount


def validate_final_payment(amount: int) -> int:
    if not isinstance(amount, int) or isinstance(amount, bool) or not -1_000_000 <= amount <= 2_000_000:
        raise validation_error(
            "尾款金额超出范围", _detail("finalPaymentAmountCents", "范围 -1000000-2000000 分")
        )
    return amount


def validate_price(price: int) -> int:
    if not isinstance(price, int) or isinstance(price, bool) or not 10_000 <= price <= 1_000_000:
        raise validation_error("价格超出范围", _detail("priceCents", "范围 10000-1000000 分"))
    return price


def validate_cancel_reason(raw: str, minimum: int = 2, maximum: int = 200) -> str:
    value = (raw or "").strip()
    if not minimum <= len(value) <= maximum:
        raise validation_error(
            "取消原因长度不正确",
            _detail("reason", f"长度需为 {minimum}-{maximum} 字符"),
        )
    return value


def validate_guest_cancel_reason(raw: str | None) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if len(value) > 100:
        raise validation_error("取消原因过长", _detail("reason", "最多 100 字符"))
    return value


def validate_note(raw: str | None, field: str = "note", maximum: int = 300) -> str | None:
    value = (raw or "").strip()
    if not value:
        return None
    if len(value) > maximum:
        raise validation_error("备注过长", _detail(field, f"最多 {maximum} 字符"))
    return value


def validate_stay_counts(
    room_count: int, adult_count: int, child_count: int
) -> tuple[int, int, int]:
    if not 1 <= room_count <= 3:
        raise validation_error("房间数超出范围", _detail("roomCount", "范围 1-3"))
    if not 1 <= adult_count <= 6:
        raise validation_error("成人数超出范围", _detail("adultCount", "范围 1-6"))
    if not 0 <= child_count <= 4:
        raise validation_error("儿童数超出范围", _detail("childCount", "范围 0-4"))
    if adult_count + child_count > 8:
        raise validation_error("总人数超出范围", _detail("adultCount", "成人加儿童最多 8 人"))
    return room_count, adult_count, child_count
