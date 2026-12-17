"""Alembic environment.

Two entry points:
* the app (init_db) passes an open connection via config.attributes;
* the CLI (`alembic upgrade head`) connects using the app's settings.

render_as_batch is required for SQLite, which cannot ALTER constraints in
place; Alembic recreates the table and copies the rows instead.
"""

from __future__ import annotations

from logging.config import fileConfig

from alembic import context
from sqlalchemy.engine import Connection

from app import models  # noqa: F401  (register tables on Base.metadata)
from app.config import load_settings
from app.database import Base, create_db_engine

config = context.config
if config.config_file_name is not None and config.attributes.get("connection") is None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def run_with(connection: Connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
    with context.begin_transaction():
        context.run_migrations()


connection = config.attributes.get("connection")
if connection is not None:
    run_with(connection)
else:
    engine = create_db_engine(load_settings().database_url)
    try:
        with engine.connect() as cli_connection:
            run_with(cli_connection)
    finally:
        engine.dispose()
