-- SocialFTE Neon schema — Week 2, Story 1 (FR-001..FR-004).
-- Contract for /sp.implement: show this file to the operator for approval BEFORE
-- running it against any database (FR-004). Source of truth for models.py
-- (SQLAlchemy, Python) and lib/db/schema.ts (Drizzle, TypeScript) — both must
-- mirror this exactly, never the other way around (research.md Decision 3).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() (research.md Decision 2)

-- ─────────────────────────────────────────────────────────────────────────────
-- templates — the six named post layouts (Story 4). Minimal: "used recently?"
-- is answered by querying posts.template_id history, not a counter here.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE templates (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug         TEXT NOT NULL UNIQUE,      -- hero | price-card | set-breakdown | quote | before-after | carousel-slide
  display_name TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- assets — reusable media, tagged by the vision agent (later week's work).
-- kind/processed/sync_ok added Week 5 (research.md Decision 7, spec.md's Video
-- clip entity) — a 'clip' starts unprocessed until process_footage.py runs
-- noise cleanup + the A/V sync check; existing 'photo' rows default to already
-- processed since nothing needs to happen to them.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE assets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  r2_key            TEXT NOT NULL,
  original_filename TEXT,             -- the uploader's own filename, e.g. "pink-velvet-storage-bench.jpg" —
                                       -- passed to the vision model as a hint (brain/vision.py); r2_key itself
                                       -- is always a random UUID, so this is the only place any operator-supplied
                                       -- naming (color, product line, etc.) survives the upload at all
  kind           TEXT NOT NULL DEFAULT 'photo',  -- 'photo' | 'clip'
  processed      BOOLEAN NOT NULL DEFAULT true,  -- false for a newly-uploaded 'clip' until process_footage.py finishes
  sync_ok        BOOLEAN,                 -- A/V drift check result (verify_cut.py); null until checked, only set for 'clip'
  piece          TEXT,
  tier           TEXT,
  variant        TEXT,
  quality_score  INTEGER,                 -- 0-100, from vision tagging
  lighting_ok    BOOLEAN,
  composition_ok BOOLEAN,
  reject_reason  TEXT,                    -- set when quality_score < 60
  description       TEXT,             -- what the photo shows
  focus_x           REAL,             -- subject position, 0 to 1
  focus_y           REAL,
  protect           JSONB,            -- faces and subject boxes, shares of the picture
  has_people        BOOLEAN,
  has_text          BOOLEAN,
  is_render         BOOLEAN,          -- a drawing, render or plan, not a photograph
  consent           BOOLEAN NOT NULL DEFAULT false,  -- needed before a photo with people is used
  times_used     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_assets_times_used ON assets (times_used);  -- overuse detection
CREATE INDEX idx_assets_kind_processed ON assets (kind, processed);  -- process_footage.py's polling query

-- ─────────────────────────────────────────────────────────────────────────────
-- concepts — AI-drafted creative direction (headlines/captions/template
-- suggestions) for an asset, reviewed on the dashboard's Photo ideas page before
-- compose_batch.py's _get_approved_concept() reuses one instead of generating
-- fresh copy. state: draft (awaiting review) -> approved (reusable) ->
-- rejected (never reused) or used (its resulting post was approved — retired
-- from the pool so compose_batch stops picking it, but the row stays for
-- history; see posts.concept_id below). No CHECK constraint, same convention
-- as posts.state.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE concepts (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id             UUID NOT NULL REFERENCES assets(id),
  concept_type         TEXT NOT NULL,      -- price-focused | lifestyle | quality | exclusive | comfort
  headlines            JSONB NOT NULL,     -- 5 short (2-8 word) headline options
  captions             JSONB NOT NULL,     -- 3 full caption options
  creative_direction   TEXT,
  suggested_templates  TEXT[],
  animation_style      TEXT,
  state                TEXT NOT NULL DEFAULT 'draft',  -- draft | approved | rejected | used
  approved_by          UUID,
  approved_at          TIMESTAMPTZ,
  usage_count          INTEGER NOT NULL DEFAULT 0,  -- times compose_batch has picked this concept — deprioritizes overused ones
  performance_score    NUMERIC,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_concepts_asset_id     ON concepts (asset_id);
CREATE INDEX idx_concepts_state        ON concepts (state);
CREATE INDEX idx_concepts_type_state   ON concepts (concept_type, state);

-- ─────────────────────────────────────────────────────────────────────────────
-- posts — moves through AGENTS.md's draft -> render -> review -> approved ->
-- publish lifecycle, plus 'failed'. Also: 'tiktok_ready' (TikTok draft-only mode,
-- see publishers/tiktok.py) and 'skipped' (Discord webhook Skip button, see
-- apps/dashboard/app/api/webhooks/discord/route.ts) — no CHECK constraint, so
-- these are enforced by convention across the worker/dashboard, not by the DB.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE posts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform      TEXT NOT NULL,            -- facebook | instagram | youtube_shorts | tiktok
  format        TEXT NOT NULL,            -- image | reel | story | carousel | short
  state         TEXT NOT NULL,            -- draft | render | review | approved | published | failed | tiktok_ready | skipped
                                          -- | publishing (claimed by publish_due) | publish_unknown (check the platform)
                                          -- | rejected (a person said no)
  template_id   UUID REFERENCES templates(id),
  asset_id      UUID REFERENCES assets(id),
  concept_id    UUID REFERENCES concepts(id),  -- set when composed from an approved concept (null = AI-generated fresh);
                                                -- when this post is approved, the dashboard retires the concept to
                                                -- state='used' so compose_batch stops reusing it
  caption       TEXT,
  caption_vec   vector(1536),             -- dimension = EMBED_DIMENSIONS env var (docs/socialfte-spec-v2.md §7,
                                           -- currently openai/text-embedding-3-small @ 1536). NEVER change after
                                           -- first write without a full re-embed + reindex of every existing row.
  render_url    TEXT,
  cover_frame_candidates JSONB,           -- Week 5: up to 3 {url, score} objects from cover-frame selection;
                                           -- the chosen one overwrites render_url directly (data-model.md) —
                                           -- this column is the offered shortlist, not the final choice
  scheduled_at  TIMESTAMPTZ,
  published_at  TIMESTAMPTZ,
  external_id   TEXT,
  error         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_posts_state_scheduled ON posts (state, scheduled_at);  -- the publish_due query
CREATE INDEX idx_posts_platform_state  ON posts (platform, state);     -- the per-platform cap check

-- ─────────────────────────────────────────────────────────────────────────────
-- publications: one row per attempt to send a post, written before the
-- platform is called. status: sending | published | delivered_as_draft |
-- failed | unknown (sent, but no clear answer, so a person decides).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE publications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id      UUID REFERENCES posts(id) ON DELETE SET NULL,
  platform     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'sending',
  external_id  TEXT,
  error        TEXT,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);
CREATE INDEX ix_publications_post_id ON publications (post_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- metrics — performance snapshots for a published post at a given window.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE metrics (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id      UUID NOT NULL REFERENCES posts(id),
  "window"     TEXT NOT NULL,             -- '24h' | '7d'
  reach        INTEGER,
  likes        INTEGER,
  saves        INTEGER,
  comments     INTEGER,
  shares       INTEGER,
  error        TEXT,                      -- set instead of crashing on a partial platform-API failure
  collected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- audit_log — immutable, no-exceptions record of every action (AGENTS.md).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE audit_log (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor      TEXT NOT NULL,
  action     TEXT NOT NULL,
  subject_id TEXT,                        -- kept as text: subjects aren't always a UUID row (e.g. a platform name)
  payload    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_log_created_at ON audit_log (created_at);  -- the weekly-digest query

-- ─────────────────────────────────────────────────────────────────────────────
-- credentials — one row per platform, drives AGENTS.md's token-refresh rule.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE credentials (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  platform      TEXT NOT NULL UNIQUE,     -- facebook | instagram | youtube_shorts | tiktok
  access_token  TEXT,
  refresh_token TEXT,
  expires_at    TIMESTAMPTZ,              -- credentials.expires_at < now() + 7 days triggers refresh
  meta          JSONB,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- brand_config — single-row brand identity + render tokens, written by the
-- /setup wizard (apps/dashboard/app/api/internal/bootstrap/verify) and read by
-- compose_batch.py's _build_brand_tokens() for both still-image and video
-- render payloads. `key` is always 'default' — one deployment, one brand, one
-- row, upserted via ON CONFLICT (key). setup_complete replaces the old
-- BOOTSTRAP.md file-existence check (bootstrap/status), which never worked in
-- Docker since the dashboard and worker containers share no filesystem.
-- config.py's BRAND_* env vars remain the fallback for a fresh deployment
-- before this row exists.
-- ─────────────────────────────────────────────────────────────────────────────
-- ─────────────────────────────────────────────────────────────────────────────
-- job_runs — every APScheduler job execution (cron-triggered or manually run
-- from the dashboard's Automations page), so an operator can see status/last-run/
-- errors instead of only a list of registered jobs with no execution history.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE job_runs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id      TEXT NOT NULL,            -- APScheduler job id, e.g. 'compose_batch'
  trigger     TEXT NOT NULL,            -- 'scheduled' | 'manual'
  status      TEXT NOT NULL DEFAULT 'running',  -- 'running' | 'success' | 'failed'
  error       TEXT,
  started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX idx_job_runs_job_id_started_at ON job_runs (job_id, started_at DESC);

-- ─────────────────────────────────────────────────────────────────────────────
-- job_schedules — persisted cron overrides, set via the dashboard's Automations page
-- schedule editor (POST /jobs/{id}/schedule). Checked at worker startup
-- (falls back to the corresponding *_CRON env var when no row exists) and
-- applied live via APScheduler's reschedule_job when changed, no redeploy.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE job_schedules (
  job_id          TEXT PRIMARY KEY,       -- APScheduler job id, e.g. 'compose_batch'
  cron_expression TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE brand_config (
  key             TEXT PRIMARY KEY DEFAULT 'default',
  brand_name      TEXT,
  tagline         TEXT,
  primary_color   TEXT,
  accent_color    TEXT,
  light_color     TEXT,
  dark_color      TEXT,
  muted_color     TEXT,
  secondary_color TEXT,   -- second accent hue (e.g. crimson) for highlight-box treatments; null = config.py's BRAND_SECONDARY_COLOR
  ink_color       TEXT,   -- true near-black for templates opting into a black+bone+white+secondary variant; null = config.py's BRAND_INK_COLOR
  font_heading    TEXT,
  font_body       TEXT,
  logo_url        TEXT,
  social_handle   TEXT,
  phone           TEXT,   -- real contact number for the caption CTA; null = caption omits the line rather than inventing one
  website         TEXT,   -- real site URL for the caption CTA; null = caption omits the line rather than inventing one
  show_brand_mark BOOLEAN NOT NULL DEFAULT true,
  caption_language TEXT,   -- 'roman-urdu-english' | 'english' | 'urdu'; null = caption-writer.md's own default (Roman Urdu + English)
  target_platforms TEXT[] DEFAULT ARRAY['facebook', 'instagram', 'youtube_shorts', 'tiktok'],  -- platforms to create posts for
  setup_complete  BOOLEAN NOT NULL DEFAULT false,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ═════ Content engine v2, phase 1 (same as db/migrations/001_brands.sql) ═════

-- brands: one row per brand. Everything a brand owns carries its brand_id, and
-- links between those rows use (brand_id, id), so the database itself refuses a
-- post that points at another brand's photo.
CREATE TABLE brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT,
  status TEXT NOT NULL DEFAULT 'setup',
  tagline TEXT,
  primary_color TEXT,
  accent_color TEXT,
  light_color TEXT,
  dark_color TEXT,
  muted_color TEXT,
  secondary_color TEXT,
  ink_color TEXT,
  font_heading TEXT,
  font_body TEXT,
  logo_url TEXT,
  social_handle TEXT,
  phone TEXT,
  website TEXT,
  show_brand_mark BOOLEAN NOT NULL DEFAULT true,
  ai_images BOOLEAN NOT NULL DEFAULT false,
  caption_language TEXT,
  target_platforms TEXT[] DEFAULT ARRAY['facebook', 'instagram', 'youtube_shorts', 'tiktok'],
  setup_complete BOOLEAN NOT NULL DEFAULT false,
  timezone TEXT NOT NULL DEFAULT 'Asia/Karachi',
  vertical TEXT,
  about TEXT,
  extra_content_types TEXT[],
  voice JSONB,
  visual_style JSONB,
  caps JSONB,
  monthly_budget_usd NUMERIC,
  publishing_paused BOOLEAN NOT NULL DEFAULT false,
  stock_allowed BOOLEAN NOT NULL DEFAULT false,
  ai_images_allowed BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO brands (id, slug) VALUES ('00000000-0000-0000-0000-000000000001', 'default') ON CONFLICT DO NOTHING;

-- social_accounts replaces credentials. secret_encrypted holds the tokens,
-- encrypted with CREDENTIAL_KEY, which is never stored here.
CREATE TABLE social_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  platform TEXT NOT NULL,
  external_account_id TEXT NOT NULL DEFAULT '',
  display_name TEXT,
  secret_encrypted TEXT,
  key_id TEXT,
  expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'active',
  meta JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT social_accounts_brand_id_id_key UNIQUE (brand_id, id),
  CONSTRAINT social_accounts_account_key UNIQUE (brand_id, platform, external_account_id)
);
CREATE TABLE agent_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  brand_ids UUID[] NOT NULL,
  scopes TEXT[] NOT NULL,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE brand_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  job TEXT NOT NULL,
  days TEXT NOT NULL DEFAULT '*',
  local_time TIME NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  next_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT brand_schedules_brand_job_key UNIQUE (brand_id, job)
);

-- Every row that belongs to a brand says which. Rows from before brands existed
-- belong to the first one.
ALTER TABLE assets ADD COLUMN brand_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE assets ALTER COLUMN brand_id DROP DEFAULT;  -- it only fills the rows already there
ALTER TABLE assets ADD CONSTRAINT assets_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id);
ALTER TABLE concepts ADD COLUMN brand_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE concepts ALTER COLUMN brand_id DROP DEFAULT;  -- it only fills the rows already there
ALTER TABLE concepts ADD CONSTRAINT concepts_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id);
ALTER TABLE posts ADD COLUMN brand_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE posts ALTER COLUMN brand_id DROP DEFAULT;  -- it only fills the rows already there
ALTER TABLE posts ADD CONSTRAINT posts_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id);
ALTER TABLE publications ADD COLUMN brand_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE publications ALTER COLUMN brand_id DROP DEFAULT;  -- it only fills the rows already there
ALTER TABLE publications ADD CONSTRAINT publications_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id);
ALTER TABLE metrics ADD COLUMN brand_id UUID NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
ALTER TABLE metrics ALTER COLUMN brand_id DROP DEFAULT;  -- it only fills the rows already there

-- A shadow draft from a newer engine: shown for comparison, never approved or published.
ALTER TABLE posts ADD COLUMN is_test BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE metrics ADD CONSTRAINT metrics_brand_id_fkey FOREIGN KEY (brand_id) REFERENCES brands(id);
ALTER TABLE assets ADD CONSTRAINT assets_brand_id_id_key UNIQUE (brand_id, id);
ALTER TABLE concepts ADD CONSTRAINT concepts_brand_id_id_key UNIQUE (brand_id, id);
ALTER TABLE posts ADD CONSTRAINT posts_brand_id_id_key UNIQUE (brand_id, id);
ALTER TABLE publications ADD CONSTRAINT publications_brand_id_id_key UNIQUE (brand_id, id);
ALTER TABLE posts ADD CONSTRAINT posts_asset_id_brand_fkey FOREIGN KEY (brand_id, asset_id) REFERENCES assets (brand_id, id);
ALTER TABLE posts ADD CONSTRAINT posts_concept_id_brand_fkey FOREIGN KEY (brand_id, concept_id) REFERENCES concepts (brand_id, id);
ALTER TABLE concepts ADD CONSTRAINT concepts_asset_id_brand_fkey FOREIGN KEY (brand_id, asset_id) REFERENCES assets (brand_id, id);
ALTER TABLE publications ADD CONSTRAINT publications_post_id_brand_fkey FOREIGN KEY (brand_id, post_id) REFERENCES posts (brand_id, id);
ALTER TABLE publications ADD COLUMN social_account_id UUID;
ALTER TABLE publications ADD CONSTRAINT publications_social_account_id_brand_fkey FOREIGN KEY (brand_id, social_account_id) REFERENCES social_accounts (brand_id, id);
ALTER TABLE metrics ADD CONSTRAINT metrics_post_id_brand_fkey FOREIGN KEY (brand_id, post_id) REFERENCES posts (brand_id, id);
ALTER TABLE audit_log ADD COLUMN brand_id UUID;
ALTER TABLE job_runs ADD COLUMN brand_id UUID;
CREATE INDEX ix_posts_brand_state ON posts (brand_id, state, scheduled_at);
CREATE INDEX ix_assets_brand ON assets (brand_id, times_used);

-- Used from phase 2 on: pillars, facts, sources, briefs, versions and results.
CREATE TABLE content_pillars (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  name TEXT NOT NULL,
  description TEXT,
  target_share NUMERIC NOT NULL,
  formats TEXT[],
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT content_pillars_brand_id_id_key UNIQUE (brand_id, id)
);
CREATE TABLE facts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  kind TEXT NOT NULL,
  subject TEXT,
  statement TEXT NOT NULL,
  value JSONB,
  valid_from TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  consent_ref TEXT,
  confirmed_by TEXT,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT facts_brand_id_id_key UNIQUE (brand_id, id)
);
CREATE TABLE sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  url TEXT NOT NULL,
  story TEXT,  -- sources on the same story share this name
  publisher TEXT,
  title TEXT,
  published_at TIMESTAMPTZ,
  fetched_at TIMESTAMPTZ,
  excerpt TEXT,
  content_hash TEXT,
  trust TEXT NOT NULL DEFAULT 'other',
  status TEXT NOT NULL DEFAULT 'ok',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sources_brand_id_id_key UNIQUE (brand_id, id)
);
CREATE TABLE briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  pillar_id UUID,
  content_type TEXT NOT NULL,
  vertical TEXT,
  format TEXT,
  goal TEXT,
  planned_for TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'proposed',
  payload JSONB,
  origin TEXT NOT NULL DEFAULT 'planner',
  pinned BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT briefs_brand_id_id_key UNIQUE (brand_id, id),
  CONSTRAINT briefs_pillar_id_brand_fkey FOREIGN KEY (brand_id, pillar_id) REFERENCES content_pillars (brand_id, id)
);
CREATE TABLE draft_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  post_id UUID NOT NULL,
  version INTEGER NOT NULL,
  content JSONB NOT NULL,
  layout_family TEXT,
  layout_variant TEXT,
  tokens JSONB,
  claims JSONB,
  created_by TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT draft_versions_brand_id_id_key UNIQUE (brand_id, id),
  CONSTRAINT draft_versions_post_version_key UNIQUE (post_id, version),
  CONSTRAINT draft_versions_post_id_brand_fkey FOREIGN KEY (brand_id, post_id) REFERENCES posts (brand_id, id) ON DELETE CASCADE
);
CREATE TABLE renditions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  draft_version_id UUID NOT NULL,
  role TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  url TEXT,
  delivery_url TEXT,
  mime TEXT,
  width INTEGER,
  height INTEGER,
  duration_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'queued',
  attempt INTEGER NOT NULL DEFAULT 0,
  deadline_at TIMESTAMPTZ,
  checks JSONB,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT renditions_draft_version_id_brand_fkey FOREIGN KEY (brand_id, draft_version_id) REFERENCES draft_versions (brand_id, id) ON DELETE CASCADE
);
CREATE TABLE review_decisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  draft_version_id UUID NOT NULL,
  content_hash TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason_code TEXT,
  note TEXT,
  actor TEXT NOT NULL,
  platform_options JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT review_decisions_draft_version_id_brand_fkey FOREIGN KEY (brand_id, draft_version_id) REFERENCES draft_versions (brand_id, id) ON DELETE CASCADE
);
CREATE TABLE measurements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  publication_id UUID NOT NULL,
  age TEXT NOT NULL,
  views INTEGER,
  reach INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saves INTEGER,
  watch_time_ms BIGINT,
  raw JSONB,
  collected_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT measurements_publication_age_key UNIQUE (publication_id, age),
  CONSTRAINT measurements_publication_id_brand_fkey FOREIGN KEY (brand_id, publication_id) REFERENCES publications (brand_id, id) ON DELETE CASCADE
);
CREATE TABLE usage_costs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id UUID NOT NULL REFERENCES brands(id),
  post_id UUID,
  stage TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  units JSONB,
  cost_usd NUMERIC NOT NULL DEFAULT 0,
  free_units NUMERIC,
  outcome TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT usage_costs_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL
);
CREATE INDEX ix_usage_costs_brand_created ON usage_costs (brand_id, created_at);

-- ═════ Settings from the dashboard (same as db/migrations/008_settings.sql) ═════

-- How often a brand posts, when and in what shape. Empty means the built-in way.
ALTER TABLE brands ADD COLUMN IF NOT EXISTS posting JSONB;

-- Settings for the whole installation, changed on the System page. A row wins over the environment.
CREATE TABLE IF NOT EXISTS app_settings (
  name       TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
