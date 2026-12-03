"""Database engine, session factory and the request-scoped session dependency."""

from __future__ import annotations

import os
from collections.abc import Generator

from sqlalchemy import MetaData, create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import NullPool

from .config import get_settings

settings = get_settings()

_connect_args: dict = {}
_engine_kwargs: dict = {"echo": settings.database_echo, "future": True}

if settings.database_url.startswith("sqlite"):
    # Test / local single-file usage only.
    _connect_args = {"check_same_thread": False}
else:
    _engine_kwargs["pool_pre_ping"] = True

# Serverless platforms recycle the process per invocation: a pool would leak
# connections against the database's connection limit. One connection per
# request, closed at the end, is the correct shape there.
_pool_mode = settings.database_pool_mode.lower()
if _pool_mode == "null" or os.environ.get("VERCEL"):
    _engine_kwargs["poolclass"] = NullPool

engine = create_engine(settings.database_url, connect_args=_connect_args, **_engine_kwargs)

SessionLocal = sessionmaker(
    bind=engine, autoflush=False, autocommit=False, expire_on_commit=False, class_=Session
)


class Base(DeclarativeBase):
    """Declarative base for all ORM models.

    When ``DATABASE_SCHEMA`` is set, every table is created in and queried from
    that schema, so the app can share a database with other applications
    without touching their objects.
    """

    metadata = MetaData(schema=settings.database_schema or None)


def get_db() -> Generator[Session, None, None]:
    """Yield a session, roll back on error, always close."""
    db = SessionLocal()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def apply_rls_context(db: Session, user_id: str) -> None:
    """Publish the authenticated identity to Postgres row level security.

    Policies in migrations/001_init.sql compare ``user_id`` against
    ``current_setting('app.current_user_id')``.

    The value is set at *transaction* scope (``is_local=true``), which is the
    only scope that survives a connection pooler in transaction mode (Supabase
    port 6543, pgbouncer). A transaction-scoped setting is discarded by
    ``commit()``, so ``_reapply_rls_after_commit`` re-publishes it before the
    next statement of the same request (``db.refresh`` and friends).
    """
    if db.get_bind().dialect.name != "postgresql":
        return
    db.info["rls_user_id"] = str(user_id)
    db.execute(text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": str(user_id)})


def clear_rls_context(db: Session) -> None:
    db.info.pop("rls_user_id", None)
    if db.get_bind().dialect.name != "postgresql":
        return
    db.execute(text("SELECT set_config('app.current_user_id', '', true)"))


def _republish_rls(session: Session) -> None:
    user_id = session.info.get("rls_user_id")
    if not user_id:
        return
    try:
        if session.bind is not None and session.bind.dialect.name == "postgresql":
            session.execute(
                text("SELECT set_config('app.current_user_id', :uid, true)"), {"uid": user_id}
            )
    except Exception:  # never break a commit because of the identity hint
        pass


@event.listens_for(SessionLocal, "after_commit")
def _reapply_rls_after_commit(session: Session) -> None:  # pragma: no cover - Postgres only
    _republish_rls(session)


@event.listens_for(SessionLocal, "after_soft_rollback")
def _reapply_rls_after_rollback(session: Session, _previous_transaction) -> None:  # pragma: no cover
    _republish_rls(session)
