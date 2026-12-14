"""短信发送抽象。

目前只有演示 provider：不真正发短信，也不记录验证码。
接入真实短信服务时，实现新的 ``SmsSender`` 并在 ``build_sms_sender`` 注册即可，
业务代码不需要改动。
"""

from __future__ import annotations

from typing import Protocol

from app.config import Config, ConfigError


class SmsSender(Protocol):
    """短信发送协议：实现方负责把验证码送达指定手机号。"""

    def send_code(self, phone: str, code: str) -> None: ...


class DemoSmsSender:
    """演示环境发送器：不发送、不落日志、不保存验证码。"""

    def send_code(self, phone: str, code: str) -> None:
        del phone, code


SUPPORTED_PROVIDERS = {"demo"}


def build_sms_sender(config: Config) -> SmsSender:
    """按 SMS_PROVIDER 构造发送器；未知 provider 在启动时直接报错。"""
    provider = config.sms_provider.strip().lower()
    if provider == "demo":
        return DemoSmsSender()
    raise ConfigError(f"SMS_PROVIDER 不支持 {provider!r}，目前仅支持 demo")
