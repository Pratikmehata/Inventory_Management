import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.config import Settings
from app.database import get_db
from app.main import create_app


def test_health_ok(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "healthy" and r.json()["database"] == "connected"


def test_health_reports_503_without_leaking_details(make_client):
    c = make_client()

    class Broken:
        def execute(self, *a, **k):
            raise OperationalError("SELECT 1", {}, Exception("password=hunter2 host=secret"))

        def close(self):
            pass

    def broken():
        yield Broken()

    c.app.dependency_overrides[get_db] = broken
    r = c.get("/api/health")
    assert r.status_code == 503
    assert r.json()["status"] == "unhealthy"
    assert "hunter2" not in r.text and "secret" not in r.text


def test_db_failure_on_endpoint_is_clean_503(make_client):
    c = make_client()

    class Broken:
        def scalar(self, *a, **k):
            raise OperationalError("x", {}, Exception("secret-dsn"))

        def close(self):
            pass

    def broken():
        yield Broken()

    c.app.dependency_overrides[get_db] = broken
    r = c.get("/api/products")
    assert r.status_code == 503 and "secret-dsn" not in r.text and r.headers["retry-after"]


def test_unhandled_error_is_generic_500_with_request_id(make_client):
    c = make_client()

    @c.app.get("/boom")
    def boom():
        raise RuntimeError("internal detail xyz")

    r = c.get("/boom")
    assert r.status_code == 500
    assert r.json()["detail"] == "Internal server error"
    assert "xyz" not in r.text and r.json()["request_id"]


def test_request_id_roundtrip_and_security_headers(client):
    r = client.get("/api/stats", headers={"X-Request-ID": "abc123"})
    assert r.headers["x-request-id"] == "abc123"
    assert r.headers["x-frame-options"] == "DENY"
    assert r.headers["referrer-policy"] == "no-referrer"


def test_write_requires_api_key_when_configured(make_client):
    c = make_client(api_key="s3cret")
    body = {"name": "A"}
    assert c.post("/api/products", json=body).status_code == 401
    assert c.post("/api/products", json=body, headers={"X-API-Key": "wrong"}).status_code == 401
    ok = c.post("/api/products", json=body, headers={"X-API-Key": "s3cret"})
    assert ok.status_code == 201
    pid = ok.json()["id"]
    assert c.put(f"/api/products/{pid}", json={"quantity": 1}).status_code == 401
    assert c.delete(f"/api/products/{pid}").status_code == 401
    # reads stay public
    assert c.get("/api/products").status_code == 200
    assert c.delete(f"/api/products/{pid}", headers={"X-API-Key": "s3cret"}).status_code == 200


def test_cors_allows_only_configured_origin(make_client):
    c = make_client(cors_origins=["https://app.example.com"])
    good = c.options(
        "/api/products",
        headers={"Origin": "https://app.example.com", "Access-Control-Request-Method": "POST"},
    )
    assert good.headers.get("access-control-allow-origin") == "https://app.example.com"
    bad = c.options(
        "/api/products",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in bad.headers


def test_wildcard_cors_rejected_in_production():
    with pytest.raises(RuntimeError):
        create_app(Settings(environment="production", cors_origins=["*"], database_url="sqlite://"))


def test_docs_disabled_in_production():
    app = create_app(Settings(environment="production", cors_origins=["https://x.io"], database_url="sqlite://"))
    c = TestClient(app)
    assert c.get("/docs").status_code == 404 and c.get("/openapi.json").status_code == 404


def test_rate_limit_returns_429_then_recovers_health_exempt(engine):
    app = create_app(Settings(environment="test", rate_limit_per_minute=3, database_url="sqlite://"))
    c = TestClient(app)
    codes = [c.get("/").status_code for _ in range(5)]
    assert codes[:3] == [200, 200, 200] and codes[3:] == [429, 429]
    assert c.get("/").headers["retry-after"].isdigit()
    assert c.get("/api/health").status_code != 429  # health probes are exempt


def test_validation_error_shape(client):
    r = client.post("/api/products", json={"name": "ok", "quantity": -5})
    body = r.json()
    assert r.status_code == 422
    assert body["errors"][0]["field"] == "quantity" and "quantity" in body["detail"]
