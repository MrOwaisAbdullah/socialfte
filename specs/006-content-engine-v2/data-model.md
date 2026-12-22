# Data Model: Content Engine v2

Rules for every table: `id UUID`, `created_at TIMESTAMPTZ`, and for all brand data
`brand_id UUID NOT NULL REFERENCES brands(id)`. All times are stored in UTC and shown in the
brand's time zone.

**Brand separation**: links between brand tables use `(brand_id, id)` together, so the
database itself refuses a draft that points at another brand's fact, photo or account. Every
query goes through one helper that requires a brand. Repeat checks, similarity search and
learning always filter by brand. Storage paths start with `brands/<brand_id>/`.

`apps/worker/db/schema.sql` stays the source of truth. Changes ship as numbered files in
`apps/worker/db/migrations/`, mirrored in `apps/dashboard/lib/db/schema.ts` and
`apps/worker/db/models.py`. CI builds an empty database from both routes and compares.

## New tables

### `brands`
Replaces the single `default` row in `brand_config`. `slug`, `name`, `status` (setup, active,
paused, archived), plus all brand columns listed under Changed tables.

### `social_accounts`
Replaces `credentials`, where `platform` is unique and so allows one account per platform for
the whole system. Also replaces the page, channel and token settings in the environment.
`brand_id`, `platform`, `external_account_id`, `display_name`, `secret_encrypted`, `key_id`,
`expires_at`, `status`. `UNIQUE (brand_id, platform, external_account_id)`.
The encryption key stays in the environment, never in the database. App-level IDs and
secrets (Meta, Google, TikTok) stay in the environment, because all brands share one app.

### `agent_keys`
`name`, `key_hash`, `brand_ids UUID[]`, `scopes TEXT[]` (`briefs:write`, `drafts:write`,
`results:read`), `last_used_at`, `revoked_at`. There is no approve or publish scope.

### `brand_schedules`
`brand_id`, `job`, `days`, `local_time`, `enabled`, `next_run_at`. One dispatcher finds due
rows, instead of one timer per brand.

### `content_pillars`
`name`, `description`, `target_share NUMERIC`, `formats TEXT[]`, `active`.
Active shares must total 1.0.

### `facts`
Owner-confirmed statements. The only allowed origin of prices and offers.

| Field | Notes |
|---|---|
| `kind` | price, offer, feature, credential, result, testimonial, listing, event, contact |
| `subject`, `statement` | What it is about, and the exact approved wording |
| `value JSONB` | Typed, for example `{"amount": 190000, "currency": "PKR"}` |
| `valid_from`, `valid_until` | Expired facts cannot be used or published |
| `consent_ref` | Required for testimonial and result |
| `confirmed_by`, `confirmed_at` | Unconfirmed facts cannot be used |

### `sources`
`url`, `publisher`, `title`, `published_at`, `fetched_at`, `excerpt`, `content_hash`,
`trust` (primary, approved, other), `status` (ok, changed, gone).
The excerpt holds only the lines relied on.

### `briefs`
See [contracts/content-brief.schema.json](./contracts/content-brief.schema.json).
Columns: `pillar_id`, `content_type`, `vertical`, `format`, `goal`, `planned_for`, `status`,
`payload JSONB`, `origin` (planner, owner, event), `pinned`, `expires_at`.

Status: `proposed → accepted → drafting → drafted`, or `skipped`, `expired`, `failed`.

### `draft_versions`
Immutable. An edit creates a new row.

| Field | Notes |
|---|---|
| `post_id`, `version` | Unique together |
| `content JSONB` | Structured message, visual text, caption, alt text |
| `layout_family`, `layout_variant`, `tokens JSONB` | Everything needed to render again |
| `claims JSONB` | Each claim with its `fact_id` or `source_ids` |
| `created_by` | engine, or the user |
| `content_hash` | Approval is tied to this |

### `renditions`
`draft_version_id`, `role` (feed, square, story, slide, reel, cover), `position`, `url`,
`delivery_url`, `mime`, `width`, `height`, `duration_ms`, `status` (queued, rendering,
ready, failed), `attempt`, `deadline_at`, `checks JSONB`, `error`.

Replaces the single `posts.render_url`. Makes carousels possible.

### `review_decisions`
`draft_version_id`, `content_hash`, `decision` (approve, reject, undo), `reason_code`,
`note`, `actor`, `platform_options JSONB` (such as TikTok privacy).

Reasons: off-brand, weak idea, wrong fact, poor photo, poor layout, too similar,
bad wording, bad timing, other.

### `publications`
One per post and platform. `UNIQUE (post_id, social_account_id)`. The account must belong to the post's brand.

`draft_version_id`, `status`, `claimed_by`, `claimed_until`, `attempts`, `external_id`,
`visibility` (public, private, unknown), `published_at`, `error`.

```
scheduled → claimed → sending → published
                         ├→ retry     (platform clearly refused, safe to repeat)
                         ├→ unknown   (no clear answer, a person decides)
                         └→ failed
scheduled → held  (credential, expired fact, missing source, paused)
sending   → delivered_as_draft  (TikTok inbox)
```

An expired claim in `claimed` may be taken again. An expired claim in `sending` becomes
`unknown`, never `retry`.

### `measurements`
`publication_id`, `age` (24h, 7d), `views`, `reach`, `likes`, `comments`, `shares`, `saves`,
`watch_time_ms`, `raw JSONB`, `collected_at`. `UNIQUE (publication_id, age)`.
Null means not available, never zero. Replaces `metrics`, whose `window` column name breaks
`schema.sql`.

### `usage_costs`
`post_id`, `stage`, `provider`, `model`, `units JSONB`, `cost_usd`, `free_units`, `outcome`.

## Changed tables

| Table | Change |
|---|---|
| `brand_config`, now `brands` | Add `timezone` (default `Asia/Karachi`), `vertical`, `extra_content_types TEXT[]`, `voice JSONB`, `visual_style JSONB`, `caps JSONB`, `monthly_budget_usd`, `publishing_paused`, `stock_allowed`, `ai_images_allowed` |
| `assets` | Add `description`, `tags TEXT[]`, `focal_point JSONB`, `clear_areas JSONB`, `has_people`, `consent_ref`, `has_text`, `width`, `height`, `mime`, `origin` (owner, stock, ai), `license JSONB`, `protected_map JSONB` (subject outline, faces, named details, calm areas, crops, model versions), `ai_prompt`, `ai_model`, `embedding vector(1536)`. Keep `piece`, `tier`, `variant` as furniture attributes |
| `templates` | Add `family`, `variant`, `formats TEXT[]`, `needs JSONB`, `active`. Seeded from the shared registry |
| `posts` | Add `brief_id`, `current_version`, `hook_type`, `language`, `state_version INTEGER` |

## Post states

`draft → rendering → checking → review → approved → done`, with `rejected`, `expired` and
`failed`. Platform results live in `publications`, not here.

Every change states the state it expects:
`UPDATE posts ... WHERE id = $1 AND state = $2 AND state_version = $3`.
No row changed means someone else acted first, and the user is told.

## Migration of existing data

1. Back up. Run on a copy first. Create the first brand from the `default` row, give it every
   existing record, and move its tokens into `social_accounts`, encrypted.
2. Each post gets version 1 from its caption and `render_url`.
3. `published` posts get a `published` publication. `tiktok_ready` becomes
   `delivered_as_draft`.
4. `approved` posts with no date **return to review**. Otherwise they would go out at once
   after an upgrade. A code comment mentions 44 such posts on one occasion.
5. `failed` posts stay `failed`. Old rejections cannot be told apart from faults.
6. Old `metrics` rows move to an archive table and are not used for learning, because the
   windows and YouTube columns are unreliable (B21, B23).
7. Approved concepts become owner briefs.
8. Assets are described again in batches, within the budget.
