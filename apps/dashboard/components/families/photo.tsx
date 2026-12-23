// The families built around a photo.
import { ICONS } from '@/lib/design/icons';
import { resolveAspect } from '../templates/aspect';
import { Badge, Canvas, Eyebrow, Footer, Headline, Mark, Photo, Support, fitSize, headingWeight, look, type FamilyProps } from './parts';
import { Words, by } from './setting';

const size = (p: FamilyProps) => resolveAspect(p.aspect ?? 'feed');

/** 1. Full-bleed photo, short line. The words sit on their own fade. */
export function PhotoHero(p: FamilyProps) {
  const l = look(p, 'dark');
  const c = l.colors;
  const bottom = p.aspect === 'reel' ? 300 : l.square ? 60 : 72;
  const above = p.aspect === 'reel' ? 220 : l.square ? 60 : 72;
  // The words move to the top when the subject stands low in the photo.
  const top = p.placement === 'top';
  const fade = l.square ? 120 : 220;
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ justifyContent: 'space-between', flexDirection: top ? 'column-reverse' : 'column' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.imageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: p.focus }} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        {p.brand.showBrandMark !== false && p.brand.wordmark ? (
          <div style={{ background: c.surface, borderRadius: 24, padding: '12px 28px 12px 12px' }}>
            <Mark l={l} />
          </div>
        ) : <span />}
        <Badge value={p.badge} label={p.badgeLabel} l={l} />
      </div>
      {/* data-scrim: where the fade starts. A subject is kept above it. */}
      <div data-scrim={fade} data-side={top ? 'top' : 'bottom'} style={{
        position: 'relative', display: 'flex', flexDirection: 'column',
        // Reach the canvas edges, keeping the words inside the safe area.
        margin: top ? `-${above}px -72px 0` : `0 -72px -${bottom}px`,
        padding: top ? `${above}px 72px ${fade}px` : `${fade}px 72px ${l.square ? 60 : bottom}px`,
        gap: l.square ? 18 : 28,
        background: `linear-gradient(to ${top ? 'top' : 'bottom'}, transparent, ${c.surface}E6 ${fade}px, ${c.surface}F7)`,
      }}>
        <Eyebrow text={p.eyebrow} l={l} />
        <Headline p={p} l={l} />
        <Support text={p.support} l={l} />
        <Footer cta={p.cta} l={l} />
      </div>
    </Canvas>
  );
}

/** 2. Large framed photo under the headline. Words never touch the photo. */
export function FramedProduct(p: FamilyProps) {
  const l = look(p, 'light');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} />
      {/* A second frame offset behind the photo. */}
      <Photo src={p.imageUrl} focus={p.focus} style={{ marginInlineEnd: 18, marginBottom: 18 }}>
        <span style={{ position: 'absolute', inset: '18px -18px -18px 18px', background: l.colors.button, borderRadius: 28, zIndex: -1 }} />
        <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', right: -24, top: 24 }} />
      </Photo>
      <Support text={p.support} l={l} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 3. Photo in an arch, words centred below. */
export function ShapeWindow(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ textAlign: 'center' }}>
      <Photo src={p.imageUrl} focus={p.focus} radius="468px 468px 28px 28px" style={{ margin: '14px 74px 0' }}>
        <span style={{ position: 'absolute', inset: -16, border: `2px solid ${l.colors.button}`, borderRadius: '484px 484px 40px 40px' }} />
        <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', left: -110, bottom: 40 }} />
      </Photo>
      <Eyebrow text={p.eyebrow} l={l} center />
      <Headline p={p} l={l} />
      <Support text={p.support} l={l} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 4. Photo in a ring, like a porthole. */
export function CircleWindow(p: FamilyProps) {
  const l = look(p, 'light');
  const d = { feed: 700, square: 450, reel: 860 }[p.aspect ?? 'feed'];
  return (
    <Canvas p={p} l={l} {...size(p)} style={{ textAlign: 'center', justifyContent: 'space-between' }}>
      <Mark l={l} />
      <div data-block data-photo style={{ position: 'relative', alignSelf: 'center', width: d, height: d, flexShrink: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.imageUrl} alt="" style={{
          width: '100%', height: '100%', boxSizing: 'border-box', borderRadius: '50%', objectFit: 'cover', objectPosition: p.focus,
          border: `18px solid ${l.colors.emphasis}`, outline: `3px solid ${l.colors.button}`, outlineOffset: 14,
        }} />
        <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', left: -40, top: '45%' }} />
      </div>
      <Headline p={p} l={l} size={72} fitted={fitSize(p.headline, l, { height: l.square ? 190 : 260, lines: 2, max: 132 })} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 5. Photo beside a column of words. */
export function SplitPanel(p: FamilyProps) {
  const l = look(p, 'deep');
  const { width, height } = size(p);
  const bleed = p.aspect === 'reel' ? 220 : p.aspect === 'square' ? 60 : 72;
  const square = p.aspect === 'square'; // too short for a badge below the words
  return (
    <Canvas p={p} l={l} width={width} height={height}>
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', gap: 44, marginInlineEnd: -72, marginTop: -bleed }}>
        <div style={{ width: 470, display: 'flex', flexDirection: 'column', gap: 34, paddingTop: bleed, justifyContent: 'space-between' }}>
          <Mark l={l} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 30 }}>
            <Eyebrow text={p.eyebrow} l={l} />
            <Words p={p} l={l} width={462} height={by(p, 470, 330, 640)} max={by(p, 150, 108, 170)} maxLines={5} vary={1.5} />
            <Support text={p.support} l={l} style={{ fontSize: 34 }} />
          </div>
          {!square && <Badge value={p.badge} label={p.badgeLabel} l={l} />}
          <span />
        </div>
        <Photo src={p.imageUrl} focus={p.focus} radius="0 0 0 220px" style={{ flex: 1 }}>
          {square && <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', right: 56, bottom: 40 }} />}
        </Photo>
      </div>
      <Footer cta={p.cta} l={l} rule={false} />
    </Canvas>
  );
}

/** 6. Photo on top, headline on a solid band that cuts into it. */
export function Magazine(p: FamilyProps) {
  const l = look(p, 'sand');
  const top = p.aspect === 'reel' ? 220 : 72;
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Photo src={p.imageUrl} focus={p.focus} radius={0} style={{ margin: `-${p.aspect === 'square' ? 60 : top}px -72px 0` }}>
        <Badge value={p.badge} label={p.badgeLabel} l={l} style={{ position: 'absolute', right: 56, bottom: 24, zIndex: 1 }} />
        {p.brand.showBrandMark !== false && p.brand.wordmark && (
          <span style={{ position: 'absolute', left: 72, top, background: l.colors.surface, borderRadius: 24, padding: '12px 28px 12px 12px' }}>
            <Mark l={l} />
          </span>
        )}
      </Photo>
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} />
      <Support text={p.support} l={l} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 7. Item, price and how long it holds. */
export function PricePlate(p: FamilyProps) {
  const l = look(p, 'dark');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Photo src={p.imageUrl} focus={p.focus} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={72} fitted={fitSize(p.headline, l, { height: l.square ? 80 : 170, lines: l.square ? 1 : 2, max: 84 })} />
      {p.price && (
        <div data-block style={{
          display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 28px', flexShrink: 0,
          background: `${l.colors.text}12`, borderRadius: 16, padding: l.square ? '6px 28px' : '10px 32px',
        }}>
          <span data-block dir="ltr" style={{
            // Prices are written in Latin digits, so they keep the Latin face.
            fontFamily: p.brand.fonts.heading, fontWeight: headingWeight({ ...l, bold: false }), fontSize: l.square ? (p.price.length > 9 ? 54 : 72) : p.price.length > 9 ? 76 : 96, lineHeight: 1.1,
            color: l.colors.emphasis, whiteSpace: 'nowrap',
          }}>
            {p.price}
          </span>
          {p.validity && (
            <span data-block style={{ fontFamily: l.body, fontSize: l.square ? 26 : 34, lineHeight: l.urdu ? 2 : 1.4, color: l.colors.text }}>
              {p.validity}
            </span>
          )}
        </div>
      )}
      <Support text={p.support} l={l} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 8. Photo with three to six details. */
export function SpecGrid(p: FamilyProps) {
  const l = look(p, 'tint');
  const points = (p.points ?? []).filter(Boolean).slice(0, 6);
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Photo src={p.imageUrl} focus={p.focus} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={l.urdu ? 72 : 80} />
      {points.length > 0 && (
        <ul data-block style={{ listStyle: 'none', margin: 0, padding: 0, flexShrink: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 40px' }}>
          {points.map((point, i) => (
            <li key={point} style={{
              display: 'flex', gap: 16, alignItems: 'center', borderTop: `2px solid ${l.colors.line}`, padding: l.square ? '10px 0' : '16px 0',
              fontFamily: l.body, fontSize: 30, lineHeight: l.urdu ? 2 : 1.3, color: l.colors.text,
            }}>
              {(() => {
                const Concept = ICONS[p.icons?.[i] ?? ''];
                return Concept
                  ? <Concept size={38} color={l.colors.emphasis} style={{ flexShrink: 0 }} />
                  : <span style={{ fontFamily: p.brand.fonts.heading, fontSize: 40, color: l.colors.emphasis }}>{i + 1}</span>;
              })()}
              {point}
            </li>
          ))}
        </ul>
      )}
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}

/** 9. A product screenshot inside a plain window. */
export function ScreenFrame(p: FamilyProps) {
  const l = look(p, 'brand');
  return (
    <Canvas p={p} l={l} {...size(p)}>
      <Mark l={l} />
      <Eyebrow text={p.eyebrow} l={l} />
      <Headline p={p} l={l} size={l.urdu ? 72 : 84} />
      <div style={{ flex: '1 1 0', minHeight: 0, display: 'flex', flexDirection: 'column', background: '#fff', borderRadius: 24, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,.35)' }}>
        <div style={{ height: 52, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 12, padding: '0 24px', background: '#e9e9ec' }}>
          {['#ff5f57', '#febc2e', '#28c840'].map((c) => <span key={c} style={{ width: 16, height: 16, borderRadius: '50%', background: c }} />)}
        </div>
        <Photo src={p.imageUrl} focus={p.focus} radius={0} />
      </div>
      <Support text={p.support} l={l} />
      <Footer cta={p.cta} l={l} />
    </Canvas>
  );
}
