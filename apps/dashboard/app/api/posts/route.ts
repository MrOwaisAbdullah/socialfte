// GET /api/posts — list all posts. state=a,b keeps only those states. platform, type and day=today narrow it.
// GET /api/posts?weekStart=YYYY-MM-DD — Calendar week data (Week 5, US4, T039/T040).
// GET /api/posts?schedulable=1&platform=<platform> — same-platform posts eligible
// to be manually placed on the calendar (Add to Calendar picker, reschedule path):
// excludes published and failed (the state the dashboard's "Reject" button writes).
// GET /api/posts?schedulable=1&crossPublishTo=<platform> — other-platform posts
// eligible to be duplicated onto <platform> (cross-publish path): same exclusions,
// plus restricted to posts whose format the target platform actually supports.
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gte, inArray, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { posts, templates } from '@/lib/db/schema';
import { getDailyCap } from '@/lib/cap-limits';
import { PLATFORM_FORMATS } from '@/lib/platform-formats';
import { currentBrand } from '@/lib/brand';
import { filterOf, filterSql } from '@/lib/post-filter';
import { partsIn } from '@/lib/zone';

// A post's calendar day: the day it actually went out (publishedAt) if it
// has, otherwise the day it's scheduled for, otherwise the day it was
// drafted. NULL scheduledAt is common (compose_batch.py doesn't always set
// one, and manually-reconciled/cross-posted rows never get one) — bucketing
// on scheduledAt alone made every such post invisible on every week view,
// forever, including ones that had already published. Same NULL-comparison
// trap already fixed twice on the worker side (publish_due.py,
// notify_review.py): `column >= x` is NULL, not true, when column IS NULL.
function displayDate(p: { scheduledAt: Date | null; publishedAt: Date | null; createdAt: Date | null }): Date | null {
  return p.publishedAt ?? p.scheduledAt ?? p.createdAt;
}

const PLATFORMS = ['facebook', 'instagram', 'youtube_shorts', 'tiktok'];
// Counted toward the day's cap-progress bar: queued/slotted posts that will
// consume capacity (review/approved/tiktok_ready) plus posts that already
// did (published) — matches what publish_due.py's _check_platform_cap()
// actually counts (today's published rows) instead of only showing queue
// depth and silently excluding posts that already went out.
const ACTIVE_STATES = ['review', 'approved', 'publishing', 'publish_unknown', 'tiktok_ready', 'published'];

function mondayOf(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay(); // 0 = Sunday
  const diff = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

export async function GET(request: NextRequest) {
  const weekStartParam = request.nextUrl.searchParams.get('weekStart');
  const stateFilter = request.nextUrl.searchParams.get('state');
  const schedulable = request.nextUrl.searchParams.get('schedulable');
  const brand = await currentBrand();
  const mine = eq(posts.brandId, brand.id);

  if (schedulable) {
    const platformFilter = request.nextUrl.searchParams.get('platform');
    const crossPublishTo = request.nextUrl.searchParams.get('crossPublishTo');
    const conditions = [mine, eq(posts.isTest, false), notInArray(posts.state, ['published', 'failed', 'rejected', 'publishing', 'publish_unknown'])];
    if (crossPublishTo) {
      const compatibleFormats = PLATFORM_FORMATS[crossPublishTo] ?? [];
      if (compatibleFormats.length === 0) {
        return NextResponse.json([]);
      }
      conditions.push(ne(posts.platform, crossPublishTo), inArray(posts.format, compatibleFormats));
    } else if (platformFilter) {
      conditions.push(eq(posts.platform, platformFilter));
    }
    const schedulablePosts = await db
      .select({
        id: posts.id,
        platform: posts.platform,
        format: posts.format,
        state: posts.state,
        caption: posts.caption,
        renderUrl: posts.renderUrl,
        scheduledAt: posts.scheduledAt,
        createdAt: posts.createdAt,
        templateId: posts.templateId,
        templateSlug: templates.slug,
        templateDisplayName: templates.displayName,
      })
      .from(posts)
      .leftJoin(templates, eq(posts.templateId, templates.id))
      .where(and(...conditions))
      .orderBy(desc(posts.createdAt))
      .limit(200);
    return NextResponse.json(
      schedulablePosts.map((p) => ({
        ...p,
        scheduledAt: p.scheduledAt?.toISOString() ?? null,
        createdAt: p.createdAt?.toISOString() ?? null,
      }))
    );
  }

  const filter = weekStartParam ? null : filterOf(request.nextUrl.searchParams);
  if (!weekStartParam && !filter) return NextResponse.json({ error: 'invalid request' }, { status: 400 });
  const wanted = filter ? filterSql(filter, [brand]) : undefined;

  // If no weekStart param, return all posts (for the /posts management page)
  if (!weekStartParam && !stateFilter) {
    const allPosts = await db
      .select({
        id: posts.id,
        platform: posts.platform,
        format: posts.format,
        state: posts.state,
        caption: posts.caption,
        renderUrl: posts.renderUrl,
        scheduledAt: posts.scheduledAt,
        externalId: posts.externalId,
        error: posts.error,
        createdAt: posts.createdAt,
        templateId: posts.templateId,
        assetId: posts.assetId,
        isTest: posts.isTest,
        aiImage: sql<boolean>`EXISTS (SELECT 1 FROM draft_versions v
          WHERE v.post_id = posts.id AND v.content->>'ai_image' = 'true')`,
        // Every slide must be visible before a carousel is approved.
        slides: sql<string[]>`(SELECT coalesce(json_agg(r.url ORDER BY r.position), '[]') FROM renditions r
          WHERE r.role = 'slide' AND r.draft_version_id = (SELECT v.id FROM draft_versions v
          WHERE v.post_id = posts.id ORDER BY v.version DESC LIMIT 1))`,
        templateSlug: templates.slug,
        templateDisplayName: templates.displayName,
      })
      .from(posts)
      .leftJoin(templates, eq(posts.templateId, templates.id))
      .where(and(mine, wanted))
      .orderBy(desc(posts.createdAt))
      .limit(100);
    return NextResponse.json(allPosts.map(p => ({ ...p, scheduledAt: p.scheduledAt?.toISOString() ?? null, createdAt: p.createdAt?.toISOString() ?? null })));
  }

  // If state filter, return filtered posts
  if (stateFilter) {
    const filteredPosts = await db
      .select({
        id: posts.id,
        platform: posts.platform,
        format: posts.format,
        state: posts.state,
        caption: posts.caption,
        renderUrl: posts.renderUrl,
        scheduledAt: posts.scheduledAt,
        externalId: posts.externalId,
        error: posts.error,
        createdAt: posts.createdAt,
        templateId: posts.templateId,
        assetId: posts.assetId,
        isTest: posts.isTest,
        aiImage: sql<boolean>`EXISTS (SELECT 1 FROM draft_versions v
          WHERE v.post_id = posts.id AND v.content->>'ai_image' = 'true')`,
        // Every slide must be visible before a carousel is approved.
        slides: sql<string[]>`(SELECT coalesce(json_agg(r.url ORDER BY r.position), '[]') FROM renditions r
          WHERE r.role = 'slide' AND r.draft_version_id = (SELECT v.id FROM draft_versions v
          WHERE v.post_id = posts.id ORDER BY v.version DESC LIMIT 1))`,
        templateSlug: templates.slug,
        templateDisplayName: templates.displayName,
      })
      .from(posts)
      .leftJoin(templates, eq(posts.templateId, templates.id))
      .where(and(mine, inArray(posts.state, stateFilter.split(',')), wanted))
      .orderBy(desc(posts.createdAt))
      .limit(100);
    return NextResponse.json(filteredPosts.map(p => ({ ...p, scheduledAt: p.scheduledAt?.toISOString() ?? null, createdAt: p.createdAt?.toISOString() ?? null })));
  }

  // Calendar week view
  const weekStart = mondayOf(new Date(weekStartParam!));
  const weekEnd = new Date(weekStart);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  // The brand's days start and end up to a day away from UTC's, so look a day wider.
  const from = new Date(weekStart.getTime() - 86_400_000);
  const to = new Date(weekEnd.getTime() + 86_400_000);

  // Over-fetches slightly (a row matching only on createdAt when its real
  // displayDate() falls elsewhere gets pulled in) — harmless at this
  // dashboard's scale, and every row is re-filtered by its actual
  // displayDate() below, so nothing incorrect reaches the client.
  const weekPosts = await db
    .select({
      id: posts.id,
      platform: posts.platform,
      format: posts.format,
      state: posts.state,
      caption: posts.caption,
      renderUrl: posts.renderUrl,
      scheduledAt: posts.scheduledAt,
      publishedAt: posts.publishedAt,
      createdAt: posts.createdAt,
    })
    .from(posts)
    .where(
      and(
        mine,
        eq(posts.isTest, false),
        or(
          and(gte(posts.publishedAt, from), lt(posts.publishedAt, to)),
          and(gte(posts.scheduledAt, from), lt(posts.scheduledAt, to)),
          and(gte(posts.createdAt, from), lt(posts.createdAt, to))
        )
      )
    );

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(weekStart);
    date.setUTCDate(date.getUTCDate() + i);
    const dateStr = date.toISOString().slice(0, 10);

    const platforms = Object.fromEntries(
      PLATFORMS.map((platform) => {
        const dayPlatformPosts = weekPosts.filter((p) => {
          if (p.platform !== platform) return false;
          const d = displayDate(p);
          return d ? partsIn(d, brand.timezone).date === dateStr : false;
        });
        const count = dayPlatformPosts.filter((p) => ACTIVE_STATES.includes(p.state)).length;
        // Cap depends on format (Instagram stories differ) — use the most
        // common format among today's posts, or the platform default format.
        const cap = getDailyCap(platform, dayPlatformPosts[0]?.format ?? '', brand.caps);
        return [
          platform,
          {
            cap,
            count,
            posts: dayPlatformPosts.map((p) => ({
              ...p,
              scheduledAt: p.scheduledAt?.toISOString() ?? null,
              time: p.scheduledAt ? partsIn(p.scheduledAt, brand.timezone).time : null,
            })),
          },
        ];
      })
    );

    return { date: dateStr, platforms };
  });

  return NextResponse.json({ weekStart: weekStart.toISOString().slice(0, 10), timezone: brand.timezone, platforms: PLATFORMS, days });
}
