import sqlite3
import subprocess
import sys
from pathlib import Path

import pytest

from app.config import Settings
from app.database import normalize_database_url

BACKEND = Path(__file__).resolve().parent.parent


@pytest.mark.parametrize(
    "raw,expected_prefix",
    [
        ("postgres://u:p@h:5432/d", "postgresql+psycopg2://u:p@h:5432/d"),
        ("postgresql://u:p@h/d", "postgresql+psycopg2://u:p@h/d"),
        ("sqlite:///./x.db", "sqlite:///./x.db"),
    ],
)
def test_normalize_database_url(raw, expected_prefix):
    assert normalize_database_url(raw) == expected_prefix


def test_encoded_password_survives_normalization():
    out = normalize_database_url("postgres://user:p%40ss%2Fword@h/d")
    from sqlalchemy.engine import make_url

    assert make_url(out).password == "p@ss/word"


def test_cors_origins_parsed_from_env_string(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://a.io, https://b.io")
    assert Settings().cors_origins == ["https://a.io", "https://b.io"]


def test_blank_api_key_means_disabled(monkeypatch):
    monkeypatch.setenv("API_KEY", "")
    assert Settings().api_key is None


def _alembic(db: Path, *args: str):
    import os

    env = {**os.environ, "DATABASE_URL": f"sqlite:///{db}"}
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args], cwd=BACKEND, env=env, capture_output=True, text=True
    )


def test_migrations_fresh_database(tmp_path):
    db = tmp_path / "fresh.db"
    r = _alembic(db, "upgrade", "head")
    assert r.returncode == 0, r.stderr
    cols = {row[1] for row in sqlite3.connect(db).execute("PRAGMA table_info(products)")}
    assert {"id", "name", "category", "quantity", "price", "created_at", "updated_at"} <= cols
    assert _alembic(db, "downgrade", "0001").returncode == 0
    assert _alembic(db, "upgrade", "head").returncode == 0


def test_migrations_upgrade_legacy_v1_database_preserves_and_repairs_data(tmp_path):
    """Simulate the production DB created by v1 `create_all`, with dirty rows."""
    db = tmp_path / "legacy.db"
    con = sqlite3.connect(db)
    con.executescript(
        """
        CREATE TABLE products (
            id INTEGER PRIMARY KEY, name VARCHAR(100) NOT NULL, category VARCHAR(50),
            quantity INTEGER, price FLOAT, created_at DATETIME);
        CREATE INDEX ix_products_id ON products (id);
        INSERT INTO products VALUES (1,'Good','Tools',4,9.99,'2026-01-01 10:00:00');
        INSERT INTO products VALUES (2,'Nulls',NULL,NULL,NULL,NULL);
        INSERT INTO products VALUES (3,'Negative','X',-5,-2.5,'2026-01-02 10:00:00');
        """
    )
    con.commit()
    con.close()

    r = _alembic(db, "upgrade", "head")
    assert r.returncode == 0, r.stderr
    rows = {
        r[0]: r
        for r in sqlite3.connect(db).execute(
            "SELECT id,name,category,quantity,price,created_at IS NOT NULL,updated_at IS NOT NULL FROM products"
        )
    }
    assert rows[1][1:5] == ("Good", "Tools", 4, 9.99)
    assert rows[2][2:5] == ("General", 0, 0)
    assert rows[3][3:5] == (0, 0)
    assert all(r[5] and r[6] for r in rows.values())


def test_models_match_migrations(tmp_path):
    """Alembic autogenerate must see no drift between ORM models and migrations."""
    db = tmp_path / "drift.db"
    assert _alembic(db, "upgrade", "head").returncode == 0
    from alembic.autogenerate import compare_metadata
    from alembic.migration import MigrationContext
    from sqlalchemy import create_engine

    from app.database import Base

    with create_engine(f"sqlite:///{db}").connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn, opts={"compare_type": True}), Base.metadata)
    assert diff == [], diff
