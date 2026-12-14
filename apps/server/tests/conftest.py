"""测试公共夹具：固定时钟、内存库、目录数据、TestClient。"""

from __future__ import annotations

from collections.abc import Iterator
from datetime import UTC, date, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import Config, load_config
from app.db import Database
from app.main import create_app

from .helpers import (
    TEST_METRICS_TOKEN,
    TEST_PII_KEY,
    TEST_SECRET,
    seed_catalog,
    seed_staff,
)

FIXED_TODAY = date(2026, 12, 14)
FIXED_NOW = datetime(2026, 12, 14, 3, 20, tzinfo=UTC)


@pytest.fixture()
def today() -> date:
    return FIXED_TODAY


@pytest.fixture()
def now() -> datetime:
    return FIXED_NOW


@pytest.fixture()
def clock(now: datetime) -> Any:
    return lambda: now


@pytest.fixture()
def config(tmp_path: Any) -> Config:
    return load_config(
        {
            "APP_ENV": "test",
            "DATA_DIR": str(tmp_path / "data"),
            "WEB_DIST": str(tmp_path / "dist"),
            "SESSION_SECRET": TEST_SECRET,
            "METRICS_TOKEN": TEST_METRICS_TOKEN,
            "PII_KEY": TEST_PII_KEY,
            "SEED_DEMO": "false",
            "BOOKING_WINDOW_DAYS": "365",
            "LOG_LEVEL": "warning",
            "LOG_FORMAT": "text",
        }
    )


@pytest.fixture()
def db() -> Iterator[Database]:
    database = Database(":memory:")
    database.migrate()
    yield database
    database.close()


@pytest.fixture()
def seeded(db: Database) -> dict[str, Any]:
    staff = seed_staff(db)
    catalog = seed_catalog(db)
    return {"staff": staff, "catalog": catalog}


@pytest.fixture()
def api(db: Database, config: Config, clock: Any, seeded: dict[str, Any]) -> Iterator[TestClient]:
    del seeded
    with TestClient(create_app(config, db, clock)) as client:
        yield client

