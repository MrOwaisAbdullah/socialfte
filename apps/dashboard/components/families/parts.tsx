// Building blocks shared by the layout families. Everything is in normal flow, so
// an empty field takes no space and blocks cannot lie on top of each other.
// Sizes are for a 1080 px wide canvas (contracts/render-and-review.md).
import type { CSSProperties, ReactNode } from 'react';
import { roles, type Roles, type Surface } from '@/lib/design/tokens';
import type { Aspect, BrandTokens } from '../templates/aspect';

export type FamilyProps = {
  brand: BrandTokens;
  aspect?: Aspect;
  surface?: Surface;
  language?: string;
  headline: string;
  emphasis?: string[];
  support?: string;
  cta?: string;
  points?: string[];
  imageUrl?: string;
  price?: string;
  validity?: string;
};

export const MARGIN = 72;

export function look(brand: BrandTokens, surface: Surface, language?: string) {
  const urdu = language === 'ur';
  return {
    colors: roles(brand.colors, surface),
    urdu,
    heading: urdu ? 'var(--font-urdu), serif' : brand.fonts.heading,
    body: urdu ? 'var(--font-urdu), serif' : brand.fonts.body,
  };
}

export type Look = ReturnType<typeof look>;

/** The canvas. Stories and reels keep clear of the platform's own controls. */
export function Canvas({ aspect = 'feed', width, height, style, children, urdu }: {
  aspect?: Aspect; width: number; height: number; style?: CSSProperties; children: ReactNode; urdu: boolean;
}) {
  const story = aspect === 'reel';
  return (
    <div
      data-canvas
      dir={urdu ? 'rtl' : 'ltr'}
      style={{
        width, height, boxSizing: 'border-box', overflow: 'hidden', position: 'relative',
        display: 'flex', flexDirection: 'column', gap: 32,
        padding: `${story ? 220 : MARGIN}px ${MARGIN}px ${story ? 300 : MARGIN}px`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Mark({ brand, color, font }: { brand: BrandTokens; color: string; font: string }) {
  if (brand.showBrandMark === false || !brand.wordmark) return null;
  return (
    <div data-block style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
      {brand.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover' }} />
      )}
      <span style={{ fontFamily: font, fontSize: 28, fontWeight: 600, letterSpacing: 1, color }}>{brand.wordmark}</span>
    </div>
  );
}

/** Longer headlines step down a size instead of running to a fourth line. */
export function headlineSize(text: string, urdu: boolean): number {
  const size = text.length <= 18 ? 132 : text.length <= 30 ? 108 : 92;
  return urdu ? Math.max(72, Math.round(size * 0.7)) : size;
}

export function Headline({ text, emphasis = [], look: l, color, size }: {
  text: string; emphasis?: string[]; look: Look; color?: string; size?: number;
}) {
  const marked = emphasis.filter((e) => e && text.includes(e));
  const pattern = marked.length
    ? new RegExp(`(${marked.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`)
    : null;
  return (
    <h1
      data-block
      data-headline
      style={{
        margin: 0, flexShrink: 0, fontFamily: l.heading, fontWeight: 400,
        fontSize: size ?? headlineSize(text, l.urdu), lineHeight: l.urdu ? 1.9 : 1.04,
        color: color ?? l.colors.text, textWrap: 'balance',
      }}
    >
      {pattern
        ? text.split(pattern).map((part, i) =>
            marked.includes(part) ? <span key={i} style={{ color: l.colors.emphasis }}>{part}</span> : part)
        : text}
    </h1>
  );
}

export function Support({ text, look: l, color }: { text?: string; look: Look; color?: string }) {
  if (!text) return null;
  return (
    <p data-block style={{
      margin: 0, flexShrink: 0, fontFamily: l.body, fontSize: 36, lineHeight: l.urdu ? 2 : 1.4,
      color: color ?? l.colors.text, textWrap: 'pretty',
    }}>
      {text}
    </p>
  );
}

/** Button on one side, contact on the other. */
export function Footer({ cta, brand, look: l, colors }: {
  cta?: string; brand: BrandTokens; look: Look; colors?: Roles;
}) {
  const c = colors ?? l.colors;
  const contact = [brand.phone, brand.website].filter(Boolean);
  if (!cta && contact.length === 0) return null;
  return (
    <div data-block style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 32, flexShrink: 0 }}>
      {cta ? (
        <span data-button style={{
          fontFamily: l.body, fontSize: 32, fontWeight: 600, whiteSpace: 'nowrap', background: c.button,
          color: c.buttonText, borderRadius: 999, padding: l.urdu ? '4px 40px 12px' : '22px 40px', lineHeight: l.urdu ? 2.2 : 1.25,
        }}>
          {cta}
        </span>
      ) : <span />}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
        {contact.map((line) => (
          <span key={line} dir="ltr" style={{ fontFamily: brand.fonts.body, fontSize: 26, color: c.text }}>{line}</span>
        ))}
      </span>
    </div>
  );
}

/** Takes whatever height the words leave. `position` keeps the subject in view. */
export function Photo({ src, radius = 24, style }: { src?: string; radius?: number | string; style?: CSSProperties }) {
  return (
    <div data-block data-photo style={{ flex: '1 1 0', minHeight: 0, position: 'relative', overflow: 'hidden', borderRadius: radius, ...style }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
    </div>
  );
}
