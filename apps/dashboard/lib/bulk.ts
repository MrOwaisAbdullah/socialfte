// Approving everything at once: which posts can go, and when. Free of the database so it can be tested.
export type Candidate = {
  id: string; platform: string; format: string; scheduledAt: Date | null; isTest: boolean; hasPicture: boolean;
  role: string | null; expiresAt: Date | null; unbacked: number;
};
/** Why a post stays in review. */
export type Left = 'test' | 'picture' | 'role' | 'claims' | 'news';
export type Plan = { ready: { id: string; at: Date; planned: boolean }[]; left: Record<Left, number> };

const HOURS = ['18:00', '12:00', '21:00', '15:00', '09:00'];
const DAY_MS = 86_400_000;
/** Stories have their own daily limit, as in publish_due.py. */
export const slotKey = (platform: string, format: string, date: string) => `${platform}${format === 'story' ? ':story' : ''}|${date}`;

/**
 * A post with a time ahead of it keeps that time. The others get the next free places
 * from tomorrow on, never more in a day than the platform's limit, so approving a
 * hundred posts does not send a hundred posts. `taken` counts what is already scheduled.
 */
export function planApproval(posts: Candidate[], taken: Map<string, number>, { capOf, dateOf, at: moment, now = new Date(), claimsToo = false }: {
  /** The platform's daily limit, the brand's date at a moment, and the moment of a brand's date and time. */
  capOf: (platform: string, format: string) => number; dateOf: (at: Date) => string; at: (date: string, time: string) => Date;
  now?: Date; claimsToo?: boolean;
}): Plan {
  const left: Plan['left'] = { test: 0, picture: 0, role: 0, claims: 0, news: 0 };
  const ready: Plan['ready'] = [];
  const used = new Map(taken);
  const use = (key: string) => used.set(key, (used.get(key) ?? 0) + 1);
  const waiting: Candidate[] = [];

  for (const post of posts) {
    if (post.isTest) left.test++;
    else if (!post.hasPicture) left.picture++;
    else if (post.role) left.role++;
    else if (post.unbacked && !claimsToo) left.claims++;
    else if (!post.scheduledAt || post.scheduledAt.getTime() < now.getTime() + 60_000) waiting.push(post);
    else if (post.expiresAt && post.expiresAt < post.scheduledAt) left.news++;
    else {
      ready.push({ id: post.id, at: post.scheduledAt, planned: true });
      use(slotKey(post.platform, post.format, dateOf(post.scheduledAt)));
    }
  }

  // News first: it has to go out before it is old.
  waiting.sort((a, b) => (a.expiresAt?.getTime() ?? Infinity) - (b.expiresAt?.getTime() ?? Infinity) || 0);
  const today = Date.parse(`${dateOf(now)}T00:00:00Z`);
  for (const post of waiting) {
    const cap = Math.max(1, capOf(post.platform, post.format));
    for (let day = 1; ; day++) {
      const date = new Date(today + day * DAY_MS).toISOString().slice(0, 10);
      const key = slotKey(post.platform, post.format, date);
      const count = used.get(key) ?? 0;
      if (count >= cap) continue;
      const at = moment(date, HOURS[count % HOURS.length]);
      if (post.expiresAt && post.expiresAt < at) left.news++;
      else {
        use(key);
        ready.push({ id: post.id, at, planned: false });
      }
      break;
    }
  }
  return { ready, left };
}

export type Summary = { count: number; planned: number; spread: number; last: string | null; left: Plan['left'] };
export const summarize = ({ ready, left }: Plan): Summary => ({
  count: ready.length, planned: ready.filter((r) => r.planned).length, spread: ready.filter((r) => !r.planned).length,
  last: ready.length ? new Date(Math.max(...ready.map((r) => r.at.getTime()))).toISOString() : null, left,
});
