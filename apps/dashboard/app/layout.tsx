import type { Metadata } from 'next';
import { Instrument_Serif, Archivo, Noto_Nastaliq_Urdu, Oswald, Fraunces, Plus_Jakarta_Sans, Playfair_Display } from 'next/font/google';
import './globals.css';

// Brand fonts (BRAND.md). Only the weights actually used — Instrument Serif
// ships regular only; Archivo's 400/500/600 covers body/label/emphasis.
const heading = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-heading',
});
const body = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-body',
});

// Condensed face for the bold headline style in post layouts.
const display = Oswald({ subsets: ['latin'], weight: ['600'], variable: '--font-display', preload: false });

// The other font pairs a brand can choose (lib/design/fonts.ts).
const fraunces = Fraunces({ subsets: ['latin'], variable: '--font-fraunces', preload: false });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], variable: '--font-jakarta', preload: false });
const playfair = Playfair_Display({ subsets: ['latin'], variable: '--font-playfair', preload: false });

// Only downloaded by a page that sets Urdu text.
const urdu = Noto_Nastaliq_Urdu({
  subsets: ['arabic'],
  weight: ['400', '600'],
  variable: '--font-urdu',
  preload: false,
});

// Per-client display name (FR-016) — an unconfigured deployment still
// renders a sensible title instead of a hardcoded brand.
const brandName = process.env.BRAND_NAME;

export const metadata: Metadata = {
  title: brandName ? `${brandName}, SocialFTE` : 'SocialFTE',
  description: brandName
    ? `Draft, review, and publish social content for ${brandName}.`
    : 'Draft, review, and publish social content.',
};

// Bare root layout — fonts, globals, nothing else. Route groups add their own
// chrome (headers, sidebars) via nested layouts. The /render-preview page
// inherits this bare layout so Puppeteer screenshots have no app chrome
// (FR-015).
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} ${urdu.variable} ${display.variable} ${fraunces.variable} ${jakarta.variable} ${playfair.variable}`}>
      <body className="min-h-dvh bg-canvas font-body text-dark antialiased">
        {children}
      </body>
    </html>
  );
}
