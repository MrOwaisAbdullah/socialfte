"""Daily batch composer — Week 4, US3.

Picks non-repeating asset + template pairs, generates captions via the caption agent,
embeds them and anti-repeat checks them, calls the render endpoint, and writes posts
in state='review' to the approval queue. Runs on COMPOSE_BATCH_CRON (default daily
at 04:00).

spec.md SC-001: A full day's draft posts with zero manual photo/template/caption selection.
"""
import asyncio
import logging
import random
import uuid
from datetime import datetime, time, timedelta, timezone

import httpx
from sqlalchemy import func, select, update

from audit import write_audit
from brain.base import embed
from brain import usage
from brain.composer import write_caption
from brain.profile import brand_profile
from composer import anti_repeat
from config import settings
from db.brands import label, list_brands, timezone_of
from db.models import FIRST_BRAND, Asset, Brand, BrandSchedule, Concept, Post, Template
from db.session import SessionLocal
from job_runs import current_trigger
from jobs.dispatch_render import dispatch_video_render
from notify.discord import send

logger = logging.getLogger("worker.compose_batch")

TARGET_BATCH_SIZE = 5
MAX_ASSET_TEMPLATE_COMBOS = TARGET_BATCH_SIZE * 3

# Formats each platform actually supports — Facebook and Instagram accept
# either an image or a video post; YouTube Shorts and TikTok are video-only.
# Was a fixed one-format-per-platform map (facebook always "video", instagram
# always "image"), which doesn't match reality and also caused the platform
# round-robin bug: a platform whose single fixed format kept failing had
# nowhere else to go.
PLATFORM_FORMATS: dict[str, list[str]] = {
    "facebook": ["image", "video"],
    "instagram": ["image", "video"],
    "youtube_shorts": ["short"],
    "tiktok": ["video"],
}

VIDEO_FORMATS = {"video", "short", "reel"}

# Must match TEMPLATE_REGISTRY in apps/dashboard/components/templates/registry.ts
# (tests/test_template_props.py checks). Other templates exist only as videos.
STILL_TEMPLATES = {
    "hero", "price-card", "set-breakdown", "quote", "before-after", "carousel-slide",
    "bold-headline", "exclusive-badge", "light-circle-frame", "sweet-dreams",
}

# These need a real price or a second photo, which nothing records yet. The old
# code filled the gap with a colour name or the headline. Off until facts exist.
NEEDS_FACTS = {"price-card", "set-breakdown", "before-after"}


def _choose_format(platform: str) -> str:
    """Pick a format for `platform`. Platforms with only one supported
    format always use it; Facebook/Instagram (both) are chosen by weighted
    random — settings.IMAGE_POST_RATIO fraction of the time image, the rest
    video — so the mix is configurable without hardcoding either format."""
    formats = PLATFORM_FORMATS.get(platform, ["image"])
    if len(formats) == 1:
        return formats[0]
    return "image" if random.random() < settings.IMAGE_POST_RATIO else "video"


async def _pick_distinct_images(primary_asset: Asset, count: int) -> list[str]:
    """Pick up to `count-1` distinct asset URLs (excluding the primary asset).
    Favors underused assets (times_used ASC, random tiebreak) to rotate
    through the catalog. Returns URLs (R2_PUBLIC_URL/r2_key). May return
    fewer than requested if the catalog is small.

    Was `created_at DESC` as the tiebreak — with a large batch of assets
    all at times_used=0, that's deterministic upload order, so a
    multi-image composition (BentoReel, etc.) kept picking the same
    handful of most-recently-uploaded assets, which for a bulk upload of
    the same item in different variants meant near-duplicate images side
    by side. `func.random()` keeps the times_used priority but randomizes
    which of the tied assets comes first."""
    if count <= 1:
        return []
    async with SessionLocal() as session:
        others = (
            await session.execute(
                select(Asset)
                .where(
                    Asset.brand_id == primary_asset.brand_id,
                    Asset.id != primary_asset.id,
                    Asset.reject_reason.is_(None),
                    Asset.kind != "clip",
                )
                .order_by(Asset.times_used.asc(), func.random())
                .limit(count - 1)
            )
        ).scalars().all()
    urls = [
        f"{settings.R2_PUBLIC_URL}/{asset.r2_key}"
        for asset in others
        if asset.r2_key
    ]
    return urls

# Enhanced template mapping with new compositions
# Provides better variety: glassmorphism, cinematic, grid layouts, bento grids
VIDEO_COMPOSITION_MAP = {
    "hero": "HeroReveal",              # Classic Ken Burns zoom
    "premium-hero": "CinematicReveal",   # Film-inspired letterbox reveal
    "price-card": "PriceReveal",        # Hook + growing bar reveal
    "set-breakdown": "SetReveal",       # Wardrobe door reveal
    "showcase": "ShowcaseCard",         # Glassmorphism premium card
    "grid-layout": "DynamicGrid",       # Modern grid with animated cells
    "quote": "FabricDetail",            # Slow pan across close-up
    "before-after": "FabricDetail",     # Quality proof detail shot
    "carousel-slide": "HeroReveal",     # Carousel format hero
    "lifestyle": "LifestyleFrame",       # Warm room context frame
    "detail-focus": "DetailFocus",       # Circular reveal detail shot
    "product-split": "ProductSplit",     # Split-screen editorial layout
    "bento-gallery": "BentoGallery",     # Square bento grid with mixed cells
    "bento-reel": "BentoReel",          # Portrait bento grid for reels
    "bold-headline": "HeroReveal",       # Two-tone headline + Ken Burns zoom
    "exclusive-badge": "PromoHighlight",  # Built for this exact eyebrow+badge aesthetic
    "light-circle-frame": "DetailFocus",  # "Circular reveal detail shot" matches directly
    "sweet-dreams": "LifestyleFrame",     # Warm bedroom lifestyle context frame
    "shader-dissolve": "ShaderDissolve",  # Cross-fade between product angles, edge glow + dissolve
    "card-converge": "CardConverge",      # Scattered cards converge — set-breakdown-style multi-piece reveal
}


async def _build_brand_tokens(brand: Brand) -> dict:
    """Brand payload for the render endpoint and the caption prompt. A field the
    brand has not set falls back to the installation's BRAND_* settings for the
    first brand only: another brand must never show the first one's name, phone
    or colours."""
    first = brand.id == FIRST_BRAND

    def field(value, env_value, neutral=""):
        if value not in (None, ""):
            return value
        return env_value if first else neutral

    return {
        "id": str(brand.id),
        "profile": brand_profile(brand),
        "colors": {
            "primary": field(brand.primary_color, settings.BRAND_PRIMARY_COLOR, "#1f2937"),
            "accent": field(brand.accent_color, settings.BRAND_ACCENT_COLOR, "#d97706"),
            "light": field(brand.light_color, settings.BRAND_LIGHT_COLOR, "#f8fafc"),
            "dark": field(brand.dark_color, settings.BRAND_DARK_COLOR, "#111827"),
            "muted": field(brand.muted_color, settings.BRAND_MUTED_COLOR, "#6b7280"),
            "secondary": field(brand.secondary_color, settings.BRAND_SECONDARY_COLOR, "#b91c1c"),
            "ink": field(brand.ink_color, settings.BRAND_INK_COLOR, "#111111"),
        },
        "fonts": {
            "heading": field(brand.font_heading, settings.BRAND_FONT_HEADING, "Georgia, serif"),
            "body": field(brand.font_body, settings.BRAND_FONT_BODY, "Helvetica, Arial, sans-serif"),
        },
        "wordmark": field(brand.name, settings.BRAND_NAME, brand.slug),
        "logoUrl": field(brand.logo_url, settings.BRAND_LOGO_URL) or None,
        "socialHandle": field(brand.social_handle, settings.BRAND_SOCIAL_HANDLE) or None,
        "showBrandMark": brand.show_brand_mark,
        "language": field(brand.caption_language, settings.CAPTION_LANGUAGE) or None,
        # None means the caption leaves that line out, never an invented number.
        "phone": field(brand.phone, settings.BRAND_PHONE) or None,
        "website": field(brand.website, settings.BRAND_WEBSITE) or None,
    }


def _build_image_props(template_slug: str, image_url: str, caption_text: str, headline: str) -> dict:
    """Mirrors _build_video_props below — was sending {"caption": ..., "assetImageUrl": ...}
    unconditionally, which matches none of registry.ts's actual requiredProps for any
    template, so every still-image render 400'd on validateTemplateProps before this fix.
    Maps to each template's real required props (registry.ts). Templates that need
    facts we do not have (NEEDS_FACTS) are refused, never given invented values.

    `headline` is the caption agent's dedicated 2-5 word overlay text
    (brain/composer.py's write_caption) — was `caption_text.splitlines()[0][:80]`,
    a truncated sentence fragment of the full caption rather than a real headline."""
    if template_slug in NEEDS_FACTS:
        raise ValueError(f"{template_slug} needs facts this pipeline does not have")
    if template_slug == "quote":
        # The quote template renders a short quote as image text — use
        # the headline (2-8 words), NOT the full caption (which includes
        # hashtags and would render as a wall of text on the image).
        return {"quote": headline, "thumbnailUrl": image_url}
    # hero, carousel-slide, and any unregistered slug (render route itself
    # rejects unknown templateIds, so this is just the sane default shape).
    return {"imageUrl": image_url, "headline": headline}


def _build_video_props(composition_id: str, image_url: str, headline: str, extra_image_urls: list[str] | None = None) -> dict:
    """Minimal, functional prop set per composition. `headline` is the caption
    agent's dedicated 2-5 word overlay text (see _build_image_props above) —
    previously derived from the caption's first line truncated at 80 chars."""
    props: dict = {"imageUrl": image_url}
    # Assign multiple images for compositions that support them (BentoReel, etc.)
    if extra_image_urls:
        if len(extra_image_urls) >= 1:
            props["secondaryImage"] = extra_image_urls[0]
        if len(extra_image_urls) >= 2:
            props["thirdImage"] = extra_image_urls[1]
        if len(extra_image_urls) >= 3:
            props["fourthImage"] = extra_image_urls[2]
        if len(extra_image_urls) >= 4:
            props["fifthImage"] = extra_image_urls[3]
    if composition_id == "HeroReveal":
        props["headline"] = headline
    elif composition_id == "PriceReveal":
        raise ValueError("PriceReveal needs a real price")
    elif composition_id == "FabricDetail":
        props["qualityClaim"] = headline
    elif composition_id == "SetReveal":
        props["setName"] = headline
        props["bundlePrice"] = ""
    elif composition_id == "BentoReel":
        props["productName"] = headline
    elif composition_id == "DetailFocus":
        # detailName is required with no in-component default — was entirely
        # unhandled here, so any "detail-focus"/"light-circle-frame" video
        # post rendered with detailName undefined.
        props["detailName"] = headline
    elif composition_id == "LifestyleFrame":
        props["roomName"] = headline
    elif composition_id == "PromoHighlight":
        props["headline"] = headline
    elif composition_id == "DynamicGrid":
        props["productName"] = headline
    elif composition_id == "ShowcaseCard":
        props["productName"] = headline
    elif composition_id == "ProductSplit":
        props["productName"] = headline
    elif composition_id == "BentoGallery":
        props["title"] = headline
    elif composition_id == "CinematicReveal":
        props["title"] = headline
    elif composition_id == "ShaderDissolve":
        props["headline"] = headline
    elif composition_id == "CardConverge":
        props["setName"] = headline
        props["bundlePrice"] = ""  # same honest gap as SetReveal above — no real per-set price data here
    return props


async def _pick_candidates(brand_id: uuid.UUID) -> list[tuple[Asset, Template]]:
    """Return up to MAX_ASSET_TEMPLATE_COMBOS (asset, template) pairs that pass the
    anti-repeat checks, preferring assets with fewer prior uses and templates
    that can make a still.

    Interleaves assets and templates round-robin (asset i%n_assets paired with
    template i%n_templates) rather than exhausting every template against the
    first asset before moving to the second. With 20 templates in the DB and
    only ~2 filtered out as price-focused, the regular-template pool alone
    (18) already exceeds MAX_ASSET_TEMPLATE_COMBOS (15), so the old nested-fill
    order (all templates against asset[0], only advance to asset[1] once the
    cap is hit) built every candidate from a single asset. Confirmed live:
    compose_batch composing 1 of 5 target posts per run, with the other 14
    slots all "asset X already used in this batch" against the exact same
    asset ID — there was only ever one asset in the candidate pool to begin
    with. Round-robin means one bad asset (anti-repeat rejection, already
    used) only costs its own slot, not the whole batch's remaining attempts.

    Tiebreak within the times_used ASC ordering is func.random(), not
    created_at DESC — with 150+ assets uploaded in one batch (several the
    same item in different colors/variants), a deterministic
    most-recently-uploaded tiebreak meant every run picked from the same
    handful of assets in upload order instead of a genuine spread across
    the catalog (confirmed live: same-variant assets landing in the
    candidate pool together run after run)."""
    async with SessionLocal() as session:
        assets = (
            await session.execute(
                select(Asset)
                .where(Asset.brand_id == brand_id, Asset.reject_reason.is_(None), Asset.kind != "clip")
                .order_by(Asset.times_used.asc(), func.random())
                .limit(MAX_ASSET_TEMPLATE_COMBOS)
            )
        ).scalars().all()

        templates = (
            await session.execute(
                select(Template).where(Template.slug.not_in(NEEDS_FACTS))
            )
        ).scalars().all()

    # Shuffled, so no template is permanently out of reach. Ones that can make a
    # still come first, because most posts are stills.
    templates = random.sample(templates, len(templates))
    templates.sort(key=lambda t: t.slug not in STILL_TEMPLATES)

    if not assets or not templates:
        return []

    # Log asset details for debugging — helps identify which assets have
    # empty/broken r2_keys when they pass selection but fail render.
    for asset in assets:
        logger.debug(
            "Selected asset %s: r2_key='%s', times_used=%d, kind=%s",
            str(asset.id),
            asset.r2_key or "(empty)",
            asset.times_used,
            asset.kind,
        )

    candidates: list[tuple[Asset, Template]] = [
        (assets[i % len(assets)], templates[i % len(templates)])
        for i in range(MAX_ASSET_TEMPLATE_COMBOS)
    ]
    return candidates


async def _get_approved_concept(asset_id: str) -> dict | None:
    """Get a random approved concept for this asset.

    Returns concept dict with headlines and captions, or None if no approved
    concepts exist. Prioritizes concepts with lower usage_count to rotate
    through creative options.
    """
    async with SessionLocal() as session:
        result = await session.execute(
            select(Concept)
            .where(
                Concept.asset_id == asset_id,
                Concept.state == "approved"
            )
            .order_by(Concept.usage_count.asc(), Concept.created_at.desc())
            .limit(5)
        )
        concepts = result.scalars().all()

    if not concepts:
        return None

    # Pick random concept from top 5 least-used
    concept = random.choice(concepts)

    # Update usage count
    async with SessionLocal() as session:
        await session.execute(
            update(Concept)
            .where(Concept.id == concept.id)
            .values(usage_count=Concept.usage_count + 1)
        )
        await session.commit()

    return {
        "id": str(concept.id),
        "headlines": concept.headlines,
        "captions": concept.captions,
        "concept_type": concept.concept_type,
        "animation_style": concept.animation_style,
    }


DAILY_AT = time(4, 0)  # in the brand's own time zone
BRAND_TIME_LIMIT = 30 * 60  # seconds, so one stuck brand cannot take the others' turn


def _next_run(brand: Brand, at: time, now: datetime) -> datetime:
    local = now.astimezone(timezone_of(brand))
    run = local.replace(hour=at.hour, minute=at.minute, second=0, microsecond=0)
    return (run if run > local else run + timedelta(days=1)).astimezone(timezone.utc)


async def _claim_due(brands: list[Brand], now: datetime) -> list[Brand]:
    """The brands whose time has come, longest waiting first. Each is claimed by
    moving its next run forward, so two ticks cannot both take it."""
    due: list[tuple[datetime, Brand]] = []
    for brand in brands:
        async with SessionLocal() as session:
            row = (await session.execute(select(BrandSchedule).where(
                BrandSchedule.brand_id == brand.id, BrandSchedule.job == "compose_batch"))).scalar_one_or_none()
            if row is None:
                # Due today if the time is still ahead, otherwise tomorrow.
                session.add(BrandSchedule(brand_id=brand.id, job="compose_batch", local_time=DAILY_AT,
                                          next_run_at=_next_run(brand, DAILY_AT, now)))
                await session.commit()
                continue
            if not row.enabled or row.next_run_at is None or row.next_run_at > now:
                continue
            claimed = await session.execute(
                update(BrandSchedule)
                .where(BrandSchedule.id == row.id, BrandSchedule.next_run_at == row.next_run_at)
                .values(next_run_at=_next_run(brand, row.local_time, now))
                .returning(BrandSchedule.id))
            if claimed.scalar_one_or_none() is not None:
                due.append((row.next_run_at, brand))
            await session.commit()
    return [brand for _, brand in sorted(due, key=lambda pair: pair[0])]


async def compose_batch():
    """Draft posts for the brands whose turn it is. A scheduled run takes those
    that are due. "Run now" on the Jobs page takes all of them."""
    brands = await list_brands()
    if current_trigger.get() != "manual":
        brands = await _claim_due(brands, datetime.now(timezone.utc))

    for brand in brands:
        try:
            if await usage.over_budget(brand):
                logger.warning("%s has reached its monthly budget, not composing", label(brand))
                await write_audit("compose_batch", "budget_reached", str(brand.id), {"budget": float(brand.monthly_budget_usd)})
                await send(f"**{label(brand)}** has reached its monthly model budget. No drafts today.")
                continue
            await asyncio.wait_for(compose_for_brand(brand), BRAND_TIME_LIMIT)
        except Exception as e:  # this brand's problem, not the others'
            logger.error("Composing for %s failed: %s", label(brand), e or type(e).__name__)
            await write_audit("compose_batch", "brand_failed", str(brand.id), {"error": str(e) or type(e).__name__})


async def compose_for_brand(brand: Brand):
    """Compose a batch of this brand's posts in state='review'."""
    logger.info("Starting batch composition for %s, target: %d posts", label(brand), TARGET_BATCH_SIZE)

    # Track asset/template use within this batch run — anti-repeat only
    # checks 'published' posts, so without this, the same asset/template would
    # be reused for every post in a single batch (all start in 'review' state).
    used_asset_ids: set[str] = set()
    used_template_ids: set[str] = set()

    # Fail-fast: RENDER_INTERNAL_URL must be reachable for image posts.
    # The default (http://localhost:3000) only works for local dev; in Dokploy
    # the dashboard has a generated service hostname. Surface this early
    # instead of failing silently on every render call.
    if not settings.RENDER_INTERNAL_URL or settings.RENDER_INTERNAL_URL == "http://localhost:3000":
        logger.warning(
            "RENDER_INTERNAL_URL is '%s' — this is likely wrong in Dokploy. "
            "Set it to the dashboard app's internal service hostname (check its Dokploy panel). "
            "Image posts will fail to render until this is corrected.",
            settings.RENDER_INTERNAL_URL,
        )

    # R2_PUBLIC_URL must be set for asset URLs to resolve correctly.
    # Without it, asset_image_url becomes "/renders/..." (broken relative URL).
    if not settings.R2_PUBLIC_URL:
        logger.warning(
            "R2_PUBLIC_URL is not set — asset image URLs will be broken. "
            "Set it to your R2 bucket's public URL (e.g. https://pub-xxx.r2.dev)."
        )

    # Drafting doesn't need real publish credentials — only publish_due does,
    # and it already fails safely (post -> state='failed', clear error) when
    # a platform has no real token. Blocking composition entirely here meant
    # zero drafts could ever be created (nothing to review/approve/test)
    # before OAuth setup existed for any platform.
    platforms = brand.target_platforms or list(PLATFORM_FORMATS)
    # The video compositions carry the first brand's name and colours, so no
    # other brand gets a video until they take the brand as input.
    videos = brand.id == FIRST_BRAND
    if not videos:
        platforms = [p for p in platforms if "image" in PLATFORM_FORMATS.get(p, [])]
        if not platforms:
            logger.warning("%s only targets video platforms, which are not available to it yet", label(brand))
            return

    candidates = await _pick_candidates(brand.id)
    if not candidates:
        # Surface the most common reasons immediately rather than a
        # silent "No candidate asset+template pairs" — the operator
        # needs to know whether it's zero assets, zero templates, or
        # all assets rejected.
        logger.warning("Nothing to compose for %s: it has no usable photos", label(brand))
        await write_audit("compose_batch", "no_candidates", str(brand.id), {})
        return

    composed = 0
    shortfall_reasons: list[str] = []
    rejected_asset_ids: set[str] = set()
    rejected_template_ids: set[str] = set()

    # Computed once and reused for both the caption prompt and the render
    # payload below — was only built inside the still-image render branch,
    # so write_caption() never got brand.language, brand.wordmark, or
    # anything else here; every real call passed brand={} (the signature's
    # default), meaning captions were always written with zero brand context.
    brand_tokens = await _build_brand_tokens(brand)

    # Indexed by attempt (enumerate), not by `composed` (successes) — using
    # `composed` here meant a failing first platform (e.g. Facebook's video
    # dispatch erroring on every attempt) kept `composed` stuck at 0, so
    # platforms[0 % len(platforms)] picked the SAME failing platform for
    # every single candidate and the loop never rotated to Instagram/
    # YouTube/TikTok at all — confirmed live: only Facebook posts were ever
    # attempted, all failing the same way, zero image posts ever tried.
    for attempt, (asset, tmpl) in enumerate(candidates):
        if composed >= TARGET_BATCH_SIZE:
            break

        asset_id_str = str(asset.id)
        tmpl_id_str = str(tmpl.id)

        # Skip assets/templates already rejected in this batch run
        if asset_id_str in rejected_asset_ids:
            continue
        if tmpl_id_str in rejected_template_ids:
            continue

        platform = platforms[attempt % len(platforms)]
        fmt = _choose_format(platform)
        if not videos:
            if tmpl.slug not in STILL_TEMPLATES:
                continue
            fmt = "image"
        elif fmt == "image" and tmpl.slug not in STILL_TEMPLATES:
            fmt = "video"  # this template only exists as a video
        is_video = fmt in VIDEO_FORMATS

        # Intra-batch anti-repeat: prevent reuse within this run since
        # anti-repeat.check_* only looks at 'published' posts, not the
        # 'review' posts we're creating right now.
        if asset_id_str in used_asset_ids:
            shortfall_reasons.append(f"asset {asset_id_str} already used in this batch")
            continue
        if tmpl_id_str in used_template_ids:
            shortfall_reasons.append(f"template {tmpl_id_str} already used in this batch")
            continue

        if not await anti_repeat.check_asset(brand.id, asset.id):
            shortfall_reasons.append(f"asset {asset_id_str} rejected by anti-repeat")
            rejected_asset_ids.add(asset_id_str)
            continue
        if not await anti_repeat.check_template(brand.id, tmpl.id):
            shortfall_reasons.append(f"template {tmpl_id_str} rejected by anti-repeat")
            rejected_template_ids.add(tmpl_id_str)
            continue

        # Try to use approved concept for this asset if available. Recorded on
        # the Post below (concept_id) so the dashboard can retire the concept
        # to state='used' once this post is approved — posts previously had
        # no link back to the concept they came from at all, so an approved
        # concept just kept getting reused by compose_batch indefinitely.
        used_concept_id: str | None = None
        concept = await _get_approved_concept(asset.id)
        if concept and concept["headlines"] and concept["captions"]:
            # Use concept's headline/caption options instead of generating.
            # A fixed, human-approved concept can't be "regenerated" the way
            # an AI draft can (retrying gives the exact same text every
            # time) — a single anti-repeat check, skip on failure rather
            # than loop, is the only sane handling here. This branch used
            # to fall through into the AI-generation retry loop below,
            # which referenced a bare `caption` variable this branch never
            # set — either a NameError on the first iteration, or silently
            # clobbering caption_text with a stale value from a previous
            # asset's AI-generation path on later iterations.
            headline = random.choice(concept["headlines"])
            caption_text = random.choice(concept["captions"])
            hashtags = [tag.strip() for tag in caption_text.split() if tag.startswith("#")]
            caption_vec = await embed(caption_text)
            if not await anti_repeat.check_caption(brand.id, caption_vec):
                logger.warning("Approved concept %s rejected by anti-repeat for asset %s", concept["id"][-8:], asset_id_str)
                shortfall_reasons.append(f"approved concept anti-repeat rejected for asset {asset_id_str}")
                continue
            used_concept_id = concept["id"]
            logger.info("Using approved concept %s for asset %s", concept["id"][-8:], asset_id_str[-8:])
        else:
            # Fall back to AI generation if no approved concept
            try:
                caption, headline, hashtags = await write_caption(asset, tmpl, brand=brand_tokens)
            except Exception as e:
                logger.error("Caption generation failed for asset %s: %s", asset_id_str, e)
                shortfall_reasons.append(f"caption failed for asset {asset_id_str}: {e}")
                continue

            caption_vec = None
            caption_ok = False
            caption_text = ""
            for retry in range(settings.ANTI_REPEAT_MAX_RETRIES + 1):
                caption_text = (caption or "") + ("\n\n" + " ".join(hashtags) if hashtags else "")
                caption_vec = await embed(caption_text)
                if await anti_repeat.check_caption(brand.id, caption_vec):
                    caption_ok = True
                    break
                logger.warning("Caption rejected by anti-repeat (attempt %d), regenerating", retry)
                try:
                    caption, headline, hashtags = await write_caption(asset, tmpl, brand=brand_tokens)
                except Exception:
                    break
            if not caption_ok:
                shortfall_reasons.append(f"caption anti-repeat exhausted for asset {asset_id_str}")
                continue

        # r2_key is NOT NULL in the DB, but can be an empty string if the
        # asset record was created without an actual file upload. Empty
        # r2_key means the image doesn't exist in R2 — rendering would
        # produce broken images (gradient overlay with no background).
        if not asset.r2_key or not asset.r2_key.strip():
            if not is_video:
                logger.warning("Skipping asset %s: empty r2_key (value: '%s')", asset_id_str, asset.r2_key or "")
                shortfall_reasons.append(f"asset {asset_id_str} has empty r2_key (not uploaded)")
                continue
            # Video renders handle missing assets via GitHub Actions
            asset_image_url = None
        else:
            asset_image_url = f"{settings.R2_PUBLIC_URL}/{asset.r2_key}"

        # Quote template specifically requires a valid thumbnailUrl — it
        # renders a small circular thumbnail + quote text on a solid color
        # background. Without an image, it's just a colored square with text.
        if tmpl.slug == "quote" and not asset_image_url:
            logger.warning("Skipping quote template: asset %s has no valid image URL", asset_id_str)
            shortfall_reasons.append(f"quote template requires valid image, asset {asset_id_str} has none")
            continue

        if is_video:
            # Video rendering is asynchronous (GitHub Actions + a callback,
            # Week 5 Step 2) — the post has to exist before we can dispatch a
            # render for it (the composition uses the post's own ID as the R2
            # output key), and it starts at 'draft' rather than 'review' since
            # there's no render_url yet. POST /api/render-complete
            # (apps/worker/main.py) is what moves it to 'review' once the
            # workflow finishes.
            async with SessionLocal() as session:
                post = Post(
                    brand_id=brand.id,
                    platform=platform,
                    format=fmt,
                    state="draft",
                    template_id=tmpl.id,
                    asset_id=asset.id,
                    concept_id=used_concept_id,
                    caption=caption_text,
                    caption_vec=caption_vec,
                )
                session.add(post)
                await session.commit()
                post_id = post.id

            composition_id = VIDEO_COMPOSITION_MAP.get(tmpl.slug, "HeroReveal")
            # Pick distinct images for multi-image templates (BentoReel needs up to 5 total)
            distinct_urls = []
            if composition_id in {"BentoReel", "BentoGallery", "ShaderDissolve", "CardConverge"}:
                distinct_urls = await _pick_distinct_images(asset, 5)
            try:
                await dispatch_video_render(
                    str(post_id),
                    composition_id,
                    _build_video_props(composition_id, asset_image_url or "", headline, distinct_urls),
                )
            except Exception as e:
                logger.error("Video dispatch failed for post %s: %s", post_id, e)
                async with SessionLocal() as session:
                    failed_post = await session.get(Post, post_id)
                    if failed_post:
                        failed_post.state = "failed"
                        failed_post.error = str(e)
                        await session.commit()
                shortfall_reasons.append(f"video dispatch failed for asset {asset_id_str}: {e}")
                continue
        else:
            render_url = None
            try:
                async with httpx.AsyncClient(timeout=120.0) as client:
                    resp = await client.post(
                        f"{settings.RENDER_INTERNAL_URL}/api/internal/render",
                        headers={"x-render-secret": settings.RENDER_INTERNAL_SECRET},
                        json={
                            "templateId": tmpl.slug,
                            "props": _build_image_props(tmpl.slug, asset_image_url or "", caption_text, headline),
                            "aspect": "square",
                            "brandId": str(brand.id),
                            "brand": {k: v for k, v in brand_tokens.items() if k not in ("id", "profile")},
                        },
                    )
                    resp.raise_for_status()
                    render_url = resp.json().get("url")
            except Exception as e:
                logger.error("Render failed for asset %s: %s", asset_id_str, e)
                shortfall_reasons.append(f"render failed for asset {asset_id_str}: {e}")
                continue

            async with SessionLocal() as session:
                post = Post(
                    brand_id=brand.id,
                    platform=platform,
                    format=fmt,
                    state="review",
                    template_id=tmpl.id,
                    asset_id=asset.id,
                    concept_id=used_concept_id,
                    caption=caption_text,
                    caption_vec=caption_vec,
                    render_url=render_url,
                )
                session.add(post)
                await session.commit()
                post_id = post.id

        await write_audit(
            "compose_batch",
            "post_composed",
            str(post_id),
            {
                "asset_id": asset_id_str,
                "template_id": str(tmpl.id),
                "caption_length": len(caption_text),
                "headline": headline,
                "platform": platform,
                "format": fmt,
                "state": "draft" if is_video else "review",
            },
        )

        # Mark asset/template as used in this batch to prevent reuse
        used_asset_ids.add(asset_id_str)
        used_template_ids.add(tmpl_id_str)

        async with SessionLocal() as session:
            await session.execute(
                update(Asset)
                .where(Asset.id == asset.id)
                .values(times_used=Asset.times_used + 1)
            )
            await session.commit()

        composed += 1
        logger.info("Composed post %d: asset=%s template=%s platform=%s", composed, asset_id_str, tmpl.slug, platform)

        if composed >= TARGET_BATCH_SIZE:
            break

    if shortfall_reasons:
        summary = "; ".join(shortfall_reasons)
        logger.warning("Batch shortfall (%d composed, %d shortfalls): %s", composed, len(shortfall_reasons), summary)
        await write_audit(
            "compose_batch",
            "batch_shortfall",
            "compose_batch",
            {"composed": composed, "shortfalls": shortfall_reasons},
        )

    logger.info("Batch composition complete: %d posts composed", composed)
