'use client';

// A sample post in the brand's own colours, type and contact lines (FR-047).
// It follows the form as it is filled in, before anything is saved.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FONT_PAIRS } from '@/lib/brand-fields';
import { surfaceName } from '@/lib/design/names';
import { SURFACES } from '@/lib/design/tokens';

type Brand = Record<string, unknown>;
const color = (value: unknown, fallback: string) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
const text = (value: unknown, fallback: string) => (typeof value === 'string' && value ? value : fallback);
const WIDTH = 1080;
const HEIGHT = 1350;

/** `brand.fontPair` is one of FONT_PAIRS. */
export default function Sample({ brand, headline = 'This is your headline', surfaces = false }: { brand: Brand; headline?: string; surfaces?: boolean }) {
  const [surface, setSurface] = useState<string>('light');
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.28);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / WIDTH));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const pair = FONT_PAIRS[String(brand.fontPair ?? '')];
  const src = useMemo(() => {
    const tokens = {
      colors: {
        primary: color(brand.primaryColor, '#1f2937'), accent: color(brand.accentColor, '#d97706'),
        light: color(brand.lightColor, '#f8fafc'), dark: color(brand.darkColor, '#111827'),
        muted: color(brand.mutedColor, '#6b7280'), secondary: color(brand.secondaryColor, '#b91c1c'), ink: color(brand.inkColor, '#111111'),
      },
      fonts: { heading: pair?.heading ?? 'Georgia, serif', body: pair?.body ?? 'Arial, sans-serif' },
      wordmark: text(brand.name, 'Your brand'),
      logoUrl: brand.logoUrl || undefined, phone: brand.phone || undefined, website: brand.website || undefined,
    };
    const words = headline.trim().split(/\s+/);
    const props = { headline, emphasis: [words[words.length - 1]], support: 'And one line that supports it.', cta: 'Message us', surface };
    return `/render-preview?${new URLSearchParams({ templateId: 'type_led', aspect: 'feed', props: JSON.stringify(props), brand: JSON.stringify(tokens) })}`;
  }, [brand, headline, pair, surface]);

  // Typing changes the address on every key. Load the page once it settles.
  const [shown, setShown] = useState(src);
  useEffect(() => {
    const timer = setTimeout(() => setShown(src), 350);
    return () => clearTimeout(timer);
  }, [src]);

  return (
    <figure className="flex flex-col gap-2">
      <div ref={box} className="relative aspect-[4/5] w-full overflow-hidden rounded border border-line bg-canvas">
        <iframe title="Sample post" tabIndex={-1} src={shown} style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})` }} className="pointer-events-none absolute left-0 top-0 origin-top-left border-0" />
      </div>
      <figcaption className="text-xs text-muted">A sample post. It changes as you do.</figcaption>
      {surfaces && (
        <div role="group" aria-label="Background of the sample" className="flex flex-wrap gap-1">
          {SURFACES.map((s) => (
            <button key={s} type="button" aria-pressed={s === surface} onClick={() => setSurface(s)}
              className={`min-h-9 rounded px-2.5 text-xs ${s === surface ? 'bg-primary text-white' : 'bg-canvas text-dark'}`}>{surfaceName(s)}</button>
          ))}
        </div>
      )}
    </figure>
  );
}
