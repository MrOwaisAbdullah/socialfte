"""Brings the database up to date when the worker starts.

An empty database gets schema.sql. An existing one gets the files in
db/migrations/ it has not had yet, in order. Both happen in one transaction,
so a failure leaves the database as it was.
"""
import logging
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import asyncpg

logger = logging.getLogger("worker.migrate")

DB_DIR = Path(__file__).resolve().parent
LOCK_ID = 7_460_021  # any fixed number: one worker migrates at a time


def _connect_args(url: str) -> dict:
    """asyncpg wants a plain postgresql:// URL and takes ssl as an argument."""
    parts = urlsplit(url.replace("postgresql+asyncpg://", "postgresql://", 1))
    query = dict(parse_qsl(parts.query))
    ssl = query.pop("sslmode", None) in ("require", "verify-ca", "verify-full")
    query.pop("channel_binding", None)
    dsn = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))
    return {"dsn": dsn, **({"ssl": "require"} if ssl else {})}


def migration_files() -> list[Path]:
    return sorted((DB_DIR / "migrations").glob("[0-9]*.sql"))


async def apply(conn: asyncpg.Connection) -> list[str]:
    """Returns the names of the files that were run."""
    async with conn.transaction():
        await conn.execute("SELECT pg_advisory_xact_lock($1)", LOCK_ID)
        fresh = await conn.fetchval("SELECT to_regclass('posts') IS NULL")
        await conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations "
            "(name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())"
        )
        done = {row["name"] for row in await conn.fetch("SELECT name FROM schema_migrations")}
        ran = []
        if fresh:
            await conn.execute((DB_DIR / "schema.sql").read_text(encoding="utf-8"))
            ran.append("schema.sql")
        for path in migration_files():
            if path.name in done:
                continue
            if not fresh:  # schema.sql already includes them
                await conn.execute(path.read_text(encoding="utf-8"))
                ran.append(path.name)
            await conn.execute("INSERT INTO schema_migrations (name) VALUES ($1)", path.name)
        return ran


async def migrate(url: str) -> list[str]:
    conn = await asyncpg.connect(**_connect_args(url))
    try:
        ran = await apply(conn)
    finally:
        await conn.close()
    if ran:
        logger.info("Database updated: %s", ", ".join(ran))
    return ran
