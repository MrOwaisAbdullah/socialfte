import { NextRequest, NextResponse } from "next/server";
import { and, eq, gte, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { posts, auditLog, concepts } from "@/lib/db/schema";
import { getDailyCap } from "@/lib/cap-limits";
import { canMove, STATE_LABELS } from "@/lib/post-states";
import { currentBrand } from "@/lib/brand";
import { deletePosts } from "@/lib/delete-posts";
import { UNDO_MS } from "@/lib/review";
import { nextPlace } from "@/lib/slots";
import { fromZone, partsIn } from "@/lib/zone";

const ACTIVE_STATES = ["review", "approved", "publishing", "publish_unknown", "tiktok_ready"];

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let body: { scheduledAt?: string; state?: string; when?: "now" };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const brand = await currentBrand();
  const [existing] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), eq(posts.brandId, brand.id)));
  if (!existing) {
    return NextResponse.json({ error: "post not found" }, { status: 404 });
  }

  // State change (approve / reject / skip)
  if (body.state) {
    if (existing.isTest) {
      return NextResponse.json({ error: "This is a test draft. It cannot be approved or published." }, { status: 409 });
    }
    if (!canMove(existing.state, body.state)) {
      return NextResponse.json(
        { error: `This post is "${STATE_LABELS[existing.state] ?? existing.state}" and cannot be changed to that.` },
        { status: 409 }
      );
    }
    if (body.state === "approved" && !existing.renderUrl) {
      return NextResponse.json({ error: "This post has no image or video yet." }, { status: 409 });
    }
    // Conditional on the state we just read: if the worker claimed the post in
    // between, nothing changes and the person is told.
    // An approved post gets the next free place within the daily limit, unless it is wanted now.
    const { changed, scheduledAt } = await db.transaction(async (tx) => {
      const scheduledAt = body.state !== "approved" ? existing.scheduledAt
        : body.when === "now" ? new Date(Date.now() + UNDO_MS) : await nextPlace(tx, brand, existing);
      const changed = await tx.update(posts)
        .set({
          state: body.state,
          scheduledAt,
          error: null,
          updatedAt: new Date(),
          ...(body.state === "published" ? { publishedAt: new Date() } : {}),
        })
        .where(and(eq(posts.id, id), eq(posts.state, existing.state)))
        .returning({ id: posts.id });
      return { changed, scheduledAt };
    });
    if (changed.length === 0) {
      return NextResponse.json({ error: "This post just changed. Refresh and try again." }, { status: 409 });
    }

    await db.insert(auditLog).values({
      brandId: brand.id,
      actor: "dashboard",
      action: `post_${body.state}`,
      subjectId: id,
      payload: { previousState: existing.state, newState: body.state, scheduledAt },
    });

    // Retire the concept this post was composed from — an approved concept
    // used to stay in compose_batch's reusable pool forever, so the same
    // concept kept generating more posts indefinitely even after one of
    // them was already approved. Soft-retire (state='used') rather than
    // delete: the row (and its headlines/captions) stays for history, it
    // just drops out of _get_approved_concept()'s `state = 'approved'`
    // query so it can never be picked again.
    if (body.state === "approved" && existing.conceptId) {
      await db
        .update(concepts)
        .set({ state: "used", updatedAt: new Date() })
        .where(eq(concepts.id, existing.conceptId));

      await db.insert(auditLog).values({
        brandId: brand.id,
        actor: "dashboard",
        action: "concept_retired",
        subjectId: existing.conceptId,
        payload: { reason: "post_approved", postId: id },
      });
    }

    return NextResponse.json({ id, state: body.state, scheduledAt });
  }

  if (["publishing", "published", "publish_unknown"].includes(existing.state)) {
    return NextResponse.json({ error: "This post has already been sent." }, { status: 409 });
  }

  // Reschedule
  if (!body.scheduledAt) {
    return NextResponse.json({ error: "scheduledAt or state is required" }, { status: 400 });
  }

  const newScheduledAt = new Date(body.scheduledAt);
  if (Number.isNaN(newScheduledAt.getTime())) {
    return NextResponse.json({ error: "scheduledAt is not a valid date" }, { status: 400 });
  }

  const previousScheduledAt = existing.scheduledAt;

  await db
    .update(posts)
    .set({ scheduledAt: newScheduledAt, updatedAt: new Date() })
    .where(eq(posts.id, id));

  // The daily limit counts the brand's day.
  const day = partsIn(newScheduledAt, brand.timezone).date;
  const dayStart = fromZone(day, "00:00", brand.timezone);
  const dayEnd = fromZone(new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10), "00:00", brand.timezone);

  const sameDayPosts = await db
    .select({ id: posts.id, state: posts.state })
    .from(posts)
    .where(
      and(
        eq(posts.brandId, brand.id),
        eq(posts.platform, existing.platform),
        gte(posts.scheduledAt, dayStart),
        lt(posts.scheduledAt, dayEnd)
      )
    );

  const count = sameDayPosts.filter((p) => ACTIVE_STATES.includes(p.state)).length;
  const cap = getDailyCap(existing.platform, existing.format, brand.caps);

  await db.insert(auditLog).values({
    brandId: brand.id,
    actor: "dashboard_calendar",
    action: "post_rescheduled",
    subjectId: id,
    payload: {
      previousScheduledAt: previousScheduledAt?.toISOString() ?? null,
      newScheduledAt: newScheduledAt.toISOString(),
    },
  });

  return NextResponse.json({
    id,
    scheduledAt: newScheduledAt.toISOString(),
    capStatus: { count, cap, overCap: count > cap },
  });
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const brand = await currentBrand();
  const [existing] = await db
    .select()
    .from(posts)
    .where(and(eq(posts.id, id), eq(posts.brandId, brand.id)))
    .limit(1);
  if (!existing) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }

  await db.transaction((tx) => deletePosts(tx, eq(posts.id, id)));

  await db.insert(auditLog).values({
    brandId: brand.id,
    actor: "dashboard",
    action: "post_deleted",
    subjectId: id,
    payload: {
      platform: existing.platform,
      state: existing.state,
      scheduledAt: existing.scheduledAt?.toISOString() ?? null,
    },
  });

  return NextResponse.json({ ok: true });
}
