// Building blocks shared by the layout families. Words are in normal flow, so an
// empty field takes no space and blocks cannot lie on top of each other.
// Sizes are for a 1080 px wide canvas (contracts/render-and-review.md).
import type { CSSProperties, ReactNode } from 'react';
import { mix, readable, roles, type Roles, type Surface } from '@/lib/design/tokens';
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

/** A quiet stripe on the deep colours, a soft glow on the pale ones. */
function texture(l: Look): string {
  const { surface, text } = l.colors;
  if (['dark', 'brand', 'deep', 'bold'].includes(l.surface)) {
    return `repeating-linear-gradient(90deg, ${text}08 0 36px, transparent 36px 72px), ${surface}`;
  }
  return `radial-gradient(120% 80% at 100% 0%, ${mix(surface, '#ffffff', 0.45)}, transparent 60%), ${surface}`;
}

/** The canvas. Stories and reels keep clear of the platform's own controls. */
export function Canvas({ p, l, width, height, style, children }: {
  p: FamilyProps; l: Look; width: number; height: number; style?: CSSProperties; children: ReactNode;
}) {
  const story = p.aspect === 'reel';
  return (
    <div
      data-canvas
      dir={l.urdu ? 'rtl' : 'ltr'}
      style={{
        width, height, boxSizing: 'border-box', overflow: 'hidden', position: 'relative',
        display: 'flex', flexDirection: 'column', gap: l.square ? 20 : 34, background: texture(l),
        padding: `${story ? 220 : l.square ? 60 : MARGIN}px ${MARGIN}px ${story ? 300 : l.square ? 60 : MARGIN}px`,
        ...style,
      }}
    >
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

/** Logo (or first letter) in a ring, with the name beside it, stacked. */
export function Mark({ l, color }: { l: Look; color?: string }) {
  const brand = l.brand;
  if (brand.showBrandMark === false || !brand.wordmark) return null;
  const c = color ?? l.colors.text;
  const [first, ...rest] = brand.wordmark.split(' ');
  return (
    <div data-block data-logo dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 18, flexShrink: 0, alignSelf: l.urdu ? 'flex-end' : 'flex-start' }}>
      <span style={{
        width: 68, height: 68, borderRadius: '50%', border: `2px solid ${l.colors.button}`, overflow: 'hidden',
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: brand.fonts.heading, fontSize: 36, color: c,
      }}>
        {brand.logoUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={brand.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          : first[0]}
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', fontFamily: brand.fonts.body, textTransform: 'uppercase', lineHeight: 1.2 }}>
        <span style={{ fontSize: 28, fontWeight: 600, letterSpacing: 1, color: c }}>{first}</span>
        {rest.length > 0 && <span style={{ fontSize: 18, letterSpacing: 6, color: c }}>{rest.join(' ')}</span>}
      </span>
    </div>
  );
}

/** Small spaced label above a headline. */
export function Eyebrow({ text, l, center, color }: { text?: string; l: Look; center?: boolean; color?: string }) {
  if (!text) return null;
  const c = color ?? l.colors.text;
  const rule = <span style={{ width: 48, height: 3, background: l.colors.button, flexShrink: 0 }} />;
  return (
    <div data-block style={{
      display: 'flex', alignItems: 'center', gap: 18, flexShrink: 0, justifyContent: center ? 'center' : 'flex-start',
      fontFamily: l.body, fontSize: 26, fontWeight: 600, letterSpacing: l.urdu ? 0 : 5, textTransform: 'uppercase',
      color: c, lineHeight: l.urdu ? 2.2 : 1.3, whiteSpace: 'nowrap',
    }}>
      {rule}
      <span>{text}</span>
      {center && rule}
    </div>
  );
}

/** Longer headlines step down a size instead of running to a fourth line. */
export function headlineSize(text: string, l: Look): number {
  const size = text.length <= 18 ? 132 : text.length <= 30 ? 108 : 92;
  return l.urdu ? Math.max(72, Math.round(size * 0.7)) : size;
}

/** The largest size at which the longest word still fits its line: words are never broken. */
function wordSize(text: string): number {
  const longest = Math.max(1, ...text.split(/\s+/).map((word) => word.length));
  return Math.floor((1080 - 2 * MARGIN) / (longest * 0.5));
}

export function Headline({ p, l, color, size, style }: {
  p: FamilyProps; l: Look; color?: string; size?: number; style?: CSSProperties;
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
      style={{
        margin: 0, flexShrink: 0, fontFamily: l.heading, fontWeight: l.bold ? 600 : 400,
        textTransform: l.bold ? 'uppercase' : 'none',
        // Capitals in the bold face take more room than the serif.
        fontSize: Math.max(72, Math.min(wordSize(p.headline), Math.round((size ?? headlineSize(p.headline, l)) * (l.bold ? 0.82 : l.square ? 0.9 : 1) * (p.textStep ?? 1)))), lineHeight: l.urdu ? 1.9 : l.bold || l.box ? 1.16 : 1.04,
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

export function Button({ text, l, colors }: { text: string; l: Look; colors?: Roles }) {
  const c = colors ?? l.colors;
  // The gradient only ever moves away from the label's colour, so contrast holds.
  const end = mix(c.button, c.buttonText === '#ffffff' || c.buttonText === l.brand.colors.light ? '#000000' : '#ffffff', 0.28);
  return (
    <span data-button style={{
      display: 'inline-flex', alignItems: 'center', gap: 14, fontFamily: l.body, fontSize: 32, fontWeight: 600,
      whiteSpace: 'nowrap', background: `linear-gradient(135deg, ${end}, ${c.button})`, color: c.buttonText,
      borderRadius: 999, padding: l.urdu ? '4px 40px 12px' : '22px 40px', lineHeight: l.urdu ? 2.2 : 1.25,
    }}>
      {text}
      {!l.urdu && <Icon name="arrow" color={c.buttonText} />}
    </span>
  );
}

/** Button on one side, contact on the other, over a hairline. */
export function Footer({ cta, l, colors, rule = true }: { cta?: string; l: Look; colors?: Roles; rule?: boolean }) {
  const c = colors ?? l.colors;
  const contact = ([['phone', l.brand.phone], ['globe', l.brand.website]] as const).filter(([, v]) => v);
  if (!cta && contact.length === 0) return null;
  return (
    <div data-block style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, flexShrink: 0,
      borderTop: rule ? `2px solid ${c.line}` : undefined, paddingTop: rule ? (l.square ? 18 : 28) : 0,
    }}>
      {cta ? <Button text={cta} l={l} colors={c} /> : <span />}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 8 }}>
        {contact.map(([icon, line]) => (
          <span key={icon} dir="ltr" style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: l.brand.fonts.body, fontSize: 26, color: c.text }}>
            <Icon name={icon} color={c.emphasis} size={24} />
            {line}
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
      width: 210, height: 210, borderRadius: '50%', background: c.button, color: c.buttonText,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      transform: 'rotate(-8deg)', boxShadow: '0 14px 36px rgba(0,0,0,.28)', textAlign: 'center', ...style,
    }}>
      {label && <span style={{ fontFamily: l.body, fontSize: 26, fontWeight: 600, textTransform: 'uppercase' }}>{label}</span>}
      <span style={{ fontFamily: l.heading, fontSize: 62, lineHeight: 1.1, whiteSpace: 'nowrap' }}>{value}</span>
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
