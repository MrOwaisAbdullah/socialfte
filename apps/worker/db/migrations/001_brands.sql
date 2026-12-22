-- Upgrades a database created before brands existed. Adds only; removes nothing.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS publications (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id      UUID REFERENCES posts(id) ON DELETE SET NULL,
  platform     TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'sending',
  external_id  TEXT,
  error        TEXT,
  started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS ix_publications_post_id ON publications (post_id);
ALTER TABLE publications DROP CONSTRAINT IF EXISTS publications_post_id_fkey;
ALTER TABLE publications ADD CONSTRAINT publications_post_id_fkey FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS brand_config (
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
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS brand_name      TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS tagline         TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS primary_color   TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS accent_color    TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS light_color     TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS dark_color      TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS muted_color     TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS secondary_color TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS ink_color       TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS font_heading    TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS font_body       TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS logo_url        TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS social_handle   TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS phone           TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS website         TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS show_brand_mark BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS caption_language TEXT;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS target_platforms TEXT[] DEFAULT ARRAY['facebook', 'instagram', 'youtube_shorts', 'tiktok'];
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS setup_complete  BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE brand_config ADD COLUMN IF NOT EXISTS updated_at      TIMESTAMPTZ NOT NULL DEFAULT now();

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
