import type { Config } from 'tailwindcss';

// The dashboard's own look. It is neutral on purpose: the operator runs several
// brands, and the only strong colour on screen is that of the brand being worked
// on (components/shell). Post images take their colours from the brand's settings
// through inline styles and never from this file.
const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#EEF1F3', // the desk
        light: '#FFFFFF', // sheets on it
        dark: '#16212C', // ink
        primary: '#16212C', // main buttons and headings
        accent: '#2456C7', // links, focus, information
        muted: '#566472',
        line: '#D5DCE2',
        ok: { DEFAULT: '#1B6E45', soft: '#E3F3EA' },
        warn: { DEFAULT: '#7A4F00', soft: '#FFF1CC' },
        bad: { DEFAULT: '#B3261E', soft: '#FCE8E6' },
        info: { DEFAULT: '#2456C7', soft: '#E6EDFB' },
      },
      fontFamily: {
        heading: ['var(--font-body)', 'Helvetica', 'Arial', 'sans-serif'], // Archivo throughout
        body: ['var(--font-body)', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
