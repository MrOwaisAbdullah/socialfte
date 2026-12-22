// The families where the words are the design.
import { ICONS } from '@/lib/design/icons';
import { resolveAspect } from '../templates/aspect';
import { roles } from '@/lib/design/tokens';
import { Button, Canvas, Eyebrow, Footer, Headline, Icon, Mark, Photo, Support, headlineSize, look, type FamilyProps, type Look } from './parts';

const size = (p: FamilyProps) => resolveAspect(p.aspect ?? 'feed');

/** The middle of a type layout: centred in the space the mark and footer leave. */
function Middle({ children, gap = 34 }: { children: React.ReactNode; gap?: number }) {
  return (
    <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap, position: 'relative' }}>
      {children}
    </div>
  );
}

/** A large ring in the corner, so plain backgrounds are not empty. */
function Ring({ l }: { l: Look }) {
  return (
    <span style={{ position: 'absolute', right: -220, top: -220, width: 560, height: 560, borderRadius: '50%', border: `56px solid ${l.colors.button}2E` }} />
  );
}

/** 10. The headline is the artwork. */
export function TypeLed(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Ring l={l} />
      <Mark l={l} />
      <Middle>
        <Eyebrow text={p.eyebrow} l={l} />
        <Headline p={p} l={l} size={Math.round(headlineSize(p.headline, l) * (p.aspect === 'square' ? 1.05 : 1.25))} />
        <Support text={p.support} l={l} style={{ maxWidth: 820 }} />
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
      <Ring l={l} />
      <Mark l={l} />
      <Middle gap={24}>
        <Eyebrow text={p.eyebrow} l={l} />
        <span data-block dir="ltr" style={{
          fontFamily: p.brand.fonts.heading, fontSize: (p.number?.length ?? 0) > 4 ? 220 : 340, lineHeight: 1,
          color: l.colors.emphasis, whiteSpace: 'nowrap', alignSelf: l.urdu ? 'flex-end' : 'flex-start', flexShrink: 0,
        }}>
          {p.number}
        </span>
        <Headline p={p} l={l} size={l.urdu ? 72 : 80} />
        <Support text={p.support} l={l} />
        {p.source && <p data-block style={{ margin: 0, fontFamily: l.body, fontSize: 26, color: l.colors.text, opacity: 0.85 }}>Source: {p.source}</p>}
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
    <span data-block style={{ display: 'flex', alignItems: 'center', gap: 14, fontFamily: l.body, fontSize: 30, fontWeight: 700, letterSpacing: l.urdu ? 0 : 5, color }}>
      <Icon name={name} color={color} size={40} />
      {text}
    </span>
  );
  const half: React.CSSProperties = { flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28, margin: '0 -72px', padding: '0 72px' };
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ gap: 0 }}>
      <Mark l={l} />
      <div style={half}>
        {tag('cross', l.urdu ? 'غلط فہمی' : 'MYTH', l.colors.emphasis)}
        <Headline p={{ ...p, emphasis: [] }} l={l} size={l.urdu ? 72 : 80} />
      </div>
      <div style={{ ...half, background: fact.surface }}>
        {tag('check', l.urdu ? 'حقیقت' : 'FACT', fact.text)}
        <Support text={p.support} l={l} color={fact.text} style={{ fontSize: l.urdu ? 44 : 52, lineHeight: l.urdu ? 1.9 : 1.3 }} />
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
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={l.urdu ? 72 : 84} />
      {photo && <Photo src={photo} focus={p.focus} />}
      <ul data-block style={{
        listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center',
        gap: p.aspect === 'square' ? 14 : 22, flex: photo ? '0 0 auto' : '1 1 0',
      }}>
        {points.map((point, i) => {
          const Concept = ICONS[p.icons?.[i] ?? ''];
          return (
          <li key={point} style={{
            display: 'flex', alignItems: 'center', gap: 24, background: `${l.colors.text}0C`, borderRadius: 18,
            padding: p.aspect === 'square' ? '12px 24px' : l.urdu ? '20px 28px' : '32px 32px', fontFamily: l.body, fontSize: l.square || l.urdu ? 34 : 40,
            lineHeight: l.urdu ? 1.9 : 1.3, color: l.colors.text,
          }}>
            <span style={{ width: 52, height: 52, borderRadius: '50%', background: l.colors.button, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              {Concept ? <Concept size={30} color={l.colors.buttonText} /> : <Icon name="check" color={l.colors.buttonText} size={30} />}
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
  const column = (title: string | undefined, rows: string[] | undefined, strong: boolean) => {
    const c = roles(p.brand.colors, strong ? 'brand' : 'light');
    return (
      <div data-block style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', background: c.surface, borderRadius: 24, padding: l.square ? '18px 24px' : '30px', color: c.text }}>
        <span style={{ fontFamily: l.heading, fontSize: l.square ? 40 : 60, lineHeight: l.urdu ? 1.8 : 1.15, color: c.emphasis, paddingBottom: l.square ? 8 : 16 }}>{title}</span>
        {(rows ?? []).slice(0, 4).map((row) => (
          <span key={row} style={{ borderTop: `2px solid ${c.line}`, padding: l.square ? '10px 0' : '20px 0', fontFamily: l.body, fontSize: l.square ? 27 : l.urdu ? 32 : 36, lineHeight: l.urdu ? 1.9 : 1.3 }}>{row}</span>
        ))}
      </div>
    );
  };
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={l.urdu ? 72 : 80} />
      <Middle>
        <div style={{ display: 'flex', gap: 24, alignItems: 'stretch' }}>
          {column(p.leftTitle, p.left, false)}
          {column(p.rightTitle, p.right, true)}
        </div>
      </Middle>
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
        <span data-block style={{ alignSelf: 'flex-start', background: l.colors.button, color: l.colors.buttonText, fontFamily: l.body, fontWeight: 700, fontSize: 28, letterSpacing: l.urdu ? 0 : 4, textTransform: 'uppercase', padding: '10px 24px', lineHeight: l.urdu ? 2 : 1.3 }}>
          {p.eyebrow}
        </span>
      )}
      <Headline p={p} l={l} size={l.urdu ? 72 : 88} />
      {photo ? <Photo src={photo} focus={p.focus} radius={12} /> : <span style={{ height: 8, flexShrink: 0, background: l.colors.text }} />}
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
    <Canvas p={p} l={l} {...size(p)} style={{ textAlign: 'center' }}>
      <Mark l={l} />
      <Middle gap={30}>
        <span style={{ fontFamily: p.brand.fonts.heading, fontSize: 260, lineHeight: 0.6, height: 110, color: l.colors.emphasis }}>&ldquo;</span>
        <Headline p={p} l={l} size={l.urdu ? 72 : p.headline.length > 60 ? 72 : 88} />
        {p.imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img data-block src={p.imageUrl} alt="" style={{ width: 170, height: 170, borderRadius: '50%', objectFit: 'cover', objectPosition: p.focus, alignSelf: 'center', border: `6px solid ${l.colors.button}` }} />
        )}
        <Eyebrow text={p.attribution} l={l} center />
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
      <div style={{ flex: p.imageUrl ? '0 0 auto' : '1 1 0', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 30 }}>
        <Eyebrow text={p.eyebrow} l={l} />
        <Headline p={p} l={l} size={p.imageUrl ? undefined : Math.round(headlineSize(p.headline, l) * 1.15)} />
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
        {p.number && <span data-block dir="ltr" style={{ alignSelf: l.urdu ? 'flex-end' : 'flex-start', fontFamily: p.brand.fonts.heading, fontSize: 180, lineHeight: 1, color: l.colors.emphasis }}>{p.number}</span>}
        <Headline p={p} l={l} size={l.urdu ? 72 : 108} />
        <Support text={p.support} l={l} style={{ fontSize: l.urdu || l.square ? 36 : 44 }} />
      </div>
    </Canvas>
  );
}

/** 19. Carousel: what to do next. */
export function CarouselEnd(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ textAlign: 'center' }}>
      <Ring l={l} />
      <Mark l={l} />
      <Middle gap={40}>
        <Headline p={p} l={l} />
        <Support text={p.support} l={l} />
        {p.cta && <div data-block style={{ alignSelf: 'center' }}><Button text={p.cta} l={l} /></div>}
      </Middle>
      <Footer l={l} />
    </Canvas>
  );
}
