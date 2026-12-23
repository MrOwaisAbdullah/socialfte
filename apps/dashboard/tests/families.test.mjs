// Renders every layout family with the longest and the shortest copy it allows and
// measures the page: nothing clipped, nothing outside the canvas, no overlap.
// Set SHOTS=<folder> to keep the pictures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import puppeteer from 'puppeteer';
import { intendedText, measurePage, protectPhoto } from '../lib/render/measure.mjs';
import { search } from '../lib/render/place.mjs';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const { families } = JSON.parse(readFileSync(new URL('../../../packages/templates/registry.json', import.meta.url)));
const SIZES = { feed: [1080, 1350], square: [1080, 1080], reel: [1080, 1920] };
const PHOTO =
  'data:image/svg+xml,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#b08968"/><rect x="250" y="330" width="700" height="330" rx="30" fill="#f1e3d3"/></svg>');
const BRAND = {
  colors: { primary: '#1B4332', accent: '#C9A227', light: '#F5F0E8', dark: '#1A1A1A', muted: '#6b6b6b', secondary: '#d62828', ink: '#0d0d0d' },
  fonts: { heading: 'var(--font-heading), Georgia, serif', body: 'var(--font-body), Arial, sans-serif' },
  wordmark: 'Yousuf Living',
  phone: '+92 313 045 3565',
  website: 'yousufliving.pk',
};

const fill = (length, words = 'solid wood bedroom furniture made for your own room and wall ') =>
  words.repeat(20).slice(0, length).trim();

// Fields a layout can carry, with a short value for each.
const SHORT = {
  eyebrow: 'New', support: '', cta: 'Ask us', validity: '', badge: '', badgeLabel: '', source: 'PBS 2025',
  attribution: 'Ayesha, Karachi', leftTitle: 'Ply', rightTitle: 'Solid', slide: '1/5', number: '7', price: 'Rs 900',
};
const LONGEST = { number: '12,500%', price: 'Rs 12,500,000', badge: '40% ', badgeLabel: 'Save upto', slide: '10/10' };

function content(limits, long, words) {
  const text = (length) => fill(length, words);
  const props = { imageUrl: PHOTO, headline: long ? text(limits.headline) : 'New beds', emphasis: [] };
  for (const [key, short] of Object.entries(SHORT)) {
    if (limits[key]) props[key] = long ? (LONGEST[key]?.slice(0, limits[key]) ?? text(limits[key])) : short;
  }
  props.gallery = [{ url: PHOTO }, { url: PHOTO }];
  const rows = (count, length) => Array.from({ length: count }, (_, i) => `${i + 1} ${text(length - 2)}`);
  if (limits.point) [props.points, props.icons] = [rows(long ? 5 : 3, limits.point), ['delivery', 'warranty', '', 'size', 'time']];
  if (limits.row) [props.left, props.right] = [rows(long ? 4 : 2, limits.row), rows(long ? 4 : 2, limits.row)];
  return props;
}

let browser;
// Several layouts are measured at once, each in a browser of its own: Chrome lets a tab
// that is not in front stand still, and the measurement with it.
const AT_ONCE = Number(process.env.PAGES ?? 2);
const free = [];
const waiting = [];
const all = [];
const give = (one) => (waiting.length ? waiting.shift()(one) : free.push(one));
before(async () => {
  for (let i = 0; i < AT_ONCE; i++) {
    all.push(await puppeteer.launch({ headless: true, args: ['--no-sandbox'] }));
    free.push(all[i]);
  }
  browser = all[0];
});
after(() => Promise.all(all.map((one) => one.close())));

async function measure(family, aspect, props, name, brand = BRAND) {
  const [width, height] = SIZES[aspect];
  const own = free.pop() ?? await new Promise((resolve) => waiting.push(resolve));
  const page = await own.newPage();
  try {
    await page.setViewport({ width, height });
    const url = new URL('/render-preview', BASE);
    url.search = new URLSearchParams({ templateId: family, aspect, props: JSON.stringify(props), brand: JSON.stringify(brand) });
    const response = await page.goto(url.toString(), { waitUntil: 'networkidle0' });
    assert.equal(response.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    await protectPhoto(page, props);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${family}-${aspect}-${name}.png` });
    const measured = await measurePage(page, intendedText(props), props.protect ?? null);
    return measured.failures;
  } finally {
    await page.close();
    give(own);
  }
}

const URDU = 'آپ کے کمرے کے ناپ کے مطابق لکڑی کا فرنیچر ';
// Longest and shortest copy, Urdu, and each of the other ways a layout can look.
const CASES = {
  long: (f) => ({ ...content(f.limits, true), emphasis: ['wood'] }),
  short: (f) => content(f.limits, false),
  urdu: (f) => ({ ...content(f.limitsUr, true, URDU), language: 'ur' }),
  bold: (f) => ({ ...content(f.limits, true), emphasis: ['wood'], heading: 'bold', highlight: 'box' }),
  nophoto: (f) => ({ ...content(f.limits, true), imageUrl: undefined }),
};
const NEEDS_PHOTO = ['photo_hero', 'framed_product', 'shape_window', 'circle_window', 'split_panel', 'magazine', 'price_plate', 'spec_grid', 'screen_frame', 'photo_trio', 'tiles', 'strips'];

describe('every shape', { concurrency: AT_ONCE }, () => {
for (const [family, spec] of Object.entries(families)) {
  test(`${family} holds its copy in every shape and style`, async () => {
    const failures = [];
    for (const [name, make] of Object.entries(CASES)) {
      if (name === 'nophoto' && NEEDS_PHOTO.includes(family)) continue;
      for (const aspect of Object.keys(SIZES)) {
        const problems = await measure(family, aspect, make(spec), name);
        failures.push(...problems.map((p) => `${aspect} ${name}: ${p}`));
      }
    }
    assert.deepEqual(failures, []);
  });
}
});

// The other faces a brand can choose are wider, and each background has its own artwork behind the words.
const FACES = ['fraunces', 'jakarta', 'playfair'];
const SURFACES = ['light', 'tint', 'sand', 'brand', 'deep', 'dark', 'accent', 'bold'];
describe('every face', { concurrency: AT_ONCE }, () => {
for (const [family, spec] of Object.entries(families)) {
  test(`${family} holds its copy in every face and on every background`, async () => {
    const failures = [];
    for (const [i, surface] of SURFACES.entries()) {
      const face = FACES[i % FACES.length];
      const brand = { ...BRAND, wordmark: 'Karachi Heights Property Advisers', fonts: { ...BRAND.fonts, heading: `var(--font-${face}), serif` } };
      const problems = await measure(family, ['feed', 'square', 'reel'][i % 3], { ...content(spec.limits, i % 2 === 0), surface, emphasis: ['wood', 'New'] }, `${surface}-${face}`, brand);
      failures.push(...problems.map((p) => `${surface} ${face}: ${p}`));
    }
    assert.deepEqual(failures, []);
  });
}
});

// A subject against the right edge, and one almost as wide as the picture.
const scene = (x, y, w, h) => ({
  imageUrl: 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#b08968"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#7a1f1f"/></svg>`),
  protect: { faces: [], subject: [x / 1200, y / 900, w / 1200, h / 900] },
});

test('a subject is never cropped or covered in the layouts built for photos', async () => {
  const failures = [];
  for (const [shape, photo] of [['edge', scene(850, 250, 300, 500)], ['wide', scene(60, 250, 1080, 400)]]) {
    for (const family of NEEDS_PHOTO) {
      for (const aspect of Object.keys(SIZES)) {
        const problems = await measure(family, aspect, { ...content(families[family].limits, false), ...photo }, `subject-${shape}`);
        failures.push(...problems.map((p) => `${family} ${aspect} ${shape}: ${p}`));
      }
    }
  }
  assert.deepEqual(failures, []);
});

// Runs the placement search the renderer uses, and reports what it settled on.
async function placed(family, aspect, props) {
  const [width, height] = SIZES[aspect];
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  let chosen;
  const measured = await search(family, props, async (candidate) => {
    chosen = candidate;
    const url = new URL('/render-preview', BASE);
    url.search = new URLSearchParams({ templateId: family, aspect, props: JSON.stringify(candidate), brand: JSON.stringify(BRAND) });
    await page.goto(url.toString(), { waitUntil: 'networkidle0' });
    await page.evaluate(() => document.fonts.ready);
    await protectPhoto(page, candidate);
    return measurePage(page, intendedText(candidate), candidate.protect ?? null);
  });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${family}-${aspect}-placed.png` });
  await page.close();
  return { measured, chosen };
}

test('a subject in any corner, or two subjects, stays whole and uncovered', async () => {
  const corners = { topLeft: [40, 40], topRight: [860, 40], bottomLeft: [40, 560], bottomRight: [860, 560] };
  const cases = Object.fromEntries(Object.entries(corners).map(([name, [x, y]]) => [name, scene(x, y, 300, 300)]));
  cases.two = { ...scene(150, 300, 250, 350), imageUrl: scene(150, 300, 250, 350).imageUrl, protect: { faces: [], subject: [150 / 1200, 300 / 900, 900 / 1200, 350 / 900] } };
  const failures = [];
  for (const [name, photo] of Object.entries(cases)) {
    for (const family of ['photo_hero', 'framed_product', 'strips']) {
      for (const aspect of Object.keys(SIZES)) {
        const { measured } = await placed(family, aspect, { ...content(families[family].limits, false), ...photo });
        failures.push(...measured.failures.map((p) => `${family} ${aspect} ${name}: ${p}`));
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('words move to the top when that shows the subject larger', async () => {
  const tall = { imageUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200"><rect width="900" height="1200" fill="#b08968"/><rect x="100" y="650" width="700" height="500" fill="#7a1f1f"/></svg>'), protect: { faces: [], subject: [100 / 900, 650 / 1200, 700 / 900, 500 / 1200] } };
  const { measured, chosen } = await placed('photo_hero', 'feed', { ...content(families.photo_hero.limits, false), ...tall });
  assert.deepEqual(measured.failures, []);
  assert.equal(chosen.placement, 'top');
});

test('a picture that is not a photograph says so without covering anything', async () => {
  const failures = [];
  for (const family of ['photo_hero', 'framed_product', 'strips']) {
    for (const aspect of Object.keys(SIZES)) {
      const { measured } = await placed(family, aspect, { ...content(families[family].limits, false), ...scene(350, 250, 400, 350), disclosure: "Artist's impression" });
      failures.push(...measured.failures.map((p) => `${family} ${aspect}: ${p}`));
    }
  }
  assert.deepEqual(failures, []);
});

test('one very long word stays inside the picture', async () => {
  const failures = [];
  for (const family of ['photo_hero', 'framed_product', 'type_led', 'poster', 'split_panel', 'carousel_body']) {
    const { measured } = await placed(family, 'feed', { ...content(families[family].limits, false), headline: 'Handcraftedfurniture' });
    failures.push(...measured.failures.map((p) => `${family}: ${p}`));
  }
  assert.deepEqual(failures, []);
});

test('the measurements catch pale text, small text, overlap and missing words', async () => {
  const page = await browser.newPage();
  await page.setContent(`<div data-canvas style="width:600px;height:600px;position:relative;background:#fff;font-family:Arial">
    <p data-block style="position:absolute;top:10px;left:10px;margin:0;font-size:40px;color:#ddd">Pale words</p>
    <p data-block style="position:absolute;top:30px;left:10px;margin:0;font-size:12px;color:#000">Tiny words</p></div>`);
  const { failures } = await measurePage(page, ['Pale words', 'Never written']);
  await page.close();
  for (const part of ['Pale words', 'overlaps', 'as small as 12', 'Never written']) {
    assert.ok(failures.some((f) => f.includes(part)), `nothing about ${part}: ${failures}`);
  }
});

test('the sign-in page fits a phone and its field is labelled', async () => {
  const page = await browser.newPage();
  await page.setViewport({ width: 375, height: 740 });
  await page.goto(new URL('/login', BASE).toString(), { waitUntil: 'networkidle0' });
  const found = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth > window.innerWidth,
    unlabelled: [...document.querySelectorAll('input:not([type=hidden]), select, textarea')]
      .filter((el) => !el.labels?.length && !el.getAttribute('aria-label')).length,
  }));
  await page.close();
  assert.deepEqual(found, { wide: false, unlabelled: 0 });
});
