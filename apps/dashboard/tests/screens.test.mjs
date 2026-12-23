// Opens the dashboard's screens in a browser with made-up data, on a desktop and a
// phone, and walks through the things a person does most. No database is needed:
// the shell asks /api for everything, and those calls are answered here.
//
// Needs a running dashboard: BASE_URL, SESSION_SECRET. SHOTS=folder keeps pictures.
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import puppeteer from 'puppeteer';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const skip = !process.env.SESSION_SECRET;
const ONE = '00000000-0000-0000-0000-000000000001';
const TWO = '00000000-0000-0000-0000-000000000002';
const NEW = '00000000-0000-0000-0000-000000000003';
const svg = (color, label, height = 500) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="${height}"><rect width="400" height="${height}" fill="${color}"/><text x="30" y="260" font-size="40" fill="white">${label}</text></svg>`)}`;
const SQUARE = svg('#5b3a1e', 'Square', 400);
const VIDEO = `${BASE}/made-up/fade.mp4`; // four seconds that start black
const days = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

const overview = (more) => ({
  slug: 'x', status: 'active', vertical: null, about: null, primaryColor: null, logoUrl: null, timezone: 'Asia/Karachi', publishingPaused: false, engine: 'v2',
  waiting: 0, scheduled: 0, published: 0, problems: 0, photos: 0, facts: 0, nextAt: null, drafting: false, lastDraft: null, pictures: [], accounts: [],
  targetPlatforms: ['instagram', 'facebook'], ...more,
});
const BRANDS = [
  overview({ id: ONE, name: 'Walnut Street Furniture', vertical: 'Shop', about: 'Beds', primaryColor: '#1B4332', waiting: 137, scheduled: 2, published: 14, photos: 22, facts: 6, problems: 1, nextAt: days(1),
    pictures: [svg('#1B4332', 'Oak bed'), svg('#C9A227', 'Sofa')], accounts: [{ platform: 'instagram', name: 'walnut', expiresAt: days(3) }] }),
  overview({ id: TWO, name: 'Bright Smile Dental', vertical: 'Health clinic', primaryColor: '#F2A541', photos: 2 }),
];
const post = (n, more = {}) => ({
  id: `10000000-0000-0000-0000-00000000000${n}`, brandId: ONE, brandName: 'Walnut Street Furniture', timezone: 'Asia/Karachi', platform: 'instagram', format: 'image', state: 'review',
  caption: 'Solid sheesham, made to order in four weeks.\n\nKing size bed, Rs 85,000. Message us for sizes.', images: [svg('#1B4332', `Post ${n}`)], renderUrl: svg('#1B4332', `Post ${n}`), slides: [],
  scheduledAt: days(n), slot: days(n), cap: 2, createdAt: days(-1), error: null, isTest: false, aiImage: false, topic: 'What a solid wood bed costs', reason: 'Prices get the most questions.', video: null, sources: [], reviewRole: null, note: null, layout: 'photo_hero',
  claims: [{ text: 'King size bed, Rs 85,000', fact: 'King size bed, Rs 85,000', kind: 'price' }], fields: { headline: 'Solid wood', cta: 'Message us', surface: 'light' }, version: 1, contentHash: `h${n}`, time: '18:00', ...more,
});
// A long queue, as a real one is: videos, square pictures, an account that is not connected.
const REVIEW = [post(1), post(2, { platform: 'facebook', claims: [{ text: 'Lasts 50 years', fact: null, kind: null }] }), post(3, { scheduledAt: null, slot: days(9), images: [SQUARE], renderUrl: SQUARE, caption: 'Rs 45,000 only.\n\n#Beds #Karachi' }), post(4, { platform: 'tiktok', format: 'reel', images: [VIDEO], renderUrl: VIDEO, claims: [] }), post(5, { images: [SQUARE] }), post(6), post(7), post(8), post(9)];
const week = (start) => ({
  weekStart: start, timezone: 'Asia/Karachi', platforms: ['instagram', 'facebook'],
  days: Array.from({ length: 7 }, (_, i) => ({
    date: new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10),
    platforms: { instagram: { cap: 3, count: 1, posts: i % 2 ? [post(i, { state: i > 3 ? 'approved' : 'published' })] : [] }, facebook: { cap: 1, count: i === 3 ? 2 : 0, posts: i === 3 ? [post(8), post(9)] : [] } },
  })),
});
const run = (status, error = null) => ({ status, trigger: 'scheduled', started_at: days(-1), finished_at: days(-1), error });
const full = (b) => ({ ...b, voice: { engine: b.engine, guide: '' }, aiImages: false, phone: '0300 1234567', website: 'example.com', socialHandle: '@x', accentColor: '#C9A227', fontHeading: null, captionLanguage: 'english', monthlyBudgetUsd: null });

/** What the made-up server answers. `sent` keeps every change a screen asks for. */
function answer(state, method, path, query, headers, body) {
  if (method !== 'GET') {
    state.sent.push({ method, path, brand: headers['x-brand-id'], body });
    if (path === '/api/brands/select') state.current = body.id;
    if (path === '/api/review/all') return { count: 120, ids: ['a'] };
    if (path.startsWith('/api/review/')) return { scheduledAt: state.placed ?? days(1) };
    if (path === '/api/brands' && method === 'POST') {
      state.brands = [...state.brands, overview({ ...body, id: NEW })];
      return { id: NEW };
    }
    return { ok: true };
  }
  if (path !== '/api/review/all' && (path === '/api/review' || path === '/api/posts')) state.asked = query.toString();
  if (path === '/api/review/all') {
    if (query.get('states').startsWith('approved')) return { seenAt: days(0), total: 40, tests: 0, live: 0, platforms: [], scheduled: 40, spread: { count: 40, planned: 2, spread: 38, last: days(19), left: { test: 0, picture: 0, role: 0, claims: 0, news: 0 } } };
    const plan = (claims) => ({ count: 120 + claims, planned: 40, spread: 80 + claims, last: days(30), left: { test: 1, picture: 0, role: 0, claims: 16 - claims, news: 0 } });
    return query.get('states') === 'review' ? { seenAt: days(0), total: 137, tests: 1, live: 0, platforms: ['instagram', 'tiktok'], approve: plan(0), approveClaims: plan(16) } : { seenAt: days(0), total: 14, tests: 0, live: 14, platforms: [] };
  }
  if (path === '/api/brands/overview') return { current: state.current, brands: state.brands };
  if (path === '/api/brands') return { current: state.current, brands: state.brands.map(full) };
  if (path.endsWith('/accounts')) return [{ id: 'a', platform: 'instagram', externalAccountId: '178', displayName: 'walnut', expiresAt: days(3) }];
  if (path === '/api/review') return { counts: { review: 137, approved: 2 }, items: state.current !== ONE ? [] : query.get('state') === 'review' ? REVIEW : [post(4, { state: 'approved' }), post(5, { state: 'approved' })] };
  if (path === '/api/posts' && query.get('weekStart')) return week(query.get('weekStart'));
  if (path === '/api/posts') return [...REVIEW, post(4, { state: 'approved' }), post(5, { state: 'published' }), post(6, { state: 'failed', error: 'Token expired', renderUrl: null }), post(7, { state: 'rejected' })];
  if (path === '/api/assets') return Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, url: svg('#566472', `Photo ${i}`), piece: 'bed', kind: 'photo', hasPeople: i === 1, consent: false, rejectReason: i === 2 ? 'poor lighting' : null, timesUsed: i, createdAt: days(-i), description: 'A bed by a window' }));
  if (path === '/api/facts') return [{ id: 'f', kind: 'price', subject: 'King bed', statement: 'King size bed, Rs 85,000', validUntil: null }, { id: 'g', kind: 'offer', subject: null, statement: '10% off sofas', validUntil: days(9) }];
  if (path === '/api/sources') return [{ id: 's', url: 'https://example.com/a-long-address/that-goes-on', story: 'Budget', publisher: 'example.com', title: null, publishedAt: days(-1), trust: 'other', status: 'ok' }];
  if (path === '/api/concepts') return [{ id: 'c', conceptType: 'price-focused', headlines: ['Beds that last', 'Second'], captions: ['One caption', 'Two'], creativeDirection: 'Plain', state: 'draft', createdAt: days(-1), assetFilename: 'bed.jpg', assetUrl: SQUARE }];
  if (path === '/api/system') { const values = { MODEL_CAPTION: 'deepseek/deepseek-v4.1-flash-1214', MODEL_JUDGEMENT: 'google/gemini-3.8-flash', MODEL_VISION: 'deepseek/deepseek-v4.1-flash-1214', PUBLISH_PAUSED: false, CLOUDFLARE_IMAGES_PER_DAY: 40, NOTIFY_REVIEW_BATCH_LIMIT: 10 }; return { values, defaults: values, saved: ['MODEL_CAPTION'], suggested: [values.MODEL_CAPTION] }; }
  if (path === '/api/jobs') return [{ id: 'publish_due', name: 'x', next_run: days(0), schedule_text: 'Every 15 minutes', last_run: run('failed', 'Token expired') }, { id: 'compose_batch', name: 'x', next_run: days(0), schedule_text: 'Every 15 minutes', last_run: run('success') }, { id: 'shadow_drafts', name: 'x', next_run: null, schedule_text: 'x', last_run: null }];
  if (path === '/api/health') return { problems: ['Discord messages are off. To get them, set DISCORD_BOT_TOKEN on the worker.', '59 posts did not go out.'], spentUsd: 1.2, allPaused: false };
  if (path === '/api/stats') return { recentActivity: [{ actor: 'dashboard', action: 'post_approve', subjectId: 'x', createdAt: days(0), payload: { from: 'review', to: 'approved' } }], activityHasMore: true };
  if (path === '/api/results') return { rejected: [{ code: 'bad_wording', count: 2 }], posts: [{ ...post(5), picture: svg('#1B4332', 'P'), publishedAt: days(-3), kind: 'photo_hero', reach: 1240, likes: 80, comments: 4, shares: 2, saves: 11 }], summary: { enough: true, have: 24, overall: 0.06, groups: [{ kind: 'photo_hero', posts: 9, rate: 0.09, verdict: 'does better than usual' }, { kind: 'type_led', posts: 6, rate: 0.03, verdict: 'does worse than usual' }] } };
  return [];
}

let browser;
before(async () => {
  if (!skip) browser = await puppeteer.launch({ args: ['--no-sandbox'] });
});
after(() => browser?.close());

/** `hold` keeps every answer back until release() is called, as a slow server would. */
async function open(path, { width = 1366, brand = ONE, hold = false } = {}) {
  let release = () => {};
  const gate = hold ? new Promise((resolve) => { release = resolve; }) : null;
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height: width < 600 ? 780 : 690 });
  const token = createHmac('sha256', process.env.SESSION_SECRET).update('socialfte-session').digest('hex');
  await context.setCookie({ name: 'socialfte_session', value: token, domain: new URL(BASE).hostname, path: '/' });
  const state = { current: brand, brands: BRANDS, sent: [], errors: [] };
  page.on('pageerror', (e) => state.errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && state.errors.push(m.text()));
  await page.setRequestInterception(true);
  page.on('request', async (request) => {
    const url = new URL(request.url());
    if (url.href.startsWith(VIDEO)) {
      // In parts, as storage does. Without that a browser cannot jump to a later frame.
      const file = readFileSync(new URL('./fade.mp4', import.meta.url));
      const [, from, to] = /bytes=(\d+)-(\d*)/.exec(request.headers().range ?? 'bytes=0-');
      const end = to ? Number(to) : file.length - 1;
      return request.respond({ status: 206, contentType: 'video/mp4', headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${from}-${end}/${file.length}` }, body: file.subarray(Number(from), end + 1) });
    }
    if (!url.pathname.startsWith('/api/')) return request.continue();
    if (gate && url.pathname !== '/api/brands/overview') await gate;
    if (request.method() !== 'GET' && state.slow) await state.slow;
    if (request.method() !== 'GET' && state.refuse) return request.respond({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: state.refuse }) });
    let body = null;
    try { body = JSON.parse(request.postData() ?? 'null'); } catch { /* a file */ }
    request.respond({ contentType: 'application/json', body: JSON.stringify(answer(state, request.method(), url.pathname, url.searchParams, request.headers(), body)) });
  });
  await page.goto(BASE + path, { waitUntil: hold ? 'domcontentloaded' : 'networkidle0' });
  return { page, state, release, done: () => context.close() };
}
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
const press = async (page, text, scope = '') => {
  const found = await page.waitForSelector(`${scope} ::-p-xpath(.//*[self::button or self::a or self::label][contains(normalize-space(.), "${text}")])`, { timeout: 5000 });
  await found.click();
};
const sees = (page, text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 5000 }, text);

const SCREENS = ['/', '/review', '/calendar', '/posts', '/performance', '/assets', '/facts', '/sources', '/concepts', '/brand', '/brands', '/brands/new', '/jobs', '/activity', '/system'];
for (const width of [1366, 375]) {
  for (const path of SCREENS) {
    test(`${path} at ${width}`, { skip }, async () => {
      const { page, state, done } = await open(path, { width });
      const found = await page.evaluate(() => {
        const visible = (e) => e.checkVisibility() && e.getBoundingClientRect().width > 2;
        return {
          headings: [...document.querySelectorAll('h1')].filter(visible).length,
          wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          nameless: [...document.querySelectorAll('button, a, input:not([type=hidden]), select, textarea')].filter(visible)
            .filter((e) => !(e.innerText?.trim() || e.getAttribute('aria-label') || e.labels?.length)).map((e) => e.outerHTML.slice(0, 120)),
          small: [...document.querySelectorAll('main button, main select, main input:not([type=checkbox]):not([type=radio]):not([type=file])')].filter(visible)
            .filter((e) => e.getBoundingClientRect().height < 31).map((e) => e.outerHTML.slice(0, 120)),
          // A sideways row that also scrolls down shows a second bar beside it.
          bars: [...document.querySelectorAll('main *, aside nav')].filter(visible)
            .filter((e) => e.tagName !== 'TEXTAREA' && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight).map((e) => e.outerHTML.slice(0, 120)),
          text: document.body.innerText,
        };
      });
      await shot(page, `${width}-${path.slice(1).replace('/', '-') || 'home'}`);
      assert.equal(found.headings, 1, 'one main heading');
      assert.ok(found.wide <= 0, `${found.wide}px wider than the screen`);
      assert.deepEqual(found.nameless, []);
      assert.deepEqual(found.small, []);
      assert.deepEqual(found.bars, [], 'no scroll bars inside the page or the menu');
      assert.doesNotMatch(found.text, /—|undefined|null|NaN|Invalid Date/);
      assert.deepEqual(state.errors, []);
      await done();
    });
  }
}

for (const path of SCREENS.filter((p) => p !== '/brands/new')) {
  test(`${path} holds its place while it loads`, { skip }, async () => {
    const { page, release, done } = await open(path, { hold: true });
    // The page's own shapes, not those of the window around it.
    await page.waitForSelector('[data-skeleton]:not([data-skeleton="the page"])', { timeout: 8000 });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await shot(page, `loading-${path.slice(1) || 'home'}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    release();
    await page.waitForFunction(() => !document.querySelector('[data-skeleton]'), { timeout: 5000 });
    await done();
  });
}

test('the login page and every tab carry the product name', { skip }, async () => {
  const context = await browser.createBrowserContext();
  for (const width of [1366, 375]) {
    const page = await context.newPage();
    await page.setViewport({ width, height: width < 600 ? 780 : 690 });
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
    await shot(page, `${width}-login`);
    assert.equal(await page.title(), 'Sign in | SocialFTE by Octively');
    const text = await page.evaluate(() => document.body.innerText);
    assert.match(text, /SocialFTE\s+by Octively/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.documentElement.scrollHeight <= innerHeight + 1), `the login page fits at ${width}`);
    assert.ok(!text.includes('Client Name'), 'a brand is not the product');
  }
  await context.close();
  // Without a session: a phone asks for these before anyone signs in.
  for (const icon of ['/icon.svg', '/apple-icon.png']) assert.match((await fetch(BASE + icon, { redirect: 'manual' })).headers.get('content-type') ?? '', /^image/);

  const { page, done } = await open('/review');
  const titled = (name) => page.waitForFunction((t) => document.title === t, { timeout: 5000 }, `${name} | SocialFTE by Octively`);
  await titled('Review');
  await press(page, 'Calendar', 'aside');
  await titled('Calendar');
  await new Promise((resolve) => setTimeout(resolve, 500));
  await titled('Calendar'); // and nothing puts the old one back
  await sees(page, 'by Octively');
  await done();
});

test('approving takes the next free place, names the brand, and can be undone', { skip }, async () => {
  const { page, state, done } = await open('/review');
  const at = (n) => new Date(days(n)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });
  await sees(page, 'as planned.');
  const order = await page.$$eval('article button', (all) => all.map((b) => b.innerText).filter((t) => ['Approve', 'Publish now'].includes(t)));
  assert.deepEqual(order, ['Approve', 'Publish now'], 'approving comes first');
  state.placed = days(12); // someone else took the place meanwhile
  await press(page, 'Approve', 'article');
  await sees(page, 'Approved. It goes out');
  await page.waitForFunction((day) => document.body.innerText.includes(`Approved. It goes out`) && document.body.innerText.includes(day), { timeout: 5000 }, at(12));
  const [approved] = state.sent;
  assert.equal(approved.brand, ONE);
  assert.deepEqual([approved.body.action, approved.body.brandId, approved.body.contentHash, approved.body.when], ['approve', ONE, 'h1', 'slot']);
  await press(page, 'Undo');
  await sees(page, 'Taken back');
  assert.equal(state.sent[1].body.action, 'undo');
  await (await page.$('[aria-label="Next post"]')).click();
  await press(page, 'Publish now', 'article');
  await sees(page, 'in a few minutes');
  assert.equal(state.sent[2].body.when, 'now');
  await done();
});

test('review goes through the queue one post at a time', { skip }, async () => {
  const { page, done } = await open('/review');
  assert.equal((await page.$$('article')).length, 1);
  await sees(page, '1 of 137');
  const approve = await page.waitForSelector('article ::-p-xpath(.//button[normalize-space(.)="Approve"])');
  assert.ok((await approve.boundingBox()).y < 640, 'the decision is in view without scrolling');
  await (await page.$('[aria-label="Next post"]')).click();
  await sees(page, 'Lasts 50 years');
  await (await page.$('[aria-label^="Post 4, "]')).click();
  await sees(page, 'TikTok is not connected');
  await page.waitForFunction(() => document.querySelector('article video')?.readyState >= 2 && document.querySelector('article video').currentTime > 1, { timeout: 5000 });
  await shot(page, 'review-video');
  await done();
});

test('home shows the next seven days, the empty ones too', { skip }, async () => {
  for (const [width, visible] of [[1366, 7], [375, 1]]) {
    const { page, done } = await open('/', { width });
    await sees(page, 'The next 7 days');
    const days = await page.evaluate(() => {
      const list = [...document.querySelectorAll('ol')].find((o) => o.innerText.includes('Today') || o.children.length === 7);
      list.scrollIntoView({ block: 'center' });
      return [...list.children].filter((li) => li.checkVisibility()).length;
    });
    assert.ok(width === 375 ? days >= visible && days < 7 : days === visible, `${days} days at ${width}`);
    await new Promise((r) => setTimeout(r, 400));
    await shot(page, `${width}-week`);
    await done();
  }
});

test('a decision shows at once, however slow the server is, and a refused one comes back', { skip }, async () => {
  const { page, state, done } = await open('/review');
  let answer;
  state.slow = new Promise((resolve) => { answer = resolve; });
  await page.evaluate(() => { window.firstCard = document.querySelector('article').id; });
  const started = Date.now();
  await press(page, 'Approve', 'article');
  await page.waitForFunction(() => document.querySelector('article') && document.querySelector('article').id !== window.firstCard, { timeout: 1500 });
  assert.ok(Date.now() - started < 1500);
  assert.equal(state.sent.length, 0, 'the server has not answered yet');
  await sees(page, '1 of 136');
  // The next one can be decided without waiting for the first.
  await press(page, 'Reject', 'article');
  await press(page, 'Wording', 'article');
  await sees(page, '1 of 135');
  answer();
  await page.waitForNetworkIdle();
  assert.deepEqual(state.sent.map((s) => s.body.action), ['approve', 'reject']);
  // Refused late: the next post is being read by then and stays.
  state.slow = new Promise((resolve) => { answer = resolve; });
  state.refuse = 'This post changed after you opened it.';
  const reading = await page.$eval('article', (a) => a.id);
  await press(page, 'Approve', 'article');
  await page.waitForFunction((id) => document.querySelector('article').id !== id, { timeout: 1500 }, reading);
  const next = await page.$eval('article', (a) => a.id);
  answer();
  await sees(page, 'Not saved: This post changed');
  assert.equal(await page.$eval('article', (a) => a.id), next, 'what is on screen stays');
  await press(page, 'Show the post');
  await page.waitForFunction((id) => document.querySelector('article').id === id, { timeout: 3000 }, reading);
  assert.match(await page.$eval('article [role=alert]', (a) => a.innerText), /This post changed/);
  // Refused at once: the same post comes straight back with the reason.
  state.slow = null;
  await press(page, 'Approve', 'article');
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(await page.$eval('article', (a) => a.id), reading);
  assert.match(await page.$eval('article [role=alert]', (a) => a.innerText), /This post changed/);
  await done();
});

test('all posts are decided together only after a clear yes', { skip }, async () => {
  for (const width of [1366, 375]) {
    const { page, state, done } = await open('/review', { width });
    await press(page, 'Approve, reject or delete all');
    await sees(page, '137 posts of Walnut Street Furniture');
    await press(page, 'Approve all', 'dialog');
    await sees(page, 'The last one goes out');
    await sees(page, '16 make a claim');
    await sees(page, 'TikTok is not connected');
    await shot(page, `${width}-approve-all`);
    await press(page, 'Reject all', 'dialog');
    await sees(page, '136 posts of');
    await press(page, 'Delete all', 'dialog');
    await sees(page, 'cannot be undone');
    await shot(page, `${width}-delete-all`);
    assert.equal(state.sent.length, 0, 'nothing is sent before the yes');
    await press(page, 'Approve all', 'dialog');
    await press(page, 'Approve 120 posts', 'dialog');
    await sees(page, '120 posts approved.');
    const [{ path, brand, body }] = state.sent;
    assert.deepEqual([path, brand, body.brandId, body.action, body.states.join(), body.claimsToo], ['/api/review/all', ONE, ONE, 'approve', 'review', false]);
    await press(page, 'Undo');
    await sees(page, 'taken back');
    await done();
  }
  const { page, state, done } = await open('/posts?show=published');
  await press(page, 'Delete all');
  await sees(page, '14 are already live');
  await press(page, 'Cancel', 'dialog');
  assert.equal(state.sent.length, 0);
  await done();
});

test('scheduled posts are filtered, spread out or taken back together', { skip }, async () => {
  for (const [width, path] of [[1366, '/review'], [375, '/review'], [1366, '/posts?show=scheduled']]) {
    const { page, state, done } = await open(path, { width });
    if (path === '/review') await press(page, 'Scheduled');
    await sees(page, 'Move or remove all');
    await page.select('select[aria-label=Platform]', 'instagram');
    await page.select('select[aria-label=Type]', 'picture');
    await page.select('select[aria-label=Day]', 'today');
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.match(state.asked, /platform=instagram&type=picture&day=today/);
    await shot(page, `${width}-scheduled${path === '/review' ? '' : '-posts'}`);
    await press(page, 'Move or remove all');
    await sees(page, 'pictures only for Instagram, set for today');
    await press(page, 'Spread out', 'dialog');
    await sees(page, '38 posts move to the next free places');
    await shot(page, `${width}-spread${path === '/review' ? '' : '-posts'}`);
    await press(page, 'Back to review', 'dialog');
    await sees(page, 'do not go out unless you approve them again');
    assert.equal(state.sent.length, 0, 'nothing is sent before the yes');
    await press(page, 'Take back 40 posts', 'dialog');
    await sees(page, 'taken back to review.');
    const { body } = state.sent[0];
    assert.deepEqual([body.action, body.states[0], body.platform, body.type, body.day], ['back', 'approved', 'instagram', 'picture', 'today']);
    await done();
  }
});

test('a link to one draft opens that draft', { skip }, async () => {
  const { page, done } = await open(`/review#${REVIEW[2].id}`);
  await sees(page, 'Rs 45,000 only.');
  await sees(page, '3 of 137');
  await done();
});

test('rejecting asks for the reason first', { skip }, async () => {
  const { page, state, done } = await open('/review');
  await press(page, 'Reject', 'article');
  assert.equal(state.sent.length, 0);
  await press(page, 'Wrong facts', 'article');
  await sees(page, 'Rejected.');
  assert.equal(state.sent[0].body.reasonCode, 'wrong_facts');
  await done();
});

test('a new brand is made in three steps, chosen, and shown what to do next', { skip }, async () => {
  const { page, state, done } = await open('/brands/new', { width: 375 });
  await press(page, 'Continue');
  await sees(page, 'Give the brand a name.');
  await page.type('main input', 'Karachi Code House');
  await press(page, 'Digital services');
  await page.type('textarea', 'Websites for small shops.');
  await press(page, 'Continue');
  await sees(page, 'Main colour');
  await press(page, 'Teal');
  await shot(page, 'wizard-look');
  await press(page, 'Continue');
  await sees(page, 'Where should it post?');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), press(page, 'Add brand', 'form')]);
  const made = state.sent.find((s) => s.path === '/api/brands').body;
  assert.deepEqual([made.name, made.vertical, made.primaryColor, made.targetPlatforms], ['Karachi Code House', 'Digital services agency', '#0B5D5E', ['instagram', 'facebook']]);
  await sees(page, 'Set up this brand');
  await shot(page, 'new-brand-home');
  await done();
});

test('switching brand keeps the page and changes what is loaded', { skip }, async () => {
  const { page, state, done } = await open('/facts');
  await press(page, 'Switch brand', 'aside');
  await page.waitForSelector('dialog[open]');
  await shot(page, 'switch');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }), press(page, 'Bright Smile', 'dialog')]);
  assert.equal(new URL(page.url()).pathname, '/facts');
  await sees(page, 'Posts for Bright Smile Dental');
  await press(page, 'Add a fact', 'main');
  await page.type('dialog textarea', 'Check-up, Rs 2,000');
  await press(page, 'Add fact', 'dialog');
  await sees(page, 'Fact added.');
  assert.equal(state.sent.at(-1).brand, TWO);
  await done();
});

test('one part of the settings saves only what changed there', { skip }, async () => {
  const { page, state, done } = await open('/brand');
  await page.type('#business input', '!');
  await page.type('#voice textarea', 'Plain words.');
  await press(page, 'Save changes', '#voice');
  await sees(page, 'Saved.');
  assert.deepEqual(state.sent[0].body, { guide: 'Plain words.' });
  assert.match(await page.$eval('#business input', (e) => e.value), /!$/, 'the unsaved name stays');
  await done();
});

test('deleting asks first, and Escape means no', { skip }, async () => {
  const { page, state, done } = await open('/posts');
  await (await page.waitForSelector('main ul button')).click();
  await press(page, 'Delete', 'dialog');
  await sees(page, 'Delete this post?');
  await page.keyboard.press('Escape');
  assert.equal(state.sent.length, 0);
  await done();
});
