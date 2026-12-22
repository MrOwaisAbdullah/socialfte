import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from publishers import meta


def graph(seen: list):
    def reply(request: httpx.Request) -> httpx.Response:
        fields = dict(httpx.QueryParams(request.content.decode())) if request.content else {}
        seen.append((request.method, request.url.path.split("/", 2)[-1], fields))
        return httpx.Response(200, json={"id": f"id{len(seen)}", "status_code": "FINISHED"})
    real = httpx.AsyncClient
    return lambda **kwargs: real(transport=httpx.MockTransport(reply))


@pytest.fixture
def quiet():
    with patch.object(meta, "_get_page_token", AsyncMock(return_value="t")), \
         patch.object(meta, "_write_audit", AsyncMock()):
        yield


@pytest.mark.asyncio
async def test_instagram_carousel_keeps_slide_order(quiet):
    seen: list = []
    with patch.object(meta.httpx, "AsyncClient", graph(seen)):
        await meta.post_ig_carousel("ig", ["a", "b"], "Words", account=SimpleNamespace())
    assert [f.get("image_url") for _, _, f in seen[:2]] == ["a", "b"]
    assert seen[2][2]["children"] == "id1,id2" and seen[2][2]["caption"] == "Words"
    assert seen[-1][1].endswith("media_publish") and seen[-1][2]["creation_id"] == "id3"


@pytest.mark.asyncio
async def test_facebook_carousel_uploads_unpublished_then_posts_once(quiet):
    seen: list = []
    with patch.object(meta.httpx, "AsyncClient", graph(seen)):
        await meta.post_carousel("page", ["a", "b"], "Words", account=SimpleNamespace())
    assert [f["published"] for _, _, f in seen[:2]] == ["false", "false"]
    assert seen[2][1].endswith("feed")
    assert json.loads(seen[2][2]["attached_media[1]"]) == {"media_fbid": "id2"}
