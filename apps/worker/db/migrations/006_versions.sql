-- Posts made before versions existed get one, so their history is complete (T021).
-- Only finished posts: a post still waiting keeps what its approval card refers to.
WITH added AS (
  INSERT INTO draft_versions (brand_id, post_id, version, content, claims, created_by, content_hash, created_at)
  SELECT p.brand_id, p.id, 1, jsonb_build_object('asset_id', p.asset_id, 'legacy', true), '[]'::jsonb,
         'migration', md5(concat_ws('|', p.caption, p.render_url)), p.created_at
  FROM posts p
  WHERE p.state IN ('published', 'tiktok_ready', 'rejected', 'skipped', 'failed')
    AND NOT EXISTS (SELECT 1 FROM draft_versions v WHERE v.post_id = p.id)
  RETURNING brand_id, post_id
)
INSERT INTO audit_log (actor, action, subject_id, payload, brand_id)
SELECT 'migration', 'version_added', post_id::text, '{}'::jsonb, brand_id FROM added;
