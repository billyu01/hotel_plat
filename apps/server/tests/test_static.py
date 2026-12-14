"""静态资源与 SPA 回落：dist 存在/不存在都不崩溃。"""

from __future__ import annotations

from typing import Any

from fastapi.testclient import TestClient

from app.config import Config
from app.db import Database
from app.main import create_app


def test_missing_dist_serves_readable_hint(api: TestClient) -> None:
    response = api.get("/")
    assert response.status_code == 200
    assert "text/html" in response.headers["content-type"]
    assert "前端构建产物尚未生成" in response.text
    unknown = api.get("/staff/orders")
    assert unknown.status_code == 404
    assert "前端构建产物尚未生成" in unknown.text


def test_existing_dist_spa_fallback_and_assets(
    db: Database, config: Config, clock: Any
) -> None:
    dist = config.web_dist
    (dist / "assets").mkdir(parents=True)
    (dist / "images").mkdir(parents=True)
    (dist / "index.html").write_text("<html><body>YUJU SPA</body></html>", encoding="utf-8")
    (dist / "assets" / "app-abc123.js").write_text("console.log('yuju')", encoding="utf-8")
    (dist / "images" / "hero.jpg").write_bytes(b"fake-jpeg")
    (dist / "favicon.ico").write_bytes(b"fake-icon")
    client = TestClient(create_app(config, db, clock))
    with client:
        index = client.get("/")
        assert index.status_code == 200
        assert "YUJU SPA" in index.text
        assert index.headers["Cache-Control"] == "no-cache"
        deep = client.get("/staff/orders/YJ20261214000001")
        assert deep.status_code == 200
        assert "YUJU SPA" in deep.text
        asset = client.get("/assets/app-abc123.js")
        assert asset.status_code == 200
        assert asset.headers["Cache-Control"] == "public, max-age=31536000, immutable"
        image = client.get("/images/hero.jpg")
        assert image.status_code == 200
        icon = client.get("/favicon.ico")
        assert icon.status_code == 200
        unknown_api = client.get("/api/does-not-exist")
        assert unknown_api.status_code == 404
        assert unknown_api.json()["error"]["code"] == "NOT_FOUND"


def test_static_security_headers(db: Database, config: Config, clock: Any) -> None:
    dist = config.web_dist
    dist.mkdir(parents=True)
    (dist / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    client = TestClient(create_app(config, db, clock))
    with client:
        response = client.get("/")
        assert response.headers["X-Content-Type-Options"] == "nosniff"
        assert response.headers["X-Frame-Options"] == "DENY"
        assert response.headers["X-Request-Id"].startswith("req_")
