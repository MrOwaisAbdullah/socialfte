'use client';

// A sample post in the brand's own colours, type and contact lines (FR-047).
import { useState } from 'react';
import { SURFACES } from '@/lib/design/tokens';

type Brand = Record<string, unknown>;
const text = (value: unknown, fallback: string) => (typeof value === 'string' && value ? value : fallback);

export default function Sample({ brand }: { brand: Brand }) {
  const [surface, setSurface] = useState<string>('light');
  const tokens = {
    colors: {
      primary: text(brand.primaryColor, '#1f2937'), accent: text(brand.accentColor, '#d97706'),
      light: text(brand.lightColor, '#f8fafc'), dark: text(brand.darkColor, '#111827'),
      muted: text(brand.mutedColor, '#6b7280'), secondary: text(brand.secondaryColor, '#b91c1c'), ink: text(brand.inkColor, '#111111'),
    },
    fonts: { heading: text(brand.fontHeading, 'Georgia, serif'), body: text(brand.fontBody, 'Arial, sans-serif') },
    wordmark: text(brand.name, 'Your brand'),
    logoUrl: brand.logoUrl || undefined,
    phone: brand.phone || undefined,
    website: brand.website || undefined,
  };
  const props = { headline: 'This is your headline', emphasis: ['headline'], support: 'And one line that supports it.', cta: 'Message us', surface };
  const query = new URLSearchParams({ templateId: 'type_led', aspect: 'feed', props: JSON.stringify(props), brand: JSON.stringify(tokens) });
  return (
    <section aria-label="Sample post" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl text-dark">Sample (saved settings)</h2>
        <select value={surface} onChange={(e) => setSurface(e.target.value)} aria-label="Background of the sample"
          className="min-h-11 rounded-md border border-dark/20 bg-white px-3 font-body text-sm text-dark">
          {SURFACES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      {/* The 1080 by 1350 page shown at 30 percent. */}
      <div className="h-[405px] w-[324px] max-w-full overflow-hidden rounded-md border border-dark/10">
        <iframe title="Sample post" src={`/render-preview?${query}`} className="h-[1350px] w-[1080px] origin-top-left scale-[0.3] border-0" />
      </div>
    </section>
  );
}
