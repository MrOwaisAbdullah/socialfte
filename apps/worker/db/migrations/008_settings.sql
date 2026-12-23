-- How often a brand posts, when and in what shape. Empty means the built-in way.
ALTER TABLE brands ADD COLUMN IF NOT EXISTS posting JSONB;

-- Settings for the whole installation, changed on the System page. A row wins over the environment.
CREATE TABLE IF NOT EXISTS app_settings (
  name       TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
