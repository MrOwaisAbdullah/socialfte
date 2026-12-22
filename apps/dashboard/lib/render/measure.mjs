// Measurements taken on the finished page (contracts/render-and-review.md, 4).
// The page functions are source text, so no bundler can rewrite what runs in Chrome.
// Used by the render route and by the layout tests.

/** Everything that can be read from the boxes, plus every run of text with its colour. */
export const LAYOUT_SCRIPT = `((intended) => {
  const canvasEl = document.querySelector('[data-canvas]');
  if (!canvasEl) return null;
  const canvas = canvasEl.getBoundingClientRect();
  const name = (el) => el.hasAttribute('data-photo') ? 'photo' : el.tagName.toLowerCase() + ' "' + el.textContent.slice(0, 20) + '"';
  const hit = (a, b, slack) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
  const overflow = [], overlaps = [];
  const blocks = [...canvasEl.querySelectorAll('[data-block]')];
  blocks.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    if (r.left < -0.5 || r.top < -0.5 || r.right > canvas.width + 0.5 || r.bottom > canvas.height + 0.5) overflow.push(name(el) + ' leaves the canvas');
    if (!el.hasAttribute('data-photo') && el.scrollWidth > el.clientWidth + 1) overflow.push(name(el) + ' is wider than its box');
    if (el.hasAttribute('data-photo') && r.height < canvas.height * 0.25) overflow.push('photo is only ' + Math.round(r.height) + ' px high');
    for (const other of blocks.slice(i + 1)) {
      if (el.contains(other) || other.contains(el)) continue;
      if (hit(r, other.getBoundingClientRect(), 1)) overlaps.push(name(el) + ' overlaps ' + name(other));
    }
  });
  for (const badge of canvasEl.querySelectorAll('[data-badge]')) {
    const r = badge.getBoundingClientRect();
    if (r.left < 0 || r.top < 0 || r.right > canvas.width || r.bottom > canvas.height) overflow.push('badge leaves the canvas');
    for (const el of blocks) {
      if (el.hasAttribute('data-photo') || el.contains(badge) || badge.contains(el)) continue;
      if (hit(r, el.getBoundingClientRect(), 4)) overlaps.push('badge covers ' + name(el));
    }
  }
  for (const item of canvasEl.querySelectorAll('[data-block] li, [data-block] > span')) {
    if (item.clientWidth > 0 && item.scrollWidth > item.clientWidth + 1) overflow.push('"' + item.textContent.slice(0, 20) + '" is wider than its box');
  }
  const headline = canvasEl.querySelector('[data-headline]');
  if (headline) {
    const lines = Math.round(headline.getBoundingClientRect().height / parseFloat(getComputedStyle(headline).lineHeight));
    if (lines > 3) overflow.push('headline runs to ' + lines + ' lines');
  }
  const button = canvasEl.querySelector('[data-button]');
  if (button && button.getBoundingClientRect().height > 110) overflow.push('button text wraps');

  const texts = [];
  const walker = document.createTreeWalker(canvasEl, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const style = getComputedStyle(node.parentElement);
    const rects = [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })).filter((r) => r.w > 1 && r.h > 1);
    texts.push({ text: node.textContent.trim().slice(0, 30), color: style.color, size: parseFloat(style.fontSize), logo: !!node.parentElement.closest('[data-logo]'), rects });
  }
  const flat = (s) => s.toLowerCase().replace(/\\s+/g, '');
  const shown = flat(canvasEl.textContent);
  return {
    overflow, overlaps, texts,
    missingText: intended.filter((s) => !shown.includes(flat(s))),
    placeholders: (canvasEl.textContent.match(/\\{\\{|\\bundefined\\b|\\bnull\\b|\\[object/g) || []),
  };
})`;

/** Contrast of each run of text against the real pixels behind it, from a shot with the words hidden. */
export const CONTRAST_SCRIPT = `(async (png, texts) => {
  const image = new Image();
  image.src = 'data:image/png;base64,' + png;
  await image.decode();
  const surface = document.createElement('canvas');
  surface.width = image.width;
  surface.height = image.height;
  const context = surface.getContext('2d', { willReadFrequently: true });
  context.drawImage(image, 0, 0);
  const lum = (r, g, b) => [r, g, b].map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; })
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  return texts.map((t) => {
    const parts = t.color.match(/[\\d.]+/g).map(Number);
    const own = lum(parts[0], parts[1], parts[2]);
    const ratios = [];
    for (const r of t.rects) {
      // The middle of the line box, where the letters are.
      for (let i = 1; i < 12; i++) for (let j = 1; j < 4; j++) {
        const x = Math.min(image.width - 1, Math.max(0, Math.round(r.x + (r.w * i) / 12)));
        const y = Math.min(image.height - 1, Math.max(0, Math.round(r.y + r.h * (0.2 + 0.2 * j))));
        const p = context.getImageData(x, y, 1, 1).data;
        const behind = lum(p[0], p[1], p[2]);
        ratios.push((Math.max(own, behind) + 0.05) / (Math.min(own, behind) + 0.05));
      }
    }
    ratios.sort((a, b) => a - b);
    return ratios.length ? ratios[Math.floor(ratios.length * 0.1)] : null;
  });
})`;

export const HIDE_TEXT_CSS = '[data-canvas] * { color: transparent !important; text-shadow: none !important; } [data-canvas] [data-button] svg { visibility: hidden; }';

export const SMALLEST_TEXT = 26;

/** Runs both scripts on an open page. Returns null for pages without a canvas. */
export async function measurePage(page, intended = []) {
  const layout = await page.evaluate(`${LAYOUT_SCRIPT}(${JSON.stringify(intended)})`);
  if (!layout) return null;
  const hide = await page.addStyleTag({ content: HIDE_TEXT_CSS });
  const png = await page.screenshot({ type: 'png', encoding: 'base64' });
  await hide.evaluate((node) => node.remove());
  const ratios = await page.evaluate(`${CONTRAST_SCRIPT}(${JSON.stringify(png)}, ${JSON.stringify(layout.texts)})`);

  const sizes = layout.texts.filter((t) => !t.logo).map((t) => t.size);
  const lowContrast = [];
  let lowestContrast = null;
  layout.texts.forEach((t, i) => {
    if (ratios[i] === null) return;
    if (lowestContrast === null || ratios[i] < lowestContrast) lowestContrast = Math.round(ratios[i] * 100) / 100;
    if (ratios[i] < (t.size >= 60 ? 3 : 4.5)) lowContrast.push(`"${t.text}" is at ${ratios[i].toFixed(1)}:1`);
  });
  const smallestText = sizes.length ? Math.min(...sizes) : null;
  const result = {
    overflow: layout.overflow,
    overlaps: layout.overlaps,
    missingText: layout.missingText,
    placeholders: layout.placeholders,
    smallestText,
    lowestContrast,
    lowContrast,
  };
  result.failures = [
    ...result.overflow,
    ...result.overlaps,
    ...result.missingText.map((s) => `"${s.slice(0, 30)}" is not on the image`),
    ...result.placeholders.map((s) => `unresolved placeholder ${s}`),
    ...lowContrast,
    ...(smallestText !== null && smallestText < SMALLEST_TEXT ? [`text as small as ${smallestText} px`] : []),
  ];
  return result;
}

/** The words that must appear on the image for these props. */
export function intendedText(props) {
  const single = ['headline', 'support', 'cta', 'price', 'validity', 'eyebrow', 'number', 'source', 'attribution', 'leftTitle', 'rightTitle'];
  const lists = ['points', 'left', 'right'];
  return [
    ...single.map((key) => props[key]),
    ...lists.flatMap((key) => props[key] ?? []),
  ].filter((value) => typeof value === 'string' && value.trim());
}
