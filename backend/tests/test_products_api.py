import pytest


def make(client, **kw):
    body = {"name": "Widget", "category": "Tools", "quantity": 5, "price": 2.5, **kw}
    r = client.post("/api/products", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def test_create_returns_full_shape(client):
    p = make(client)
    assert set(p) == {"id", "name", "category", "quantity", "price", "created_at", "updated_at"}
    assert p["price"] == 2.5 and isinstance(p["price"], float)
    assert p["created_at"].endswith("Z")


def test_defaults_applied(client):
    r = client.post("/api/products", json={"name": "Bare"})
    assert r.status_code == 201
    assert (r.json()["category"], r.json()["quantity"], r.json()["price"]) == ("General", 0, 0.0)


def test_name_is_trimmed(client):
    assert make(client, name="  Padded  ")["name"] == "Padded"


@pytest.mark.parametrize(
    "body",
    [
        {"name": "   "},
        {"name": ""},
        {"name": "x" * 101},
        {"name": "ok", "quantity": -1},
        {"name": "ok", "price": -0.01},
        {"name": "ok", "quantity": 10**30},
        {"name": "ok", "quantity": 1.5},
        {"name": "ok", "price": 1.234},
        {"name": "ok", "price": 10**15},
        {"name": "ok", "category": "   "},
        {"name": "ok", "unknown_field": 1},
        {},
    ],
)
def test_create_rejects_invalid(client, body):
    r = client.post("/api/products", json=body)
    assert r.status_code == 422, r.text
    assert "detail" in r.json() and "request_id" in r.json()


def test_get_update_delete_lifecycle(client):
    p = make(client)
    pid = p["id"]
    assert client.get(f"/api/products/{pid}").json()["name"] == "Widget"

    r = client.put(f"/api/products/{pid}", json={"quantity": 9})
    assert r.status_code == 200
    assert r.json()["quantity"] == 9 and r.json()["name"] == "Widget"  # partial update

    assert client.delete(f"/api/products/{pid}").status_code == 200
    assert client.get(f"/api/products/{pid}").status_code == 404
    assert client.delete(f"/api/products/{pid}").status_code == 404


def test_update_rejects_null_and_unknown_and_missing(client):
    pid = make(client)["id"]
    assert client.put(f"/api/products/{pid}", json={"name": None}).status_code == 422
    assert client.put(f"/api/products/{pid}", json={"id": 7}).status_code == 422
    assert client.put("/api/products/99999", json={"quantity": 1}).status_code == 404


def test_update_bumps_updated_at(client):
    p = make(client)
    import time

    time.sleep(0.01)
    q = client.put(f"/api/products/{p['id']}", json={"price": 3}).json()
    assert q["updated_at"] >= p["updated_at"] and q["created_at"] == p["created_at"]


def test_non_integer_id_is_422_not_500(client):
    assert client.get("/api/products/abc").status_code == 422


def test_list_pagination_search_filter_and_total_header(client):
    for i in range(7):
        make(client, name=f"Item {i}", category="A" if i % 2 else "B")
    make(client, name="100%_sure", category="C")

    r = client.get("/api/products", params={"limit": 3})
    assert len(r.json()) == 3 and r.headers["X-Total-Count"] == "8"
    r2 = client.get("/api/products", params={"limit": 3, "skip": 6})
    assert len(r2.json()) == 2

    r = client.get("/api/products", params={"category": "A"})
    assert r.headers["X-Total-Count"] == "3"
    r = client.get("/api/products", params={"q": "item 1"})
    assert [p["name"] for p in r.json()] == ["Item 1"]
    # LIKE wildcards in user input are treated literally
    assert len(client.get("/api/products", params={"q": "%"}).json()) == 1
    assert len(client.get("/api/products", params={"q": "_"}).json()) == 1
    assert client.get("/api/products", params={"limit": 0}).status_code == 422
    assert client.get("/api/products", params={"skip": -1}).status_code == 422


def test_limit_is_capped(client):
    for i in range(3):
        make(client, name=f"n{i}")
    assert len(client.get("/api/products", params={"limit": 10_000}).json()) == 3


def test_newest_first(client):
    a, b = make(client, name="a"), make(client, name="b")
    ids = [p["id"] for p in client.get("/api/products").json()]
    assert ids == [b["id"], a["id"]]


def test_stats(client):
    assert client.get("/api/stats").json()["total_products"] == 0
    make(client, quantity=2, price=1.10)
    make(client, quantity=3, price=0.20)
    s = client.get("/api/stats").json()
    assert (s["total_products"], s["total_quantity"]) == (2, 5)
    assert s["total_inventory_value"] == 2.80  # exact: no float drift
    assert s["database_type"] == "Sqlite"


def test_sql_injection_attempts_are_inert(client):
    make(client, name="safe")
    for payload in ["' OR '1'='1", "x'; DROP TABLE products;--"]:
        client.get("/api/products", params={"q": payload, "category": payload})
        make(client, name=payload)
    assert client.get("/api/stats").json()["total_products"] == 3


def test_xss_payload_stored_verbatim_as_data(client):
    p = make(client, name="<script>alert(1)</script>")
    assert client.get(f"/api/products/{p['id']}").json()["name"] == "<script>alert(1)</script>"
    assert client.get("/api/products").headers["x-content-type-options"] == "nosniff"
