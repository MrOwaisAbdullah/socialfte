"""Accounts: encryption, and which brand may use which token."""
import base64
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock, patch

import pytest

from db import accounts
from db.accounts import Account
from db.models import FIRST_BRAND

OTHER = uuid.uuid4()
KEY = base64.b64encode(b"k" * 32).decode()


@pytest.fixture
def env():
    with patch.object(accounts.settings, "META_PAGE_ID", "env-page"), \
         patch.object(accounts.settings, "META_PAGE_TOKEN", "env-token"), \
         patch.object(accounts.settings, "META_IG_USER_ID", "env-ig"), \
         patch.object(accounts.settings, "TIKTOK_ACCESS_TOKEN", "env-tiktok"):
        yield


def test_tokens_are_encrypted_and_tied_to_the_key():
    with patch.object(accounts.settings, "CREDENTIAL_KEY", KEY):
        secret, key_id = accounts.encrypt({"access_token": "very-secret"})
        assert "very-secret" not in base64.b64decode(secret).decode("latin1")
        assert accounts.decrypt(secret, key_id) == {"access_token": "very-secret"}
    with patch.object(accounts.settings, "CREDENTIAL_KEY", base64.b64encode(b"z" * 32).decode()):
        with pytest.raises(RuntimeError, match="different CREDENTIAL_KEY"):
            accounts.decrypt(secret, key_id)


def test_tokens_never_appear_in_logs():
    assert "very-secret" not in repr(Account(OTHER, "facebook", access_token="very-secret", refresh_token="very-secret"))


@pytest.mark.asyncio
@pytest.mark.parametrize("platform", ["facebook", "instagram", "tiktok", "youtube_shorts"])
async def test_another_brand_never_gets_the_first_brands_token(env, platform):
    with patch.object(accounts, "_stored", AsyncMock(return_value=None)):
        assert await accounts.get_account(OTHER, platform) is None


@pytest.mark.asyncio
async def test_first_brand_uses_the_environment(env):
    with patch.object(accounts, "_stored", AsyncMock(return_value=None)):
        found = await accounts.get_account(FIRST_BRAND, "instagram")
    assert (found.external_id, found.access_token, found.from_env) == ("env-ig", "env-token", True)


@pytest.mark.asyncio
async def test_instagram_uses_its_own_brands_page_token(env):
    page = Account(OTHER, "facebook", "page-2", "token-2", meta={"ig_user_id": "ig-2"})
    with patch.object(accounts, "_stored", AsyncMock(side_effect=lambda b, p: page if p == "facebook" else None)):
        found = await accounts.get_account(OTHER, "instagram")
    assert (found.external_id, found.access_token) == ("ig-2", "token-2")


@pytest.mark.parametrize("days_left,soon", [(3, True), (7, True), (30, False), (-1, True), (None, False)])
def test_expires_within(days_left, soon):
    expires_at = None if days_left is None else datetime.now(timezone.utc) + timedelta(days=days_left, seconds=-5)
    assert accounts.expires_within(Account(OTHER, "facebook", expires_at=expires_at), 7) is soon
