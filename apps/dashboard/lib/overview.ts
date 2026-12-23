// Every brand with the numbers the menu, Home and the brand list show.
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';

export type BrandOverview = {
  id: string; name: string; slug: string; status: string; vertical: string | null; about: string | null;
  primaryColor: string | null; logoUrl: string | null; timezone: string; publishingPaused: boolean; engine: string;
  waiting: number; scheduled: number; published: number; problems: number; photos: number; facts: number;
  nextAt: string | null; drafting: boolean; pictures: string[]; targetPlatforms: string[] | null;
  lastDraft: { made: number; error: string | null; at: string } | null;
  accounts: { platform: string; name: string | null; expiresAt: string | null }[];
};

export async function brandOverviews(): Promise<BrandOverview[]> {
  const { rows } = await db.execute<BrandOverview>(sql`
    SELECT b.id, COALESCE(NULLIF(b.name, ''), b.slug) AS name, b.slug, b.status, b.vertical, b.about,
      b.primary_color AS "primaryColor", b.logo_url AS "logoUrl", b.timezone, b.publishing_paused AS "publishingPaused",
      b.target_platforms AS "targetPlatforms", CASE WHEN b.target_platforms IS NULL OR b.target_platforms && ARRAY['instagram','facebook'] THEN 'v2' ELSE 'v1' END AS engine,
      p.waiting, p.scheduled, p.published, p.problems, to_char(p.next_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "nextAt",
      (SELECT COUNT(*)::int FROM assets a WHERE a.brand_id = b.id AND a.kind = 'photo' AND a.reject_reason IS NULL) AS photos,
      (SELECT COUNT(*)::int FROM facts f WHERE f.brand_id = b.id AND (f.valid_until IS NULL OR f.valid_until > now())) AS facts,
      COALESCE((SELECT json_agg(json_build_object('platform', s.platform, 'name', s.display_name, 'expiresAt', s.expires_at) ORDER BY s.platform)
        FROM social_accounts s WHERE s.brand_id = b.id), '[]') AS accounts,
      COALESCE((SELECT json_agg(r.render_url) FROM (SELECT render_url FROM posts WHERE brand_id = b.id
        AND render_url IS NOT NULL AND render_url NOT LIKE '%.mp4' ORDER BY created_at DESC LIMIT 3) r), '[]') AS pictures,
      COALESCE(d.action = 'drafting_started' AND d.created_at > now() - interval '35 minutes', false) AS drafting,
      CASE WHEN d.action = 'drafting_finished' THEN d.payload || jsonb_build_object('at', d.created_at) END AS "lastDraft"
    FROM brands b
    LEFT JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE state = 'review')::int AS waiting,
        COUNT(*) FILTER (WHERE state = 'approved')::int AS scheduled,
        COUNT(*) FILTER (WHERE state = 'published')::int AS published,
        COUNT(*) FILTER (WHERE state IN ('failed', 'publish_unknown'))::int AS problems,
        MIN(scheduled_at) FILTER (WHERE state = 'approved') AS next_at
      FROM posts WHERE brand_id = b.id AND NOT is_test
    ) p ON true
    LEFT JOIN LATERAL (
      SELECT action, payload, created_at FROM audit_log
      WHERE subject_id = b.id::text AND action IN ('drafting_started', 'drafting_finished') AND created_at > now() - interval '1 day'
      ORDER BY created_at DESC LIMIT 1
    ) d ON true
    ORDER BY b.created_at
  `);
  return rows;
}
