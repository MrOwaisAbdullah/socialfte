// The families where the words are the design.
import { ICONS } from '@/lib/design/icons';
import { resolveAspect } from '../templates/aspect';
import { roles } from '@/lib/design/tokens';
import { Button, Canvas, Eyebrow, Footer, Headline, Icon, Mark, Photo, Support, fitSize, headingWeight, look, supportHeight, type FamilyProps, type Look } from './parts';

const size = (p: FamilyProps) => resolveAspect(p.aspect ?? 'feed');

/** The middle of a type layout: the space the mark and footer leave. */
function Middle({ children, gap = 34, low }: { children: React.ReactNode; gap?: number; low?: boolean }) {
  return (
    <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: low ? 'flex-end' : 'center', gap, position: 'relative' }}>
      {children}
    </div>
  );
}

/** Height of that space, less what stands in it beside the headline. */
const room = (p: FamilyProps, taken = 0) => ({ feed: 860, square: 640, reel: 1000 })[p.aspect ?? 'feed'] - taken - (p.eyebrow ? 78 : 0);
/** Deep colours carry their words low, like a poster. Pale ones centre them. */
const low = (l: Look) => ['brand', 'deep', 'dark', 'bold'].includes(l.surface);

/** 10. The headline is the artwork. */
export function TypeLed(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Middle low={low(l)}>
        <Eyebrow text={p.eyebrow} l={l} />
        <Headline p={p} l={l} lines={4} fitted={fitSize(p.headline, l, { height: room(p, supportHeight(p.support, 40)) })} />
        <Support text={p.support} l={l} style={{ fontSize: l.urdu ? 36 : 40 }} />
      </Middle>
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 11. One figure, what it means and where it came from. */
export function BigNumber(p: FamilyProps) {
  const l = look(p, 'deep');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Middle gap={24} low={low(l)}>
        <Eyebrow text={p.eyebrow} l={l} />
        <span data-block dir="ltr" style={{
          fontFamily: p.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false }), fontSize: Math.min({ feed: 460, square: 280, reel: 560 }[p.aspect ?? 'feed'], Math.floor(930 / ((p.number?.length || 1) * 0.6))), lineHeight: 0.95,
          color: l.colors.emphasis, whiteSpace: 'nowrap', alignSelf: l.urdu ? 'flex-end' : 'flex-start', flexShrink: 0,
        }}>
          {p.number}
        </span>
        <Headline p={p} l={l} size={72} fitted={fitSize(p.headline, l, { height: 190, lines: 2, max: 104 })} />
        <Support text={p.support} l={l} />
        {p.source && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: 26, color: l.colors.text }}>Source: {p.source}</p>}
      </Middle>
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 12. The myth is the headline, the fact is the support line. */
export function MythFact(p: FamilyProps) {
  const l = look(p, 'dark');
  const fact = roles(p.brand.colors, 'sand');
  const tag = (name: 'cross' | 'check', text: string, color: string) => (
    <span data-block style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: l.body, fontSize: 44, fontWeight: 600, color }}>
      <Icon name={name} color={color} size={52} />
      {text}
    </span>
  );
  const half: React.CSSProperties = { flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28, margin: '0 -72px', padding: '0 72px' };
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ gap: 0 }}>
      <Mark l={l} />
      <div style={half}>
        {tag('cross', l.urdu ? 'غلط فہمی' : 'Myth', l.colors.emphasis)}
        <Headline p={{ ...p, emphasis: [] }} l={l} size={72} fitted={fitSize(p.headline, l, { height: { feed: 330, square: 240, reel: 420 }[p.aspect ?? 'feed'], lines: 3, max: 124 })} />
      </div>
      <div style={{ ...half, background: fact.surface }}>
        {tag('check', l.urdu ? 'حقیقت' : 'Fact', fact.text)}
        <Support text={p.support} l={l} color={fact.text} style={{ fontSize: l.urdu ? 44 : l.square ? 50 : 60, lineHeight: l.urdu ? 1.9 : 1.25 }} />
      </div>
      <div style={{ paddingTop: 34 }}>
        <Footer cta={p.cta} l={l} rule={false} />
      </div>
    </Canvas>
  );
}

/** 13. Three to five short steps or checks. */
export function Checklist(p: FamilyProps) {
  const l = look(p, 'light');
  const points = (p.points ?? []).filter(Boolean).slice(0, 5);
  const photo = p.imageUrl && p.aspect !== 'square' && points.length <= 3 ? p.imageUrl : undefined;
  // Many long rows take two lines each, so they are set smaller.
  const tight = !!photo || (points.length > 3 && points.some((point) => point.length > 32));
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={72} fitted={fitSize(p.headline, l, { height: l.square || photo ? 170 : 250, lines: 2, max: photo ? 84 : 124 })} />
      {photo && <Photo src={photo} focus={p.focus} />}
      <ul data-block style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', minHeight: 0, flex: photo ? '0 0 auto' : '1 1 0' }}>
        {points.map((point, i) => {
          const Concept = ICONS[p.icons?.[i] ?? ''];
          return (
            <li key={point} style={{
              display: 'flex', alignItems: 'center', gap: 30, flex: photo ? '0 0 auto' : '1 1 0', borderTop: `3px solid ${l.colors.line}`,
              padding: l.square ? '6px 0' : tight ? '8px 0' : '14px 0', fontFamily: l.body, fontWeight: 500, fontSize: l.urdu ? 34 : l.square ? (tight ? 32 : 36) : tight ? 36 : 44,
              lineHeight: l.urdu ? 1.8 : 1.25, color: l.colors.text,
            }}>
              <span style={{ width: l.square ? 56 : 76, height: l.square ? 56 : 76, borderRadius: 18, background: l.colors.button, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                {Concept ? <Concept size={l.square ? 32 : 42} color={l.colors.buttonText} /> : <Icon name="check" color={l.colors.buttonText} size={l.square ? 32 : 42} />}
              </span>
              {point}
            </li>
          );
        })}
      </ul>
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 14. Two columns of honest rows. */
export function Comparison(p: FamilyProps) {
  const l = look(p, 'tint');
  const tight = [...(p.left ?? []), ...(p.right ?? [])].some((row) => row.length > 20) && Math.max(p.left?.length ?? 0, p.right?.length ?? 0) > 3;
  const column = (title: string | undefined, rows: string[] | undefined, strong: boolean) => {
    const c = roles(p.brand.colors, strong ? 'brand' : 'light');
    return (
      <div data-block data-fill style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', background: c.surface, borderRadius: 28, padding: l.square ? '18px 24px' : '36px 34px 20px', color: c.text }}>
        <span style={{ fontFamily: l.heading, fontWeight: headingWeight(l), fontSize: l.square ? 48 : (title?.length ?? 0) > 9 ? 56 : 80, lineHeight: l.urdu ? 1.8 : 1.1, color: c.emphasis, paddingBottom: l.square ? 8 : 16 }}>{title}</span>
        {(rows ?? []).slice(0, 4).map((row) => (
          <span key={row} style={{ display: 'flex', alignItems: 'center', flex: '1 1 0', borderTop: `2px solid ${c.line}`, padding: l.square ? '6px 0' : tight ? '4px 0' : '14px 0', fontFamily: l.body, fontWeight: 500, fontSize: l.square ? (tight ? 26 : 28) : l.urdu ? 32 : tight ? 34 : 40, lineHeight: l.urdu ? 1.9 : 1.3 }}>{row}</span>
        ))}
      </div>
    );
  };
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={72} fitted={fitSize(p.headline, l, { height: l.square ? 170 : 250, lines: 2, max: 124 })} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap: 24, alignItems: 'stretch' }}>
        {column(p.leftTitle, p.left, false)}
        {column(p.rightTitle, p.right, true)}
      </div>
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 15. Headline, date and source. */
export function NewsCard(p: FamilyProps) {
  const l = look(p, 'light');
  const photo = l.square ? undefined : p.imageUrl;
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      {p.eyebrow && (
        <span data-block style={{ alignSelf: 'flex-start', background: l.colors.button, color: l.colors.buttonText, fontFamily: l.body, fontWeight: 600, fontSize: 34, borderRadius: 10, padding: '10px 24px', lineHeight: l.urdu ? 2 : 1.3 }}>
          {p.eyebrow}
        </span>
      )}
      <Headline p={p} l={l} size={l.urdu ? 72 : 88} lines={photo ? 3 : 4} fitted={fitSize(p.headline, l, photo ? { height: 300, lines: 3, max: 112 } : { height: room(p, supportHeight(p.support) + 150), max: 190 })} />
      {photo ? <Photo src={photo} focus={p.focus} radius={12} /> : <span style={{ width: 180, height: 14, flexShrink: 0, background: l.colors.button }} />}
      <Support text={p.support} l={l} />
      {!photo && <span style={{ flex: 1 }} />}
      {p.source && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: 26, color: l.colors.text }}>Source: {p.source}</p>}
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 16. What someone said, with their name. */
export function QuoteCard(props: FamilyProps) {
  const p: FamilyProps = { ...props, heading: 'serif' };
  const l = look(p, 'sand');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Middle gap={l.square ? 24 : 44}>
        <svg aria-hidden width={l.square ? 90 : 140} height={l.square ? 66 : 102} viewBox="0 0 44 32" fill={l.colors.button} style={{ flexShrink: 0, alignSelf: 'flex-start' }}>
          <path d="M0 32V18C0 8 6 1.5 17 0l1.5 4.5C12.5 6 10 9.5 10 14h8v18zM25 32V18C25 8 31 1.5 42 0l1.5 4.5C37.5 6 35 9.5 35 14h8v18z" />
        </svg>
        <Headline p={p} l={l} size={72} lines={5} fitted={fitSize(p.headline, l, { height: { feed: 560, square: 380, reel: 700 }[p.aspect ?? 'feed'], lines: 5, max: 168 })} />
        <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
          {p.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img data-block src={p.imageUrl} alt="" style={{ width: l.square ? 110 : 150, height: l.square ? 110 : 150, borderRadius: '50%', objectFit: 'cover', objectPosition: p.focus, flexShrink: 0 }} />
          )}
          <Eyebrow text={p.attribution} l={l} />
        </div>
      </Middle>
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

function SlideNumber({ p, l }: { p: FamilyProps; l: Look }) {
  if (!p.slide) return null;
  return <span data-block dir="ltr" style={{ fontFamily: p.brand.fonts.body, fontSize: 28, fontWeight: 600, color: l.colors.text }}>{p.slide}</span>;
}

/** 17. Carousel: the slide that makes someone swipe. */
export function CarouselCover(p: FamilyProps) {
  const l = look(p, 'deep');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Mark l={l} />
        <SlideNumber p={p} l={l} />
      </div>
      {p.imageUrl && <Photo src={p.imageUrl} focus={p.focus} />}
      <div style={{ flex: p.imageUrl ? '0 0 auto' : '1 1 0', display: 'flex', flexDirection: 'column', justifyContent: low(l) ? 'flex-end' : 'center', gap: 30 }}>
        <Eyebrow text={p.eyebrow} l={l} />
        <Headline p={p} l={l} lines={p.imageUrl ? 3 : 4} fitted={p.imageUrl ? undefined : fitSize(p.headline, l, { height: room(p) })} />
      </div>
      <Footer cta={l.urdu ? 'آگے دیکھیں' : 'Swipe'} l={l} />
    </Canvas>
  );
}

/** 18. Carousel: one point to a slide. */
export function CarouselBody(p: FamilyProps) {
  const l = look(p, 'light');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Mark l={l} />
        <SlideNumber p={p} l={l} />
      </div>
      {p.imageUrl && <Photo src={p.imageUrl} focus={p.focus} />}
      <div style={{ flex: p.imageUrl ? '0 0 auto' : '1 1 0', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 30 }}>
        {p.number && <span data-block dir="ltr" style={{ alignSelf: l.urdu ? 'flex-end' : 'flex-start', fontFamily: p.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false }), fontSize: p.imageUrl ? 120 : l.square ? 180 : 300, lineHeight: 0.9, color: l.colors.emphasis }}>{p.number}</span>}
        <Headline p={p} l={l} size={l.urdu ? 72 : 108} lines={p.imageUrl ? 3 : 4} fitted={p.imageUrl ? fitSize(p.headline, l, { height: 170, lines: 2, max: 92 }) : fitSize(p.headline, l, { height: room(p, supportHeight(p.support, 44) + (p.number ? (l.square ? 200 : 310) : 0)), max: 170 })} />
        <Support text={p.support} l={l} style={{ fontSize: l.urdu || l.square || p.imageUrl ? 36 : 44 }} />
      </div>
    </Canvas>
  );
}

/** 19. Carousel: what to do next. */
export function CarouselEnd(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Middle gap={40}>
        <Headline p={p} l={l} lines={4} fitted={fitSize(p.headline, l, { height: room(p, supportHeight(p.support, 40) + 150) })} />
        <Support text={p.support} l={l} style={{ fontSize: l.urdu ? 36 : 40 }} />
        {p.cta && <div data-block style={{ alignSelf: 'flex-start' }}><Button text={p.cta} l={l} /></div>}
      </Middle>
      <Footer l={l} />
    </Canvas>
  );
}
