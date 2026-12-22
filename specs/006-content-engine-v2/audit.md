# Project Audit: Defects and Gaps

**Date**: 2026-12-22. **Commit**: `49c0b3f`.

## How to read this

**Evidence**

- **Ran**: I executed the code, or parsed the file with the real parser, and saw it fail.
- **Read**: the code plainly does this. I did not execute it.
- **Suspected**: needs one check before any fix.

**Not inspected**: the live deployment, live database, real platform accounts, and any
end-to-end render. "In production" below is reasoning from the Dockerfiles.

**Priority**: P0 fix before anything else. P1 blocks good output. P2 important. P3 tidy-up.

## P0: security and publishing safety

| ID | Defect | Where | Evidence | Fix |
|---|---|---|---|---|
| B01 | Job and settings APIs skip the login check and do none of their own. Anyone who can reach the dashboard can run any job, including publishing, change schedules, and change platforms. The jobs route adds the internal secret for them | `apps/dashboard/proxy.ts:29`, `app/api/jobs/route.ts:7,33`, `app/api/jobs/[id]/schedule/route.ts:10`, `app/api/settings/route.ts:6,26` | Read | Remove both from the exclusion list, and check the session inside each handler |
| B02 | Setup verification accepts unauthenticated calls and overwrites the brand | `app/api/internal/bootstrap/verify/route.ts:12` | Read | Require a session, or a one-time setup token |
| B03 | Worker accepts internal calls when the secret is unset | `apps/worker/main.py:198,235,282,335` | Read | Refuse to start without a secret. Compare in constant time |
| B04 | Overlapping publish runs can both send one post. No row claim, no attempt record | `apps/worker/jobs/publish_due.py:204` onward | Read | Atomic claim, attempt table, `unknown` outcome held for a person |
| B05 | No credential-expiry check at publish time, which breaks a written project rule | `publish_due.py` | Read | Check at claim time, hold with a reason |
| B06 | Video workflow puts inputs straight into shell commands, and calls back with certificate checks off | `.github/workflows/render-video.yml:56,65,72,75` | Read | Pass through environment variables, validate the ID, drop `-k`, fail on HTTP errors |
| B07 | Uploads trust the client's extension and type, and never set `kind`, so a video is stored as a photo | `app/api/internal/assets/upload` | Read | Detect type from bytes, limit size, set `kind` |

## P1: broken output and broken data

| ID | Defect | Where | Evidence | Fix |
|---|---|---|---|---|
| B10 | `price-card` and `set-breakdown` always crash: `NameError: name 'asset' is not defined`. Reported as "render failed" | `jobs/compose_batch.py:163-205` | Ran | Replaced by typed content. Interim: pass the asset |
| B11 | Those layouts would also show the colour or material as the price ("Save {variant}") | same | Read | Prices come only from facts |
| B12 | Price videos show the headline in the price slot. `_build_video_props('PriceReveal', ...)` returned `price: 'Not Just a Bed'` | `compose_batch.py:208-258` | Ran | Same as B11 |
| B13 | 10 of 19 seeded templates have no still version, while 90% of posts are meant to be stills | `main.py` seeds, `components/templates/registry.ts` | Ran (list comparison) | One shared registry with declared formats |
| B14 | `before-after` exists but is never seeded, so it is never used | same | Ran | Same as B13 |
| B15 | Templates are taken in creation order, so the last ones are never reached | `compose_batch.py:330-366` | Read | Fit-based choice (FR-027) |
| B16 | Only 2 of 5 concept types can be produced | `jobs/create_concepts.py:24,216-218` | Read | Replaced by the planner |
| B17 | Headline and caption are chosen independently, so the picture and text can disagree | `compose_batch.py` concept branch | Read | One structured message per draft |
| B18 | Repeat limits are 2 / 5 / 20 / 0.90, not the documented 4 / 10 / 30 / 0.85, and template and asset checks count published posts only | `config.py:219-223`, `composer/anti_repeat.py:35` | Read | Restore the limits, count drafts too |
| B19 | Worker image contains only `apps/worker`, and the prompt path resolves to `/`. `SOUL.md`, `BRAND.md` and `skills/` would be missing, and missing files are skipped silently | `infra/Dockerfile.worker:40`, `brain/base.py:24,73` | Path result: Ran. Effect in production: Suspected | Ship prompts inside the worker, and fail loudly |
| B20 | Renders are PNG. Meta documents JPEG as the only accepted Instagram image format, and nothing converts them | `app/api/internal/render/route.ts:123-130` | Read, plus Meta docs. Not tried live | Produce a JPEG for delivery |
| B21 | YouTube figures are shifted one column. Google documents dimensions first, so `reach` receives the video ID, a string bound for an integer column | `jobs/collect_metrics.py:176-190` | Read, plus Google docs | Map by `columnHeaders` name |
| B22 | Facebook asks for `post_impressions` and Instagram for `impressions`. Meta retired both, and says retired Page metrics return an error | `collect_metrics.py:46,56,94,118` | Read, plus Meta docs | Use current names. See research.md |
| B23 | "24h" and "7d" are the same fetch, repeated every 6 hours forever | `collect_metrics.py:263-284` | Read | One stored measurement per age |
| B24 | `db/schema.sql`, the declared source of truth, is invalid: `syntax error at or near "window"` | `apps/worker/db/schema.sql`, `metrics` table | Ran (Postgres parser) | Rename the column, add migrations and a CI check |
| B25 | `schema_concepts.sql` is invalid too, and duplicates `concepts` | `apps/worker/db/schema_concepts.sql` | Ran (Postgres parser) | Remove after migrating |
| B26 | Sunday jobs run on Monday. In APScheduler `0` means Monday, so `0 5 * * 0` next fires on Monday 28 December | `config.py:234,261` | Ran (3.11.4, project locks 3.11.3) | Use day names (`sun`), translate user input |
| B28 | Videos carry Yousuf Living's name and style for every client | `packages/remotion/src/brand.ts` | Read | Brand passed as input |
| B29 | Seven square videos are sent to vertical-only placements | compositions listed in plan.md | Read | Vertical by design |
| B30 | TikTok takes the first privacy option offered. TikTok requires the person to choose, with no default | `publishers/tiktok.py:164-165` | Read, plus TikTok docs | Ask in review |
| B32 | Built for one brand: one `default` brand row, one credential per platform, and Page, Instagram, YouTube and TikTok accounts held as single environment settings | `config.py:51-71`, `db/credentials.py:28`, `compose_batch.py:127,288`, `settings/route.ts:9` | Read | `brands` and `social_accounts` (data-model.md) |
| B33 | Access tokens are stored as plain text. No encryption code found | `credentials` table, YouTube token file | Read | Encrypt at rest |
| B34 | The login password is the same secret that signs sessions, and there are no accounts | `lib/session.ts:2-15`, `proxy.ts:7` | Read | Separate operator login from the signing key |
| B31 | `tiktok_ready` (not posted) is overwritten with `published` | `publishers/tiktok.py:78`, `publish_due.py` | Read | Separate publication states |

## P2: dashboard and operations

| ID | Defect | Where | Evidence |
|---|---|---|---|
| B40 | Posts filter uses `publish`, but the stored state is `published`. The filter finds nothing, and published posts still show Approve and Reject | `posts/page.tsx:22,484,492` | Read |
| B41 | Status changes do not check the previous state. Reject is saved as `failed`, mixing taste with faults | `app/api/posts` | Read |
| B42 | No edit, regenerate or swap. Thumbnails are 56 px, too small to judge design | `posts/page.tsx` | Read |
| B43 | Browser pop-ups for confirm and errors, no undo | `posts/page.tsx:214-296` | Read |
| B44 | Calendar runs in UTC with a 12:00 UTC default (17:00 in Karachi), and rescheduling needs a drag | `calendar` | Read |
| B45 | Settings cannot edit the brand, and uses a missing style (`border-line`) | `settings/page.tsx:96,109` | Read |
| B46 | Setup cannot set fonts, phone or website, though templates use them | `/setup` | Read |
| B47 | Eight flat links, no active state, no phone menu | dashboard layout | Read |
| B48 | "Waiting" count mixes `review` with `approved` | home page | Read |
| B49 | Approved posts without a date publish at once. The button does not say so | `publish_due.py:208` | Read |
| B50 | Daily limits count UTC days, not the brand's | `publish_due.py:79` | Read |
| B51 | Every render starts a new browser on one shared profile folder. Overlapping renders may clash | `render/route.ts:55-66` | Suspected |
| B52 | Render image installs Chromium without a font package. Urdu and emoji may show as boxes | `infra/Dockerfile.dashboard:33` | Suspected |
| B53 | Stuck video drafts are never cleaned up | `jobs/dispatch_render.py` | Read |
| B54 | Asset selection does not filter clips from photos | `compose_batch.py` | Read |
| B55 | Concept use counts rise even when the draft fails | `_get_approved_concept` | Read |

## P3: consistency

| ID | Defect |
|---|---|
| B60 | `CLAUDE.md` requires approval for everything. `AGENTS.md` exempts story reposts |
| B61 | `CLAUDE.md` names old models and a missing `requirements.txt`. `uv sync` is correct |
| B62 | Prompts disagree on headline length (2 to 8, or 2 to 5 words). "Luxury" is banned in `BRAND.md` but not in code. Prompt examples use em dashes |
| B63 | Fonts and the dark colour differ between `BRAND.md` and `config.py` |
| B64 | Python 3.12 in docs, 3.13 in the image |
| B65 | `notify/telegram.py`, `notify/whatsapp.py` and `mcp/*.py` are stubs that look finished |
| B66 | Weekly digest writes `MEMORY.md`, which nothing reads |
| B67 | The stub folder `apps/worker/mcp/` hides the real `mcp` package. Ran with locked versions: agent runs still work, but importing the agent library's MCP server support fails. Harmless today, and it will break the first MCP tool added. Rename or delete the folder |

## Why the posts look weak

The visual problem is mostly upstream of the visuals:

1. **No subject.** The input is a photo and a template, never an idea. (B15, B17)
2. **Much of the design range is unreachable.** Stills have 9 usable layouts, and two of
   those crash. (B10, B13, B14)
3. **Missing details are left blank.** `bold-headline` and `sweet-dreams` accept phone,
   subline and badge text that the worker never sends. The good samples show them filled.
4. **Always square**, although portrait sizes already exist in the code.
5. **Nobody looks at the result.** No step inspects the rendered image.
6. **Only one industry is understood.** Photo tags are bed, tier and velvet.
7. **No learning.** Rejections and results never reach the next batch.

The good samples also need care. "Exclusive + Save Badge" runs gold text across a
light photo, and both badge samples show discounts ("40%") that must come from a real offer.

## Test status

Ran on a separate copy, not in the repo:

- **Worker tests**: 193 passed, 2 skipped, in 31 seconds. `litellm` could not be installed
  on this machine, and some packages were newer than the lock file. `openai-agents` and
  `mcp` matched it.
- **Dashboard type check**: 2 errors, both in the generated file
  `.next/dev/types/validator.ts`. None in source files.

**The suite passes while B10 crashes every time and B24 cannot load.** No test builds the
props for each template, parses the schema, or renders an image. Phase 0 adds those tests
first. Splitting the test files into separate groups also produced two order-dependent
errors (`test_anti_repeat.py`, `test_create_concepts.py`). Both files pass when run alone.
