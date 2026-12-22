// Dates as a person says them, on the brand's clock.
export function when(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone });
}

export function day(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone });
}

/** Black or white, whichever reads better on this colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000000' : '#FFFFFF';
}

export const NO_COLOR = '#24506B'; // a brand that has not chosen its colour yet
export const colorOf = (hex: string | null | undefined) => (hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex : NO_COLOR);

/** The brand's colour taken deep enough that white text reads on it. The menu stands on this. */
export function deep(hex: string): string {
  const base = [13, 20, 27];
  return `#${[1, 3, 5].map((at, i) => Math.round(parseInt(hex.slice(at, at + 2), 16) * 0.35 + base[i] * 0.65).toString(16).padStart(2, '0')).join('')}`;
}
