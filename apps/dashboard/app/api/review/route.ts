import { NextRequest, NextResponse } from 'next/server';
import { and, asc, count, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { brands, briefs, draftVersions, facts, posts, renditions } from '@/lib/db/schema';
import { currentBrandId } from '@/lib/brand';
import { freePlace } from '@/lib/bulk';
import { getDailyCap } from '@/lib/cap-limits';
import { clockOf, takenBy } from '@/lib/slots';
import { filterOf, filterSql } from '@/lib/post-filter';
import { postHash, type Content } from '@/lib/versions';

export const runtime = 'nodejs';

const QUEUE = ['review', 'approved', 'failed', 'publish_unknown'];

// GET /api/review?all=1&state=review&platform=&type=&day=today — drafts with what a reviewer needs to judge them.
export async function GET(request: NextRequest) {
  const all = request.nextUrl.searchParams.get('all') === '1';
  const state = QUEUE.includes(request.nextUrl.searchParams.get('state') ?? '') ? request.nextUrl.searchParams.get('state')! : 'review';
  // A link to one draft must find it, however far down the list it is.
  const first = request.nextUrl.searchParams.get('first') ?? '';
  const asked = /^[0-9a-f-]{36}$/i.test(first) ? [sql`${posts.id}::text = ${first.toLowerCase()} DESC`] : [];
  const open = await db.select().from(brands).where(ne(brands.status, 'archived'));
  const ids = all ? open.map((b) => b.id) : [await currentBrandId()];

  const filter = filterOf(request.nextUrl.searchParams);
  if (!filter) return NextResponse.json({ error: 'invalid request' }, { status: 400 });
  const wanted = filterSql(filter, open.filter((b) => ids.includes(b.id)));

  const counted = await db.select({ state: posts.state, value: count() }).from(posts)
    .where(and(inArray(posts.brandId, ids), inArray(posts.state, QUEUE), wanted)).groupBy(posts.state);
  const rows = await db.select().from(posts)
    .where(and(inArray(posts.brandId, ids), eq(posts.state, state), wanted))
    .orderBy(...asked, state === 'approved' ? asc(posts.scheduledAt) : desc(posts.createdAt)).limit(50);

  const versions = rows.length
    ? await db.select().from(draftVersions).where(inArray(draftVersions.postId, rows.map((p) => p.id))).orderBy(desc(draftVersions.version))
    : [];
  const newest = new Map<string, (typeof versions)[number]>();
  for (const v of versions) if (!newest.has(v.postId)) newest.set(v.postId, v);
  const images = newest.size
    ? await db.select().from(renditions)
        .where(inArray(renditions.draftVersionId, [...newest.values()].map((v) => v.id))).orderBy(asc(renditions.position))
    : [];
  const briefIds = [...newest.values()].map((v) => (v.content as Content).brief_id as string).filter(Boolean);
  const reasons = briefIds.length ? await db.select().from(briefs).where(inArray(briefs.id, briefIds)) : [];
  const known = await db.select().from(facts).where(inArray(facts.brandId, ids));
  const offered = state === 'review' || state === 'failed';
  const taken = await takenBy(db, offered ? open.filter((b) => ids.includes(b.id)) : []);

  return NextResponse.json({
    counts: Object.fromEntries(counted.map((c) => [c.state, c.value])),
    items: rows.map((post) => {
      const version = newest.get(post.id);
      const content = (version?.content ?? {}) as Content;
      const mine = images.filter((r) => r.draftVersionId === version?.id);
      const brand = open.find((b) => b.id === post.brandId);
      const brief = reasons.find((b) => b.id === content.brief_id)?.payload as { topic?: string; reason?: string; angle?: string } | undefined;
      const claims = (version?.claims ?? []) as { text: string; fact_id: string }[];
      return {
        id: post.id,
        brandId: post.brandId,
        brandName: brand?.name || brand?.slug || '',
        timezone: brand?.timezone ?? 'Asia/Karachi',
        platform: post.platform,
        format: post.format,
        state: post.state,
        caption: post.caption ?? '',
        // A reel has a cover and, once rendered, the video.
        video: mine.find((r) => r.role === 'reel')?.url ?? null,
        images: post.format === 'reel' ? mine.filter((r) => r.role === 'cover').map((r) => r.url!)
          : mine.length > 1 ? mine.map((r) => r.url!) : post.renderUrl ? [post.renderUrl] : [],
        scheduledAt: post.scheduledAt,
        // Where it lands if it is approved next, and the limit that decides it.
        slot: offered && brand && !post.isTest ? freePlace(post, taken.get(brand.id)!, clockOf(brand)) : null,
        cap: brand ? getDailyCap(post.platform, post.format, brand.caps) : null,
        error: post.error,
        isTest: post.isTest,
        aiImage: content.ai_image === true,
        topic: brief?.topic ?? '',
        reason: [brief?.angle, brief?.reason].filter(Boolean).join('. '),
        claims: claims.map((claim) => {
          const fact = known.find((f) => f.id === claim.fact_id);
          return { text: claim.text, fact: fact?.statement ?? null, kind: fact?.kind ?? null };
        }),
        note: (mine.find((r) => r.checks)?.checks as { vision?: { note?: string; score?: number } } | undefined)?.vision ?? null,
        sources: (content.sources ?? []) as { url: string; publisher: string; date: string }[],
        reviewRole: (content.review_role as string | undefined) ?? null,
        layout: version?.layoutFamily ?? null,
        fields: content.pages?.[0]?.props ?? null,
        version: version?.version ?? null,
        contentHash: postHash(post, version),
      };
    }),
  });
}
