import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame } from 'remotion';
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

type Box = [number, number, number, number];
type Keep = { size?: [number, number]; faces?: Box[]; subject?: Box | null };
type Scene = { role: string; text: string; seconds: number; imageUrl?: string; audioUrl?: string; cta?: string; spoken?: number; protect?: Keep; disclosure?: string };
type Brand = {
  colors: { primary: string; accent: string; light: string; dark: string };
  fonts?: { heading?: string; body?: string };
  wordmark?: string; logoUrl?: string | null; phone?: string | null; website?: string | null;
};
export type ReelProps = { scenes?: Scene[]; brand?: Brand; music?: string; urdu?: boolean };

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

/** When each word appears: by its share of the letters, across the time it takes to say the line. */
export function wordFrames(words: string[], span: number): number[] {
  const weights = words.map((word) => word.length + 1);
  const all = weights.reduce((sum, w) => sum + w, 0);
  let before = 0;
  return weights.map((w) => { const at = (before / all) * span; before += w; return at; });
}

// Where the subject belongs: above the words.
// A little narrower than the frame, so the slow push in shaves nothing off a wide subject.
const STAGE = { top: 180, height: 1040, width: 1020 };

/** Where to put the photo so its faces and subject are whole and above the words. Null when nothing is known. */
export function placePhoto(keep?: Keep) {
  const boxes = [...(keep?.faces ?? []), ...(keep?.subject ? [keep.subject] : [])];
  if (!keep?.size || !boxes.length) return null;
  const [width, height] = keep.size;
  const left = Math.min(...boxes.map((b) => b[0])), top = Math.min(...boxes.map((b) => b[1]));
  const boxWidth = Math.max(...boxes.map((b) => b[0] + b[2])) - left, boxHeight = Math.max(...boxes.map((b) => b[1] + b[3])) - top;
  // Fill the frame unless that would make the subject larger than its stage.
  const scale = Math.min(Math.max(1080 / width, 1920 / height), STAGE.width / (boxWidth * width), STAGE.height / (boxHeight * height));
  const w = width * scale, h = height * scale;
  const along = (frame: number, drawn: number, wanted: number) =>
    drawn >= frame ? Math.min(0, Math.max(frame - drawn, wanted)) : (frame - drawn) / 2;
  const x = along(1080, w, 540 - (left + boxWidth / 2) * w);
  const y = drawnBelow(h) ? along(1920, h, STAGE.top + STAGE.height / 2 - (top + boxHeight / 2) * h)
    : STAGE.top + STAGE.height / 2 - (top + boxHeight / 2) * h;
  return { left: x, top: y, width: w, height: h, centre: [x + (left + boxWidth / 2) * w, y + (top + boxHeight / 2) * h] };
}
const drawnBelow = (height: number) => height >= 1920;

// Kept clear of the app's own buttons: top, bottom and the right-hand column.
const SAFE = { top: 260, bottom: 440, left: 80, right: 150 };

function SceneView({ scene, index, brand, urdu, fonts }: {
  scene: Scene; index: number; brand: Brand; urdu: boolean; fonts: { head: string; body: string };
}) {
  const frame = useCurrentFrame();
  const total = Math.round(scene.seconds * FPS);
  const { colors } = brand;
  const background = [colors.dark, colors.light, colors.primary][index % 3];
  const ink = scene.imageUrl ? '#ffffff' : textOn(background);
  const words = scene.text.split(' ');
  const place = placePhoto(scene.protect);
  const appear = wordFrames(words, scene.spoken ? scene.spoken * FPS * 0.9 : Math.min(total * 0.5, 45));
  const size = scene.text.length <= 30 ? 104 : scene.text.length <= 55 ? 84 : 68;
  const rise = interpolate(frame, [0, 10], [40, 0], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: background }}>
      {scene.imageUrl && (
        <>
          {place ? (
            <>
              <Img src={scene.imageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(40px) brightness(0.8)' }} />
              {/* A slow push in, centred on the subject so it stays whole. */}
              <Img src={scene.imageUrl} style={{
                position: 'absolute', left: place.left, top: place.top, width: place.width, height: place.height, maxWidth: 'none',
                transformOrigin: `${place.centre[0] - place.left}px ${place.centre[1] - place.top}px`,
                transform: `scale(${interpolate(frame, [0, total], [1, 1.05])})`,
              }} />
            </>
          ) : (
            <Img src={scene.imageUrl} style={{
              width: '100%', height: '100%', objectFit: 'cover',
              transform: `scale(${interpolate(frame, [0, total], [1.04, 1.14])})`,
            }} />
          )}
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0.82) 100%)' }} />
        </>
      )}
      <AbsoluteFill style={{
        padding: `${SAFE.top}px ${SAFE.right}px ${SAFE.bottom}px ${SAFE.left}px`, color: ink,
        justifyContent: scene.imageUrl ? 'flex-end' : 'center', gap: 48, direction: urdu ? 'rtl' : 'ltr',
      }}>
        <div style={{ width: 120, height: 10, backgroundColor: colors.accent, transform: `translateY(${rise}px)` }} />
        <div style={{ fontFamily: fonts.head, fontSize: size, lineHeight: urdu ? 2 : 1.15, textWrap: 'balance', overflowWrap: 'anywhere' }}>
          {words.map((word, i) => {
            // A silent first scene is readable at once; otherwise words follow the voice.
            const at = appear[i];
            const whole = index === 0 && !scene.spoken;
            return (
              <span key={i} style={{ opacity: whole ? 1 : interpolate(frame, [at, at + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
                {word}{' '}
              </span>
            );
          })}
        </div>
        {scene.role === 'end' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 36, fontFamily: fonts.body }}>
            {scene.cta && (
              <div style={{ backgroundColor: colors.accent, color: textOn(colors.accent), borderRadius: 999, padding: '28px 56px', fontSize: 48, fontWeight: 600 }}>
                {scene.cta}
              </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, fontSize: 40 }}>
              {brand.logoUrl && <Img src={brand.logoUrl} style={{ height: 80 }} />}
              <span style={{ direction: 'ltr' }}>{brand.wordmark}</span>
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
  const fonts = { head, body: body(brand.fonts?.body)().fontFamily };
  const starts: number[] = [];
  scenes.reduce((at, s) => { starts.push(at); return at + Math.round(s.seconds * FPS); }, 0);
  const spoken = (frame: number) => scenes.some((s, i) => s.audioUrl && frame >= starts[i] && frame < starts[i] + Math.round(s.seconds * FPS));
  return (
    <AbsoluteFill style={{ backgroundColor: brand.colors.dark }}>
      {scenes.map((scene, i) => (
        <Sequence key={i} from={starts[i]} durationInFrames={Math.round(scene.seconds * FPS)}>
          <SceneView scene={scene} index={i} brand={brand} urdu={urdu} fonts={fonts} />
          {scene.audioUrl && <Audio src={scene.audioUrl} />}
        </Sequence>
      ))}
      {/* Music sits low under the voice and comes up where nothing is said. */}
      {props.music && <Audio src={staticFile(props.music)} loop volume={(f) => (spoken(f) ? 0.12 : 0.4)} />}
    </AbsoluteFill>
  );
};

export default SceneReel;
