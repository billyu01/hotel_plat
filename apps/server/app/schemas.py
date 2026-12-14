"""Pydantic 请求模型（camelCase 别名，未知字段忽略）。"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra="ignore",
    )


class LoginInput(ApiModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class CreateOrderInput(ApiModel):
    room_type_id: int
    check_in: str
    check_out: str
    room_count: int = 1
    adult_count: int = 2
    child_count: int = 0
    guest_name: str
    phone: str
    # 已登录宾客可省略；无会话时由订单服务返回统一的验证码错误文案。
    verification_code: str | None = Field(default=None, max_length=16)
    email: str | None = None
    special_requests: str | None = None
    arrival_time: str | None = None
    idempotency_key: str | None = None


class GuestCodeInput(ApiModel):
    phone: str = Field(min_length=1, max_length=32)


class GuestLoginInput(ApiModel):
    phone: str = Field(min_length=1, max_length=32)
    verification_code: str = Field(min_length=1, max_length=16)


class GuestOrderCancelInput(ApiModel):
    reason: str | None = None


class GuestOrderAdjustInput(ApiModel):
    check_in: str | None = None
    check_out: str | None = None
    room_count: int | None = None


class GuestCodeResponse(ApiModel):
    expires_in_sec: int
    demo_code: str | None


class OrderLookupInput(ApiModel):
    order_no: str
    phone: str


class GuestCancelInput(ApiModel):
    phone: str
    reason: str | None = None


class CheckInInput(ApiModel):
    room_ids: list[int]
    id_type: str
    id_no: str
    deposit_amount_cents: int
    deposit_method: str
    note: str | None = None


class CheckOutInput(ApiModel):
    final_payment_amount_cents: int
    final_payment_method: str
    note: str | None = None


class NoShowInput(ApiModel):
    note: str | None = None


class StaffCancelInput(ApiModel):
    reason: str


class WalkInInput(ApiModel):
    room_type_id: int
    check_in: str
    check_out: str
    room_count: int = 1
    adult_count: int = 2
    child_count: int = 0
    guest_name: str
    phone: str
    special_requests: str | None = None
    arrival_time: str | None = None
    id_type: str
    id_no: str
    deposit_amount_cents: int
    deposit_method: str


class RoomStatusInput(ApiModel):
    status: str
    note: str | None = None


class UpdateRatesInput(ApiModel):
    room_type_id: int
    date_from: str = Field(alias="from")
    date_to: str = Field(alias="to")
    price_cents: int | None = None
    stop_sell: bool | None = None
