"""Web pages a news or number post rests on (FR-020, FR-021). A page is untrusted
data: it is fetched with tight limits, only an excerpt is kept, and nothing in it
is ever treated as an instruction."""
import asyncio
import hashlib
import ipaddress
import logging
import socket
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

import httpx
from sqlalchemy import select, text

from audit import write_audit
from db.models import Source
from db.session import SessionLocal

MAX_BYTES = 1_000_000
EXCERPT = 1500
MAX_REDIRECTS = 3
DEADLINE = 30  # seconds for one page, redirects included
FRESH_DAYS = {"news": 7, "statistic": 365}
SOURCE_TYPES = tuple(FRESH_DAYS)

logger = logging.getLogger("worker.sources")


class Unsafe(ValueError):
    """An address or answer we will not read."""


@dataclass(frozen=True)
class Page:
    title: str
    publisher: str
    published_at: datetime | None
    excerpt: str
    content_hash: str


def _public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    return ip.is_global and not ip.is_multicast


def check_url(url: str) -> None:
    """Only public web addresses, so a link cannot reach the server's own network."""
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise Unsafe("Only http and https web addresses can be read")
    if parts.username or parts.password or parts.port not in (None, 80, 443):
        raise Unsafe("Addresses with a password or an unusual port are not read")
    try:
        found = socket.getaddrinfo(parts.hostname, None)
    except OSError as e:
        raise Unsafe(f"Unknown address {parts.hostname}") from e
    if not found or not all(_public(item[4][0]) for item in found):
        raise Unsafe(f"{parts.hostname} is not a public address")


class _Reader(HTMLParser):
    SKIP = {"script", "style", "nav", "footer", "aside", "form", "noscript"}
    TEXT = {"p", "h1", "h2", "li"}

    def __init__(self):
        super().__init__()
        self.meta: dict[str, str] = {}
        self.title = ""
        self.parts: list[str] = []
        self._skip = self._text = 0
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and attrs.get("content"):
            self.meta[attrs.get("property") or attrs.get("name") or ""] = attrs["content"]
        self._skip += tag in self.SKIP
        self._text += tag in self.TEXT
        self._in_title = tag == "title"

    def handle_endtag(self, tag):
        if tag in self.SKIP:
            self._skip = max(0, self._skip - 1)
        if tag in self.TEXT:
            self._text = max(0, self._text - 1)
        self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif self._text and not self._skip:
            self.parts.append(data)


def _date(text: str | None) -> datetime | None:
    try:
        found = datetime.fromisoformat((text or "").strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    return found if found.tzinfo else found.replace(tzinfo=timezone.utc)


def domain_of(url: str) -> str:
    return (urlsplit(url).hostname or "").removeprefix("www.")


def read_page(url: str, html: str) -> Page:
    reader = _Reader()
    reader.feed(html)
    title = " ".join((reader.meta.get("og:title") or reader.title).split())[:300]
    excerpt = " ".join(" ".join(reader.parts).split())[:EXCERPT]
    if not excerpt:
        raise Unsafe("No readable text on the page")
    return Page(
        title=title,
        publisher=" ".join(reader.meta.get("og:site_name", "").split())[:80] or domain_of(url),
        published_at=_date(reader.meta.get("article:published_time") or reader.meta.get("date")),
        excerpt=excerpt,
        content_hash=hashlib.sha256(f"{title}\n{excerpt}".encode()).hexdigest(),
    )


async def _fetch(url: str, transport=None) -> Page:
    headers = {"user-agent": "SocialFTE/1.0", "accept": "text/html", "accept-encoding": "identity"}
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=False, trust_env=False, transport=transport) as client:
        for _ in range(MAX_REDIRECTS + 1):
            await asyncio.to_thread(check_url, url)  # every hop, not only the first
            async with client.stream("GET", url, headers=headers) as response:
                # The name can resolve differently the second time, so check who answered.
                stream = response.extensions.get("network_stream")
                peer = stream.get_extra_info("server_addr") if stream else None
                if peer and not _public(peer[0]):
                    raise Unsafe("The page was answered from a private address")
                if response.is_redirect:
                    url = urljoin(url, response.headers.get("location", ""))
                    continue
                response.raise_for_status()
                if response.headers.get("content-type", "").split(";")[0].strip() not in ("text/html", "text/plain"):
                    raise Unsafe("Not a web page")
                if response.headers.get("content-encoding", "identity") != "identity":
                    raise Unsafe("Compressed answers are not read")
                body = b""
                async for chunk in response.aiter_bytes():
                    body += chunk
                    if len(body) > MAX_BYTES:
                        raise Unsafe("The page is too large")
                return read_page(url, body.decode(response.charset_encoding or "utf-8", errors="replace"))
        raise Unsafe("Too many redirects")


async def fetch(url: str, transport=None) -> Page:
    return await asyncio.wait_for(_fetch(url, transport), DEADLINE)


def stories(sources: list, content_type: str, now: datetime | None = None) -> list[list]:
    """Groups that are enough to post about: dated, recent, and either one
    primary source or two different publishers' sites."""
    now = now or datetime.now(timezone.utc)
    oldest = now - timedelta(days=FRESH_DAYS[content_type])
    groups: dict[str, list] = {}
    for source in sources:
        if source.status == "ok" and source.published_at and source.published_at >= oldest:
            groups.setdefault((source.story or "").strip().lower() or str(source.id), []).append(source)
    return [g for g in groups.values()
            if any(s.trust == "primary" for s in g) or len({domain_of(s.url) for s in g}) >= 2]


def expiry(group: list, content_type: str) -> datetime:
    return min(s.published_at for s in group) + timedelta(days=FRESH_DAYS[content_type])


def credit(group: list) -> str:
    """For the image and caption. Kept short: the layouts allow 40 characters."""
    first = next((s for s in group if s.trust == "primary"), group[0])
    day = f"{first.published_at:%d %b %Y}"
    name = (first.publisher or domain_of(first.url))[: 40 - len(day) - 2]
    return f"{name}, {day}"


async def fetch_new() -> int:
    """Reads the links the owner added. Returns how many were read."""
    async with SessionLocal() as session:
        rows = list((await session.execute(select(Source).where(Source.status == "new").limit(20))).scalars())
        for row in rows:
            try:
                page = await fetch(row.url)
                row.title, row.publisher = page.title, page.publisher
                row.published_at = row.published_at or page.published_at
                row.excerpt, row.content_hash, row.status = page.excerpt, page.content_hash, "ok"
            except Exception as e:  # one bad link must not stop the rest
                logger.warning("Source %s was not read: %s", row.id, e)
                row.status = "failed"
            row.fetched_at = datetime.now(timezone.utc)
        await session.commit()
    return sum(row.status == "ok" for row in rows)


EXPIRE = text("""
UPDATE posts p SET state = 'rejected', error = 'This news is out of date', updated_at = now()
FROM draft_versions v
WHERE v.post_id = p.id AND p.state IN ('review', 'approved')
  AND v.version = (SELECT MAX(version) FROM draft_versions WHERE post_id = p.id)
  AND (v.content->>'expires_at')::timestamptz < now()
RETURNING p.id
""")


async def read_and_expire() -> None:
    """The half-hourly job: read new links, and take out drafts whose news is old."""
    await fetch_new()
    async with SessionLocal() as session:
        expired = list((await session.execute(EXPIRE)).scalars())
        await session.commit()
    for post_id in expired:
        await write_audit("sources", "draft_expired", str(post_id), {})


async def still_as_read(group: list) -> str | None:
    """Re-check before sending. Returns why the post should wait, or None."""
    for source in group:
        try:
            page = await fetch(source.url)
        except Exception as e:
            return f"A source could not be opened again ({domain_of(source.url)}): {e}"[:300]
        if page.content_hash != source.content_hash:
            return f"A source changed since the draft was written: {domain_of(source.url)}"
    return None
