// The rules of reviewing, kept free of the database so they can be tested.
import { createHash } from 'node:crypto';

/** Undo must always be possible, so nothing is sent sooner than this. */
export const UNDO_MS = 10_000;

export const hashOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** "now" or a future date and time. */
export function sendTime(when: unknown, now = new Date()): { at: Date } | { error: string } {
  if (when === 'now') return { at: new Date(now.getTime() + UNDO_MS) };
  const at = typeof when === 'string' ? new Date(when) : null;
  if (!at || Number.isNaN(at.getTime())) return { error: 'Choose "now" or a date and time.' };
  if (at.getTime() < now.getTime() + UNDO_MS) return { error: 'That time has passed.' };
  return { at };
}

export type Page = { layout: string; props: Record<string, unknown> };
export type Edits = {
  caption?: string; headline?: string; support?: string; cta?: string;
  surface?: string; layout?: string; imageUrl?: string; protect?: unknown;
};

/** The pages with the edits applied. A field changes only where the page already has it. */
export function applyEdits(pages: Page[], edits: Edits): Page[] {
  return pages.map((page, i) => {
    const props = { ...page.props };
    if (edits.headline !== undefined && i === 0) {
      props.headline = edits.headline;
      props.emphasis = ((props.emphasis as string[] | undefined) ?? []).filter((e) => edits.headline!.includes(e));
    }
    for (const key of ['support', 'cta'] as const) {
      if (edits[key] !== undefined && key in props) props[key] = edits[key];
    }
    if (edits.surface) props.surface = edits.surface;
    if (edits.imageUrl && 'imageUrl' in props) {
      props.imageUrl = edits.imageUrl;
      delete props.focus;
      delete props.protect;
      if (edits.protect) props.protect = edits.protect;
    }
    return { layout: edits.layout && pages.length === 1 ? edits.layout : page.layout, props };
  });
}

/** Numbers in the owner's edit that no confirmed fact states. A warning, not a block. */
export function unbackedNumbers(texts: (string | undefined)[], statements: string[]): string[] {
  const numbers = (text: string) => (text.match(/\d[\d,.]*/g) ?? []).map((n) => n.replace(/[,.]+$/, '').replace(/,/g, ''));
  const known = new Set(statements.flatMap(numbers));
  return [...new Set(texts.flatMap((t) => (t ? numbers(t) : [])).filter((n) => !known.has(n)))];
}
