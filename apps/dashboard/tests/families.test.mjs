// Renders every layout family with the longest and the shortest copy it allows and
// measures the page: nothing clipped, nothing outside the canvas, no overlap.
// Set SHOTS=<folder> to keep the pictures.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import puppeteer from 'puppeteer';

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

function content(limits, long) {
  const at = (key, short) => (limits[key] ? (long ? fill(limits[key]) : short) : undefined);
  return {
    imageUrl: PHOTO,
    headline: at('headline', 'New beds'),
    emphasis: long ? ['wood'] : [],
    support: at('support', ''),
    cta: at('cta', 'Ask us'),
    price: limits.price ? (long ? 'Rs 12,500,000' : 'Rs 900') : undefined,
    validity: at('validity', ''),
    points: limits.point ? Array.from({ length: long ? 6 : 3 }, (_, i) => `${i + 1} ${fill(limits.point - 2)}`) : undefined,
  };
}

let browser;
before(async () => {
  browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
});
after(() => browser?.close());

async function measure(family, aspect, props) {
  const [width, height] = SIZES[aspect];
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  const url = new URL('/render-preview', BASE);
  url.search = new URLSearchParams({ templateId: family, aspect, props: JSON.stringify(props), brand: JSON.stringify(BRAND) });
  const response = await page.goto(url.toString(), { waitUntil: 'networkidle0' });
  assert.equal(response.status(), 200);
  await page.evaluate(() => document.fonts.ready);
  const problems = await page.evaluate((full) => {
    const found = [];
    const canvas = document.querySelector('[data-canvas]').getBoundingClientRect();
    const blocks = [...document.querySelectorAll('[data-block]')];
    for (const [i, el] of blocks.entries()) {
      const r = el.getBoundingClientRect();
      const name = el.hasAttribute('data-photo') ? 'photo' : `${el.tagName.toLowerCase()} "${el.textContent.slice(0, 20)}"`;
      if (r.left < -0.5 || r.top < -0.5 || r.right > canvas.width + 0.5 || r.bottom > canvas.height + 0.5) found.push(`${name} leaves the canvas`);
      if (!el.hasAttribute('data-photo') && el.scrollWidth > el.clientWidth + 1) found.push(`${name} is wider than its box`);
      for (const other of blocks.slice(i + 1)) {
        if (el.contains(other) || other.contains(el)) continue;
        const o = other.getBoundingClientRect();
        if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > 1 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 1) {
          found.push(`${name} overlaps ${other.tagName.toLowerCase()} "${other.textContent.slice(0, 20)}"`);
        }
      }
      if (el.hasAttribute('data-photo') && r.height < full * 0.25) found.push(`photo is only ${Math.round(r.height)} px high`);
    }
    const headline = document.querySelector('[data-headline]');
    const lines = Math.round(headline.getBoundingClientRect().height / parseFloat(getComputedStyle(headline).lineHeight));
    if (lines > 3) found.push(`headline runs to ${lines} lines`);
    const button = document.querySelector('[data-button]');
    if (button && button.getBoundingClientRect().height > 110) found.push('button text wraps');
    return found;
  }, height);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${family}-${aspect}-${props.language ?? (props.emphasis.length ? 'long' : 'short')}.png` });
  await page.close();
  return problems;
}

for (const [family, { limits, limitsUr }] of Object.entries(families)) {
  test(`${family} holds its longest and shortest copy in every shape`, async () => {
    const failures = [];
    for (const aspect of Object.keys(SIZES)) {
      for (const long of [true, false]) {
        const problems = await measure(family, aspect, content(limits, long));
        failures.push(...problems.map((p) => `${aspect} ${long ? 'long' : 'short'}: ${p}`));
      }
    }
    const urdu = 'آپ کے کمرے کے ناپ کے مطابق لکڑی کا فرنیچر '.repeat(10);
    const words = content(limitsUr, true);
    for (const key of ['headline', 'support', 'cta', 'validity']) if (words[key]) words[key] = urdu.slice(0, limitsUr[key]).trim();
    if (words.points) words.points = words.points.map((_, i) => `${i + 1} ${urdu.slice(0, limitsUr.point - 2).trim()}`);
    words.emphasis = [];
    for (const aspect of Object.keys(SIZES)) {
      const problems = await measure(family, aspect, { ...words, language: 'ur' });
      failures.push(...problems.map((p) => `${aspect} urdu: ${p}`));
    }
    assert.deepEqual(failures, []);
  });
}
