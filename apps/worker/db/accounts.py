"""Each brand's connected accounts.

Tokens are stored in social_accounts, encrypted with CREDENTIAL_KEY. The
environment (META_PAGE_TOKEN and so on) and the old `credentials` table belong
to the first brand only: no other brand can ever publish with them.

Without CREDENTIAL_KEY the first brand keeps using the old table, so an upgrade
does not stop publishing, and no other brand can save a token.

    python -m db.accounts new-key            print a CREDENTIAL_KEY
    python -m db.accounts clear-plaintext    empty the old table once imported
"""
import asyncio
import base64
import hashlib
import json
import logging
import sys
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from nacl.secret import SecretBox
from nacl.utils import random as random_bytes
from sqlalchemy import delete, select

from config import settings
from db.models import FIRST_BRAND, Credential, SocialAccount
from db.session import SessionLocal

logger = logging.getLogger("worker.accounts")


@dataclass
class Account:
    brand_id: uuid.UUID
    platform: str
    external_id: str = ""  # Facebook page id, Instagram user id
    access_token: str | None = field(default=None, repr=False)  # never in logs
    refresh_token: str | None = field(default=None, repr=False)
    expires_at: datetime | None = None
    meta: dict = field(default_factory=dict)
    id: uuid.UUID | None = None  # set when stored in social_accounts
    from_env: bool = False  # expiry unknown, and it cannot be refreshed here


def _box() -> tuple[SecretBox, str] | None:
    if not settings.CREDENTIAL_KEY:
        return None
    key = base64.b64decode(settings.CREDENTIAL_KEY, validate=True)
    if len(key) != SecretBox.KEY_SIZE:
        raise ValueError("CREDENTIAL_KEY must be 32 bytes, base64. Make one with: python -m db.accounts new-key")
    return SecretBox(key), hashlib.sha256(key).hexdigest()[:8]


def encrypt(tokens: dict) -> tuple[str, str]:
    box = _box()
    if box is None:
        raise RuntimeError("CREDENTIAL_KEY is not set, so tokens cannot be stored")
    return base64.b64encode(box[0].encrypt(json.dumps(tokens).encode())).decode(), box[1]


def decrypt(secret: str, key_id: str) -> dict:
    box = _box()
    if box is None or box[1] != key_id:
        raise RuntimeError("This token was stored with a different CREDENTIAL_KEY. Restore it or reconnect the account.")
    return json.loads(box[0].decrypt(base64.b64decode(secret)))


def _from_row(row: SocialAccount) -> Account:
    tokens = decrypt(row.secret_encrypted, row.key_id) if row.secret_encrypted else {}
    return Account(
        brand_id=row.brand_id, platform=row.platform, external_id=row.external_account_id,
        access_token=tokens.get("access_token"), refresh_token=tokens.get("refresh_token"),
        expires_at=row.expires_at, meta=row.meta or {}, id=row.id,
    )


def _from_legacy(row: Credential) -> Account:
    return Account(
        brand_id=FIRST_BRAND, platform=row.platform, access_token=row.access_token,
        refresh_token=row.refresh_token, expires_at=row.expires_at, meta=row.meta or {},
    )


async def _stored(brand_id: uuid.UUID, platform: str) -> Account | None:
    async with SessionLocal() as session:
        row = (await session.execute(
            select(SocialAccount)
            .where(SocialAccount.brand_id == brand_id, SocialAccount.platform == platform,
                   SocialAccount.status == "active")
            .order_by(SocialAccount.updated_at.desc())
            .limit(1)
        )).scalar_one_or_none()
        if row:
            return _from_row(row)
        if brand_id != FIRST_BRAND:
            return None
        legacy = (await session.execute(
            select(Credential).where(Credential.platform == platform)
        )).scalar_one_or_none()
        return _from_legacy(legacy) if legacy else None


async def get_account(brand_id: uuid.UUID, platform: str) -> Account | None:
    """The account `brand_id` publishes to `platform` with, or None."""
    account = await _stored(brand_id, platform)

    # Instagram publishes with the Facebook page's token.
    if platform == "instagram" and (account is None or not account.access_token):
        page = await get_account(brand_id, "facebook")
        if page:
            ig_id = (account.external_id if account else "") or page.meta.get("ig_user_id", "")
            account = Account(brand_id, "instagram", ig_id, page.access_token, expires_at=page.expires_at,
                              meta=page.meta, id=account.id if account else None, from_env=page.from_env)

    if brand_id != FIRST_BRAND:
        return account

    env_id, env_token = {
        "facebook": (settings.META_PAGE_ID, settings.META_PAGE_TOKEN),
        "instagram": (settings.META_IG_USER_ID, settings.META_PAGE_TOKEN),
        "tiktok": ("", settings.TIKTOK_ACCESS_TOKEN),
    }.get(platform, ("", ""))
    if not (env_id or env_token):
        return account
    account = account or Account(brand_id, platform)
    account.external_id = env_id or account.external_id
    if env_token:
        account.access_token, account.expires_at, account.from_env = env_token, None, True
    return account


async def save_account(brand_id: uuid.UUID, platform: str, access_token: str, refresh_token: str | None = None,
                       expires_at: datetime | None = None, meta: dict | None = None,
                       external_id: str | None = None, display_name: str | None = None) -> None:
    now = datetime.now(timezone.utc)
    async with SessionLocal() as session:
        if _box() is None:
            if brand_id != FIRST_BRAND:
                raise RuntimeError("Set CREDENTIAL_KEY before connecting accounts for another brand")
            row = (await session.execute(select(Credential).where(Credential.platform == platform))).scalar_one_or_none()
            if row is None:
                row = Credential(platform=platform)
                session.add(row)
            row.access_token = access_token
        else:
            query = select(SocialAccount).where(SocialAccount.brand_id == brand_id, SocialAccount.platform == platform)
            if external_id is not None:
                query = query.where(SocialAccount.external_account_id == external_id)
            row = (await session.execute(query.order_by(SocialAccount.updated_at.desc()).limit(1))).scalar_one_or_none()
            tokens = decrypt(row.secret_encrypted, row.key_id) if row and row.secret_encrypted else {}
            if row is None:
                row = SocialAccount(brand_id=brand_id, platform=platform, external_account_id=external_id or "")
                session.add(row)
            tokens["access_token"] = access_token
            if refresh_token is not None:
                tokens["refresh_token"] = refresh_token
            row.secret_encrypted, row.key_id = encrypt(tokens)
            row.status = "active"
            if display_name is not None:
                row.display_name = display_name
            refresh_token = None  # kept inside the encrypted secret
        if refresh_token is not None:
            row.refresh_token = refresh_token
        if expires_at is not None:
            row.expires_at = expires_at
        if meta is not None:
            row.meta = meta
        row.updated_at = now
        await session.commit()


async def list_accounts() -> list[Account]:
    """Every stored account, for the token refresh job."""
    async with SessionLocal() as session:
        rows = (await session.execute(select(SocialAccount).where(SocialAccount.status == "active"))).scalars().all()
        legacy = (await session.execute(select(Credential))).scalars().all()
    found = []
    for row in rows:
        try:
            found.append(_from_row(row))
        except Exception as e:
            logger.error("Cannot read the %s account of brand %s: %s", row.platform, row.brand_id, e)
    imported = {a.platform for a in found if a.brand_id == FIRST_BRAND}
    return found + [_from_legacy(c) for c in legacy if c.platform not in imported]


async def connected_platforms(brand_id: uuid.UUID) -> list[str]:
    """Platforms with a login that has not expired. No expiry means it does not expire."""
    now = datetime.now(timezone.utc)
    return list(dict.fromkeys(
        a.platform for a in await list_accounts()
        if a.brand_id == brand_id and (a.expires_at is None or a.expires_at > now)
    ))


def expires_within(account: Account, days: int) -> bool:
    return account.expires_at is not None and account.expires_at <= datetime.now(timezone.utc) + timedelta(days=days)


async def import_legacy() -> int:
    """Copy tokens from the old table into encrypted accounts of the first brand.
    The old rows stay until `clear-plaintext`, so a wrong key loses nothing."""
    if _box() is None:
        logger.warning("CREDENTIAL_KEY is not set. Tokens stay unencrypted in the old table.")
        return 0
    async with SessionLocal() as session:
        legacy = (await session.execute(select(Credential))).scalars().all()
        have = set((await session.execute(
            select(SocialAccount.platform).where(SocialAccount.brand_id == FIRST_BRAND))).scalars().all())
    todo = [c for c in legacy if c.platform not in have and c.access_token]
    for c in todo:
        await save_account(FIRST_BRAND, c.platform, c.access_token, c.refresh_token, c.expires_at, c.meta)
    return len(todo)


async def clear_plaintext() -> int:
    """Delete old rows that have a readable encrypted copy."""
    async with SessionLocal() as session:
        rows = (await session.execute(
            select(SocialAccount).where(SocialAccount.brand_id == FIRST_BRAND))).scalars().all()
        safe = [r.platform for r in rows if _from_row(r).access_token]  # raises on a wrong key
        result = await session.execute(delete(Credential).where(Credential.platform.in_(safe)))
        await session.commit()
        return result.rowcount


def main() -> None:
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command == "new-key":
        print(base64.b64encode(random_bytes(SecretBox.KEY_SIZE)).decode())
    elif command == "clear-plaintext":
        print(f"Removed {asyncio.run(clear_plaintext())} unencrypted rows")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
