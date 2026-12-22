"""Shared test setup."""
import os
from unittest.mock import AsyncMock, MagicMock

import pytest

# Set before any module reads config, and ahead of .env: tests must never reach a
# real database. tests/test_db_integration.py uses TEST_DATABASE_URL instead.
os.environ["DATABASE_URL"] = "postgresql://user:pass@127.0.0.1:1/none"


@pytest.fixture(autouse=True)
def _isolate_audit(tmp_path, monkeypatch):
    """Audit writes go to a fake database, and AGENT_LOG.md, the product's runtime
    log, to a temporary file."""
    import audit

    session = MagicMock(commit=AsyncMock())
    factory = MagicMock()
    factory.return_value.__aenter__ = AsyncMock(return_value=session)
    factory.return_value.__aexit__ = AsyncMock(return_value=False)
    monkeypatch.setattr(audit, "SessionLocal", factory)
    monkeypatch.setattr(audit, "AGENT_LOG_PATH", tmp_path / "AGENT_LOG.md")


@pytest.fixture
def brand():
    """The first brand, with nothing set beyond what a row always has."""
    from db.models import FIRST_BRAND, Brand

    return Brand(id=FIRST_BRAND, slug="default", name="Test Brand", status="active",
                 show_brand_mark=True, timezone="Asia/Karachi")
