// Colours by role (FR-026). A brand gives any palette, and each role is chosen
// so that text stays readable on what is behind it.

export type Palette = { primary: string; accent: string; light: string; dark: string };
export type Surface = 'light' | 'dark' | 'brand';
export type Roles = {
  surface: string;
  text: string;
  emphasis: string; // highlighted words in a headline
  button: string;
  buttonText: string;
  line: string;
};

function channels(hex: string): number[] {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? [...value].map((c) => c + c).join('') : value;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
}

export function contrast(a: string, b: string): number {
  const [x, y] = [a, b].map((hex) => {
    const [r, g, bl] = channels(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  });
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The first colour that passes, otherwise black or white, whichever reads better. */
export function readable(on: string, preferred: string[], minimum = 4.5): string {
  return (
    preferred.find((c) => contrast(c, on) >= minimum) ??
    (contrast('#ffffff', on) >= contrast('#000000', on) ? '#ffffff' : '#000000')
  );
}

export function roles(palette: Palette, surface: Surface): Roles {
  const background = { light: palette.light, dark: palette.dark, brand: palette.primary }[surface];
  const text = readable(background, surface === 'light' ? [palette.dark, palette.primary] : [palette.light]);
  // Headlines are large, so 3:1 is enough for the highlight.
  const emphasis = [palette.accent, palette.primary].find((c) => c !== text && contrast(c, background) >= 3) ?? text;
  const button = [palette.accent, palette.primary].find((c) => contrast(c, background) >= 3) ?? text;
  return {
    surface: background,
    text,
    emphasis,
    button,
    buttonText: readable(button, [palette.dark, palette.light]),
    line: `${text}33`,
  };
}
