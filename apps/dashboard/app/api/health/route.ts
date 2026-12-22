import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { explainFailure } from '@/lib/automations';
import { platformName } from '@/lib/platforms';

// What needs the owner's attention, across all open brands.
export async function GET() {
  const rows = async (query: ReturnType<typeof sql>) => (await db.execute(query)).rows as Record<string, string>[];
  const [jobs, posts, accounts, spend, paused] = await Promise.all([
    rows(sql`SELECT job_id, error FROM (SELECT DISTINCT ON (job_id) job_id, status, error FROM job_runs
             ORDER BY job_id, started_at DESC) latest WHERE status = 'failed'`),
    rows(sql`SELECT state, COUNT(*)::text AS count FROM posts
             WHERE state IN ('failed', 'publish_unknown') AND NOT is_test GROUP BY state`),
    rows(sql`SELECT b.name AS brand, a.platform, a.expires_at::date::text AS day FROM social_accounts a
             JOIN brands b ON b.id = a.brand_id
             WHERE b.status <> 'archived' AND a.expires_at < now() + interval '7 days'`),
    rows(sql`SELECT COALESCE(SUM(cost_usd), 0)::text AS usd FROM usage_costs WHERE created_at >= date_trunc('month', now())`),
    rows(sql`SELECT COUNT(*) FILTER (WHERE publishing_paused)::text AS paused, COUNT(*)::text AS total
             FROM brands WHERE status <> 'archived'`),
  ]);
  const problems = [
    ...new Set(jobs.map((j) => explainFailure(j.job_id, j.error ?? ''))),
    ...posts.map((p) => {
      const many = `${p.count} ${Number(p.count) === 1 ? 'post' : 'posts'}`;
      return p.state === 'failed' ? `${many} did not go out. Open the brand's posts, under Problems, for the reason.` : `${many} may or may not be live. Check the platform.`;
    }),
    ...accounts.map((a) => `${a.brand}: the ${platformName(a.platform)} sign-in runs out on ${a.day}.`),
  ];
  return NextResponse.json({
    problems,
    spentUsd: Number(spend[0]?.usd ?? 0),
    allPaused: Number(paused[0]?.total) > 0 && paused[0].paused === paused[0].total,
  });
}
