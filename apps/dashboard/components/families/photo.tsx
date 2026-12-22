// Families 1 to 3 and 10 to 11: the ones built around a product photo.
import { resolveAspect } from '../templates/aspect';
import { Canvas, Footer, Headline, Mark, Photo, Support, look, type FamilyProps } from './parts';

/** 1. Full-bleed photo, short line. The words sit on their own dark fade. */
export function PhotoHero(p: FamilyProps) {
  const { width, height } = resolveAspect(p.aspect ?? 'feed');
  const l = look(p.brand, 'dark', p.language);
  const c = l.colors;
  return (
    <Canvas aspect={p.aspect} width={width} height={height} urdu={l.urdu}
      style={{ justifyContent: 'space-between', background: c.surface }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={p.imageUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      <div style={{ position: 'relative', alignSelf: 'flex-start' }}>
        {p.brand.showBrandMark !== false && p.brand.wordmark && (
          <div style={{ background: c.surface, borderRadius: 999, padding: '12px 28px' }}>
            <Mark brand={p.brand} color={c.text} font={l.body} />
          </div>
        )}
      </div>
      <div style={{
        position: 'relative', display: 'flex', flexDirection: 'column', gap: 28,
        // Reach the canvas edges, keeping the words inside the safe area.
        margin: `0 -72px -${p.aspect === 'reel' ? 300 : 72}px`,
        padding: `200px 72px ${p.aspect === 'reel' ? 300 : 72}px`,
        background: `linear-gradient(to bottom, transparent, ${c.surface}E6 200px, ${c.surface}F5)`,
      }}>
        <Headline text={p.headline} emphasis={p.emphasis} look={l} />
        <Support text={p.support} look={l} />
        <Footer cta={p.cta} brand={p.brand} look={l} />
      </div>
    </Canvas>
  );
}

/** 2. Large framed photo under a two-tone headline. Words never touch the photo. */
export function FramedProduct(p: FamilyProps) {
  const { width, height } = resolveAspect(p.aspect ?? 'feed');
  const l = look(p.brand, p.surface ?? 'light', p.language);
  return (
    <Canvas aspect={p.aspect} width={width} height={height} urdu={l.urdu} style={{ background: l.colors.surface }}>
      <Mark brand={p.brand} color={l.colors.text} font={l.body} />
      <Headline text={p.headline} emphasis={p.emphasis} look={l} />
      <Photo src={p.imageUrl} />
      <Support text={p.support} look={l} />
      <Footer cta={p.cta} brand={p.brand} look={l} />
    </Canvas>
  );
}

/** 3. Photo in an arch, words centred below. */
export function ShapeWindow(p: FamilyProps) {
  const { width, height } = resolveAspect(p.aspect ?? 'feed');
  const l = look(p.brand, p.surface ?? 'brand', p.language);
  return (
    <Canvas aspect={p.aspect} width={width} height={height} urdu={l.urdu}
      style={{ background: l.colors.surface, textAlign: 'center', alignItems: 'stretch' }}>
      <Photo src={p.imageUrl} radius="468px 468px 24px 24px" style={{ margin: '0 60px', border: `3px solid ${l.colors.line}` }} />
      <Headline text={p.headline} emphasis={p.emphasis} look={l} />
      <Support text={p.support} look={l} />
      <Footer cta={p.cta} brand={p.brand} look={l} />
    </Canvas>
  );
}

/** 10. Item, price and how long it holds. */
export function PricePlate(p: FamilyProps) {
  const { width, height } = resolveAspect(p.aspect ?? 'feed');
  const l = look(p.brand, p.surface ?? 'dark', p.language);
  return (
    <Canvas aspect={p.aspect} width={width} height={height} urdu={l.urdu} style={{ background: l.colors.surface }}>
      <Mark brand={p.brand} color={l.colors.text} font={l.body} />
      <Photo src={p.imageUrl} />
      <Headline text={p.headline} emphasis={p.emphasis} look={l} size={l.urdu ? 72 : 80} />
      {p.price && (
        <div data-block style={{
          display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '8px 28px', flexShrink: 0,
          borderTop: `2px solid ${l.colors.line}`, paddingTop: 24,
        }}>
          <span data-block dir="ltr" style={{
            // Prices are written in Latin digits, so they keep the Latin face.
            fontFamily: p.brand.fonts.heading, fontSize: p.aspect === 'square' ? 96 : 120, lineHeight: 1.1,
            color: l.colors.emphasis, whiteSpace: 'nowrap',
          }}>
            {p.price}
          </span>
          {p.validity && (
            <span data-block style={{ fontFamily: l.body, fontSize: 28, lineHeight: l.urdu ? 2 : 1.4, color: l.colors.text }}>
              {p.validity}
            </span>
          )}
        </div>
      )}
      <Support text={p.support} look={l} />
      <Footer cta={p.cta} brand={p.brand} look={l} />
    </Canvas>
  );
}

/** 11. Photo with three to six details. */
export function SpecGrid(p: FamilyProps) {
  const { width, height } = resolveAspect(p.aspect ?? 'feed');
  const l = look(p.brand, p.surface ?? 'light', p.language);
  const points = (p.points ?? []).filter(Boolean).slice(0, 6);
  return (
    <Canvas aspect={p.aspect} width={width} height={height} urdu={l.urdu} style={{ background: l.colors.surface }}>
      <Photo src={p.imageUrl} />
      <Headline text={p.headline} emphasis={p.emphasis} look={l} size={l.urdu ? 72 : 84} />
      {points.length > 0 && (
        <ul data-block style={{
          listStyle: 'none', margin: 0, padding: 0, flexShrink: 0,
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 40px',
        }}>
          {points.map((point) => (
            <li key={point} style={{
              borderTop: `2px solid ${l.colors.line}`, padding: '18px 0', fontFamily: l.body,
              fontSize: 30, lineHeight: l.urdu ? 2 : 1.3, color: l.colors.text,
            }}>
              {point}
            </li>
          ))}
        </ul>
      )}
      <Footer cta={p.cta} brand={p.brand} look={l} />
    </Canvas>
  );
}
