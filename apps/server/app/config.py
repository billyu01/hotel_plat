"""配置解析：.env + 环境变量 → 冻结 Config；生产环境密钥校验。"""

from __future__ import annotations

import json
import re
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SESSION_SECRET = "dev-session-secret-yuju-hotel-0000000000"
DEFAULT_FRONT_DESK_PASSWORD = "Frontdesk@2026"
DEFAULT_MANAGER_PASSWORD = "Manager@2026"
PLACEHOLDER_SECRETS = {
    "please-change-this-session-secret-in-production-32chars",
    "please-change-this-metrics-token",
    "change-me",
}


class ConfigError(RuntimeError):
    """配置非法或生产环境密钥不合格。"""


@dataclass(frozen=True)
class Config:
    env: str
    host: str
    port: int
    data_dir: Path
    log_level: str
    log_format: str
    web_dist: Path
    session_secret: str
    session_ttl_hours: int
    metrics_token: str
    cookie_secure: bool
    trust_proxy: bool
    pii_key: str
    seed_demo: bool
    seed_front_desk_password: str
    seed_manager_password: str
    booking_window_days: int
    rate_limit_disabled: bool = False
    log_file: Path | None = None
    version: str = "1.0.0"
    sms_provider: str = "demo"
    sms_demo_code: str = "123456"
    sms_code_ttl_seconds: int = 300
    guest_session_ttl_hours: int = 720

    @property
    def db_path(self) -> Path:
        return self.data_dir / "hotel.db"

    @property
    def is_production(self) -> bool:
        return self.env == "production"


def _parse_dotenv(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return values
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {'"', "'"}:
            value = value[1:-1]
        if key:
            values[key] = value
    return values


def _read_text(values: Mapping[str, str], key: str, default: str) -> str:
    raw = values.get(key)
    if raw is None:
        return default
    return raw.strip()


def _read_int(values: Mapping[str, str], key: str, default: int, low: int, high: int) -> int:
    raw = values.get(key)
    if raw is None or raw.strip() == "":
        return default
    try:
        parsed = int(raw.strip())
    except ValueError as exc:
        raise ConfigError(f"{key} 必须是整数") from exc
    if not low <= parsed <= high:
        raise ConfigError(f"{key} 必须在 {low}～{high} 之间")
    return parsed


def _read_bool(values: Mapping[str, str], key: str, default: bool) -> bool:
    raw = values.get(key)
    if raw is None or raw.strip() == "":
        return default
    normalized = raw.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise ConfigError(f"{key} 必须是 true/false")


def _read_path(values: Mapping[str, str], key: str, default: Path, base: Path) -> Path:
    raw = values.get(key)
    target = Path(raw.strip()) if raw and raw.strip() else default
    if not target.is_absolute():
        target = base / target
    return target


def _read_version() -> str:
    try:
        payload = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return "1.0.0"
    version = payload.get("version")
    return version if isinstance(version, str) and version else "1.0.0"


def load_config(
    env: Mapping[str, str] | None = None,
    *,
    env_file: Path | None = None,
    base_env: Mapping[str, str] | None = None,
) -> Config:
    """读取配置。

    - 不传 env：读取仓库根 .env，然后由 os.environ 覆盖（生产启动路径）。
    - 传 env：仅使用 base_env + 可选 env_file + env，便于测试隔离。
    """
    import os

    if env is None:
        values: dict[str, str] = {}
        path = env_file if env_file is not None else REPO_ROOT / ".env"
        if path is not None and path.exists():
            values.update(_parse_dotenv(path))
        values.update(os.environ if base_env is None else base_env)
    else:
        values = {}
        if env_file is not None and env_file.exists():
            values.update(_parse_dotenv(env_file))
        if base_env is not None:
            values.update(base_env)
        values.update(env)

    app_env = _read_text(values, "APP_ENV", "development").lower()
    if app_env not in {"development", "production", "test"}:
        raise ConfigError("APP_ENV 只能是 development / production / test")

    log_format = _read_text(values, "LOG_FORMAT", "json").lower()
    if log_format not in {"json", "text"}:
        raise ConfigError("LOG_FORMAT 只能是 json 或 text")

    session_secret = _read_text(values, "SESSION_SECRET", DEFAULT_SESSION_SECRET)
    metrics_token = _read_text(values, "METRICS_TOKEN", "")
    pii_key = _read_text(values, "PII_KEY", "")
    sms_provider = _read_text(values, "SMS_PROVIDER", "demo").lower()
    sms_demo_code = _read_text(values, "SMS_DEMO_CODE", "123456")
    if not re.fullmatch(r"\d{6}", sms_demo_code):
        raise ConfigError("SMS_DEMO_CODE 必须是 6 位数字")

    if app_env == "production":
        if (
            session_secret == DEFAULT_SESSION_SECRET
            or session_secret in PLACEHOLDER_SECRETS
            or len(session_secret) < 32
        ):
            raise ConfigError("生产环境 SESSION_SECRET 必须是至少 32 字符的随机字符串")
        if len(metrics_token) < 16 or metrics_token in PLACEHOLDER_SECRETS:
            raise ConfigError("生产环境 METRICS_TOKEN 必须是至少 16 字符的随机字符串")
        if pii_key and (len(pii_key) < 32 or pii_key in PLACEHOLDER_SECRETS):
            raise ConfigError("生产环境 PII_KEY 若设置必须至少 32 字符")

    return Config(
        env=app_env,
        host=_read_text(values, "HOST", "127.0.0.1"),
        port=_read_int(values, "PORT", 8080, 1, 65535),
        data_dir=_read_path(values, "DATA_DIR", Path("data"), REPO_ROOT),
        log_level=_read_text(values, "LOG_LEVEL", "info").lower(),
        log_format=log_format,
        web_dist=_read_path(values, "WEB_DIST", Path("apps/web/dist"), REPO_ROOT),
        session_secret=session_secret,
        session_ttl_hours=_read_int(values, "SESSION_TTL_HOURS", 12, 1, 72),
        metrics_token=metrics_token,
        cookie_secure=_read_bool(values, "COOKIE_SECURE", False),
        trust_proxy=_read_bool(values, "TRUST_PROXY", False),
        pii_key=pii_key,
        seed_demo=_read_bool(values, "SEED_DEMO", True),
        seed_front_desk_password=_read_text(
            values, "SEED_FRONT_DESK_PASSWORD", DEFAULT_FRONT_DESK_PASSWORD
        ),
        seed_manager_password=_read_text(values, "SEED_MANAGER_PASSWORD", DEFAULT_MANAGER_PASSWORD),
        booking_window_days=_read_int(values, "BOOKING_WINDOW_DAYS", 365, 1, 365),
        log_file=(
            _read_path(values, "LOG_FILE", Path("logs/server.log"), REPO_ROOT)
            if _read_text(values, "LOG_FILE", "").strip()
            else None
        ),
        rate_limit_disabled=_read_bool(values, "RATE_LIMIT_DISABLED", False),
        version=_read_version(),
        sms_provider=sms_provider,
        sms_demo_code=sms_demo_code,
        sms_code_ttl_seconds=_read_int(values, "SMS_CODE_TTL_SECONDS", 300, 30, 1800),
        guest_session_ttl_hours=_read_int(values, "GUEST_SESSION_TTL_HOURS", 720, 1, 8760),
    )
