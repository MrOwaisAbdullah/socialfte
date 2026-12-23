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
    // A list or column with a set height can be too full for it, and would run under what follows.
    if (el.matches('ul, [data-fill]') && el.scrollHeight > el.clientHeight + 2) overflow.push(name(el) + ' is too full by ' + (el.scrollHeight - el.clientHeight) + ' px');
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
    if (lines > Number(headline.dataset.lines || 3)) overflow.push('headline runs to ' + lines + ' lines');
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

// How much of the subject or a face may be out of sight before the picture is refused.
export const SUBJECT_LOSS = 0.08;
export const FACE_LOSS = 0.03;

/**
 * Run before the picture is taken: moves each crop so the faces and subject stay in view.
 * When no crop can hold them, the whole photo is shown on a blurred copy of itself.
 */
export const FRAME_SCRIPT = `((url, protect) => {
  const boxes = [...(protect.faces || []), ...(protect.subject ? [protect.subject] : [])];
  if (!boxes.length) return;
  const left = Math.min(...boxes.map((b) => b[0])), top = Math.min(...boxes.map((b) => b[1]));
  const right = Math.max(...boxes.map((b) => b[0] + b[2])), bottom = Math.max(...boxes.map((b) => b[1] + b[3]));
  for (const img of [...document.querySelectorAll('[data-canvas] img')]) {
    if (img.getAttribute('src') !== url) continue;
    img.setAttribute('data-protected', '');
    const cw = img.clientWidth, full = img.clientHeight;
    // Height that is not under a fade.
    const scrim = document.querySelector('[data-canvas] [data-scrim]');
    let start = 0, end = full;
    if (scrim) {
      const edge = scrim.getBoundingClientRect(), frame = img.getBoundingClientRect(), half = Number(scrim.dataset.scrim) / 2;
      if (scrim.dataset.side === 'top') start = Math.min(full - 1, Math.max(0, edge.bottom - half - frame.top));
      else end = Math.max(1, Math.min(full, edge.top + half - frame.top));
    }
    const free = end - start;
    // Crops so the boxes sit inside the free height. False when no crop can.
    const place = (height) => {
      const scale = Math.max(cw / img.naturalWidth, height / img.naturalHeight);
      const rw = img.naturalWidth * scale, rh = img.naturalHeight * scale;
      const room = Math.min(free, height);
      const lead = height === full ? start : 0;
      const offset = (size, drawn, wanted) => Math.min(Math.max(0, drawn - size), Math.max(0, wanted));
      const x = offset(cw, rw, ((left + right) / 2) * rw - cw / 2);
      const y = offset(height, rh, ((top + bottom) / 2) * rh - (lead + room / 2));
      const slack = 0.02;
      if (left * rw - x < -cw * slack || right * rw - x > cw * (1 + slack)) return false;
      if (top * rh - y < lead - room * slack || bottom * rh - y > lead + room * (1 + slack)) return false;
      img.style.objectPosition = (rw - cw < 1 ? 50 : (x / (rw - cw)) * 100) + '% ' + (rh - height < 1 ? 50 : (y / (rh - height)) * 100) + '%';
      return true;
    };
    if (place(full)) continue;
    const back = img.cloneNode();
    back.removeAttribute('data-protected');
    back.setAttribute('aria-hidden', 'true');
    Object.assign(back.style, { position: 'absolute', left: img.offsetLeft + 'px', top: img.offsetTop + 'px',
      width: cw + 'px', height: full + 'px', filter: 'blur(36px) brightness(.85)', borderRadius: getComputedStyle(img).borderRadius });
    img.before(back);
    if (getComputedStyle(img).position === 'static') img.style.position = 'relative';
    img.style.height = free + 'px';
    if (start) { img.style.top = start + 'px'; img.style.bottom = 'auto'; }
    if (free < full) img.style.maskImage = 'linear-gradient(to ' + (start ? 'top' : 'bottom') + ', #000 calc(100% - 80px), transparent)';
    if (!place(free)) {
      img.style.objectFit = 'contain';
      img.style.objectPosition = '50% 50%';
    }
  }
})`;

/** Share of each protected box that cannot be seen: cropped away, or under words or a badge. */
export const HIDDEN_SCRIPT = `((protect) => {
  const imgs = [...document.querySelectorAll('img[data-protected]')];
  if (!imgs.length) return null;
  const covers = [];
  const walker = document.createTreeWalker(document.querySelector('[data-canvas]'), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    if (!walker.currentNode.textContent.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    covers.push(...range.getClientRects());
  }
  for (const el of document.querySelectorAll('[data-badge], [data-button], [data-logo]')) covers.push(el.getBoundingClientRect());
  for (const el of document.querySelectorAll('[data-scrim]')) {
    const r = el.getBoundingClientRect();
    const half = Number(el.dataset.scrim) / 2 + 2;
    covers.push(el.dataset.side === 'top'
      ? { left: r.left, right: r.right, top: r.top, bottom: r.bottom - half }
      : { left: r.left, right: r.right, top: r.top + half, bottom: r.bottom });
  }
  const hits = document.createElement('style');
  hits.textContent = '[data-canvas] * { pointer-events: none !important } img[data-protected] { pointer-events: auto !important }';
  document.head.append(hits);
  const lost = (img, [x, y, w, h]) => {
    const style = getComputedStyle(img);
    const cw = img.clientWidth, ch = img.clientHeight;
    const fit = style.objectFit === 'contain' ? Math.min : Math.max;
    const scale = fit(cw / img.naturalWidth, ch / img.naturalHeight);
    const rw = img.naturalWidth * scale, rh = img.naturalHeight * scale;
    const [px, py] = style.objectPosition.split(' ').map((v) => parseFloat(v) / 100);
    const frame = img.getBoundingClientRect();
    let missing = 0;
    const steps = 16;
    for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) {
      const ex = (cw - rw) * px + (x + (w * (i + 0.5)) / steps) * rw;
      const ey = (ch - rh) * py + (y + (h * (j + 0.5)) / steps) * rh;
      const sx = frame.left + (ex * frame.width) / cw, sy = frame.top + (ey * frame.height) / ch;
      if (ex < 0 || ey < 0 || ex > cw || ey > ch || document.elementFromPoint(sx, sy) !== img
        || covers.some((r) => sx >= r.left && sx <= r.right && sy >= r.top && sy <= r.bottom)) missing++;
    }
    return missing / (steps * steps);
  };
  // A photo used twice (a picture and a small round one) is judged by its largest showing.
  const main = imgs.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
  // How large the subject ends up, as a share of the canvas: larger is better.
  const canvas = document.querySelector('[data-canvas]').getBoundingClientRect();
  const box = protect.subject || (protect.faces || [])[0];
  let shown = 0;
  if (box) {
    const fit = getComputedStyle(main).objectFit === 'contain' ? Math.min : Math.max;
    const scale = fit(main.clientWidth / main.naturalWidth, main.clientHeight / main.naturalHeight);
    shown = (box[2] * main.naturalWidth * scale * box[3] * main.naturalHeight * scale * (1 - lost(main, box))) / (canvas.width * canvas.height);
  }
  const result = {
    shown: Math.round(shown * 1000) / 1000,
    // The photo could not fill its place and sits on a blurred copy.
    backed: !!document.querySelector('[data-canvas] img[aria-hidden="true"]'),
    subject: protect.subject ? lost(main, protect.subject) : 0,
    face: Math.max(0, ...(protect.faces || []).map((box) => lost(main, box))),
  };
  hits.remove();
  return result;
})`;

/** Call after the page has loaded its pictures and fonts, before the screenshot. */
export async function protectPhoto(page, props) {
  if (props?.imageUrl && props.protect) {
    await page.evaluate(`${FRAME_SCRIPT}(${JSON.stringify(props.imageUrl)}, ${JSON.stringify(props.protect)})`);
  }
}

/** Runs both scripts on an open page. Returns null for pages without a canvas. */
export async function measurePage(page, intended = [], protect = null) {
  const layout = await page.evaluate(`${LAYOUT_SCRIPT}(${JSON.stringify(intended)})`);
  if (!layout) return null;
  const hidden = protect ? await page.evaluate(`${HIDDEN_SCRIPT}(${JSON.stringify(protect)})`) : null;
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
    hidden,
  };
  result.failures = [
    ...result.overflow,
    ...result.overlaps,
    ...result.missingText.map((s) => `"${s.slice(0, 30)}" is not on the image`),
    ...result.placeholders.map((s) => `unresolved placeholder ${s}`),
    ...lowContrast,
    ...(hidden && hidden.face > FACE_LOSS ? [`a face is ${Math.round(hidden.face * 100)}% out of sight`] : []),
    ...(hidden && hidden.subject > SUBJECT_LOSS ? [`the subject is ${Math.round(hidden.subject * 100)}% out of sight`] : []),
    ...(smallestText !== null && smallestText < SMALLEST_TEXT ? [`text as small as ${smallestText} px`] : []),
  ];
  return result;
}

/** The words that must appear on the image for these props. */
export function intendedText(props) {
  const single = ['headline', 'support', 'cta', 'price', 'validity', 'eyebrow', 'number', 'source', 'attribution', 'leftTitle', 'rightTitle', 'disclosure'];
  const lists = ['points', 'left', 'right'];
  return [
    ...single.map((key) => props[key]),
    ...lists.flatMap((key) => props[key] ?? []),
  ].filter((value) => typeof value === 'string' && value.trim());
}
