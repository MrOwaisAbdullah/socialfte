// The slides of a carousel. A round arrow sits on the seam between two slides, half on
// each, and every second slide turns its colours round, so swiping feels like one piece.
import { glyphsOf, widthOf } from '@/lib/design/fit';
import { Canvas, Icon, Mark, MARGIN, Photo, look, type FamilyProps, type Look } from './parts';
import { Contact, Figure, WIDE, Words, against, by, pads, paragraph, sizeOf } from './setting';

const part = (p: FamilyProps) => {
  const [at, of] = (p.slide ?? '').split('/').map(Number);
  return at && of ? { at, of } : undefined;
};

const R = 58;
/** Half a circle on each inner edge. The halves of two neighbouring slides meet. */
function Seam({ p, l }: { p: FamilyProps; l: Look }) {
  const now = part(p);
  const y = p.aspect === 'reel' ? 300 : pads(p)[1];
  const half = (side: 'left' | 'right') => (
    <span aria-hidden style={{ position: 'absolute', [side]: 0, bottom: y + 34 - R, width: R, height: R * 2, background: l.colors.button, borderRadius: side === 'right' ? `${R}px 0 0 ${R}px` : `0 ${R}px ${R}px 0`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {side === 'right' && <Icon name="arrow" color={l.colors.buttonText} size={34} />}
    </span>
  );
  return <>{now && now.at > 1 && half('left')}{(!now || now.at < now.of) && half('right')}</>;
}

/** How far along this slide is. */
function Progress({ p, l }: { p: FamilyProps; l: Look }) {
  const now = part(p);
  if (!now) return null;
  return (
    <span aria-hidden style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
      {Array.from({ length: now.of }, (_, i) => <span key={i} style={{ flex: 1, height: 10, borderRadius: 5, background: i < now.at ? l.colors.emphasis : l.colors.line }} />)}
    </span>
  );
}

/** The brand and the slide's number, clear of the arrow. */
function Base({ p, l }: { p: FamilyProps; l: Look }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 32, flexShrink: 0, minHeight: 68, margin: '0 12px' }}>
      <Mark l={l} />
      {p.slide && <span data-block dir="ltr" style={{ fontFamily: p.brand.fonts.body, fontSize: 32, fontWeight: 600, color: l.colors.text }}>{p.slide}</span>}
    </div>
  );
}

/** 17. The slide that makes someone swipe. */
export function CarouselCover(p: FamilyProps) {
  const l = look(p, 'deep');
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const gap = by(p, 40, 26, 48);
  const word = p.eyebrow ? (l.urdu ? 68 : 44) + 18 : 0;
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap, justifyContent: 'space-between' }}>
      {p.imageUrl && <Photo src={p.imageUrl} focus={p.focus} radius={0} style={{ margin: `-${up}px -${MARGIN}px 0` }} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flexShrink: 0 }}>
        {p.eyebrow && <span data-block style={{ fontFamily: l.body, fontSize: 36, fontWeight: 600, lineHeight: l.urdu ? 1.9 : 1.2, color: l.colors.text }}>{p.eyebrow}</span>}
        <Words p={p} l={l} height={p.imageUrl ? by(p, 330, 220, 400) : height - up - down - 68 - gap - word - 10} max={p.imageUrl ? by(p, 170, 110, 180) : by(p, 420, 300, 480)} maxLines={p.imageUrl ? 3 : 6} vary={p.imageUrl ? 1.4 : 2.2} />
      </div>
      <Base p={p} l={l} />
      <Seam p={p} l={l} />
    </Canvas>
  );
}

/** 18. One point to a slide. */
export function CarouselBody(p: FamilyProps) {
  const first = look(p, 'light');
  const now = part(p);
  const l: Look = now && now.at % 2 ? { ...first, colors: against(p, first) } : first;
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const gap = by(p, 40, 26, 48);
  const at = l.urdu || l.square ? 36 : 44, lead = l.urdu ? 1.9 : 1.32;
  const figure = p.number ? (p.imageUrl ? by(p, 110, 80, 130) : by(p, 330, 190, 420)) : 0;
  const under = paragraph(l, p.support, at, WIDE, lead) + (p.support ? 24 : 0);
  const free = height - up - down - 10 - 68 - gap * 3 - figure - under - (p.number ? gap : 0);
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap, justifyContent: 'space-between' }} plain>
      <Progress p={p} l={l} />
      {p.imageUrl && <Photo src={p.imageUrl} focus={p.focus} />}
      {p.number && <Figure text={p.number} l={l} height={figure} color={l.colors.emphasis} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, flexShrink: 0 }}>
        <Words p={p} l={l} height={p.imageUrl ? by(p, 230, 150, 260) : free} max={p.imageUrl ? by(p, 110, 80, 120) : by(p, 200, 130, 230)} maxLines={p.imageUrl ? 2 : 5} vary={1} />
        {p.support && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: at, lineHeight: lead, color: l.colors.text, textWrap: 'pretty' }}>{p.support}</p>}
      </div>
      <Base p={p} l={l} />
      <Seam p={p} l={l} />
    </Canvas>
  );
}

/** 19. What to do next. */
export function CarouselEnd(p: FamilyProps) {
  const l = look(p, 'brand');
  const { height } = sizeOf(p);
  const [up, down] = pads(p);
  const at = l.urdu ? 38 : 44, lead = l.urdu ? 1.9 : 1.32, gap = by(p, 44, 28, 52);
  const block = (l.urdu ? 130 : 116) + 2 * by(p, 44, 28, 44) + 78 + 24;
  const story = p.aspect === 'reel';
  const c = l.colors;
  const asked = Math.floor(((story ? WIDE - 2 * MARGIN : WIDE) * 0.92) / widthOf(p.cta || 'x', glyphsOf(l.brand.fonts.heading, l.bold), l.bold));
  return (
    <Canvas p={p} l={l} {...sizeOf(p)} style={{ gap, justifyContent: 'space-between' }}>
      <Mark l={l} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 24, flexShrink: 0 }}>
        <Words p={p} l={l} height={height - up - (story ? down : 0) - 68 - block - gap * 2 - paragraph(l, p.support, at, WIDE, lead) - 40} max={by(p, 300, 190, 340)} maxLines={5} vary={1.8} />
        {p.support && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: at, lineHeight: lead, color: c.text, textWrap: 'pretty' }}>{p.support}</p>}
      </div>
      <div data-block style={{ flexShrink: 0, background: c.button, color: c.buttonText, display: 'flex', flexDirection: 'column', gap: 24, padding: `${by(p, 44, 28, 44)}px ${MARGIN}px`, ...(story ? { borderRadius: 28 } : { margin: `0 -${MARGIN}px -${down}px` }) }}>
        <span data-button style={{ fontFamily: l.heading, fontWeight: l.urdu ? 400 : 600, textTransform: l.bold ? 'uppercase' : 'none', fontSize: l.urdu ? 52 : Math.min(asked, (p.cta?.length ?? 0) > 16 ? 72 : 92), lineHeight: l.urdu ? 1.9 : 1.1, whiteSpace: 'nowrap' }}>{p.cta}</span>
        <Contact l={l} color={c.buttonText} icon={c.buttonText} size={30} />
      </div>
    </Canvas>
  );
}
