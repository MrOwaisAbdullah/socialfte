// Approve, reject and delete all, on a real database. Needs a second dashboard at DB_BASE_URL whose
// DATABASE_URL is the throwaway database in TEST_DATABASE_URL. Skipped otherwise. CI always runs it.
// The screen tests need a dashboard without one, so that no real brands mix with their made-up ones.
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

const URL = process.env.TEST_DATABASE_URL;
const BASE = process.env.DB_BASE_URL;
const skip = !URL || !BASE || !process.env.SESSION_SECRET;
const DAY = 86_400_000;
let db;
before(() => { if (!skip) db = new pg.Pool({ connectionString: URL }); });
after(() => db?.end());

async function newBrand() {
  const id = randomUUID();
  await db.query("INSERT INTO brands (id, slug, name, status, caps) VALUES ($1, $2, 'Made up', 'active', '{\"instagram\": 2}')", [id, `t-${id}`]);
  return id;
}
async function add(brand, { state = 'review', at = null, test: isTest = false, picture = 'https://example.com/a.jpg', content = {}, claims = [] } = {}) {
  const { rows: [{ id }] } = await db.query(
    "INSERT INTO posts (brand_id, platform, format, state, scheduled_at, is_test, render_url) VALUES ($1, 'instagram', 'image', $2, $3, $4, $5) RETURNING id", [brand, state, at, isTest, picture]);
  await db.query("INSERT INTO draft_versions (brand_id, post_id, version, content, claims, created_by, content_hash) VALUES ($1, $2, 1, $3, $4, 'test', 'h')", [brand, id, JSON.stringify(content), JSON.stringify(claims)]);
  return id;
}
async function call(brand, method, query = '', body, path = '/api/review/all') {
  const token = createHmac('sha256', process.env.SESSION_SECRET).update('socialfte-session').digest('hex');
  const res = await fetch(`${BASE}${path}${query}`, {
    method, headers: { cookie: `socialfte_session=${token}`, 'x-brand-id': brand, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}
const states = async (brand) => Object.fromEntries((await db.query('SELECT id, state FROM posts WHERE brand_id = $1', [brand])).rows.map((r) => [r.id, r.state]));

test('approving all does what the confirmation said, for that brand alone, and can be undone', { skip }, async () => {
  const [mine, other] = [await newBrand(), await newBrand()];
  const planned = new Date(Date.now() + 5 * DAY);
  const [kept, late, none, isTest, claim, sent] = [
    await add(mine, { at: planned }), await add(mine, { at: new Date(Date.now() - DAY) }), await add(mine), await add(mine, { test: true }),
    await add(mine, { claims: [{ text: 'Best', fact_id: randomUUID() }] }), await add(mine, { state: 'published' }),
  ];
  const theirs = await add(other);
  const seen = await call(mine, 'GET', '?states=review&platform=');
  assert.equal(seen.status, 200);
  assert.deepEqual([seen.data.total, seen.data.tests, seen.data.approve.count, seen.data.approve.left.claims, seen.data.approveClaims.count], [5, 1, 3, 1, 4]);
  const newer = await add(mine); // made while the person was reading

  const ask = { brandId: mine, action: 'approve', states: ['review'], seenAt: seen.data.seenAt };
  assert.equal((await call(other, 'POST', '', ask)).status, 400, 'the brand must be named the same twice');
  const done = await call(mine, 'POST', '', ask);
  assert.deepEqual([done.status, done.data.count], [200, 3]);
  assert.deepEqual(await states(mine), { [kept]: 'approved', [late]: 'approved', [none]: 'approved', [isTest]: 'review', [claim]: 'review', [sent]: 'published', [newer]: 'review' });
  assert.equal((await states(other))[theirs], 'review');
  const times = Object.fromEntries((await db.query('SELECT id, scheduled_at FROM posts WHERE brand_id = $1', [mine])).rows.map((r) => [r.id, r.scheduled_at]));
  assert.equal(times[kept].getTime(), planned.getTime());
  assert.ok(times[late] > new Date() && times[none] > new Date(), 'nothing goes out at once');
  const logged = await db.query("SELECT count(*)::int AS n FROM audit_log WHERE brand_id = $1 AND action = 'post_approve'", [mine]);
  assert.equal(logged.rows[0].n, 3);

  assert.equal((await call(mine, 'POST', '', { brandId: mine, action: 'undo', ids: done.data.ids })).data.count, 3);
  assert.equal(Object.values(await states(mine)).filter((s) => s === 'review').length, 6);
});

test('approving posts one by one gives each its own place within the daily limit', { skip }, async () => {
  const brand = await newBrand(); // two Instagram posts a day
  await add(brand, { state: 'approved', at: new Date(Date.now() - DAY) }); // overdue, so it goes first
  const ids = [];
  for (let i = 0; i < 6; i++) ids.push(await add(brand));
  const { data } = await call(brand, 'GET', '?state=review', undefined, '/api/review');
  assert.ok(data.items.every((i) => i.slot && i.cap === 2));
  // All at the same moment, as quick clicks on a slow line would be.
  const replies = await Promise.all(data.items.map((i) => call(brand, 'POST', '', { action: 'approve', when: 'slot', brandId: brand, contentHash: i.contentHash }, `/api/review/${i.id}`)));
  assert.deepEqual(replies.map((r) => r.status), Array(6).fill(200));
  const times = replies.map((r) => Date.parse(r.data.scheduledAt));
  assert.equal(new Set(times).size, 6, 'no two at the same moment');
  assert.ok(times.every((t) => t > Date.now()));
  const perDay = {};
  const count = (t) => {
    const day = new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    perDay[day] = (perDay[day] ?? 0) + 1;
  };
  times.forEach(count);
  assert.ok(Object.values(perDay).every((n) => n <= 2), JSON.stringify(perDay));
  // It takes a place of today, or half of the first day.
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  assert.ok(Object.values(perDay).includes(1) || !perDay[today], 'the overdue post holds a place');
  // From All posts too, and right away when asked.
  const [later, now] = [await add(brand, { state: 'rejected' }), await add(brand, { state: 'rejected' })];
  const place = Date.parse((await call(brand, 'PATCH', '', { state: 'approved' }, `/api/posts/${later}`)).data.scheduledAt);
  count(place); // it may fill a day that had one place left
  assert.ok(place > Date.now() && !times.includes(place) && Object.values(perDay).every((n) => n <= 2), JSON.stringify(perDay));
  assert.ok(Date.parse((await call(brand, 'PATCH', '', { state: 'approved', when: 'now' }, `/api/posts/${now}`)).data.scheduledAt) < Date.now() + 60_000);
});

test('rejecting all needs a reason, leaves tests, and tells the writer nothing by note', { skip }, async () => {
  const brand = await newBrand();
  const [one, isTest] = [await add(brand), await add(brand, { test: true })];
  const { data } = await call(brand, 'GET', '?states=review');
  const ask = { brandId: brand, action: 'reject', states: ['review'], seenAt: data.seenAt };
  assert.equal((await call(brand, 'POST', '', ask)).status, 400);
  assert.equal((await call(brand, 'POST', '', { ...ask, reasonCode: 'not_now' })).data.count, 1);
  assert.deepEqual(await states(brand), { [one]: 'rejected', [isTest]: 'review' });
  const { rows } = await db.query('SELECT reason_code, note FROM review_decisions WHERE brand_id = $1', [brand]);
  assert.deepEqual(rows, [{ reason_code: 'not_now', note: null }]);
});

test('scheduled posts can be spread out, taken back or rejected, filtered by platform, type and day', { skip }, async () => {
  const [brand, other] = [await newBrand(), await newBrand()]; // two Instagram posts a day
  const soon = () => new Date(Date.now() + 60_000 * 5);
  const many = [];
  for (let i = 0; i < 7; i++) many.push(await add(brand, { state: 'approved', at: i < 2 ? new Date(Date.now() - DAY) : soon() }));
  const [far, reel, theirs, handed] = [await add(brand, { state: 'approved', at: new Date(Date.now() + 9 * DAY) }), await add(brand, { state: 'approved', at: soon() }), await add(other, { state: 'approved', at: soon() }), await add(brand, { state: 'tiktok_ready' })];
  await db.query("UPDATE posts SET format = 'reel', platform = 'facebook' WHERE id = $1", [reel]);
  const list = async (query) => (await call(brand, 'GET', `?state=approved${query}`, undefined, '/api/review')).data;
  assert.deepEqual((await list('&type=video')).items.map((i) => i.id), [reel]);
  assert.deepEqual((await list('&platform=facebook')).counts, { approved: 1 });
  assert.equal((await call(brand, 'GET', '?state=approved&type=nonsense', undefined, '/api/review')).status, 400);
  assert.deepEqual((await call(brand, 'GET', '?type=video', undefined, '/api/posts')).data.map((p) => p.id), [reel]);

  const states_ = ['approved', 'publishing', 'tiktok_ready'];
  const act = async (action, filter = {}, more = {}) => {
    const { data } = await call(brand, 'GET', `?states=${states_.join()}&${new URLSearchParams(filter)}`);
    return { seen: data, done: await call(brand, 'POST', '', { brandId: brand, action, states: states_, ...filter, seenAt: data.seenAt, ...more }) };
  };
  const spread = await act('spread', { platform: 'instagram' });
  assert.equal(spread.seen.scheduled, 8);
  assert.equal(spread.done.data.count, spread.seen.spread.spread);
  const { rows } = await db.query("SELECT id, scheduled_at FROM posts WHERE brand_id = $1 AND platform = 'instagram' AND state = 'approved'", [brand]);
  const perDay = {};
  for (const r of rows) {
    const day = r.scheduled_at.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
    perDay[day] = (perDay[day] ?? 0) + 1;
    assert.ok(r.scheduled_at > new Date(), 'nothing is overdue any more');
  }
  assert.ok(rows.length === 8 && Object.values(perDay).every((n) => n <= 2), JSON.stringify(perDay));

  const { rows: [late] } = await db.query('UPDATE posts SET scheduled_at = now() - interval \'1 hour\' WHERE id = $1 RETURNING id', [many[0]]);
  await db.query("UPDATE posts SET scheduled_at = now() + interval '3 days' WHERE id = ANY($1)", [[...many.slice(1), reel]]);
  assert.equal((await act('back', { day: 'today' })).done.data.count, 1);
  let now = await states(brand);
  assert.deepEqual([now[late.id], now[many[1]], now[far], now[handed]], ['review', 'approved', 'approved', 'tiktok_ready']);
  assert.equal((await act('reject', { type: 'video' }, { reasonCode: 'not_now' })).done.data.count, 1);
  assert.equal((await act('back')).done.data.count, 7);
  now = await states(brand);
  assert.deepEqual([now[reel], now[far], now[handed]], ['rejected', 'review', 'tiktok_ready']);
  assert.equal((await states(other))[theirs], 'approved');
  assert.equal((await act('approve')).done.status, 400);
});

test('deleting all takes the tab it was asked for, results included, and never a post being sent', { skip }, async () => {
  const [brand, other] = [await newBrand(), await newBrand()];
  const [live, waiting, sending, theirs] = [await add(brand, { state: 'published' }), await add(brand), await add(brand, { state: 'publishing' }), await add(other)];
  await db.query("INSERT INTO metrics (brand_id, post_id, \"window\", reach) VALUES ($1, $2, '24h', 5)", [brand, live]);
  await db.query("INSERT INTO publications (brand_id, post_id, platform, status) VALUES ($1, $2, 'instagram', 'published')", [brand, live]);
  const all = async (list) => {
    const { data } = await call(brand, 'GET', `?states=${list.join()}`);
    return call(brand, 'POST', '', { brandId: brand, action: 'delete', states: list, seenAt: data.seenAt });
  };
  assert.deepEqual(await all(['published']), { status: 200, data: { count: 1 } });
  assert.deepEqual(await states(brand), { [waiting]: 'review', [sending]: 'publishing' });
  assert.equal((await all([])).data.count, 1);
  assert.deepEqual(await states(brand), { [sending]: 'publishing' });
  assert.equal((await states(other))[theirs], 'review');
  assert.equal((await call(brand, 'POST', '', { brandId: brand, action: 'delete', states: ['nonsense'], seenAt: new Date().toISOString() })).status, 400);
});
