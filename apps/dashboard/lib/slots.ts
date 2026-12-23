// Which places of a brand are taken, and the next free one, read from the database.
import { and, eq, gte, inArray, or, sql } from 'drizzle-orm';
import { freePlace, slotKey, type Clock, type Taken } from '@/lib/bulk';
import { getDailyCap } from '@/lib/cap-limits';
import { db } from '@/lib/db/client';
import { posts } from '@/lib/db/schema';
import { fromZone, partsIn } from '@/lib/zone';

export type SlotBrand = { id: string; timezone: string; caps: Record<string, number> | null; posting?: { times?: string[]; days?: number[] } | null };
/** The database, or a transaction on it. */
export type Reader = Pick<typeof db, 'select' | 'execute'>;

export const clockOf = (brand: SlotBrand): Clock => ({
  capOf: (platform, format) => getDailyCap(platform, format, brand.caps), dateOf: (at) => partsIn(at, brand.timezone).date,
  at: (date, time) => fromZone(date, time, brand.timezone),
  times: brand.posting?.times, days: brand.posting?.days,
});

/** Scheduled posts, and those that already used up a place today, as publish_due.py counts them. */
export async function takenBy(from: Reader, brands: SlotBrand[], /** Posts about to get another place. */ moving = new Set<string>()): Promise<Map<string, Taken>> {
  const all = new Map(brands.map((b) => [b.id, new Map() as Taken]));
  if (!brands.length) return all;
  const now = new Date();
  const lately = new Date(now.getTime() - 86_400_000);
  const rows = (await from.select({ id: posts.id, brandId: posts.brandId, platform: posts.platform, format: posts.format, state: posts.state, scheduledAt: posts.scheduledAt, publishedAt: posts.publishedAt, updatedAt: posts.updatedAt })
    .from(posts).where(and(inArray(posts.brandId, brands.map((b) => b.id)), eq(posts.isTest, false), or(
      eq(posts.state, 'approved'),
      and(eq(posts.state, 'published'), gte(posts.publishedAt, lately)),
      and(inArray(posts.state, ['publishing', 'publish_unknown', 'tiktok_ready']), gte(posts.updatedAt, lately)),
    )))).filter((r) => !moving.has(r.id));
  const known = new Map(brands.map((b) => [b.id, b]));
  const late = (row: (typeof rows)[number]) => row.state === 'approved' && !(row.scheduledAt && row.scheduledAt > now);
  // Approved posts whose time has passed go out as soon as the limit allows, so each holds the next free place.
  for (const row of [...rows.filter((r) => !late(r)), ...rows.filter(late)]) {
    const taken = all.get(row.brandId)!;
    const clock = clockOf(known.get(row.brandId)!);
    const at = late(row) ? freePlace({ ...row, scheduledAt: null }, taken, { ...clock, now }) : (row.state === 'approved' ? row.scheduledAt : row.state === 'published' ? row.publishedAt : row.updatedAt) ?? now;
    const key = slotKey(row.platform, row.format, clock.dateOf(at));
    taken.set(key, [...(taken.get(key) ?? []), at.getTime()]);
  }
  return all;
}

/** Until the transaction ends, no other approval of this brand can choose a place. Two quick ones never get the same. */
export const holdPlaces = (tx: Reader, brandId: string) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${brandId}))`);

/** Call inside the transaction that approves the post. */
export async function nextPlace(tx: Reader, brand: SlotBrand, post: { platform: string; format: string; scheduledAt: Date | null }): Promise<Date> {
  await holdPlaces(tx, brand.id);
  return freePlace(post, (await takenBy(tx, [brand])).get(brand.id)!, clockOf(brand));
}
