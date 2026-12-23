// How large type, the brand line and the foot are set in the poster and carousel families.
// Sizes come from real letter widths (lib/design/fit.ts).
import type { CSSProperties } from 'react';
import { glyphsOf, linesOf, markedWords, stack, widthOf, type Line } from '@/lib/design/fit';
import { GLYPHS } from '@/lib/design/glyphs';
import { SURFACES, contrast, mix, readable, roles, type Roles, type Surface } from '@/lib/design/tokens';
import { resolveAspect } from '../templates/aspect';
import { Icon, Mark, MARGIN, headingWeight, type FamilyProps, type Look } from './parts';

export const sizeOf = (p: FamilyProps) => resolveAspect(p.aspect ?? 'feed');
export const WIDE = 1080 - 2 * MARGIN;
/** One value for each shape. */
export const by = <T,>(p: FamilyProps, feed: T, square: T, reel: T): T => ({ feed, square, reel })[p.aspect ?? 'feed'];
/** Space above and below that Canvas keeps free. */
export const pads = (p: FamilyProps) => by(p, [MARGIN, MARGIN], [60, 60], [220, 300]);

const AGAINST: Record<Surface, Surface[]> = {
  light: ['brand', 'dark', 'accent'], tint: ['deep', 'dark', 'accent'], sand: ['dark', 'brand', 'bold'], brand: ['sand', 'light', 'dark'],
  deep: ['accent', 'light', 'sand'], dark: ['accent', 'light', 'sand'], accent: ['dark', 'light', 'deep'], bold: ['light', 'dark', 'sand'],
};
/** A second background that stands clear of the first, and of `also` when something in that colour touches it. */
export function against(p: FamilyProps, l: Look, also?: string): Roles {
  const all = [...AGAINST[l.surface], ...SURFACES].map((s) => roles(p.brand.colors, s));
  // How far short each falls of 1.6 against the background and 3 against what touches it.
  const clear = (c: Roles) => Math.min(1, contrast(c.surface, l.colors.surface) / 1.6, also ? contrast(c.surface, also) / 3 : 1);
  return all.reduce((best, c) => (clear(c) > clear(best) ? c : best));
}

/** Capitals can stand close. Small letters need room for their tails. */
export const leadOf = (l: Look) => (l.bold ? 0.98 : 1.02);
/** The font's own box is not centred on its capitals, so each line is moved until it is. */
export function centred(l: Look): string {
  const g = glyphsOf(l.brand.fonts.heading, l.bold);
  return `${-(((g.a - g.d) / 2 - g.cap / 2) / 1000 - (l.bold ? 0 : 0.03))}em`;
}

/** Lines of very large type. The phrases in `emphasis` take the second colour. */
function Stack({ p, l, lines, color, accent, center, strike, style }: {
  p: FamilyProps; l: Look; lines: Line[]; color?: string; accent?: string; center?: boolean; strike?: string; style?: CSSProperties;
}) {
  const strong = markedWords(p.headline, p.emphasis);
  return (
    <h1 data-block style={{ margin: 0, flexShrink: 0, fontFamily: l.heading, fontWeight: headingWeight(l), textTransform: l.bold ? 'uppercase' : 'none', color: color ?? l.colors.text, textAlign: center ? 'center' : 'start', ...style }}>
      {lines.map((line, i) => (
        <span key={i} style={{ display: 'block', fontSize: line.size, lineHeight: leadOf(l), marginBottom: line.gap || undefined, whiteSpace: 'nowrap', position: 'relative', top: centred(l), ...(strike ? { textDecoration: `line-through ${strike} 0.075em` } : {}) }}>
          {line.words.map((word, n) => <span key={n} style={strong.has(line.from + n) ? { color: accent ?? l.colors.emphasis } : undefined}>{word}{n < line.words.length - 1 ? ' ' : ''}</span>)}
          {i < lines.length - 1 ? ' ' : ''}
        </span>
      ))}
    </h1>
  );
}

/** The headline, as large as its space allows. Urdu is joined and its marks reach far, so it keeps one safe size and wraps by itself. */
export function Words({ p, l, width = WIDE, height, max, maxLines, vary, color, accent, center, strike, style }: {
  p: FamilyProps; l: Look; width?: number; height: number; max?: number; maxLines?: number; vary?: number; color?: string; accent?: string; center?: boolean; strike?: string; style?: CSSProperties;
}) {
  if (l.urdu) {
    const long = p.headline.length;
    const wanted = Math.min(long <= 18 ? 100 : long <= 30 ? 84 : 72, Math.sqrt((width * height) / (long * 0.42 * 1.9)));
    return <h1 data-block style={{ margin: 0, flexShrink: 0, fontFamily: l.heading, fontWeight: 400, fontSize: Math.max(44, Math.floor(wanted * (p.textStep ?? 1))), lineHeight: 1.9, color: color ?? l.colors.text, textAlign: center ? 'center' : 'start', textWrap: 'balance', ...style }}>{p.headline}</h1>;
  }
  const g = glyphsOf(l.brand.fonts.heading, l.bold);
  const step = p.textStep ?? 1;
  const lines = stack(p.headline, g, { width: width * step, height: height * step, lead: leadOf(l), caps: l.bold, max, maxLines, vary });
  return <Stack p={p} l={l} lines={lines} color={color} accent={accent} center={center} strike={strike} style={style} />;
}

/** A figure whose box is exactly as tall as the figure, so it can stand on an edge. */
export function Figure({ text, l, width = WIDE, height, color }: { text: string; l: Look; width?: number; height: number; color: string }) {
  const g = glyphsOf(l.brand.fonts.heading);
  const at = Math.floor(Math.min((width * 0.96) / widthOf(text, g), (height * 1000) / g.digit));
  return (
    <span data-block dir="ltr" style={{ display: 'block', height: Math.ceil((at * g.digit) / 1000), width: '100%', position: 'relative', flexShrink: 0 }}>
      <span style={{ position: 'absolute', left: 0, bottom: 0, display: 'block', fontFamily: l.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false, urdu: false }), fontSize: at, lineHeight: `${(g.a + g.d) / 1000}`, marginBottom: `${-g.d / 1000}em`, color, whiteSpace: 'nowrap', fontVariantNumeric: 'lining-nums' }}>{text}</span>
    </span>
  );
}

/** How tall a paragraph in the text face will be. */
export const paragraph = (l: Look, text: string | undefined, at: number, width: number, lead: number) =>
  text ? (l.urdu ? Math.ceil((text.length * at * 0.46) / width) : linesOf(text, GLYPHS.text, at, width)) * at * lead : 0;

/** On half the backgrounds the brand stands on the other side, so a feed does not carry its logo in one corner. */
const FLIPPED = new Set<Surface>(['tint', 'brand', 'dark', 'bold']);

/** The brand, and a word on what this is about. */
export function Head({ l, colors, right }: { l: Look; colors?: Roles; right?: string }) {
  const c = colors ?? l.colors;
  const word = right && <span key="word" data-block style={{ fontFamily: l.body, fontSize: 34, fontWeight: 600, color: c.text, whiteSpace: 'nowrap', lineHeight: l.urdu ? 2 : 1.25 }}>{right}</span>;
  const mark = <Mark key="mark" l={{ ...l, colors: c }} />;
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, flexShrink: 0, minHeight: 68 }}>
      {FLIPPED.has(l.surface) && word ? [word, mark] : [mark, word]}
    </div>
  );
}

export const Contact = ({ l, color, icon, size: at = 28 }: { l: Look; color: string; icon: string; size?: number }) => (
  <span style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    {([['phone', l.brand.phone], ['globe', l.brand.website]] as const).filter(([, v]) => v).map(([name, value]) => (
      <span key={name} dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: l.brand.fonts.body, fontSize: at, lineHeight: 1.2, fontWeight: 500, color, whiteSpace: 'nowrap' }}>
        <Icon name={name} color={icon} size={at - 2} />{value}
      </span>
    ))}
  </span>
);

/** Three ways to end a poster: one band, two blocks, or an underlined line of its own. */
type FootKind = 'band' | 'blocks' | 'line';
const FOOT: Record<Surface, FootKind> = { light: 'band', tint: 'blocks', sand: 'line', brand: 'blocks', deep: 'band', dark: 'line', accent: 'band', bold: 'blocks' };
const footPad = (p: FamilyProps) => by(p, 36, 26, 30);
/** Height of the foot, with the edge of the page below it. */
export const footHeight = (p: FamilyProps, l: Look) => (l.urdu ? 88 : 74) + footPad(p) * (FOOT[l.surface] === 'line' ? 1 : 2) + (FOOT[l.surface] === 'line' ? by(p, MARGIN, 60, 0) + 4 : p.disclosure ? 24 : 0);

/** What to do next, edge to edge. On a story it stays clear of the app's own buttons. `solid` is for layouts whose panels run into it. */
export function Foot({ p, l, solid }: { p: FamilyProps; l: Look; solid?: boolean }) {
  const c = l.colors;
  const kind = solid && FOOT[l.surface] === 'line' ? 'band' : FOOT[l.surface];
  if (!p.cta && !l.brand.phone && !l.brand.website) return null;
  const story = p.aspect === 'reel';
  const pad = footPad(p), low = p.disclosure ? 24 : 0;
  const ask = (color: string, style?: CSSProperties) => p.cta && <span data-button style={{ fontFamily: l.body, fontSize: 46, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.2, whiteSpace: 'nowrap', color, ...style }}>{p.cta}</span>;
  const row: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, flexShrink: 0 };
  if (kind === 'line') {
    return (
      <div data-block style={{ ...row, borderTop: `4px solid ${c.text}`, paddingTop: pad, marginBottom: low }}>
        {ask(c.text, { boxShadow: l.urdu ? undefined : `inset 0 -0.34em ${mix(c.surface, c.button, 0.55)}` })}
        <Contact l={l} color={c.text} icon={c.text} />
      </div>
    );
  }
  const edge: CSSProperties = story ? { borderRadius: 24, overflow: 'hidden' } : { margin: `0 -${MARGIN}px -${pads(p)[1]}px` };
  const side = story ? 44 : MARGIN;
  if (kind === 'blocks' && p.cta) {
    const quiet = mix(c.surface, c.text, 0.9), ink = readable(quiet, [c.surface, l.brand.colors.light, l.brand.colors.dark]);
    return (
      <div data-block style={{ ...row, ...edge, alignItems: 'stretch', gap: 0 }}>
        <span style={{ flex: '1 1 auto', background: c.button, display: 'flex', alignItems: 'center', padding: `${pad}px 40px ${pad + low}px`, paddingInlineStart: side }}>{ask(c.buttonText)}</span>
        <span style={{ background: quiet, display: 'flex', alignItems: 'center', padding: `${pad}px 48px ${pad + low}px`, paddingInlineEnd: side, minHeight: l.urdu ? 88 : 74 }}><Contact l={l} color={ink} icon={ink} /></span>
      </div>
    );
  }
  return (
    <div data-block style={{ ...row, ...edge, background: c.button, color: c.buttonText, padding: `${pad}px ${side}px ${pad + low}px`, minHeight: l.urdu ? 88 : 74 }}>
      {ask(c.buttonText)}
      <Contact l={l} color={c.buttonText} icon={c.buttonText} />
    </div>
  );
}
