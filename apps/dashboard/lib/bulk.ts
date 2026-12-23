// When an approved post goes out. Free of the database so it can be tested.
export type Candidate = {
  id: string; platform: string; format: string; scheduledAt: Date | null; isTest: boolean; hasPicture: boolean;
  role: string | null; expiresAt: Date | null; unbacked: number;
};
/** Why a post stays in review. */
export type Left = 'test' | 'picture' | 'role' | 'claims' | 'news';
export type Plan = { ready: { id: string; at: Date; planned: boolean }[]; left: Record<Left, number> };

// The best hours first. The half hours between them are for brands that post more often.
const HOURS = ['18:00', '12:00', '21:00', '15:00', '09:00'];
const BETWEEN = Array.from({ length: 31 }, (_, i) => `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const DAY_MS = 86_400_000;
const MINUTE = 60_000;
/** Stories have their own daily limit, as in publish_due.py. */
export const slotKey = (platform: string, format: string, date: string) => `${platform}${format === 'story' ? ':story' : ''}|${date}`;

/** The moments already used, by slotKey. */
export type Taken = Map<string, number[]>;
export type Clock = {
  /** The platform's daily limit, the brand's date at a moment, and the moment of a brand's date and time. */
  capOf: (platform: string, format: string) => number; dateOf: (at: Date) => string; at: (date: string, time: string) => Date; now?: Date;
  /** The brand's own posting times, best first, and its posting days (1 is Monday). */
  times?: string[]; days?: number[];
};

/**
 * The planned time if it is ahead and that day has room. Otherwise the next free place:
 * later the same day, the day after, or as many days on as the daily limit needs.
 */
export function freePlace(post: { platform: string; format: string; scheduledAt: Date | null }, taken: Taken, { capOf, dateOf, at: moment, now = new Date(), times, days }: Clock): Date {
  const cap = Math.max(1, capOf(post.platform, post.format));
  const apart = (cap > 10 ? 30 : 45) * MINUTE;
  const soonest = now.getTime() + 10 * MINUTE;
  const wanted = post.scheduledAt && post.scheduledAt.getTime() >= now.getTime() + MINUTE ? post.scheduledAt : null;
  const used = (date: string) => taken.get(slotKey(post.platform, post.format, date)) ?? [];
  const open = (date: string) => !days?.length || days.includes(new Date(`${date}T00:00:00Z`).getUTCDay() || 7);
  const hours = times?.length ? times : HOURS;
  const fits = (at: Date, date: string) => open(date) && used(date).length < cap && used(date).every((t) => Math.abs(t - at.getTime()) >= apart);
  if (wanted && fits(wanted, dateOf(wanted))) return wanted;
  const first = Date.parse(`${dateOf(wanted ?? now)}T00:00:00Z`);
  for (let day = 0; ; day++) {
    const date = new Date(first + day * DAY_MS).toISOString().slice(0, 10);
    if (!open(date) || used(date).length >= cap) continue;
    for (const time of [...hours, ...BETWEEN]) {
      const at = moment(date, time);
      if (at.getTime() >= soonest && fits(at, date)) return at;
    }
  }
}

/** Every post gets its own place, so approving a hundred posts does not send a hundred posts. */
export function planApproval(posts: Candidate[], taken: Taken, { claimsToo = false, ...clock }: Clock & { claimsToo?: boolean }): Plan {
  const left: Plan['left'] = { test: 0, picture: 0, role: 0, claims: 0, news: 0 };
  const ready: Plan['ready'] = [];
  const used: Taken = new Map([...taken].map(([key, times]) => [key, [...times]]));
  const open: Candidate[] = [];
  for (const post of posts) {
    if (post.isTest) left.test++;
    else if (!post.hasPicture) left.picture++;
    else if (post.role) left.role++;
    else if (post.unbacked && !claimsToo) left.claims++;
    else open.push(post);
  }
  // Planned times first, so nothing else takes them. Then news, which has to go out before it is old.
  const now = clock.now ?? new Date();
  const planned = (post: Candidate) => (post.scheduledAt && post.scheduledAt > now ? post.scheduledAt.getTime() : Infinity);
  const old = (post: Candidate) => post.expiresAt?.getTime() ?? Infinity;
  const order = (a: number, b: number) => (a === b ? 0 : a - b);
  open.sort((a, b) => order(planned(a), planned(b)) || order(old(a), old(b)));
  for (const post of open) {
    const at = freePlace(post, used, { ...clock, now });
    if (post.expiresAt && post.expiresAt < at) {
      left.news++;
      continue;
    }
    ready.push({ id: post.id, at, planned: at.getTime() === post.scheduledAt?.getTime() });
    const key = slotKey(post.platform, post.format, clock.dateOf(at));
    used.set(key, [...(used.get(key) ?? []), at.getTime()]);
  }
  return { ready, left };
}

export type Summary = { count: number; planned: number; spread: number; last: string | null; left: Plan['left'] };
export const summarize = ({ ready, left }: Plan): Summary => ({
  count: ready.length, planned: ready.filter((r) => r.planned).length, spread: ready.filter((r) => !r.planned).length,
  last: ready.length ? new Date(Math.max(...ready.map((r) => r.at.getTime()))).toISOString() : null, left,
});
