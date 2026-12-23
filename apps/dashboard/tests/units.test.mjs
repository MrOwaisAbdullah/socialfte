import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canMove, POST_TRANSITIONS, STATE_LABELS } from '../lib/post-states.ts';
import { checkUpload, detectFile } from '../lib/upload.ts';
import { parseBrandUpdate, slugFor } from '../lib/brand-fields.ts';
import { setupSteps } from '../lib/setup-steps.ts';
import { explainFailure } from '../lib/automations.ts';
import { deep, inkOn } from '../lib/when.ts';
import { parseFact } from '../lib/fact-fields.ts';
import { SURFACES, contrast, roles } from '../lib/design/tokens.ts';
import { AGENT_SCOPES, allows, hashKey, newKey } from '../lib/agent-keys.ts';

const pad = (...parts) => Buffer.concat([...parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))), Buffer.alloc(16)]);

test('files are identified by content, not by name', () => {
  assert.equal(detectFile(pad([0xff, 0xd8, 0xff, 0xe0])).ext, 'jpg');
  assert.equal(detectFile(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])).ext, 'png');
  assert.equal(detectFile(pad('RIFF', [0, 0, 0, 0], 'WEBP')).ext, 'webp');
  assert.equal(detectFile(pad([0, 0, 0, 24], 'ftypisom')).kind, 'clip');
  assert.equal(detectFile(pad([0, 0, 0, 24], 'ftypqt  ')).ext, 'mov');
  assert.equal(detectFile(pad([0x1a, 0x45, 0xdf, 0xa3])).ext, 'webm');
  for (const bad of ['<svg onload=alert(1)>', '<!doctype html><script>', 'MZ', '']) {
    assert.ok('error' in checkUpload(pad(bad)), bad);
  }
  assert.ok('error' in checkUpload(pad([0, 0, 0, 24], 'ftypheic')));
});

test('a sent post can never be approved again', () => {
  for (const state of ['published', 'publishing', 'tiktok_ready']) assert.equal(canMove(state, 'approved'), false);
  assert.equal(canMove('review', 'approved'), true);
  assert.equal(canMove('review', 'rejected'), true);
  assert.equal(canMove('review', 'failed'), false, 'failed is for faults, not for a person saying no');
  assert.equal(canMove('review', 'published'), false);
  assert.equal(canMove('nonsense', 'approved'), false);
});

test('every status has a label', () => {
  for (const state of Object.keys(POST_TRANSITIONS)) assert.ok(STATE_LABELS[state], state);
});

test('the brand form accepts only known fields with safe values', () => {
  assert.deepEqual(parseBrandUpdate({ name: ' Clinic ', phone: '' }), { values: { name: 'Clinic', phone: null } });
  assert.ok('values' in parseBrandUpdate({ timezone: 'Asia/Dubai', primaryColor: '#aaBB00', publishingPaused: true }));
  for (const bad of [
    null, {}, { id: 'x' }, { setupComplete: 'true' }, { name: '' }, { primaryColor: 'red;}' },
    { logoUrl: 'javascript:alert(1)' }, { timezone: 'Mars/Base' }, { status: 'deleted' },
    { monthlyBudgetUsd: '-1' }, { publishingPaused: 'yes' },
  ]) {
    assert.ok('error' in parseBrandUpdate(bad), JSON.stringify(bad));
  }
});

test('brand slugs do not collide', () => {
  assert.equal(slugFor('Smile Dental!', []), 'smile-dental');
  assert.equal(slugFor('Default', ['default', 'default-2']), 'default-3');
  assert.equal(slugFor('؟', []), 'brand');
});

test('an agent key reaches only its own brands and can never approve or publish', () => {
  const { key, hash } = newKey();
  assert.match(key, /^sfk_[\w-]{40,}$/);
  assert.equal(hashKey(key), hash);
  const row = { brandIds: ['a'], scopes: [...AGENT_SCOPES], revokedAt: null };
  assert.ok(allows(row, 'a', 'drafts:write'));
  assert.ok(!allows(row, 'b', 'drafts:write'));
  assert.ok(!allows({ ...row, scopes: ['results:read'] }, 'a', 'drafts:write'));
  assert.ok(!allows({ ...row, revokedAt: new Date() }, 'a', 'results:read'));
  assert.ok(!AGENT_SCOPES.some((s) => /approve|publish/.test(s)));
});

test('facts need a kind, words, sensible dates and permission where it is owed', () => {
  const ok = parseFact({ kind: 'offer', statement: ' 10% off ', validFrom: '2026-01-01', validUntil: '2026-01-31' });
  assert.equal(ok.fact.statement, '10% off');
  assert.equal(ok.fact.validUntil.toISOString(), '2026-01-31T23:59:59.000Z');
  for (const bad of [
    null,
    { kind: 'rumour', statement: 'x' },
    { kind: 'price', statement: '  ' },
    { kind: 'price', statement: 'x', validUntil: 'soon' },
    { kind: 'price', statement: 'x', validFrom: '2026-02-02', validUntil: '2026-02-01' },
    { kind: 'testimonial', statement: 'Loved it' },
  ]) {
    assert.ok('error' in parseFact(bad), JSON.stringify(bad));
  }
});

test('every colour role stays readable, whatever the brand palette', () => {
  const palettes = [
    { primary: '#1B4332', accent: '#C9A227', light: '#F5F0E8', dark: '#1A1A1A' },
    { primary: '#ffee00', accent: '#fff5cc', light: '#ffffff', dark: '#202020' },
    { primary: '#0055ff', accent: '#0044cc', light: '#cccccc', dark: '#111122' },
  ];
  for (const palette of palettes) {
    for (const surface of SURFACES) {
      const r = roles(palette, surface);
      const where = `${surface} ${JSON.stringify(palette)}`;
      assert.ok(contrast(r.text, r.surface) >= 4.5, `text on ${where}`);
      assert.ok(contrast(r.emphasis, r.surface) >= 3, `emphasis on ${where}`);
      assert.ok(contrast(r.button, r.surface) >= 3, `button on ${where}`);
      assert.ok(contrast(r.buttonText, r.button) >= 4.5, `button label on ${where}`);
    }
  }
});

test('every icon concept has an icon, and the worker knows the same list', async () => {
  const { readFileSync } = await import('node:fs');
  const code = readFileSync(new URL('../lib/design/icons.ts', import.meta.url), 'utf8').split('ICONS: Record<string, LucideIcon> = {')[1];
  const { icons } = JSON.parse(readFileSync(new URL('../../../packages/templates/registry.json', import.meta.url)));
  assert.deepEqual([...code.matchAll(/(\w+): [A-Z]\w+[,\n]/g)].map((m) => m[1]), icons);
});

test('approving means now plus time to undo, or a future time', async () => {
  const { sendTime } = await import('../lib/review.ts');
  const now = new Date('2027-01-01T00:00:00Z');
  assert.equal(sendTime('now', now).at.toISOString(), '2027-01-01T00:00:10.000Z');
  assert.equal(sendTime('2027-01-02T09:00:00Z', now).at.getUTCDate(), 2);
  for (const bad of ['2026-01-01T00:00:00Z', 'soon', undefined]) assert.ok(sendTime(bad, now).error);
});

test('an edit changes only what a layout already shows, and new numbers are flagged', async () => {
  const { applyEdits, unbackedNumbers } = await import('../lib/review.ts');
  const pages = [{ layout: 'photo_hero', props: { headline: 'Old beds', emphasis: ['beds'], imageUrl: 'a', focus: '1% 1%' } }];
  const [page] = applyEdits(pages, { headline: 'New', support: 'x', imageUrl: 'b', layout: 'magazine' });
  assert.deepEqual(page, { layout: 'magazine', props: { headline: 'New', emphasis: [], imageUrl: 'b' } });
  assert.deepEqual(unbackedNumbers(['Now Rs 80,000, save 15%'], ['The bed is Rs 80,000']), ['15']);
});

test('a source must be an ordinary web address with no future date', async () => {
  const { parseSource } = await import('../lib/source-fields.ts');
  for (const url of ['', 'ftp://x.com/a', 'javascript:alert(1)', 'https://user:pw@x.com/']) assert.ok('error' in parseSource({ url }), url);
  assert.ok('error' in parseSource({ url: 'https://x.com/a', publishedAt: '2999-01-01' }));
  assert.equal(parseSource({ url: 'https://x.com/a', trust: 'primary' }).source.trust, 'primary');
  assert.equal(parseSource({ url: 'https://x.com/a', trust: 'anything' }).source.trust, 'other');
});

test('results say nothing until there are enough, then compare kinds of post', async () => {
  const { summarize } = await import('../lib/results.ts');
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ postId: `${i}`, kind: i % 2 ? 'type_led' : 'checklist', reach: 100, actions: i % 2 ? 2 : 8 }));
  assert.deepEqual(summarize(rows(19)), { enough: false, have: 19, need: 20 });
  const found = summarize(rows(20));
  assert.equal(found.groups[0].kind, 'checklist');
  assert.equal(found.groups[0].verdict, 'does better than usual');
  assert.equal(found.groups[1].verdict, 'does worse than usual');
});

test("a time typed in the brand's zone is the same moment everywhere", async () => {
  const { fromZone, partsIn } = await import('../lib/zone.ts');
  assert.equal(fromZone('2026-10-05', '12:00', 'Asia/Karachi').toISOString(), '2026-10-05T07:00:00.000Z');
  // 9 in the evening UTC is already the next day in Karachi.
  assert.deepEqual(partsIn(new Date('2026-10-05T21:00:00Z'), 'Asia/Karachi'), { date: '2026-10-06', time: '02:00' });
  assert.equal(fromZone('2026-07-01', '09:30', 'Europe/London').toISOString(), '2026-07-01T08:30:00.000Z');
});

test('platforms are kept only when they are known ones', () => {
  assert.ok('values' in parseBrandUpdate({ targetPlatforms: ['instagram', 'facebook'], tagline: 'Made to last' }));
  assert.ok('error' in parseBrandUpdate({ targetPlatforms: ['myspace'] }));
});

test('setup names the first thing that is missing', () => {
  const empty = { name: 'A', vertical: null, about: null, primaryColor: null, photos: 0, facts: 0, accounts: [], scheduled: 0, published: 0 };
  assert.equal(setupSteps(empty).find((s) => !s.done).key, 'business');
  const ready = { ...empty, vertical: 'Shop', about: 'Beds', primaryColor: '#1B4332', photos: 5, facts: 1, accounts: [{}], published: 1 };
  assert.ok(setupSteps(ready).every((s) => s.done));
  assert.equal(setupSteps({ ...ready, photos: 4 }).find((s) => !s.done).key, 'photos');
});

test("the brand's name is readable on any brand colour", () => {
  for (const color of ['#1B4332', '#F2A541', '#FFFFFF', '#000000', '#777777', '#E4572E', '#22B8A6']) assert.ok(contrast(inkOn(color), color) >= 4.5 && contrast('#FFFFFF', deep(color)) >= 4.5, color);
});

test('a failed automation is explained, not dumped', () => {
  assert.equal(explainFailure('notify_review', 'DISCORD_BOT_TOKEN not configured'), 'Discord messages are off. To get them, set DISCORD_BOT_TOKEN on the worker.');
  assert.match(explainFailure('publish_due', 'Token expired'), /^"Publish approved posts" failed last time: Token expired$/);
});

test('the video limit on the page is the one the server keeps', async () => {
  const { MAX_CLIP_MB } = await import('../lib/upload-limits.ts');
  const { MAX_CLIP_BYTES } = await import('../lib/upload.ts');
  assert.equal(MAX_CLIP_MB * 1024 * 1024, MAX_CLIP_BYTES);
});

test('approving everything keeps planned times and spreads the rest within the daily limit', async () => {
  const { freePlace, planApproval, slotKey, summarize } = await import('../lib/bulk.ts');
  const { getDailyCap } = await import('../lib/cap-limits.ts');
  const { fromZone, partsIn } = await import('../lib/zone.ts');
  const zone = 'Asia/Karachi';
  const now = new Date('2026-12-23T10:00:00Z'); // 15:00 there
  const options = { now, capOf: (platform, format) => getDailyCap(platform, format, { instagram: 2, facebook: 1, tiktok: 20 }), dateOf: (at) => partsIn(at, zone).date, at: (date, time) => fromZone(date, time, zone) };
  const one = (id, more = {}) => ({ id, platform: 'instagram', format: 'image', scheduledAt: null, isTest: false, hasPicture: true, role: null, expiresAt: null, unbacked: 0, ...more });
  const shown = (at) => Object.values(partsIn(at, zone)).join(' ');

  // One post at a time: later today, then the day after, then further on.
  const taken = new Map();
  const next = (post) => {
    const at = freePlace(post, taken, options);
    const key = slotKey(post.platform, post.format, partsIn(at, zone).date);
    taken.set(key, [...(taken.get(key) ?? []), at.getTime()]);
    return shown(at);
  };
  assert.deepEqual([1, 2, 3, 4, 5].map(() => next(one('a'))), ['2026-12-23 18:00', '2026-12-23 21:00', '2026-12-24 18:00', '2026-12-24 12:00', '2026-12-25 18:00']);
  assert.deepEqual([1, 2, 3].map(() => next(one('b', { platform: 'facebook' }))), ['2026-12-23 18:00', '2026-12-24 18:00', '2026-12-25 18:00'], 'one a day, and each platform has its own places');
  assert.equal(next(one('c', { format: 'story' })), '2026-12-23 18:00', 'stories have their own limit');
  assert.equal(next(one('d', { scheduledAt: new Date('2026-12-28T04:30:00Z') })), '2026-12-28 09:30', 'a planned time with room is kept');
  assert.equal(next(one('e', { scheduledAt: new Date('2026-12-24T13:00:00Z') })), '2026-12-25 12:00', 'a planned day that is full gives way to the next');
  assert.equal(next(one('f', { scheduledAt: new Date('2026-12-28T04:30:00Z') })), '2026-12-28 18:00', 'never two at the same moment');
  const many20 = Array.from({ length: 40 }, () => next(one('g', { platform: 'tiktok' })));
  assert.equal(new Set(many20).size, 40);
  assert.ok(many20.filter((t) => t.startsWith('2026-12-24')).length === 20, 'a high limit is used in full');

  const many = [
    one('planned', { scheduledAt: new Date('2026-12-25T13:00:00Z') }),
    ...Array.from({ length: 100 }, (_, i) => one(`late${i}`, { scheduledAt: i % 2 ? new Date('2026-12-01T13:00:00Z') : null })),
    one('test', { isTest: true }), one('bare', { hasPicture: false }), one('expert', { role: 'a doctor' }), one('claim', { unbacked: 1 }),
    one('old news', { expiresAt: new Date('2026-12-23T12:00:00Z') }),
  ];
  const before = new Map([[slotKey('instagram', 'image', '2026-12-24'), [Date.parse('2026-12-24T13:00:00Z')]]]);
  const plan = planApproval(many, before, options);
  assert.deepEqual(plan.left, { test: 1, picture: 1, role: 1, claims: 1, news: 1 });
  assert.equal(plan.ready.length, 101);
  assert.equal(plan.ready.find((r) => r.id === 'planned').at.toISOString(), '2026-12-25T13:00:00.000Z');
  const perDay = {};
  for (const r of plan.ready) perDay[partsIn(r.at, zone).date] = (perDay[partsIn(r.at, zone).date] ?? 0) + 1;
  assert.equal(perDay['2026-12-23'], 2, 'today has two places left');
  assert.equal(perDay['2026-12-24'], 1, 'one place was already taken');
  assert.ok(Object.values(perDay).every((n) => n <= 2) && plan.ready.every((r) => r.at > now));
  assert.equal(new Set(plan.ready.map((r) => r.at.getTime())).size, 101, 'no two at the same moment');
  assert.deepEqual([summarize(plan).planned, summarize(plan).spread], [1, 100]);
  assert.equal(before.get(slotKey('instagram', 'image', '2026-12-24')).length, 1, 'counting changes nothing');
  assert.equal(planApproval(many, before, { ...options, claimsToo: true }).left.claims, 0);
  // A limit of nothing must not search for a free day for ever.
  assert.equal(planApproval([one('a')], new Map(), { ...options, capOf: () => 0 }).ready.length, 1);
});

test('a brand posts only at its own times and on its posting days', async () => {
  const { freePlace } = await import('../lib/bulk.ts');
  const options = {
    capOf: () => 2, dateOf: (at) => at.toISOString().slice(0, 10), at: (date, time) => new Date(`${date}T${time}:00Z`),
    now: new Date('2026-03-06T08:00:00Z'), times: ['13:15'], days: [1], // a Friday; posts on Mondays
  };
  const post = { platform: 'instagram', format: 'image', scheduledAt: new Date('2026-03-07T10:00:00Z') };
  assert.equal(freePlace(post, new Map(), options).toISOString(), '2026-03-09T13:15:00.000Z');
});
