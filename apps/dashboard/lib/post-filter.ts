// The filters above a list of posts, as the database reads them.
import { and, eq, inArray, isNull, lt, ne, or, type SQL } from 'drizzle-orm';
import { posts } from '@/lib/db/schema';
import { PLATFORMS, POST_TYPES } from '@/lib/platforms';
import { fromZone, partsIn } from '@/lib/zone';

export type PostFilter = { platform: string; type: string; day: string };

/** Null when something else than an offered choice was asked for. */
export function readFilter(from: { platform?: unknown; type?: unknown; day?: unknown }): PostFilter | null {
  const { platform, type, day } = from;
  if (platform && !PLATFORMS.some((p) => p.id === platform)) return null;
  if (type && !POST_TYPES.some((t) => t.id === type)) return null;
  if (day && day !== 'today') return null;
  return { platform: (platform as string) || '', type: (type as string) || '', day: (day as string) || '' };
}

export const filterOf = (query: URLSearchParams) => readFilter({ platform: query.get('platform'), type: query.get('type'), day: query.get('day') });

/** Set for today on the brand's clock, or overdue: everything the sender would still take today. */
function dueToday(timezone: string) {
  const tomorrow = new Date(Date.parse(`${partsIn(new Date(), timezone).date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return or(isNull(posts.scheduledAt), lt(posts.scheduledAt, fromZone(tomorrow, '00:00', timezone)));
}

/** The day is only asked of scheduled posts. Others have no day yet. */
export function filterSql({ platform, type, day }: PostFilter, brands: { id: string; timezone: string }[]): SQL | undefined {
  return and(
    platform ? eq(posts.platform, platform) : undefined,
    type ? inArray(posts.format, POST_TYPES.find((t) => t.id === type)!.formats) : undefined,
    day ? or(ne(posts.state, 'approved'), ...brands.map((b) => and(eq(posts.brandId, b.id), dueToday(b.timezone)))) : undefined,
  );
}
