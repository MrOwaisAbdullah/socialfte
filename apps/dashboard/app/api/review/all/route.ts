// One decision for every post of a brand in a tab.
// GET  ?states=review&platform=  what would happen, for the confirmation
// POST {brandId, action: approve|reject|delete|undo, states, platform, seenAt, claimsToo, reasonCode, ids}
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gt, inArray, lte, ne, type SQL } from 'drizzle-orm';
import { currentBrand } from '@/lib/brand';
import { getDailyCap } from '@/lib/cap-limits';
import { isUuid } from '@/lib/brand-id';
import { planApproval, slotKey, summarize } from '@/lib/bulk';
import { db } from '@/lib/db/client';
import { deletePosts } from '@/lib/delete-posts';
import { auditLog, draftVersions, facts, posts, reviewDecisions } from '@/lib/db/schema';
import { PLATFORMS } from '@/lib/platforms';
import { STATE_LABELS } from '@/lib/post-states';
import { REJECT_REASONS } from '@/lib/reasons';
import type { Content } from '@/lib/versions';
import { fromZone, partsIn } from '@/lib/zone';

export const runtime = 'nodejs';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });
type Brand = Awaited<ReturnType<typeof currentBrand>>;

/** The posts meant. One that is being sent right now is never among them. */
function chosen(brand: Brand, states: string[], platform: string): SQL | undefined {
  return and(
    eq(posts.brandId, brand.id), ne(posts.state, 'publishing'),
    states.length ? inArray(posts.state, states) : undefined,
    platform ? eq(posts.platform, platform) : undefined,
  );
}

function readScope(states: unknown, platform: unknown) {
  const list = Array.isArray(states) ? states : [];
  if (!list.every((s) => typeof s === 'string' && s in STATE_LABELS)) return null;
  if (platform && !PLATFORMS.some((p) => p.id === platform)) return null;
  return { states: list as string[], platform: (platform as string) || '' };
}

async function newestVersions(ids: string[]) {
  const newest = new Map<string, typeof draftVersions.$inferSelect>();
  if (!ids.length) return newest;
  for (const v of await db.select().from(draftVersions).where(inArray(draftVersions.postId, ids)).orderBy(desc(draftVersions.version))) {
    if (!newest.has(v.postId)) newest.set(v.postId, v);
  }
  return newest;
}

async function readyToApprove(brand: Brand, where: SQL | undefined) {
  const rows = await db.select().from(posts).where(where).orderBy(posts.createdAt);
  const versions = await newestVersions(rows.map((r) => r.id));
  const known = new Set((await db.select({ id: facts.id }).from(facts).where(eq(facts.brandId, brand.id))).map((f) => f.id));
  const coming = await db.select({ platform: posts.platform, format: posts.format, scheduledAt: posts.scheduledAt }).from(posts)
    .where(and(eq(posts.brandId, brand.id), eq(posts.state, 'approved'), gt(posts.scheduledAt, new Date())));
  const taken = new Map<string, number>();
  for (const p of coming) {
    const key = slotKey(p.platform, p.format, partsIn(p.scheduledAt!, brand.timezone).date);
    taken.set(key, (taken.get(key) ?? 0) + 1);
  }
  const candidates = rows.map((post) => {
    const version = versions.get(post.id);
    const content = (version?.content ?? {}) as Content;
    return {
      id: post.id, platform: post.platform, format: post.format, scheduledAt: post.scheduledAt, isTest: post.isTest, hasPicture: !!post.renderUrl,
      role: (content.review_role as string | undefined) || null, expiresAt: content.expires_at ? new Date(content.expires_at as string) : null,
      unbacked: ((version?.claims ?? []) as { fact_id: string }[]).filter((c) => !known.has(c.fact_id)).length,
    };
  });
  const plan = (claimsToo: boolean) => planApproval(candidates, taken, {
    capOf: (platform, format) => getDailyCap(platform, format, brand.caps), dateOf: (at) => partsIn(at, brand.timezone).date,
    at: (date, time) => fromZone(date, time, brand.timezone), claimsToo,
  });
  return { rows, versions, plan };
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const scope = readScope((query.get('states') ?? '').split(',').filter(Boolean), query.get('platform'));
  if (!scope) return refuse('invalid request', 400);
  const seenAt = new Date().toISOString();
  const brand = await currentBrand();
  const where = chosen(brand, scope.states, scope.platform);
  if (scope.states.join() !== 'review') {
    const rows = await db.select({ isTest: posts.isTest, state: posts.state }).from(posts).where(where);
    return NextResponse.json({ seenAt, total: rows.length, tests: rows.filter((r) => r.isTest).length, live: rows.filter((r) => r.state === 'published').length, platforms: [] });
  }
  const { rows, plan } = await readyToApprove(brand, where);
  return NextResponse.json({
    seenAt, total: rows.length, tests: rows.filter((r) => r.isTest).length, live: 0, platforms: [...new Set(rows.filter((r) => !r.isTest).map((r) => r.platform))],
    approve: summarize(plan(false)), approveClaims: summarize(plan(true)),
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const brand = await currentBrand();
  // Everything goes at once here, so the brand is named twice and both must agree.
  if (!body || body.brandId !== brand.id || brand.status === 'archived') return refuse('invalid request', 400);

  const record = async (tx: Pick<typeof db, 'insert'>, action: string, to: string, changed: { id: string; at?: Date | null }[], versions: Awaited<ReturnType<typeof newestVersions>>, reasonCode: string | null = null) => {
    if (!changed.length) return;
    // No note here: the writer reads the notes of rejected drafts as advice.
    const decided = changed.flatMap(({ id }) => {
      const v = versions.get(id);
      return v ? [{ brandId: brand.id, draftVersionId: v.id, contentHash: v.contentHash, decision: action, reasonCode, note: null, actor: 'dashboard' }] : [];
    });
    if (decided.length) await tx.insert(reviewDecisions).values(decided);
    await tx.insert(auditLog).values(changed.map(({ id, at }) => ({
      brandId: brand.id, actor: 'dashboard', action: `post_${action}`, subjectId: id, payload: { to, scheduledAt: at ?? null, reasonCode, all: true },
    })));
  };

  if (body.action === 'undo') {
    const ids = Array.isArray(body.ids) ? body.ids.filter(isUuid) : [];
    if (!ids.length) return refuse('invalid request', 400);
    const versions = await newestVersions(ids);
    const back = await db.transaction(async (tx) => {
      const changed = await tx.update(posts).set({ state: 'review', updatedAt: new Date() })
        .where(and(eq(posts.brandId, brand.id), eq(posts.state, 'approved'), inArray(posts.id, ids))).returning({ id: posts.id });
      await record(tx, 'undo', 'review', changed, versions);
      return changed;
    });
    return NextResponse.json({ count: back.length });
  }

  const scope = readScope(body.states, body.platform);
  const seenAt = new Date(body.seenAt ?? NaN);
  if (!scope || Number.isNaN(seenAt.getTime())) return refuse('invalid request', 400);
  // Only what the confirmation counted. A draft made or changed since then waits for its own decision.
  const where = and(chosen(brand, scope.states, scope.platform), lte(posts.updatedAt, seenAt));

  if (body.action === 'delete') {
    const gone = await db.transaction(async (tx) => {
      const rows = await deletePosts(tx, where);
      if (rows.length) {
        await tx.insert(auditLog).values({
          brandId: brand.id, actor: 'dashboard', action: 'posts_bulk_deleted', subjectId: rows.map((r) => r.id).join(','),
          payload: { count: rows.length, platforms: [...new Set(rows.map((r) => r.platform))], states: [...new Set(rows.map((r) => r.state))], all: true },
        });
      }
      return rows;
    });
    return NextResponse.json({ count: gone.length });
  }

  if (scope.states.join() !== 'review') return refuse('Only posts that need review can be approved or rejected together.', 400);

  if (body.action === 'reject') {
    if (!(body.reasonCode in REJECT_REASONS)) return refuse('Choose a reason.', 400);
    const versions = await newestVersions((await db.select({ id: posts.id }).from(posts).where(where)).map((r) => r.id));
    const count = await db.transaction(async (tx) => {
      const changed = await tx.update(posts).set({ state: 'rejected', error: null, updatedAt: new Date() })
        .where(and(where, eq(posts.isTest, false))).returning({ id: posts.id });
      await record(tx, 'reject', 'rejected', changed, versions, body.reasonCode);
      return changed.length;
    });
    return NextResponse.json({ count });
  }

  if (body.action === 'approve') {
    const { versions, plan } = await readyToApprove(brand, where);
    const { ready } = plan(body.claimsToo === true);
    const approved = await db.transaction(async (tx) => {
      const changed: { id: string; at: Date }[] = [];
      const open = (ids: string[]) => and(where, inArray(posts.id, ids));
      const planned = ready.filter((r) => r.planned);
      if (planned.length) {
        const kept = await tx.update(posts).set({ state: 'approved', error: null, updatedAt: new Date() })
          .where(open(planned.map((r) => r.id))).returning({ id: posts.id });
        const ids = new Set(kept.map((r) => r.id));
        changed.push(...planned.filter((r) => ids.has(r.id)));
      }
      for (const one of ready.filter((r) => !r.planned)) {
        const [row] = await tx.update(posts).set({ state: 'approved', scheduledAt: one.at, error: null, updatedAt: new Date() })
          .where(open([one.id])).returning({ id: posts.id });
        if (row) changed.push(one);
      }
      await record(tx, 'approve', 'approved', changed, versions);
      return changed;
    });
    return NextResponse.json({ count: approved.length, ids: approved.map((r) => r.id) });
  }
  return refuse('unknown action', 400);
}
