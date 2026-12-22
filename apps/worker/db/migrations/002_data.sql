-- Moves existing records into the first brand. Nothing is deleted.

UPDATE brands b SET
  name = c.brand_name, tagline = c.tagline, primary_color = c.primary_color, accent_color = c.accent_color,
  light_color = c.light_color, dark_color = c.dark_color, muted_color = c.muted_color,
  secondary_color = c.secondary_color, ink_color = c.ink_color, font_heading = c.font_heading,
  font_body = c.font_body, logo_url = c.logo_url, social_handle = c.social_handle, phone = c.phone,
  website = c.website, show_brand_mark = c.show_brand_mark, caption_language = c.caption_language,
  target_platforms = c.target_platforms, setup_complete = c.setup_complete, updated_at = c.updated_at,
  status = CASE WHEN c.setup_complete THEN 'active' ELSE 'setup' END
FROM brand_config c WHERE c.key = 'default' AND b.id = '00000000-0000-0000-0000-000000000001';

-- A brand that already has posts is in use, whatever the setup wizard recorded.
UPDATE brands SET status = 'active' WHERE id = '00000000-0000-0000-0000-000000000001' AND status = 'setup' AND EXISTS (SELECT 1 FROM posts);

-- Posts already sent get the record that new sends write.
INSERT INTO publications (brand_id, post_id, platform, status, external_id, started_at, finished_at)
SELECT p.brand_id, p.id, p.platform,
       CASE p.state WHEN 'published' THEN 'published' ELSE 'delivered_as_draft' END,
       p.external_id, COALESCE(p.published_at, p.updated_at), COALESCE(p.published_at, p.updated_at)
FROM posts p
WHERE p.state IN ('published', 'tiktok_ready')
  AND NOT EXISTS (SELECT 1 FROM publications x WHERE x.post_id = p.id);

-- Approved without a date means "send at once". After an upgrade they are shown
-- to a person again instead of going out together.
WITH moved AS (
  UPDATE posts SET state = 'review', updated_at = now()
  WHERE state = 'approved' AND scheduled_at IS NULL
  RETURNING id, brand_id
)
INSERT INTO audit_log (actor, action, subject_id, payload, brand_id)
SELECT 'migration', 'returned_to_review', id::text,
       '{"reason": "approved without a date before the upgrade"}'::jsonb, brand_id
FROM moved;
