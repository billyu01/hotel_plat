"""配置解析与生产环境密钥校验。"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.config import ConfigError, load_config

DEV_SECRET = "dev-session-secret-yuju-hotel-0000000000"


def test_defaults_are_safe_for_development() -> None:
    config = load_config({"APP_ENV": "development"})
    assert config.env == "development"
    assert config.host == "127.0.0.1"
    assert config.port == 8080
    assert config.session_ttl_hours == 12
    assert config.booking_window_days == 365
    assert config.seed_demo is True
    assert config.rate_limit_disabled is False
    assert config.cookie_secure is False
    assert config.trust_proxy is False
    assert config.db_path.name == "hotel.db"
    assert config.web_dist.name == "dist"
    assert config.sms_provider == "demo"
    assert config.sms_demo_code == "123456"
    assert config.sms_code_ttl_seconds == 300


def test_env_overrides_and_types() -> None:
    config = load_config(
        {
            "APP_ENV": "production",
            "HOST": "0.0.0.0",
            "PORT": "9001",
            "DATA_DIR": "/tmp/yuju-data",
            "LOG_LEVEL": "debug",
            "LOG_FORMAT": "text",
            "SESSION_SECRET": "s" * 64,
            "SESSION_TTL_HOURS": "24",
            "METRICS_TOKEN": "m" * 32,
            "COOKIE_SECURE": "true",
            "TRUST_PROXY": "1",
            "PII_KEY": "p" * 64,
            "SEED_DEMO": "false",
            "BOOKING_WINDOW_DAYS": "200",
            "WEB_DIST": "/tmp/web-dist",
            "RATE_LIMIT_DISABLED": "true",
            "SMS_PROVIDER": "demo",
            "SMS_DEMO_CODE": "654321",
            "SMS_CODE_TTL_SECONDS": "120",
        }
    )
    assert config.env == "production"
    assert config.port == 9001
    assert config.data_dir == Path("/tmp/yuju-data")
    assert config.db_path == Path("/tmp/yuju-data/hotel.db")
    assert config.log_format == "text"
    assert config.session_ttl_hours == 24
    assert config.cookie_secure is True
    assert config.trust_proxy is True
    assert config.seed_demo is False
    assert config.booking_window_days == 200
    assert config.web_dist == Path("/tmp/web-dist")
    assert config.rate_limit_disabled is True
    assert config.sms_provider == "demo"
    assert config.sms_demo_code == "654321"
    assert config.sms_code_ttl_seconds == 120


def test_relative_data_dir_is_resolved_against_repo_root() -> None:
    config = load_config({"DATA_DIR": "./data", "WEB_DIST": "./apps/web/dist", "APP_ENV": "development"})
    assert config.data_dir.is_absolute()
    assert config.db_path.parent == config.data_dir
    assert config.web_dist.is_absolute()


@pytest.mark.parametrize(
    "env",
    [
        {"APP_ENV": "production", "SESSION_SECRET": DEV_SECRET, "METRICS_TOKEN": "m" * 32},
        {"APP_ENV": "production", "SESSION_SECRET": "short", "METRICS_TOKEN": "m" * 32},
        {"APP_ENV": "production", "SESSION_SECRET": "s" * 64, "METRICS_TOKEN": ""},
        {"APP_ENV": "production", "SESSION_SECRET": "s" * 64, "METRICS_TOKEN": "short"},
        {
            "APP_ENV": "production",
            "SESSION_SECRET": "please-change-this-session-secret-in-production-32chars",
            "METRICS_TOKEN": "m" * 32,
        },
        {
            "APP_ENV": "production",
            "SESSION_SECRET": "s" * 64,
            "METRICS_TOKEN": "please-change-this-metrics-token",
        },
    ],
)
def test_production_rejects_weak_secrets(env: dict[str, str]) -> None:
    with pytest.raises(ConfigError):
        load_config(env)


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("PORT", "abc"),
        ("PORT", "70000"),
        ("SESSION_TTL_HOURS", "0"),
        ("SESSION_TTL_HOURS", "73"),
        ("BOOKING_WINDOW_DAYS", "0"),
        ("BOOKING_WINDOW_DAYS", "366"),
        ("LOG_FORMAT", "xml"),
        ("COOKIE_SECURE", "maybe"),
        ("SMS_DEMO_CODE", "abc"),
        ("SMS_DEMO_CODE", "12345"),
        ("SMS_CODE_TTL_SECONDS", "0"),
        ("SMS_CODE_TTL_SECONDS", "1801"),
    ],
)
def test_invalid_config_values_raise(key: str, value: str) -> None:
    with pytest.raises(ConfigError):
        load_config({key: value, "APP_ENV": "development"})


def test_env_file_is_read_when_env_mapping_not_given(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("APP_ENV=development\nPORT=8123\nSESSION_SECRET=" + "x" * 64 + "\n", encoding="utf-8")
    config = load_config(env_file=env_file, base_env={})
    assert config.port == 8123
