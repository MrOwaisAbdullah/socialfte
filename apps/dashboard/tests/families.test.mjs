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
  const rows = (count, length) => Array.from({ length: count }, (_, i) => `${i + 1} ${text(length - 2)}`);
  if (limits.point) props.points = rows(long ? 5 : 3, limits.point);
  if (limits.row) [props.left, props.right] = [rows(long ? 4 : 2, limits.row), rows(long ? 4 : 2, limits.row)];
  return props;
}

let browser;
before(async () => {
  browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] });
});
after(() => browser?.close());

async function measure(family, aspect, props, name) {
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
    for (const badge of document.querySelectorAll('[data-badge]')) {
      const r = badge.getBoundingClientRect();
      if (r.left < 0 || r.top < 0 || r.right > canvas.width || r.bottom > canvas.height) found.push('badge leaves the canvas');
      for (const el of blocks) {
        if (el.hasAttribute('data-photo') || el.contains(badge) || badge.contains(el)) continue;
        const o = el.getBoundingClientRect();
        if (Math.min(r.right, o.right) - Math.max(r.left, o.left) > 4 && Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top) > 4) found.push(`badge covers ${el.tagName.toLowerCase()} "${el.textContent.slice(0, 20)}"`);
      }
    }
    for (const item of document.querySelectorAll('[data-block] li, [data-block] > span')) {
      if (item.scrollWidth > item.clientWidth + 1 && item.clientWidth > 0) found.push(`"${item.textContent.slice(0, 20)}" is wider than its box`);
    }
    const headline = document.querySelector('[data-headline]');
    const lines = Math.round(headline.getBoundingClientRect().height / parseFloat(getComputedStyle(headline).lineHeight));
    if (lines > 3) found.push(`headline runs to ${lines} lines`);
    const button = document.querySelector('[data-button]');
    if (button && button.getBoundingClientRect().height > 110) found.push('button text wraps');
    return found;
  }, height);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${family}-${aspect}-${name}.png` });
  await page.close();
  return problems;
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
const NEEDS_PHOTO = ['photo_hero', 'framed_product', 'shape_window', 'circle_window', 'split_panel', 'magazine', 'price_plate', 'spec_grid', 'screen_frame'];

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
