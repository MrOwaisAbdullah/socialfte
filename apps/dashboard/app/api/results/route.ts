// What the brand's published posts have done: the newest numbers of each, and what they show.
import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { summarize } from '@/lib/results';

export const dynamic = 'force-dynamic';

export type PostResult = {
  id: string; platform: string; format: string; caption: string | null; picture: string | null; publishedAt: string | null; kind: string;
  reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; error: string | null;
};

export async function GET() {
  const brandId = await currentBrandId();
  const [results, rejected] = await Promise.all([
    db.execute<PostResult>(sql`
      SELECT * FROM (
        SELECT DISTINCT ON (p.id) p.id, p.platform, p.format, p.caption, p.render_url AS picture, p.published_at AS "publishedAt",
               COALESCE(v.layout_family, p.format) AS kind, m.reach, m.likes, m.comments, m.shares, m.saves, m.error
        FROM posts p
        JOIN metrics m ON m.post_id = p.id
        LEFT JOIN LATERAL (SELECT layout_family FROM draft_versions WHERE post_id = p.id ORDER BY version DESC LIMIT 1) v ON true
        WHERE p.brand_id = ${brandId} AND p.state = 'published'
        ORDER BY p.id, m.collected_at DESC
      ) latest ORDER BY "publishedAt" DESC NULLS LAST
    `),
    db.execute<{ reason_code: string; count: number }>(sql`
      SELECT reason_code, COUNT(*)::int AS count FROM review_decisions
      WHERE brand_id = ${brandId} AND decision = 'reject' AND reason_code IS NOT NULL AND created_at > now() - interval '90 days'
      GROUP BY reason_code ORDER BY count DESC
    `),
  ]);
  const summary = summarize(results.rows.map((r) => ({
    postId: r.id, kind: r.kind, reach: Number(r.reach ?? 0),
    actions: [r.likes, r.saves, r.comments, r.shares].reduce<number>((sum, n) => sum + Number(n ?? 0), 0),
  })));
  return NextResponse.json({
    summary, rejected: rejected.rows.map((r) => ({ code: r.reason_code, count: r.count })),
    posts: results.rows.slice(0, 100).map((r) => ({ ...r, publishedAt: r.publishedAt && new Date(r.publishedAt).toISOString() })),
  });
}
