"""Shared test setup."""
import pytest


@pytest.fixture(autouse=True)
def _agent_log_to_tmp(tmp_path, monkeypatch):
    """AGENT_LOG.md is the product's runtime log. Tests must not write to it."""
    import audit

    monkeypatch.setattr(audit, "AGENT_LOG_PATH", tmp_path / "AGENT_LOG.md")
