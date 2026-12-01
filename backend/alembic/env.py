
from alembic import context
from app import models  # noqa: F401  (register tables)
from app.config import get_settings
from app.database import Base, build_engine

config = context.config
target_metadata = Base.metadata


def run_migrations_online() -> None:
    # Tests may hand in a live connection; otherwise build from settings.
    connection = config.attributes.get("connection")
    if connection is not None:
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        return
    engine = build_engine(get_settings().database_url)
    with engine.connect() as conn:
        context.configure(
            connection=conn,
            target_metadata=target_metadata,
            compare_type=True,
            render_as_batch=conn.dialect.name == "sqlite",
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    raise SystemExit("Offline mode is not supported; run against a database.")
run_migrations_online()
