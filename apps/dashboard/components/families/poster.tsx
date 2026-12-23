// The poster families. Each has a skeleton of its own: none is a logo, a headline and a
// button in the usual corners.
import type { CSSProperties, ReactNode } from 'react';
import { ICONS } from '@/lib/design/icons';
import { glyphsOf, markedWords, stack, widthOf } from '@/lib/design/fit';
import { contrast, mix, readable, roles, type Roles } from '@/lib/design/tokens';
import { Badge, Canvas, Mark, MARGIN, Photo, headingWeight, look, type FamilyProps, type Look } from './parts';
import { Contact, Figure, Foot, Head, WIDE, Words, against, by, centred, footHeight, leadOf, pads, paragraph, sizeOf } from './setting';

/** 20. Nothing but words, each line as wide as the page. */
export function Poster(p: FamilyProps) {
  const l = look(p, 'accent');
  const [up, down] = pads(p);
  const lead = l.urdu ? 1.9 : 1.3, at = l.urdu ? 38 : 44, small = 28;
  const gap = by(p, 44, 30, 52);
  const taken = up + 68 + (p.aspect === 'reel' ? down : 0) + footHeight(p, l) + paragraph(l, p.support, at, WIDE, lead) + (p.support ? 3 : 2) * gap
    + (p.source ? 20 + small * 1.3 * 2 : 0);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: 0, justifyContent: 'space-between' }}>
      <Head l={l} right={p.eyebrow} />
      <Words p={p} l={l} height={sizeOf(p).height - taken} max={by(p, 460, 360, 560)} />
      {(p.support || p.source) && <div style={{ display: 'flex', flexDirection: 'column', gap: 20, flexShrink: 0 }}>
        {p.support && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: at, fontWeight: 500, lineHeight: lead, color: l.colors.text, textWrap: 'pretty' }}>{p.support}</p>}
        {p.source && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: small, lineHeight: 1.3, color: l.colors.text }}>Source: {p.source}</p>}
      </div>}
      <Foot p={p} l={l} />
    </Canvas>
  );
}

/** 21. The figure stands on the panel that explains it. */
export function NumberPoster(p: FamilyProps) {
  const l = look(p, 'accent');
  const accent = against(p, l, l.colors.emphasis);
  // The figure touches the panel, so it has to stand out from both.
  const figure = contrast(accent.surface, l.colors.emphasis) >= 3 ? l.colors.emphasis : l.colors.text;
  const c = against(p, l, figure);
  const down = pads(p)[1];
  const face = by(p, 104, 76, 112);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: 0 }}>
      <Head l={l} right={p.eyebrow} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', alignItems: 'flex-end' }}>
        <Figure text={p.number ?? ''} l={l} height={by(p, 600, 360, 720)} color={figure} />
      </div>
      <div style={{ background: c.surface, color: c.text, margin: `0 -${MARGIN}px -${down}px`, padding: `${l.square ? 34 : 56}px ${MARGIN}px ${p.aspect === 'reel' ? down : l.square ? 40 : 60}px`, display: 'flex', flexDirection: 'column', gap: l.square ? 18 : 30 }}>
        <Words p={p} l={{ ...l, colors: c }} height={face * (l.urdu ? 3.6 : 2.1)} max={face} maxLines={2} vary={1} />
        {p.support && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: 36, lineHeight: l.urdu ? 1.9 : 1.35 }}>{p.support}</p>}
        {p.source && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: 26 }}>Source: {p.source}</p>}
        <div data-block style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, borderTop: `3px solid ${c.text}`, paddingTop: l.square ? 18 : 28 }}>
          {p.cta && <span data-button style={{ fontFamily: l.body, fontSize: 40, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: l.urdu ? 2 : 1.2, color: c.text }}>{p.cta}</span>}
          <Contact l={l} color={c.text} icon={c.text} />
        </div>
      </div>
    </Canvas>
  );
}

/** 22. Two sides that meet on a slant and fill the page. */
export function Versus(p: FamilyProps) {
  const l = look(p, 'dark');
  const sides = [roles(p.brand.colors, l.surface === 'light' || l.surface === 'tint' ? 'sand' : 'light'), roles(p.brand.colors, l.surface === 'brand' || l.surface === 'deep' ? 'dark' : 'brand')];
  const rows = Math.max(p.left?.length ?? 0, p.right?.length ?? 0);
  const wide = 1080 / 2 - MARGIN - 56;
  const g = glyphsOf(p.brand.fonts.heading, l.bold);
  // One size for both names, set by the longer.
  const name = l.urdu ? 60 : Math.floor(Math.min(by(p, 150, 96, 170), ...[p.leftTitle, p.rightTitle].map((t) => (wide * 0.98) / Math.max(0.1, widthOf(t ?? '', g, l.bold)))));
  const long = [...(p.left ?? []), ...(p.right ?? [])].some((row) => row.length > 18);
  const at = l.urdu ? 32 : l.square ? (long ? 30 : 36) : long ? 38 : 46;
  const slant = 56;
  const side = (c: Roles, title: string | undefined, list: string[] | undefined, right: boolean) => (
    <div style={{
      flex: '1 1 0', minWidth: 0, background: c.surface, color: c.text, display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
      [right === l.urdu ? 'paddingLeft' : 'paddingRight']: right === l.urdu ? MARGIN : 56, [right === l.urdu ? 'paddingRight' : 'paddingLeft']: right === l.urdu ? 56 : MARGIN,
      ...(right ? { [l.urdu ? 'marginRight' : 'marginLeft']: -slant, [l.urdu ? 'paddingRight' : 'paddingLeft']: 56 + slant, [l.urdu ? 'paddingLeft' : 'paddingRight']: MARGIN,
        clipPath: l.urdu ? `polygon(0 0, 100% 0, calc(100% - ${slant}px) 100%, 0 100%)` : `polygon(${slant}px 0, 100% 0, 100% 100%, 0 100%)` } : {}),
      paddingTop: l.square ? 24 : 48, paddingBottom: l.square ? 16 : 34,
    }}>
      <span data-block style={{ fontFamily: l.heading, fontWeight: headingWeight(l), textTransform: l.bold ? 'uppercase' : 'none', fontSize: name, lineHeight: l.urdu ? 1.8 : 1.05, color: c.emphasis, whiteSpace: 'nowrap', flexShrink: 0, paddingBottom: l.square ? 10 : 28 }}>{title}</span>
      <div data-block data-fill style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        {(list ?? []).slice(0, 4).map((row) => (
          <span key={row} style={{ flex: `0 1 ${100 / rows}%`, display: 'flex', alignItems: 'center', borderTop: `3px solid ${c.line}`, padding: '6px 0', fontFamily: l.body, fontWeight: 500, fontSize: at, lineHeight: l.urdu ? 1.8 : 1.22 }}>{row}</span>
        ))}
      </div>
    </div>
  );
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: by(p, 36, 22, 40) }}>
      <Head l={l} right={p.eyebrow} />
      <Words p={p} l={l} height={by(p, 250, 150, 280)} max={by(p, 150, 100, 160)} maxLines={2} vary={1} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', margin: `0 -${MARGIN}px ${p.aspect === 'reel' ? 0 : `-${by(p, 36, 22, 0)}px`}`, isolation: 'isolate' }}>
        {side(sides[0], p.leftTitle, p.left, false)}
        {side(sides[1], p.rightTitle, p.right, true)}
      </div>
      <Foot p={p} l={l} solid />
    </Canvas>
  );
}

/** 23. The myth is crossed out and the fact is the answer. */
export function MythStrike(p: FamilyProps) {
  const l = look(p, 'light');
  const c = against(p, l);
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const fact = l.urdu ? 44 : by(p, 64, 48, 68), lead = l.urdu ? 1.85 : 1.2;
  const card = paragraph(l, p.support, fact, WIDE, lead) + by(p, 52 + 60 + 40 + 24 + 90, 34 + 40 + 24 + 10 + 90, 60 + 60 + 48 + 28 + 90) + (l.urdu ? 60 : 48);
  const room = height - up - 68 - card - (p.aspect === 'reel' ? down : 0) - by(p, 110, 60, 130) - (l.urdu ? 92 : 64);
  const tag = (text: string, color: string) => <span data-block style={{ alignSelf: 'flex-start', fontFamily: l.body, fontSize: 40, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.2, color }}>{text}</span>;
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: 0 }}>
      <Head l={l} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16 }}>
        {tag(l.urdu ? 'غلط فہمی' : 'Myth', l.colors.text)}
        <Words p={{ ...p, emphasis: [] }} l={l} height={room} max={by(p, 230, 140, 250)} maxLines={5} vary={1.5} strike={l.colors.emphasis} />
      </div>
      <div style={{ background: c.surface, margin: `0 -${MARGIN}px ${p.aspect === 'reel' ? 0 : -down}px`, padding: `${by(p, 52, 34, 60)}px ${MARGIN}px ${by(p, 60, 40, 60)}px`, borderRadius: `${by(p, 150, 100, 160)}px 0 0 0`, display: 'flex', flexDirection: 'column', gap: by(p, 20, 12, 24) }}>
        {tag(l.urdu ? 'حقیقت' : 'Fact', contrast(c.emphasis, c.surface) >= 4.6 ? c.emphasis : c.text)}
        <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: fact, fontWeight: 600, lineHeight: lead, color: c.text, textWrap: 'pretty' }}>{p.support}</p>
        <div data-block style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, paddingTop: by(p, 24, 10, 28) }}>
          {p.cta && <span data-button style={{ fontFamily: l.body, fontSize: 38, fontWeight: 600, whiteSpace: 'nowrap', lineHeight: l.urdu ? 2 : 1.2, background: c.button, color: c.buttonText, padding: l.urdu ? '2px 32px 8px' : '18px 32px', borderRadius: 12 }}>{p.cta}</span>}
          <Contact l={l} color={c.text} icon={c.text} />
        </div>
      </div>
    </Canvas>
  );
}

/** 24. Every step is a band of colour, each stronger than the last. */
export function Bands(p: FamilyProps) {
  const l = look(p, 'light');
  const points = (p.points ?? []).filter(Boolean).slice(0, 5);
  const c = l.colors;
  const g = glyphsOf(p.brand.fonts.heading);
  const long = points.some((point) => point.length > 30);
  const at = l.urdu ? 34 : l.square ? (points.length > 4 ? 32 : 36) : points.length > 4 ? (long ? 38 : 46) : long ? 46 : 54;
  const figure = by(p, points.length > 4 ? 104 : 132, points.length > 4 ? 62 : 80, points.length > 4 ? 104 : 140);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: by(p, 34, 22, 40) }}>
      <Head l={l} right={p.eyebrow} />
      <Words p={p} l={l} height={by(p, 270, 150, 260)} max={by(p, 170, 110, 170)} maxLines={2} vary={1.35} />
      <div data-block data-fill style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', margin: `0 -${MARGIN}px ${p.aspect === 'reel' ? 0 : `-${by(p, 34, 22, 0)}px`}` }}>
        {points.map((point, i) => {
          const back = mix(c.surface, c.button, 0.14 + (0.62 * i) / Math.max(1, points.length - 1));
          const ink = readable(back, [p.brand.colors.dark, p.brand.colors.light]);
          const Concept = ICONS[p.icons?.[i] ?? ''];
          return (
            <div key={point} style={{ flex: '1 1 0', minHeight: 0, background: back, color: ink, display: 'flex', alignItems: 'center', gap: 36, padding: `0 ${MARGIN}px` }}>
              <span dir="ltr" style={{ width: 130, flexShrink: 0, fontFamily: p.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false }), fontSize: figure, lineHeight: (g.digit / 1000) * 1.15, textAlign: l.urdu ? 'right' : 'left', fontVariantNumeric: 'lining-nums' }}>{i + 1}</span>
              <span style={{ flex: 1, fontFamily: l.body, fontWeight: 600, fontSize: at, lineHeight: l.urdu ? 1.75 : 1.16, textWrap: 'balance' }}>{point}</span>
              {Concept && <Concept size={by(p, 60, 44, 64)} color={ink} strokeWidth={1.75} style={{ flexShrink: 0 }} />}
            </div>
          );
        })}
      </div>
      <Foot p={p} l={l} solid />
    </Canvas>
  );
}

const Tail = ({ color, side, style }: { color: string; side: 'left' | 'right'; style?: CSSProperties }) => (
  <svg aria-hidden width={84} height={64} viewBox="0 0 84 64" style={{ display: 'block', flexShrink: 0, transform: side === 'right' ? 'scaleX(-1)' : undefined, ...style }}><path d="M0 0h84C62 8 30 28 8 64 4 42 0 20 0 0z" fill={color} /></svg>
);

/** 25. The customer's words fill one large speech bubble. */
export function Speech(props: FamilyProps) {
  const p: FamilyProps = { ...props, heading: 'serif' };
  const l = look(p, 'brand');
  const c = against(p, l);
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const inner = 60;
  const room = height - up - down - 64 - by(p, 150, 120, 170) - inner * 2 - by(p, 70, 40, 80);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: 0 }}>
      <div data-block data-fill style={{ flex: '1 1 0', minHeight: 0, background: c.surface, borderRadius: by(p, 72, 52, 80), padding: inner, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        <Words p={p} l={{ ...l, colors: c }} width={WIDE - inner * 2} height={room} max={by(p, 190, 130, 210)} maxLines={7} vary={1} />
      </div>
      <Tail color={c.surface} side={l.urdu ? 'right' : 'left'} style={{ marginInlineStart: 96, marginTop: -1 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, paddingTop: 22, flexShrink: 0 }}>
        <span data-block style={{ fontFamily: l.body, fontSize: (p.attribution?.length ?? 0) > 20 ? 36 : 46, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.2, color: l.colors.text }}>
          {p.attribution}
          {p.cta && <span style={{ display: 'block', fontSize: 34, fontWeight: 500, color: l.colors.text }}>{p.cta}</span>}
        </span>
        <Mark l={l} />
      </div>
    </Canvas>
  );
}

/** 26. A question and its answer, the way people ask it. */
export function Chat(p: FamilyProps) {
  const l = look(p, 'tint');
  const ask = against(p, l);
  const answer = roles(p.brand.colors, ['light', 'tint', 'sand'].includes(l.surface) ? (l.surface === 'light' ? 'sand' : 'light') : 'light');
  const bubble = by(p, 60, 44, 64);
  const said = p.support?.length ?? 0;
  const at = l.urdu ? 40 : by(p, said > 80 ? 48 : said > 50 ? 56 : 66, said > 60 ? 38 : 44, said > 50 ? 56 : 68);
  const inner = by(p, 52, 36, 56);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: 0, justifyContent: 'space-between' }}>
      <Head l={l} right={p.eyebrow} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', marginInlineStart: 60 }}>
        <div data-block style={{ background: ask.surface, borderRadius: bubble, padding: inner }}>
          <Words p={p} l={{ ...l, colors: ask }} width={WIDE - 60 - inner * 2} height={by(p, 400, 250, 560)} max={by(p, 150, 92, 164)} maxLines={4} vary={1} />
        </div>
        <Tail color={ask.surface} side={l.urdu ? 'left' : 'right'} style={{ marginInlineEnd: 80, marginTop: -1 }} />
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', marginInlineEnd: 60 }}>
        <div data-block style={{ background: answer.surface, color: answer.text, borderRadius: bubble, padding: inner, fontFamily: l.body, fontWeight: 500, fontSize: at, lineHeight: l.urdu ? 1.85 : 1.28, textWrap: 'pretty' }}>{p.support}</div>
        <Tail color={answer.surface} side={l.urdu ? 'right' : 'left'} style={{ marginInlineStart: 80, marginTop: -1 }} />
      </div>
      <Foot p={p} l={l} />
    </Canvas>
  );
}

const Picture = ({ src, focus, style }: { src?: string; focus?: string; style?: CSSProperties }) => (
  <div style={{ position: 'relative', overflow: 'hidden', minWidth: 0, minHeight: 0, ...style }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: focus }} />
  </div>
);

/** 27. One thing seen three ways. */
export function PhotoTrio(p: FamilyProps) {
  const l = look(p, 'light');
  const up = pads(p)[0];
  const more = (p.gallery ?? []).slice(0, 2);
  const words = by(p, 230, 160, 300);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: by(p, 40, 26, 44) }}>
      <div data-block data-photo style={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap: 14, margin: `-${up}px -${MARGIN}px 0` }}>
        <Picture src={p.imageUrl} focus={p.focus} style={{ flex: '1.55 1 0' }} />
        {more.length > 0 && <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {more.map((photo, i) => <Picture key={i} src={photo.url} style={{ flex: '1 1 0' }} />)}
        </div>}
        <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', right: 48, top: up > 100 ? up : 48 }} />
      </div>
      <Words p={p} l={l} height={words} max={by(p, 170, 120, 190)} maxLines={2} vary={1.5} />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, flexShrink: 0 }}>
        <Mark l={l} />
        {p.support && <p data-block style={{ margin: 0, maxWidth: 440, fontFamily: l.body, fontSize: 30, fontWeight: 500, lineHeight: l.urdu ? 1.9 : 1.3, color: l.colors.text, textAlign: 'end', textWrap: 'balance' }}>{p.support}</p>}
      </div>
      <Foot p={p} l={l} solid />
    </Canvas>
  );
}

/** 28. An offer as the ticket it is. What it is worth comes from a confirmed fact. */
export function Ticket(p: FamilyProps) {
  const l = look(p, 'brand');
  const c = against(p, l);
  const value = p.badge || p.price || '';
  const g = glyphsOf(p.brand.fonts.heading);
  const inner = by(p, 60, 44, 64), cut = 38;
  const at = Math.floor(Math.min((WIDE - inner * 2) * 0.98 / widthOf(value, g), by(p, p.badge ? 420 : 330, 230, 440) * (l.urdu ? 0.62 : 1)));
  const hole = (edge: 'bottom' | 'top') => {
    const y = edge === 'bottom' ? '100%' : '0';
    const mask = `radial-gradient(circle ${cut}px at 0 ${y}, transparent 98%, #000) 0 0 / 51% 100% no-repeat, radial-gradient(circle ${cut}px at 100% ${y}, transparent 98%, #000) 100% 0 / 51% 100% no-repeat`;
    return { mask, WebkitMask: mask } as CSSProperties;
  };
  const lower = by(p, 270, 190, 300);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap: by(p, 40, 26, 48) }}>
      <Head l={l} right={p.eyebrow} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div data-block data-fill style={{ flex: '1 1 0', minHeight: 0, background: c.surface, borderRadius: '36px 36px 0 0', padding: inner, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: by(p, 10, 2, 16), ...hole('bottom') }}>
          {p.badge && <span style={{ fontFamily: l.body, fontSize: by(p, 52, 38, 56), fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.1, color: c.text }}>{p.badgeLabel || 'Save'}</span>}
          <span dir="ltr" style={{ fontFamily: p.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false }), fontSize: at, lineHeight: 0.98, color: c.emphasis, whiteSpace: 'nowrap', fontVariantNumeric: 'lining-nums' }}>{value}</span>
          {p.badge && p.price && <span dir="ltr" style={{ fontFamily: l.brand.fonts.body, fontSize: by(p, 48, 36, 52), fontWeight: 600, color: c.text }}>{p.price}</span>}
        </div>
        <div style={{ background: c.surface, borderRadius: '0 0 36px 36px', padding: `${by(p, 44, 30, 48)}px ${inner}px ${inner}px`, position: 'relative', display: 'flex', flexDirection: 'column', gap: by(p, 20, 12, 24), ...hole('top') }}>
          <span aria-hidden style={{ position: 'absolute', left: cut + 22, right: cut + 22, top: -3, borderTop: `6px dotted ${l.colors.surface}` }} />
          <Words p={p} l={{ ...l, colors: c }} width={WIDE - inner * 2} height={lower} max={by(p, 118, 84, 126)} maxLines={2} vary={1} />
          {p.validity && <span data-block style={{ fontFamily: l.body, fontSize: 36, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.3, color: c.text }}>{p.validity}</span>}
        </div>
      </div>
      <Foot p={p} l={l} />
    </Canvas>
  );
}

/** 29. A board of tiles: the photo, the point, the brand and what to do. */
export function Tiles(p: FamilyProps) {
  const l = look(p, 'light');
  const { height } = sizeOf(p);
  const c = l.colors, o = against(p, l);
  const story = p.aspect === 'reel';
  const edge = 28, gap = 16, round = 36;
  const tile = (style: CSSProperties, children: ReactNode, key?: string) => <div key={key} style={{ borderRadius: round, overflow: 'hidden', boxSizing: 'border-box', minWidth: 0, minHeight: 0, ...style }}>{children}</div>;
  const quiet = mix(c.surface, c.button, 0.16);
  const words = by(p, 330, 220, 400);
  const pad = 44;
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ padding: story ? `220px ${edge}px 300px` : edge, gap, height }}>
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap }}>
        <Photo src={p.imageUrl} focus={p.focus} radius={round} style={{ flex: '1.9 1 0' }} />
        <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', gap }}>
          {tile({ flex: '1 1 0', background: quiet, padding: 36, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }, <TileMark l={l} on={quiet} />)}
          {p.support && tile({ flex: '1.2 1 0', background: c.button, color: c.buttonText, padding: 36, display: 'flex', alignItems: 'flex-end' },
            <p data-block style={{ margin: 0, fontFamily: l.body, fontWeight: 600, fontSize: l.urdu ? 30 : by(p, p.support.length > 30 ? 36 : 44, 28, p.support.length > 30 ? 40 : 48), lineHeight: l.urdu ? 1.8 : 1.22 }}>{p.support}</p>)}
        </div>
      </div>
      {tile({ background: o.surface, padding: `${by(p, 48, 34, 52)}px ${pad}px`, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 18 }, <>
        {p.eyebrow && <span data-block style={{ fontFamily: l.body, fontSize: 32, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.2, color: o.text }}>{p.eyebrow}</span>}
        <Words p={p} l={{ ...l, colors: o }} width={1080 - 2 * edge - 2 * pad} height={words} max={by(p, 160, 108, 176)} maxLines={3} vary={1} />
      </>)}
      <div style={{ display: 'flex', gap, flexShrink: 0 }}>
        {p.cta && tile({ flex: '1.4 1 0', background: c.text, color: c.surface, padding: `${by(p, 38, 24, 40)}px ${pad}px`, display: 'flex', alignItems: 'center' },
          <span data-block data-button style={{ fontFamily: l.body, fontWeight: 600, fontSize: p.cta.length > 14 ? 38 : 46, lineHeight: l.urdu ? 1.9 : 1.2, whiteSpace: 'nowrap' }}>{p.cta}</span>)}
        {tile({ flex: '1 1 0', background: quiet, padding: `${by(p, 30, 20, 32)}px 36px`, display: 'flex', alignItems: 'center' }, <div data-block><Contact l={l} color={readable(quiet, [c.text, p.brand.colors.dark, p.brand.colors.light])} icon={readable(quiet, [c.text, p.brand.colors.dark, p.brand.colors.light])} size={26} /></div>)}
      </div>
    </Canvas>
  );
}

/** The logo over the name, for a narrow tile. */
function TileMark({ l, on }: { l: Look; on: string }) {
  const { brand } = l;
  if (brand.showBrandMark === false || !brand.wordmark) return null;
  return (
    <div data-block data-logo dir="ltr" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14, flex: 1, alignItems: l.urdu ? 'flex-end' : 'flex-start' }}>
      <span style={{ width: 92, height: 92, borderRadius: 22, overflow: 'hidden', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', background: brand.logoUrl ? '#ffffff' : l.colors.button, color: l.colors.buttonText, padding: brand.logoUrl ? 8 : 0, fontFamily: brand.fonts.body, fontWeight: 600, fontSize: 52 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {brand.logoUrl ? <img src={brand.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : brand.wordmark.trim()[0].toUpperCase()}
      </span>
      <span style={{ fontFamily: brand.fonts.body, fontWeight: 600, fontSize: brand.wordmark.length > 20 ? 26 : 34, lineHeight: 1.15, color: readable(on, [l.colors.text, brand.colors.dark, brand.colors.light]) }}>{brand.wordmark}</span>
    </div>
  );
}

/** 30. The whole photo, with each line of the headline on its own strip. */
export function Strips(p: FamilyProps) {
  const l = look(p, 'dark');
  const c = l.colors;
  const [up, down] = pads(p);
  const top = p.placement === 'top';
  const g = glyphsOf(p.brand.fonts.heading, l.bold);
  const pad = 30;
  const most = by(p, 380, 250, 440) * (p.textStep ?? 1);
  const lines = l.urdu ? [] : stack(p.headline, g, { width: WIDE - pad * 2, height: most, lead: leadOf(l) + 0.14, caps: l.bold, max: by(p, 150, 104, 160), maxLines: 3, vary: 1 });
  const strong = markedWords(p.headline, p.emphasis);
  // Flush with the edge, unless a note on what the picture is stands there.
  const rest = p.disclosure ? 60 : 0;
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ justifyContent: 'space-between', flexDirection: top ? 'column-reverse' : 'column', gap: 0 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.imageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: p.focus }} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: top ? 'flex-end' : 'flex-start' }}>
        {p.brand.showBrandMark !== false && p.brand.wordmark ? <div style={{ background: c.surface, borderRadius: 20, padding: '12px 28px 12px 12px' }}><Mark l={l} /></div> : <span />}
        <Badge value={p.badge} label={p.badgeLabel} l={l} />
      </div>
      <div data-scrim={0} data-side={top ? 'top' : 'bottom'} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', margin: `0 -${MARGIN}px`, ...(top ? { marginTop: p.aspect === 'reel' ? 0 : -up } : { marginBottom: p.aspect === 'reel' ? 0 : -down + rest }) }}>
        {l.urdu ? (
          <h1 data-block style={{ margin: 0, background: c.surface, color: c.text, fontFamily: l.heading, fontWeight: 400, fontSize: p.headline.length > 26 ? 60 : 72, lineHeight: 1.9, padding: `0 ${MARGIN}px 14px ${pad}px` }}>{p.headline}</h1>
        ) : (
          <h1 data-block style={{ margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', fontFamily: l.heading, fontWeight: headingWeight(l), textTransform: l.bold ? 'uppercase' : 'none' }}>
            {lines.map((line, i) => {
              const marked = line.words.some((_, n) => strong.has(line.from + n));
              return (
                <span key={i} style={{ display: 'block', background: marked ? c.button : c.surface, color: marked ? c.buttonText : c.text, fontSize: line.size, lineHeight: leadOf(l) + 0.14, whiteSpace: 'nowrap', padding: `0 ${pad}px 0 ${MARGIN}px` }}>
                  <span style={{ position: 'relative', top: centred(l) }}>{line.words.join(' ')}</span>{i < lines.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </h1>
        )}
        {(p.support || p.eyebrow) && <p data-block style={{ margin: 0, maxWidth: WIDE, background: c.surface, color: c.text, fontFamily: l.body, fontSize: 34, fontWeight: 500, lineHeight: l.urdu ? 1.9 : 1.35, padding: `16px ${pad}px 20px ${MARGIN}px`, paddingInlineStart: MARGIN, paddingInlineEnd: pad }}>{p.support || p.eyebrow}</p>}
        <div data-block style={{ display: 'flex', alignItems: 'stretch', width: '100%' }}>
          {p.cta && <span data-button style={{ background: c.button, color: c.buttonText, fontFamily: l.body, fontWeight: 600, fontSize: 40, lineHeight: l.urdu ? 2 : 1.2, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', padding: `${l.urdu ? 8 : 24}px ${pad + 8}px`, paddingInlineStart: MARGIN, paddingInlineEnd: pad + 8 }}>{p.cta}</span>}
          <span style={{ background: c.surface, display: 'flex', alignItems: 'center', flex: 1, justifyContent: 'flex-end', padding: `14px ${MARGIN}px` }}><Contact l={l} color={c.text} icon={c.emphasis} size={26} /></span>
        </div>
      </div>
    </Canvas>
  );
}

/** 31. News set as the front page of the brand's own paper. */
export function FrontPage(p: FamilyProps) {
  const l = look(p, 'light');
  const c = l.colors, { brand } = l;
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const named = brand.showBrandMark !== false && brand.wordmark;
  const g = glyphsOf(brand.fonts.heading);
  const logo = brand.logoUrl ? 104 : 0;
  const name = Math.floor(Math.min(by(p, 118, 84, 124), ((WIDE - logo) * 0.96) / widthOf(brand.wordmark || 'x', g)));
  const at = l.urdu ? 36 : 40, lead = l.urdu ? 1.9 : 1.32, gap = by(p, 30, 20, 34);
  const taken = up + (p.aspect === 'reel' ? down : 0) + (named ? Math.max(name * 1.1, logo) + 34 : 0) + ((p.eyebrow?.length ?? 0) + (p.source?.length ?? 0) > 50 ? 102 : 66) + footHeight(p, l) + paragraph(l, p.support, at, WIDE, lead) + gap * 5;
  // The photo is only shown when the words leave it a good size.
  const words = by(p, 280, 280, 380);
  const photo = !l.square && height - taken - words >= height * 0.27 ? p.imageUrl : undefined;
  const line: CSSProperties = { fontFamily: l.body, fontSize: 28, fontWeight: 600, lineHeight: l.urdu ? 1.8 : 1.3, color: c.text };
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap }}>
      <div style={{ flexShrink: 0 }}>
        {named && (
          <div data-block data-logo dir="ltr" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20, borderTop: `10px solid ${c.text}`, padding: '12px 0' }}>
            {brand.logoUrl && <span style={{ width: 84, height: 84, borderRadius: 16, background: '#ffffff', padding: 6, boxSizing: 'border-box', flexShrink: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={brand.logoUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </span>}
            <span style={{ fontFamily: brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false, urdu: false }), fontSize: name, lineHeight: 1.1, color: c.text, whiteSpace: 'nowrap' }}>{brand.wordmark}</span>
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, borderTop: `3px solid ${c.text}`, borderBottom: `3px solid ${c.text}`, padding: '10px 0' }}>
          {p.eyebrow && <span data-block style={{ ...line, whiteSpace: 'nowrap' }}>{p.eyebrow}</span>}
          {p.source && <span data-block style={{ ...line, fontSize: 26, fontWeight: 500, textAlign: 'end' }}>Source: {p.source}</span>}
        </div>
      </div>
      <Words p={p} l={l} height={photo ? words : height - taken} max={photo ? 150 : by(p, 300, 190, 340)} maxLines={photo ? 3 : 6} vary={photo ? 1.3 : 1.9} />
      {photo && <Photo src={photo} focus={p.focus} radius={0} />}
      {p.support && <p data-block style={{ margin: 0, flexShrink: 0, fontFamily: l.body, fontSize: at, fontWeight: 500, lineHeight: lead, color: c.text, textWrap: 'pretty' }}>{p.support}</p>}
      {!photo && <span style={{ flex: 1 }} />}
      <Foot p={p} l={l} />
    </Canvas>
  );
}
