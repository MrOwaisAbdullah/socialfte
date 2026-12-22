"""Fetching web pages: only public addresses, small pages, and the page is data."""
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import httpx
import pytest

from engine import sources, writer
from engine.guard import check
from engine.packs import PACKS

PUBLIC = "http://93.184.216.34/story"
NOW = datetime(2026, 12, 20, tzinfo=timezone.utc)

PAGE = """<html><head><title>x</title><meta property="og:title" content="Road plan approved">
<meta property="article:published_time" content="2026-12-18T09:00:00Z"></head><body>
<nav><li>Menu</li></nav><script>var p = "<p>no</p>"</script>
<p>The council approved the new road plan on Friday after a long debate among its members.</p></body></html>"""


def serve(body=PAGE, status=200, headers=None):
    return httpx.MockTransport(lambda request: httpx.Response(
        status, headers={"content-type": "text/html", **(headers or {})}, content=body.encode()))


@pytest.mark.parametrize("url", [
    "http://127.0.0.1/", "http://10.0.0.5/", "http://169.254.169.254/latest/meta-data", "http://[::1]/",
    "http://192.168.1.1/", "file:///etc/passwd", "ftp://93.184.216.34/", "http://user:pw@93.184.216.34/",
    "http://93.184.216.34:5432/",
])
def test_private_and_odd_addresses_are_refused(url):
    with pytest.raises(sources.Unsafe):
        sources.check_url(url)


@pytest.mark.asyncio
async def test_a_page_is_read_without_its_menus_and_scripts():
    page = await sources.fetch(PUBLIC, serve())
    assert page.title == "Road plan approved"
    assert page.published_at == datetime(2026, 12, 18, 9, tzinfo=timezone.utc)
    assert page.excerpt.startswith("The council approved") and "Menu" not in page.excerpt


@pytest.mark.asyncio
async def test_a_redirect_to_a_private_address_is_refused():
    with pytest.raises(sources.Unsafe):
        await sources.fetch(PUBLIC, serve(status=302, headers={"location": "http://127.0.0.1/admin"}))


@pytest.mark.parametrize("transport", [
    serve("<p>" + "x" * (sources.MAX_BYTES + 1) + "</p>"),
    serve(headers={"content-type": "application/pdf"}),
    serve("<html></html>"),
])
@pytest.mark.asyncio
@pytest.mark.asyncio
async def test_pages_that_are_too_big_not_web_pages_or_empty_are_refused(transport):
    with pytest.raises(sources.Unsafe):
        await sources.fetch(PUBLIC, transport)


def source(url="https://a.example/1", trust="other", story="road", days=1, status="ok", excerpt="", publisher="A"):
    return SimpleNamespace(id=uuid.uuid4(), url=url, trust=trust, story=story, status=status, excerpt=excerpt,
                           title="", publisher=publisher, published_at=NOW - timedelta(days=days) if days is not None else None)


def test_news_needs_one_primary_or_two_publishers():
    def enough(*given):
        return len(sources.stories(list(given), "news", NOW))

    assert enough(source()) == 0
    assert enough(source(), source("https://www.a.example/2")) == 0  # the same publisher twice
    assert enough(source(), source("https://b.example/2")) == 1
    assert enough(source(trust="primary")) == 1
    assert enough(source(trust="primary", days=8)) == 0  # stale
    assert enough(source(trust="primary", days=None)) == 0  # undated
    assert enough(source(trust="primary", status="failed")) == 0


def test_a_page_supports_numbers_but_never_claim_words():
    page = ["Sales rose 12 percent. Free and guaranteed for all."]
    assert check({"headline": "Sales rose 12%"}, [], sources=page) == []
    assert {v.rule for v in check({"headline": "Free entry, guaranteed results"}, [], sources=page)} >= {
        "unsupported_claim", "guaranteed_outcome"}


def test_copying_the_article_is_rejected():
    text = "The council approved the new road plan on Friday after a long debate"
    message = writer.Message(
        headline="Road plan approved", emphasis=[], support=text, body_points=[], cta="Read more", eyebrow="",
        left_title="", right_title="", left=[], right=[], point_icons=[], video_title="Road plan", hashtags=[],
        alt_text="A card about a road plan", claims=[],
        caption=writer.Captions(instagram="a", facebook="a", tiktok="a", youtube_shorts="a"))
    found = writer.problems(message, [], PACKS["news"], sources=[source(excerpt=text)])
    assert any("copies the source" in problem for problem in found)


@pytest.mark.asyncio
async def test_a_changed_source_holds_the_post(monkeypatch):
    first = await sources.fetch(PUBLIC, serve())
    changed = await sources.fetch(PUBLIC, serve(PAGE.replace("approved", "rejected")))
    row = source(PUBLIC)
    row.content_hash = first.content_hash

    async def answer(url, transport=None):
        return changed

    monkeypatch.setattr(sources, "fetch", answer)
    assert "changed" in await sources.still_as_read([row])
