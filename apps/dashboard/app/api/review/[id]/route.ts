import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { auditLog, brands, posts, reviewDecisions } from '@/lib/db/schema';
import { isUuid } from '@/lib/brand-id';
import { canMove, STATE_LABELS } from '@/lib/post-states';
import { REJECT_REASONS } from '@/lib/reasons';
import { sendTime, UNDO_MS } from '@/lib/review';
import { nextPlace } from '@/lib/slots';
import { latestVersion, postHash, type Content } from '@/lib/versions';

export const runtime = 'nodejs';

const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

// POST /api/review/:id  {brandId, action: approve|reject|undo, contentHash, when, reasonCode, note}
// `when` is "slot" for the next free place within the daily limit, "now", or a date and time.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body || !isUuid(id) || !isUuid(body.brandId)) return refuse('invalid request', 400);
  // The request names its brand; a post of another brand does not exist for it.
  const [post] = await db.select().from(posts).where(and(eq(posts.id, id), eq(posts.brandId, body.brandId)));
  if (!post) return refuse('post not found', 404);
  const [brand] = await db.select({ id: brands.id, status: brands.status, timezone: brands.timezone, caps: brands.caps, posting: brands.posting }).from(brands).where(eq(brands.id, post.brandId));
  if (!brand || brand.status === 'archived') return refuse('post not found', 404);

  // live and not_live settle a post that may or may not have been sent.
  const to = { approve: 'approved', reject: 'rejected', undo: 'review', live: 'published', not_live: 'approved' }[body.action as string];
  if (!to) return refuse('unknown action', 400);
  if (post.isTest) return refuse('This is a test draft. It cannot be approved or published.', 409);
  const settling = body.action === 'live' || body.action === 'not_live';
  if (!canMove(post.state, to) || (body.action === 'undo' && post.state !== 'approved') || (settling && post.state !== 'publish_unknown')) {
    return refuse(`This post is "${STATE_LABELS[post.state] ?? post.state}" and cannot be changed to that.`, 409);
  }
  const version = await latestVersion(post.id);
  if (!settling && body.action !== 'undo' && body.contentHash !== postHash(post, version)) {
    return refuse('This post changed after you opened it. Refresh and look again.', 409);
  }

  if (body.action === 'reject' && !(body.reasonCode in REJECT_REASONS)) return refuse('Choose a reason.', 400);
  const content = (version?.content ?? {}) as Content;
  if (body.action === 'approve') {
    if (!post.renderUrl) return refuse('This post has no image or video yet.', 409);
    if (content.review_role && !String(body.reviewerRole ?? '').trim()) {
      return refuse(`This needs to be approved by ${content.review_role}. Say who is approving.`, 400);
    }
  }

  return db.transaction(async (tx) => {
    let scheduledAt: Date | null = post.scheduledAt;
    if (body.action === 'approve') {
      const time = body.when === 'slot' ? { at: await nextPlace(tx, brand, post) } : sendTime(body.when);
      if ('error' in time) return refuse(time.error, 400);
      scheduledAt = time.at;
      if (content.expires_at && new Date(content.expires_at as string) < time.at) {
        return refuse(body.when === 'slot'
          ? 'This news will be out of date before the next free place. Publish it now or reject it.'
          : 'This news will be out of date by then. Choose an earlier time or reject it.', 409);
      }
    }
    if (body.action === 'not_live') scheduledAt = new Date(Date.now() + UNDO_MS);

    // Only if nothing moved it in between.
    const changed = await tx.update(posts)
      .set({ state: to, scheduledAt, error: null, updatedAt: new Date(), ...(body.action === 'live' ? { publishedAt: new Date() } : {}) })
      .where(and(eq(posts.id, post.id), eq(posts.state, post.state)))
      .returning({ id: posts.id });
    if (changed.length === 0) return refuse('This post just changed. Refresh and try again.', 409);

    const role = body.action === 'approve' && body.reviewerRole ? `Approved by role: ${String(body.reviewerRole).slice(0, 80)}. ` : '';
    const note = role + (typeof body.note === 'string' ? body.note.slice(0, 500) : '') || null;
    if (version && !settling) {
      await tx.insert(reviewDecisions).values({
        brandId: post.brandId, draftVersionId: version.id, contentHash: version.contentHash,
        decision: body.action, reasonCode: body.action === 'reject' ? body.reasonCode : null, note, actor: 'dashboard',
      });
    }
    await tx.insert(auditLog).values({
      brandId: post.brandId, actor: 'dashboard', action: `post_${body.action}`, subjectId: post.id,
      payload: { from: post.state, to, scheduledAt, reasonCode: body.reasonCode ?? null, note },
    });
    return NextResponse.json({ id: post.id, state: to, scheduledAt });
  });
}
