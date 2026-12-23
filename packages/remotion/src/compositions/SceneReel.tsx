import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { camera, entering, motionOf, placePhoto, wordIn, type Keep, type Motion } from '../camera';
import { loadFont as loadArchivo } from '@remotion/google-fonts/Archivo';
import { loadFont as loadFraunces } from '@remotion/google-fonts/Fraunces';
import { loadFont as loadInstrument } from '@remotion/google-fonts/InstrumentSerif';
import { loadFont as loadJakarta } from '@remotion/google-fonts/PlusJakartaSans';
import { loadFont as loadPlayfair } from '@remotion/google-fonts/PlayfairDisplay';
import { loadFont as loadNastaliq } from '@remotion/google-fonts/NotoNastaliqUrdu';

// A reel made from a scene list. Everything about the brand is an input, and the
// length is the sum of the scenes (FR-035).

export const compositionConfig = { id: 'SceneReel', durationInSeconds: 12, fps: 30, width: 1080, height: 1920 };
const FPS = 30;

type Scene = { role: string; text: string; seconds: number; imageUrl?: string; audioUrl?: string; cta?: string; spoken?: number; protect?: Keep; disclosure?: string };
type Brand = {
  colors: { primary: string; accent: string; light: string; dark: string };
  fonts?: { heading?: string; body?: string };
  wordmark?: string; logoUrl?: string | null; phone?: string | null; website?: string | null;
};
export type ReelProps = { scenes?: Scene[]; brand?: Brand; music?: string; urdu?: boolean; /** One of MOTIONS in ../camera.ts. */ motion?: string };

const DEFAULTS: Required<Pick<ReelProps, 'scenes' | 'brand'>> = {
  brand: { colors: { primary: '#1f2937', accent: '#d97706', light: '#f8fafc', dark: '#111827' }, wordmark: 'Your brand' },
  scenes: [
    { role: 'hook', text: 'This is the first line of the reel', seconds: 3 },
    { role: 'body', text: 'Then one point at a time', seconds: 3 },
    { role: 'end', text: 'And a closing line', cta: 'Message us', seconds: 3 },
  ],
};

export const calculateMetadata = ({ props }: { props: ReelProps }) => ({
  durationInFrames: Math.max(1, (props.scenes ?? DEFAULTS.scenes).reduce((sum, s) => sum + Math.round(s.seconds * FPS), 0)),
});

// The dashboard stores a font choice as CSS; match it to the same family here.
const heading = (css = '') =>
  css.includes('fraunces') ? loadFraunces : css.includes('jakarta') ? loadJakarta : css.includes('playfair') ? loadPlayfair : loadInstrument;
const body = (css = '') => (css.includes('jakarta') ? loadJakarta : loadArchivo);

function textOn(background: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#111111' : '#ffffff';
}

function mix(a: string, b: string, share: number) {
  const at = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(at(a, i) * (1 - share) + at(b, i) * share).toString(16).padStart(2, '0')).join('');
}

/** The largest size at which the words fit their space. `letter` is a generous average width, as a share of the size. */
export function fitSize(text: string, letter: number, width: number, height: number, max: number, min = 64): number {
  const words = text.split(/\s+/).map((word) => word.length);
  for (let size = max; size > min; size -= 4) {
    const perLine = width / (size * letter);
    let rows = 1, used = 0;
    for (const word of words) {
      if (used && used + 1 + word > perLine) { rows++; used = 0; }
      used += (used ? 1 : 0) + word;
    }
    if (Math.max(...words) <= perLine && rows * size * 1.12 <= height) return size;
  }
  return min;
}

/** When each word appears: by its share of the letters, across the time it takes to say the line. */
export function wordFrames(words: string[], span: number): number[] {
  const weights = words.map((word) => word.length + 1);
  const all = weights.reduce((sum, w) => sum + w, 0);
  let before = 0;
  return weights.map((w) => { const at = (before / all) * span; before += w; return at; });
}

// Kept clear of the app's own buttons: top, bottom and the right-hand column.
const SAFE = { top: 260, bottom: 440, left: 80, right: 150 };
const CHANGE = 11; // frames in which a scene comes in over the one before

/** Slow shapes behind the words, close to the background so the words stay readable. */
function Artwork({ background, ink, accent, index, frame: passed, motion }: { background: string; ink: string; accent: string; index: number; frame: number; motion: Motion }) {
  const away = mix(background, ink === '#ffffff' ? '#000000' : '#ffffff', ink === '#ffffff' ? 0.22 : 0.4);
  const hint = mix(background, accent, 0.12);
  const kind = motion.shapes;
  const frame = Math.min(passed, 240); // in a long scene they come to rest before their edges show
  const drift = kind === 'grow' ? frame * 0.7 : 0;
  // Slow enough to be felt rather than watched. The shapes run off the edge, so moving one uncovers nothing.
  const whole: React.CSSProperties = { position: 'absolute', inset: 0, transform:
    kind === 'across' ? `translateX(${60 - frame * 0.8}px)` : kind === 'rise' ? `translateY(${70 - frame * 0.8}px)` : kind === 'turn' ? `rotate(${frame * 0.06 - 3}deg)` : undefined };
  const shape = (index + motion.shape) % 5;
  const at = (style: React.CSSProperties) => <div style={{ position: 'absolute', ...style }} />;
  if (shape === 0) return <div style={whole}>{[1500, 1040, 580].map((d, i) => <React.Fragment key={d}>{at({ right: -d / 2, top: -d / 2, width: d + drift, height: d + drift, borderRadius: '50%', background: i === 1 ? background : away })}</React.Fragment>)}</div>;
  if (shape === 1) return <div style={whole}>{at({ right: -320, bottom: -260 + drift, width: 1180, height: 1180, borderRadius: '50%', background: hint })}</div>;
  if (shape === 2) return <div style={whole}>{at({ right: -120, bottom: -240, width: 780, height: 1350 + drift, borderRadius: '390px 390px 0 0', background: away })}</div>;
  if (shape === 3) return <div style={whole}>{at({ left: -700, top: 1080 - drift, width: 2600, height: 520 + drift, rotate: '-24deg', background: away })}{at({ left: -700, top: 1700, width: 2600, height: 90, rotate: '-24deg', background: hint })}</div>;
  return <div style={whole}>{[380, 640, 930, 1260].map((height, i) => <React.Fragment key={height}>{at({ left: -60 + i * 310, bottom: -220, width: 270, height: height + 160 + drift, borderRadius: '60px 60px 0 0', background: i % 2 ? hint : away })}</React.Fragment>)}</div>;
}

function SceneView({ scene, index, photo, motion, brand, urdu, fonts }: {
  scene: Scene; index: number; /** Which photo of the reel this is. */ photo: number; motion: Motion; brand: Brand; urdu: boolean; fonts: { head: string; body: string; letter: number; weight: number };
}) {
  const frame = useCurrentFrame();
  const total = Math.round(scene.seconds * FPS);
  const { colors } = brand;
  const background = [colors.dark, colors.light, colors.primary][(index + motion.tone) % 3];
  const ink = scene.imageUrl ? '#ffffff' : textOn(background);
  const words = scene.text.split(' ');
  const place = placePhoto(scene.protect);
  const appear = wordFrames(words, scene.spoken ? scene.spoken * FPS * 0.9 : Math.min(total * 0.5, 45));
  const size = urdu ? (scene.text.length <= 30 ? 104 : scene.text.length <= 55 ? 84 : 68)
    : fitSize(scene.text, fonts.letter, 1080 - SAFE.left - SAFE.right, scene.imageUrl ? 460 : scene.role === 'end' ? 620 : 960, scene.imageUrl ? 116 : 172);
  const mark = brand.wordmark || brand.logoUrl;
  const enter = index === 0 ? {} : entering(motion.enter[(index - 1) % motion.enter.length], frame / CHANGE);
  const view = camera(motion.camera[photo % motion.camera.length], frame / total, place);
  const moved = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  return (
    <AbsoluteFill style={{ backgroundColor: background, overflow: 'hidden', ...enter }}>
      {!scene.imageUrl && <Artwork background={background} ink={ink} accent={colors.accent} index={index} frame={frame} motion={motion} />}
      {scene.imageUrl && (
        <>
          {place ? (
            <>
              <Img src={scene.imageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(40px) brightness(0.8)' }} />
              {/* Centred on the subject, which stays whole however the camera moves. */}
              <Img src={scene.imageUrl} style={{
                position: 'absolute', left: place.left, top: place.top, width: place.width, height: place.height, maxWidth: 'none',
                transformOrigin: `${place.box[0] + place.box[2] / 2 - place.left}px ${place.box[1] + place.box[3] / 2 - place.top}px`, transform: moved,
              }} />
            </>
          ) : (
            <Img src={scene.imageUrl} style={{
              width: '100%', height: '100%', objectFit: 'cover', transform: moved,
            }} />
          )}
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.04) 20%, rgba(0,0,0,0.04) 44%, rgba(0,0,0,0.66) 60%, rgba(0,0,0,0.86) 100%)' }} />
        </>
      )}
      <AbsoluteFill style={{
        padding: `${SAFE.top}px ${SAFE.right}px ${SAFE.bottom}px ${SAFE.left}px`, color: ink,
        justifyContent: scene.imageUrl ? 'flex-end' : 'center', gap: 48, direction: urdu ? 'rtl' : 'ltr',
      }}>
        <div style={{ fontFamily: fonts.head, fontWeight: fonts.weight, fontSize: size, lineHeight: urdu ? 2 : 1.08, textWrap: 'balance', overflowWrap: 'anywhere' }}>
          {words.map((word, i) => {
            // A silent first scene is readable at once; otherwise words follow the voice.
            const at = appear[i];
            const whole = index === 0 && !scene.spoken;
            return (
              <React.Fragment key={i}>
                <span style={{
                  display: 'inline-block', opacity: whole ? 1 : interpolate(frame, [at, at + 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  transform: whole ? undefined : wordIn(motion.words, (frame - at) / 8, urdu),
                }}>{word}</span>{' '}
              </React.Fragment>
            );
          })}
        </div>
        {scene.role === 'end' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 36, fontFamily: fonts.body }}>
            {scene.cta && (
              <div style={{ backgroundColor: colors.accent, color: textOn(colors.accent), borderRadius: 999, padding: '32px 64px', fontSize: 54, fontWeight: 600 }}>
                {scene.cta}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 40 }}>
              {(brand.phone || brand.website) && (
                <span style={{ display: 'flex', alignItems: 'center', gap: 12, direction: 'ltr' }}>
                  {/* Lucide "phone" and "globe", the same set as the stills. */}
                  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    {brand.phone
                      ? <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                      : <><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" /></>}
                  </svg>
                  {brand.phone || brand.website}
                </span>
              )}
            </div>
          </div>
        )}
      </AbsoluteFill>
      {/* Whose reel it is, from the first second, under the app's own top bar. */}
      {mark && (
        <div style={{ position: 'absolute', left: SAFE.left, top: 190, display: 'flex', alignItems: 'center', gap: 20, direction: 'ltr', fontFamily: fonts.body, fontSize: 38, fontWeight: 600, color: ink }}>
          <span style={{ width: 76, height: 76, borderRadius: 18, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: brand.logoUrl ? '#ffffff' : colors.accent, color: textOn(colors.accent), padding: brand.logoUrl ? 6 : 0, boxSizing: 'border-box' }}>
            {brand.logoUrl ? <Img src={brand.logoUrl} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : (brand.wordmark ?? '').charAt(0).toUpperCase()}
          </span>
          {brand.wordmark}
        </div>
      )}
      {scene.disclosure && (
        <div style={{ position: 'absolute', left: 30, top: 130, padding: '4px 14px', borderRadius: 6, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 30 }}>
          {scene.disclosure}
        </div>
      )}
    </AbsoluteFill>
  );
}

const SceneReel: React.FC<ReelProps> = (props) => {
  const scenes = props.scenes ?? DEFAULTS.scenes;
  const brand = props.brand ?? DEFAULTS.brand;
  const urdu = props.urdu === true;
  const head = (urdu ? loadNastaliq() : heading(brand.fonts?.heading)()).fontFamily;
  const face = brand.fonts?.heading ?? '';
  const [letter, weight] = face.includes('jakarta') ? [0.61, 700] : face.includes('fraunces') ? [0.56, 500] : face.includes('playfair') ? [0.53, 500] : [0.445, 400];
  const fonts = { head, body: body(brand.fonts?.body)().fontFamily, letter, weight: urdu ? 400 : weight };
  const motion = motionOf(props.motion, scenes.map((s) => s.text).join(' '));
  const starts: number[] = [];
  scenes.reduce((at, s) => { starts.push(at); return at + Math.round(s.seconds * FPS); }, 0);
  const spoken = (frame: number) => scenes.some((s, i) => s.audioUrl && frame >= starts[i] && frame < starts[i] + Math.round(s.seconds * FPS));
  return (
    <AbsoluteFill style={{ backgroundColor: brand.colors.dark }}>
      {scenes.map((scene, i) => (
        <React.Fragment key={i}>
          {/* Stays a moment longer, so the next scene comes in over it and not over an empty frame. */}
          <Sequence from={starts[i]} durationInFrames={Math.round(scene.seconds * FPS) + CHANGE}>
            <SceneView scene={scene} index={i} photo={scenes.slice(0, i).filter((s) => s.imageUrl).length} motion={motion} brand={brand} urdu={urdu} fonts={fonts} />
          </Sequence>
          {scene.audioUrl && (
            <Sequence from={starts[i]} durationInFrames={Math.round(scene.seconds * FPS)}><Audio src={scene.audioUrl} /></Sequence>
          )}
        </React.Fragment>
      ))}
      {/* Music sits low under the voice and comes up where nothing is said. */}
      {props.music && <Audio src={staticFile(props.music)} loop volume={(f) => (spoken(f) ? 0.12 : 0.4)} />}
    </AbsoluteFill>
  );
};

export default SceneReel;
