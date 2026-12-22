"""A blind comparison sheet: recent drafts from the old and new engine, shuffled
and unlabelled. Which is which goes to a separate key file.

    uv run python -m scripts.scoring_sheet <brand-slug> sheet.html
"""
import asyncio
import html
import random
import sys
from pathlib import Path

from sqlalchemy import select

from db.models import Brand, Post
from db.session import SessionLocal

PER_ENGINE = 10
QUESTIONS = ["Stops the scroll", "Clear message", "Craft", "Fits the brand"]


def page(images: list[str]) -> str:
    cards = "".join(
        f"<section><h2>{n}</h2><img src='{html.escape(url, quote=True)}' alt='Draft {n}'>"
        + "".join(f"<label>{q} <select><option></option>{''.join(f'<option>{s}</option>' for s in range(1, 6))}"
                  "</select></label>" for q in QUESTIONS)
        + "</section>"
        for n, url in enumerate(images, 1)
    )
    return ("<!doctype html><meta charset='utf-8'><meta name='viewport' content='width=device-width'>"
            "<title>Blind scoring</title><style>body{font-family:system-ui;max-width:420px;margin:auto;padding:16px}"
            "img{width:100%}label{display:flex;justify-content:space-between;padding:6px 0}</style>"
            f"<h1>Score each from 1 to 5</h1>{cards}")


async def main(slug: str, out: str) -> None:
    async with SessionLocal() as session:
        brand = (await session.execute(select(Brand).where(Brand.slug == slug))).scalar_one()
        found = []
        for is_test in (False, True):
            posts = (await session.execute(
                select(Post).where(Post.brand_id == brand.id, Post.is_test.is_(is_test), Post.render_url.is_not(None),
                                   Post.format.in_(["image", "carousel"]))
                .order_by(Post.created_at.desc()).limit(PER_ENGINE)
            )).scalars().all()
            found += [(p.render_url, "new" if is_test else "current") for p in posts]
    random.shuffle(found)
    Path(out).write_text(page([url for url, _ in found]), encoding="utf-8")
    Path(out).with_suffix(".key.txt").write_text(
        "".join(f"{n}: {engine}\n" for n, (_, engine) in enumerate(found, 1)), encoding="utf-8")
    print(f"{len(found)} drafts written to {out}. Open the key only after scoring.")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit("Give a brand slug and an output file")
    asyncio.run(main(*sys.argv[1:]))
