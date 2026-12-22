import { sql } from 'drizzle-orm';
import { currentBrandId } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { REJECT_REASONS } from '@/lib/reasons';
import { summarize, type Result } from '@/lib/results';

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

export default async function ResultsSummary() {
  const brandId = await currentBrandId();
  // The latest numbers of each published post, with the layout it used.
  const [results, rejected] = await Promise.all([
    db.execute<{ post_id: string; kind: string; reach: number; actions: number }>(sql`
      SELECT DISTINCT ON (p.id) p.id AS post_id, COALESCE(v.layout_family, p.format) AS kind, COALESCE(m.reach, 0) AS reach,
             COALESCE(m.likes, 0) + COALESCE(m.saves, 0) + COALESCE(m.comments, 0) + COALESCE(m.shares, 0) AS actions
      FROM posts p
      JOIN metrics m ON m.post_id = p.id
      LEFT JOIN LATERAL (SELECT layout_family FROM draft_versions WHERE post_id = p.id ORDER BY version DESC LIMIT 1) v ON true
      WHERE p.brand_id = ${brandId} AND p.state = 'published'
      ORDER BY p.id, m.collected_at DESC
    `),
    db.execute<{ reason_code: string; count: number }>(sql`
      SELECT reason_code, COUNT(*)::int AS count FROM review_decisions
      WHERE brand_id = ${brandId} AND decision = 'reject' AND created_at > now() - interval '90 days'
      GROUP BY reason_code ORDER BY count DESC
    `),
  ]);
  const rows: Result[] = results.rows.map((r) => ({ postId: r.post_id, kind: r.kind, reach: Number(r.reach), actions: Number(r.actions) }));
  const summary = summarize(rows);

  return (
    <section aria-label="What has worked" className="flex flex-col gap-3 rounded-lg border border-dark/10 bg-light p-4 font-body text-sm text-dark">
      <h2 className="font-heading text-xl text-primary">What has worked</h2>
      {!summary.enough ? (
        <p>Not enough data yet: {summary.have} of {summary.need} published posts have numbers. Nothing is changed because of results until then.</p>
      ) : (
        <>
          <p>On average {percent(summary.overall)} of the people reached liked, saved, commented or shared.</p>
          <ul className="list-disc pl-5">
            {summary.groups.map((g) => (
              <li key={g.kind}>{g.kind.replace(/_/g, ' ')} {g.verdict}: {percent(g.rate)} over {g.posts} posts.</li>
            ))}
          </ul>
          <p className="text-muted">The plan leans toward what does better. A fifth of it still follows your own shares.</p>
        </>
      )}
      {rejected.rows.length > 0 && (
        <p>Rejected in the last 90 days: {rejected.rows.map((r) => `${REJECT_REASONS[r.reason_code] ?? r.reason_code} ${r.count}`).join(', ')}.</p>
      )}
    </section>
  );
}
