"""Pytest fixtures: isolated SQLite database + FastAPI test client.

Environment is configured before the app package is imported so that
``get_settings()`` picks up the test values.
"""

from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

_TMP = Path(tempfile.mkdtemp(prefix="aegis-tests-"))

os.environ["ENVIRONMENT"] = "testing"
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP / 'test.db'}"
os.environ["AUTO_CREATE_TABLES"] = "true"
os.environ["DEV_MODE"] = "true"
os.environ["COOKIE_SECURE"] = "false"
os.environ["JWT_SECRET"] = "test-secret-value-not-for-production-use-only"
os.environ["ACCESS_TOKEN_MINUTES"] = "15"
os.environ["AUTH_RATE_LIMIT"] = "2000"
os.environ["GLOBAL_RATE_LIMIT"] = "5000"
os.environ["MAX_FAILED_LOGINS"] = "3"
os.environ["LOCKOUT_MINUTES"] = "1"


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.database import Base, engine
    from app.main import app

    Base.metadata.create_all(bind=engine)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def other_client():
    """A second, cookie-independent client (simulates another browser)."""
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client
