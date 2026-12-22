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

type Scene = { role: string; text: string; seconds: number; imageUrl?: string; audioUrl?: string; cta?: string };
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
  const size = scene.text.length <= 30 ? 104 : scene.text.length <= 55 ? 84 : 68;
  const rise = interpolate(frame, [0, 10], [40, 0], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ backgroundColor: background }}>
      {scene.imageUrl && (
        <>
          <Img src={scene.imageUrl} style={{
            width: '100%', height: '100%', objectFit: 'cover',
            transform: `scale(${interpolate(frame, [0, total], [1.04, 1.14])})`,
          }} />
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
            // The first scene is readable at once; later ones reveal word by word.
            const at = index === 0 ? 0 : (i / words.length) * Math.min(total * 0.5, 45);
            return (
              <span key={i} style={{ opacity: index === 0 ? 1 : interpolate(frame, [at, at + 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }) }}>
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
              <span style={{ direction: 'ltr' }}>{[brand.wordmark, brand.phone ?? brand.website].filter(Boolean).join('  ·  ')}</span>
            </div>
          </div>
        )}
      </AbsoluteFill>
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
