// Three posts drawn by the same layouts that draw the real ones, stacked as in the
// logo: the approved one in front, the next ones behind. The brands are made up.
import { Check } from 'lucide-react';
import { FAMILY_REGISTRY } from './families/registry';
import type { FamilyProps } from './families/parts';
import type { BrandTokens } from './templates/aspect';

const brand = (wordmark: string, heading: string, primary: string, accent: string, light: string, dark: string): BrandTokens => ({
  colors: { primary, accent, light, dark, muted: '#6b6b6b', secondary: accent, ink: '#0d0d0d' },
  fonts: { heading, body: 'var(--font-body), Arial, sans-serif' }, wordmark,
});

const POSTS: { family: string; scale: number; className: string; props: FamilyProps }[] = [
  { family: 'type_led', scale: 0.25, className: 'left-[63%] top-[3%] rotate-[4deg]', props: {
    brand: brand('Oak and Loom', 'var(--font-heading), Georgia, serif', '#1B4332', '#C9A227', '#F5F0E8', '#1A1A1A'),
    surface: 'accent', headline: 'Measure the door before the bed', emphasis: ['the door'], cta: 'Save this',
  } },
  { family: 'checklist', scale: 0.28, className: 'left-[37%] top-[14%] rotate-[1deg]', props: {
    brand: brand('Harbour Homes', 'var(--font-fraunces), Georgia, serif', '#5B2333', '#E8A87C', '#FBF6F1', '#221014'),
    surface: 'light', eyebrow: 'Before you sign', headline: 'Ask these four things', points: ['Who pays for repairs', 'What the deposit covers', 'When the rent can change', 'How to give notice'], cta: 'Ask us',
  } },
  { family: 'type_led', scale: 0.31, className: 'left-[1%] top-[27%] -rotate-2', props: {
    brand: brand('Bright Smile', 'var(--font-jakarta), Arial, sans-serif', '#0B5FA5', '#FFB703', '#F3F9FD', '#0B2239'),
    surface: 'brand', eyebrow: 'Good to know', headline: 'Brush for two minutes, twice a day', emphasis: ['two minutes'], cta: 'Book a visit',
  } },
];

export default function LoginPosts() {
  return (
    <div aria-hidden className="relative h-[38rem] w-[46rem] shrink-0 [@media(max-height:760px)]:[zoom:.88] [@media(max-width:1279px)]:[zoom:.74]">
      {POSTS.map(({ family, scale, className, props }, i) => {
        const { Component } = FAMILY_REGISTRY[family];
        return (
          <div key={i} className={`absolute rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,.45)] ${className}`} style={{ width: 1080 * scale, height: 1350 * scale }}>
            <div className="h-full w-full overflow-hidden rounded-2xl">
              <div style={{ width: 1080, height: 1350, transform: `scale(${scale})`, transformOrigin: '0 0' }}><Component {...props} aspect="feed" /></div>
            </div>
            {i === POSTS.length - 1 && (
              <span className="absolute -right-6 -top-6 flex h-16 w-16 items-center justify-center rounded-full bg-[#0EA5E9] text-[#0D1B26] shadow-lg"><Check size={34} strokeWidth={3} /></span>
            )}
          </div>
        );
      })}
    </div>
  );
}
