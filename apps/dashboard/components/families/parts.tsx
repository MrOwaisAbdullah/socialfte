// Building blocks shared by the layout families. Words are in normal flow, so an
// empty field takes no space and blocks cannot lie on top of each other.
// Sizes are for a 1080 px wide canvas (contracts/render-and-review.md).
import type { CSSProperties, ReactNode } from 'react';
import { contrast, mix, readable, roles, type Roles, type Surface } from '@/lib/design/tokens';
import type { Aspect, BrandTokens } from '../templates/aspect';

export type FamilyProps = {
  brand: BrandTokens;
  aspect?: Aspect;
  // The ways one layout can look different from post to post.
  surface?: Surface;
  heading?: 'serif' | 'bold';
  highlight?: 'colour' | 'box';
  language?: string;
  headline: string;
  emphasis?: string[];
  eyebrow?: string;
  support?: string;
  cta?: string;
  points?: string[];
  icons?: string[]; // one concept per point, from lib/design/icons.ts
  imageUrl?: string;
  gallery?: { url: string; focus?: string }[]; // other photos of the same thing
  focus?: string; // where the photo's subject sits, as CSS object-position
  // Chosen by the renderer when the usual place would hide something (lib/render/place.mjs).
  placement?: 'top';
  textStep?: number;
  price?: string;
  validity?: string;
  badge?: string;
  badgeLabel?: string;
  number?: string;
  source?: string;
  attribution?: string;
  leftTitle?: string;
  rightTitle?: string;
  left?: string[];
  right?: string[];
  slide?: string;
  disclosure?: string; // says a picture is not a photograph
};

export const MARGIN = 72;

export function look(p: FamilyProps, fallback: Surface) {
  const surface = p.surface ?? fallback;
  const urdu = p.language === 'ur';
  const bold = p.heading === 'bold' && !urdu;
  return {
    colors: roles(p.brand.colors, surface),
    surface,
    brand: p.brand,
    urdu,
    bold,
    square: p.aspect === 'square',
    box: p.highlight === 'box',
    heading: urdu ? 'var(--font-urdu), serif' : bold ? 'var(--font-display), sans-serif' : p.brand.fonts.heading,
    body: urdu ? 'var(--font-urdu), serif' : p.brand.fonts.body,
  };
}

export type Look = ReturnType<typeof look>;

/**
 * Each background colour has its own artwork, so two posts in different colours do
 * not look like one template. Shapes stay within a few percent of the background:
 * they are seen, and the words on them keep their contrast.
 */
function Artwork({ l }: { l: Look }) {
  const { surface, text, button } = l.colors;
  const onDark = contrast('#ffffff', surface) > contrast('#000000', surface);
  const hint = mix(surface, button, 0.1);
  const away = mix(surface, onDark ? '#000000' : '#ffffff', onDark ? 0.2 : 0.38);
  const shape = (style: CSSProperties) => <span aria-hidden style={{ position: 'absolute', zIndex: -2, ...style }} />;
  switch (l.surface) {
    case 'light':
      return shape({ right: -260, bottom: -300, width: 980, height: 980, borderRadius: '50%', background: hint });
    case 'tint':
      return <>
        {shape({ right: -340, top: -220, width: 760, height: 1100, borderRadius: 120, transform: 'rotate(24deg)', background: away })}
        {shape({ left: -420, bottom: -420, width: 760, height: 1000, borderRadius: 120, transform: 'rotate(24deg)', background: hint })}
      </>;
    case 'sand':
      return shape({ right: -90, bottom: 0, width: 640, height: '74%', borderRadius: '320px 320px 0 0', background: away });
    case 'brand':
      return <>{[1180, 820, 460].map((d, i) => (
        <span key={d} aria-hidden style={{ position: 'absolute', zIndex: -2, right: -d / 2, top: -d / 2, width: d, height: d, borderRadius: '50%', background: mix(surface, i === 1 ? surface : '#000000', 0.18) }} />
      ))}</>;
    case 'deep':
      return shape({
        right: 0, top: 0, width: 620, height: 620, backgroundImage: `radial-gradient(${mix(surface, button, 0.55)} 4px, transparent 5px)`, backgroundSize: '44px 44px',
        maskImage: 'radial-gradient(circle at 100% 0%, #000, transparent 72%)', opacity: 0.55,
      });
    case 'dark':
      return shape({ inset: 0, background: `linear-gradient(118deg, transparent 34%, ${mix(surface, text, 0.07)} 34% 62%, transparent 62%)` });
    case 'accent':
      return shape({ inset: 0, background: `linear-gradient(152deg, transparent 58%, ${away} 58%)` });
    case 'bold':
      return shape({ inset: 0, background: `repeating-conic-gradient(from 0deg at 100% 0%, ${away} 0 6deg, transparent 6deg 12deg)`, opacity: 0.38 });
  }
}

/** The canvas. Stories and reels keep clear of the platform's own controls. */
export function Canvas({ p, l, width, height, style, plain, children }: {
  p: FamilyProps; l: Look; width: number; height: number; style?: CSSProperties; plain?: boolean; children: ReactNode;
}) {
  const story = p.aspect === 'reel';
  return (
    <div
      data-canvas
      dir={l.urdu ? 'rtl' : 'ltr'}
      style={{
        width, height, boxSizing: 'border-box', overflow: 'hidden', position: 'relative',
        display: 'flex', flexDirection: 'column', gap: l.square ? 20 : 34, background: l.colors.surface, isolation: 'isolate',
        padding: `${story ? 220 : l.square ? 60 : MARGIN}px ${MARGIN}px ${story ? 300 : l.square ? 60 : MARGIN}px`,
        ...style,
      }}
    >
      {!plain && <Artwork l={l} />}
      {children}
      {p.disclosure && (
        <span style={{
          position: 'absolute', insetInlineStart: MARGIN, bottom: story ? 248 : 12, padding: '2px 12px', borderRadius: 4,
          background: l.colors.surface, color: l.colors.text, fontFamily: l.body, fontSize: 26, lineHeight: 1.4,
        }}>
          {p.disclosure}
        </span>
      )}
    </div>
  );
}

/** The whole logo on white (or the first letter on the button colour), with the name beside it. */
export function Mark({ l, color }: { l: Look; color?: string }) {
  const brand = l.brand;
  if (brand.showBrandMark === false || !brand.wordmark) return null;
  return (
    <div data-block data-logo dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 18, flexShrink: 0, alignSelf: l.urdu ? 'flex-end' : 'flex-start' }}>
      <span style={{
        width: 68, height: 68, borderRadius: 16, overflow: 'hidden', flexShrink: 0, boxSizing: 'border-box',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: brand.fonts.body, fontSize: 38, fontWeight: 600,
        background: brand.logoUrl ? '#ffffff' : l.colors.button, color: l.colors.buttonText, padding: brand.logoUrl ? 6 : 0,
      }}>
        {brand.logoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={brand.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : brand.wordmark.trim()[0].toUpperCase()}
      </span>
      <span style={{ fontFamily: brand.fonts.body, fontSize: brand.wordmark.length > 20 ? 26 : 32, fontWeight: 600, lineHeight: 1.15, maxWidth: 380, color: color ?? l.colors.text }}>
        {brand.wordmark}
      </span>
    </div>
  );
}

/** A few words above a headline that say what it is about. */
export function Eyebrow({ text, l, center, color }: { text?: string; l: Look; center?: boolean; color?: string }) {
  if (!text) return null;
  const c = l.colors;
  return (
    <div data-block style={{
      flexShrink: 0, textAlign: center ? 'center' : 'start', fontFamily: l.body, fontSize: 34, fontWeight: 600,
      color: color ?? (contrast(c.emphasis, c.surface) >= 5.4 ? c.emphasis : c.text), lineHeight: l.urdu ? 2 : 1.25, whiteSpace: 'nowrap',
    }}>
      {text}
    </div>
  );
}

/** A serif is drawn to be large and light. A plain face needs weight to hold a poster. */
export function headingWeight(l: Look): number {
  const face = l.brand.fonts.heading;
  return l.bold ? 600 : l.urdu ? 400 : face.includes('jakarta') ? 700 : face.includes('fraunces') || face.includes('playfair') ? 500 : 400;
}

/** How wide a letter is on average in each face, as a share of its size. A little generous. */
function letterWidth(l: Look): number {
  if (l.bold) return 0.53;
  const face = l.brand.fonts.heading;
  return face.includes('jakarta') ? 0.61 : face.includes('fraunces') ? 0.56 : face.includes('playfair') ? 0.53 : face.includes('font-heading') ? 0.445 : 0.55;
}

/** The largest size at which a line of words fills the space it is given, in at most `lines` lines. */
export function fitSize(text: string, l: Look, { width = 1080 - 2 * MARGIN, height, lines = 4, max = 230 }: { width?: number; height: number; lines?: number; max?: number }): number {
  if (l.urdu) return headlineSize(text, l);
  const letter = letterWidth(l), room = width - (l.box ? 44 : 0);
  const words = text.split(/\s+/).map((word) => word.length);
  for (let size = max; size > 72; size -= 4) {
    const perLine = room / (size * letter);
    let rows = 1, used = 0;
    for (const word of words) {
      if (used && used + 1 + word > perLine) { rows++; used = 0; }
      used += (used ? 1 : 0) + word;
    }
    if (Math.max(...words) <= perLine && rows <= lines && rows * size * (l.bold || l.box ? 1.16 : 1.04) <= height) return size;
  }
  return 72;
}

/** Roughly how much height a supporting line takes, with the gap above it. */
export const supportHeight = (text: string | undefined, size = 36, width = 1080 - 2 * MARGIN) =>
  text ? Math.ceil((text.length * size * 0.53) / width) * size * 1.4 + 34 : 0;

/** Longer headlines step down a size instead of running to a fourth line. */
export function headlineSize(text: string, l: Look): number {
  const size = text.length <= 18 ? 132 : text.length <= 30 ? 108 : 92;
  return l.urdu ? Math.max(72, Math.round(size * 0.7)) : size;
}

/** The largest size at which the longest word still fits its line: words are never broken. */
function wordSize(text: string, l: Look): number {
  const longest = Math.max(1, ...text.split(/\s+/).map((word) => word.length));
  return Math.floor((1080 - 2 * MARGIN) / (longest * Math.max(0.5, letterWidth(l) + 0.02)));
}

/** `fitted` is a size from fitSize, which already knows the face. `lines` is how many the layout has room for. */
export function Headline({ p, l, color, size, fitted, lines, style }: {
  p: FamilyProps; l: Look; color?: string; size?: number; fitted?: number; lines?: number; style?: CSSProperties;
}) {
  const marked = (p.emphasis ?? []).filter((e) => e && p.headline.includes(e));
  const pattern = marked.length
    ? new RegExp(`(${marked.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)
    : null;
  const boxColor = l.colors.button;
  const mark: CSSProperties = l.box
    ? {
        background: boxColor, color: readable(boxColor, [l.brand.colors.light, l.brand.colors.dark]),
        display: 'inline-block', padding: '0 18px', transform: 'rotate(-1.5deg)', borderRadius: 4, lineHeight: l.urdu ? 1.7 : 1.08,
      }
    : { color: l.colors.emphasis };
  return (
    <h1
      data-block
      data-headline
      data-lines={lines}
      style={{
        margin: 0, flexShrink: 0, fontFamily: l.heading, fontWeight: headingWeight(l),
        textTransform: l.bold ? 'uppercase' : 'none',
        // Capitals in the bold face take more room than the serif.
        fontSize: Math.max(72, Math.min(wordSize(p.headline, l), Math.round((fitted && !l.urdu ? fitted : (size ?? headlineSize(p.headline, l)) * (l.bold ? 0.82 : l.square ? 0.9 : 1)) * (p.textStep ?? 1)))), lineHeight: l.urdu ? 1.9 : l.bold || l.box ? 1.16 : 1.04,
        color: color ?? l.colors.text, textWrap: 'balance', ...style,
      }}
    >
      {pattern
        ? p.headline.split(pattern).map((part, i) =>
            marked.includes(part) ? <span key={i} style={mark}>{part}</span> : part)
        : p.headline}
    </h1>
  );
}

export function Support({ text, l, color, style }: { text?: string; l: Look; color?: string; style?: CSSProperties }) {
  if (!text) return null;
  return (
    <p data-block style={{
      margin: 0, flexShrink: 0, fontFamily: l.body, fontSize: 36, lineHeight: l.urdu ? 2 : 1.4,
      color: color ?? l.colors.text, textWrap: 'pretty', ...style,
    }}>
      {text}
    </p>
  );
}

function Icon({ name, color, size = 26 }: { name: 'phone' | 'globe' | 'arrow' | 'check' | 'cross'; color: string; size?: number }) {
  const path = {
    phone: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z',
    globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    check: 'M20 6 9 17l-5-5',
    cross: 'M18 6 6 18M6 6l12 12',
  }[name];
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.4}
      strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={path} />
    </svg>
  );
}
export { Icon };

/** Three ways to ask, one for each group of backgrounds. */
type Ask = 'pill' | 'block' | 'line';
const ASK: Record<Surface, Ask> = { light: 'pill', brand: 'pill', dark: 'pill', tint: 'block', deep: 'block', bold: 'block', sand: 'line', accent: 'line' };

export function Button({ text, l, colors, ask = ASK[l.surface] }: { text: string; l: Look; colors?: Roles; ask?: Ask }) {
  const c = colors ?? l.colors;
  const line = ask === 'line';
  const arrow = !l.urdu && <Icon name="arrow" color={c.buttonText} size={28} />;
  return (
    <span data-button style={{
      display: 'inline-flex', alignItems: 'center', gap: line ? 20 : 14, fontFamily: l.body, fontSize: line ? 38 : 34, fontWeight: 600,
      whiteSpace: 'nowrap', lineHeight: l.urdu ? 2.2 : 1.25,
      ...(line ? { color: c.text, flexDirection: 'row-reverse' } : {
        background: c.button, color: c.buttonText, borderRadius: ask === 'pill' ? 999 : 14, padding: l.urdu ? '4px 40px 12px' : '22px 40px',
      }),
    }}>
      <span>{text}</span>
      {line && !l.urdu ? <span style={{ width: 72, height: 72, borderRadius: '50%', background: c.button, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{arrow}</span> : arrow}
    </span>
  );
}

/** What to do on one side, how to reach the brand on the other. */
export function Footer({ cta, l, colors, rule = true }: { cta?: string; l: Look; colors?: Roles; rule?: boolean }) {
  const c = colors ?? l.colors;
  const contact = ([['phone', l.brand.phone], ['globe', l.brand.website]] as const).filter(([, v]) => v);
  if (!cta && contact.length === 0) return null;
  const line = rule && ASK[l.surface] === 'line';
  return (
    <div data-block style={{
      display: 'flex', alignItems: 'center', justifyContent: cta ? 'space-between' : 'flex-start', gap: 32, flexShrink: 0,
      borderTop: line ? `3px solid ${c.text}` : undefined, paddingTop: line ? (l.square ? 18 : 28) : 0,
    }}>
      {cta && <Button text={cta} l={l} colors={c} />}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: cta ? 'flex-end' : 'flex-start', gap: 8 }}>
        {contact.map(([icon, value]) => (
          <span key={icon} dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: l.brand.fonts.body, fontSize: 28, fontWeight: 500, color: c.text }}>
            <Icon name={icon} color={c.emphasis} size={26} />
            {value}
          </span>
        ))}
      </span>
    </div>
  );
}

/** Round stamp for an offer. The words come from a confirmed fact. */
export function Badge({ value, label, l, style }: { value?: string; label?: string; l: Look; style?: CSSProperties }) {
  if (!value) return null;
  const c = l.colors;
  return (
    <span data-badge style={{
      width: 210, height: 210, flexShrink: 0, borderRadius: '50%', background: c.button, color: c.buttonText,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      transform: 'rotate(-8deg)', boxShadow: '0 14px 36px rgba(0,0,0,.28)', textAlign: 'center', ...style,
    }}>
      {label && <span style={{ fontFamily: l.body, fontSize: 30, fontWeight: 600 }}>{label}</span>}
      <span style={{ fontFamily: l.heading, fontWeight: headingWeight(l), fontSize: 74, lineHeight: 1.05, whiteSpace: 'nowrap' }}>{value}</span>
    </span>
  );
}

/** Takes whatever height the words leave. */
export function Photo({ src, focus, radius = 28, style, children, frame }: {
  src?: string; focus?: string; radius?: number | string; style?: CSSProperties; children?: ReactNode; frame?: string;
}) {
  return (
    <div data-block data-photo style={{ flex: '1 1 0', minHeight: 0, position: 'relative', ...style }}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: radius, border: frame }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: focus }} />
      </div>
      {children}
    </div>
  );
}
