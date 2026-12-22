// What the brand form may change, and what each value must look like. Colours and
// addresses end up inside rendered pages, so nothing is taken on trust.

// Font pairs a brand can choose. Every variable is loaded in app/layout.tsx.
export const FONT_PAIRS: Record<string, { label: string; heading: string; body: string }> = {
  editorial: { label: 'Editorial serif', heading: 'var(--font-heading), Georgia, serif', body: 'var(--font-body), Arial, sans-serif' },
  warm: { label: 'Warm serif', heading: 'var(--font-fraunces), Georgia, serif', body: 'var(--font-body), Arial, sans-serif' },
  modern: { label: 'Modern sans', heading: 'var(--font-jakarta), Arial, sans-serif', body: 'var(--font-jakarta), Arial, sans-serif' },
  classic: { label: 'Classic contrast', heading: 'var(--font-playfair), Georgia, serif', body: 'var(--font-jakarta), Arial, sans-serif' },
};

export const pairOf = (heading: unknown) => Object.keys(FONT_PAIRS).find((key) => FONT_PAIRS[key].heading === heading) ?? '';

export type BrandUpdate = Record<string, unknown> & { guide?: string };

const TEXT: Record<string, number> = {
  name: 80, tagline: 120, vertical: 80, about: 2000, phone: 40, website: 120, socialHandle: 60, reelVoice: 60,
};
const COLORS = ['primaryColor', 'accentColor', 'lightColor', 'darkColor'];
const PLATFORM_IDS = ['facebook', 'instagram', 'youtube_shorts', 'tiktok'];
const STATUSES = ['active', 'paused', 'archived'];
const LANGUAGES = ['roman-urdu-english', 'english', 'urdu'];

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function parseBrandUpdate(body: unknown): { values: BrandUpdate } | { error: string } {
  if (!body || typeof body !== 'object') return { error: 'Nothing to change.' };
  const values: BrandUpdate = {};

  for (const [key, raw] of Object.entries(body as Record<string, unknown>)) {
    if (key === 'publishingPaused' || key === 'aiImages' || key === 'learn' || key === 'newEngine' || key === 'showBrandMark') {
      if (typeof raw !== 'boolean') return { error: `${key} must be true or false.` };
      values[key] = raw;
      continue;
    }
    if (key === 'targetPlatforms') {
      if (!Array.isArray(raw) || raw.length === 0 || raw.some((p) => !PLATFORM_IDS.includes(p))) return { error: 'Choose at least one platform.' };
      values[key] = [...new Set(raw as string[])];
      continue;
    }
    if (typeof raw !== 'string') return { error: `${key} must be text.` };
    const value = raw.trim();

    if (key === 'fontPair') {
      const pair = FONT_PAIRS[value];
      if (value && !pair) return { error: 'Unknown type style.' };
      values.fontHeading = pair?.heading ?? null;
      values.fontBody = pair?.body ?? null;
    } else if (key in TEXT) {
      if (value.length > TEXT[key]) return { error: `${key} is too long.` };
      if (key === 'name' && !value) return { error: 'A brand needs a name.' };
      values[key] = value || null;
    } else if (COLORS.includes(key)) {
      if (value && !/^#[0-9a-f]{6}$/i.test(value)) return { error: `${key} must look like #1a2b3c.` };
      values[key] = value || null;
    } else if (key === 'logoUrl') {
      if (value && !/^https:\/\/[^\s"'<>]+$/.test(value)) return { error: 'The logo must be an https address.' };
      values[key] = value || null;
    } else if (key === 'captionLanguage') {
      if (value && !LANGUAGES.includes(value)) return { error: 'Unknown caption language.' };
      values[key] = value || null;
    } else if (key === 'status') {
      if (!STATUSES.includes(value)) return { error: 'Unknown status.' };
      values[key] = value;
    } else if (key === 'timezone') {
      if (!isTimeZone(value)) return { error: 'Unknown time zone. Use a name such as Asia/Karachi.' };
      values[key] = value;
    } else if (key === 'monthlyBudgetUsd') {
      if (value && !(Number(value) >= 0)) return { error: 'The budget must be a number, 0 or more.' };
      values[key] = value || null;
    } else if (key === 'guide') {
      if (value.length > 30_000) return { error: 'The brand guide is too long.' };
      values.guide = value;
    } else {
      return { error: `${key} cannot be changed.` };
    }
  }
  if (Object.keys(values).length === 0) return { error: 'Nothing to change.' };
  return { values };
}

export function slugFor(name: string, taken: string[]): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'brand';
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  return slug;
}
