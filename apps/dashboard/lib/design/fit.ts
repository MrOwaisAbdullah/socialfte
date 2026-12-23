// Sets headlines from the real width of their letters, so large type fills its space exactly.
import { GLYPHS, type Glyphs } from './glyphs';

/** The measured face behind a CSS font value. Unknown faces are treated as the widest one, so nothing can overflow. */
export function glyphsOf(face: string, bold = false): Glyphs {
  if (bold) return GLYPHS.display;
  return GLYPHS[['jakarta', 'fraunces', 'playfair', 'heading'].find((name) => face.includes(name)) ?? 'jakarta'];
}

/** Width of a line at 1 px. A letter outside the table counts as a wide one. */
export function widthOf(text: string, g: Glyphs, caps = false): number {
  let sum = 0;
  for (const letter of caps ? text.toUpperCase() : text) sum += g.w[letter.charCodeAt(0) - 32] ?? 800;
  return sum / 1000;
}

export type Line = { words: string[]; size: number; /** Position of its first word in the headline. */ from: number; /** Room under it so its tails clear a smaller next line. */ gap: number };
type Room = { width: number; height: number; /** Line height as a share of the size. */ lead: number; caps?: boolean; max?: number; maxLines?: number; /** How much larger one line may be than another. 1 sets every line at one size. */ vary?: number };

/** Ways to break words into lines: every one for a short headline, the most even one per line count for a long text. */
function breaks(words: string[], maxLines: number, measure: (line: string[]) => number): string[][][] {
  const ways: string[][][] = [];
  if (words.length <= 10) {
    for (let mask = 0; mask < 1 << (words.length - 1); mask++) {
      const lines: string[][] = [[words[0]]];
      for (let i = 1; i < words.length; i++) {
        if (mask & (1 << (i - 1))) lines.push([words[i]]);
        else lines[lines.length - 1].push(words[i]);
      }
      if (lines.length <= maxLines) ways.push(lines);
    }
    return ways;
  }
  // best[i] is how to set the first i words in the current number of lines with the narrowest widest line.
  let best: { wide: number; lines: string[][] }[] = words.map((_, i) => ({ wide: measure(words.slice(0, i + 1)), lines: [words.slice(0, i + 1)] }));
  ways.push(best[words.length - 1].lines);
  for (let count = 2; count <= maxLines; count++) {
    const last = best;
    best = words.map((_, i) => {
      let pick = last[i];
      for (let from = 1; from <= i; from++) {
        const line = words.slice(from, i + 1), wide = Math.max(last[from - 1].wide, measure(line));
        if (wide < pick.wide) pick = { wide, lines: [...last[from - 1].lines, line] };
      }
      return pick;
    });
    ways.push(best[words.length - 1].lines);
  }
  return ways;
}

/** How many lines a paragraph takes when it wraps at `width`. */
export function linesOf(text: string, g: Glyphs, size: number, width: number): number {
  const space = widthOf(' ', g);
  let rows = 1, used = 0;
  for (const word of text.trim().split(/\s+/)) {
    const wide = widthOf(word, g);
    if (used && (used + space + wide) * size > width) { rows++; used = 0; }
    used += (used ? space : 0) + wide;
  }
  return rows;
}

const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** Which words of a headline belong to the phrases to stand out. A comma after the phrase does not matter. */
export function markedWords(headline: string, emphasis: string[] = []): Set<number> {
  const words = headline.trim().split(/\s+/).map(bare);
  const found = new Set<number>();
  for (const phrase of emphasis) {
    const parts = (phrase ?? '').trim().split(/\s+/).map(bare).filter(Boolean);
    const at = parts.length ? words.findIndex((_, i) => parts.every((part, n) => words[i + n] === part)) : -1;
    if (at >= 0) parts.forEach((_, n) => found.add(at + n));
  }
  return found;
}

const SMALL = new Set(['a', 'an', 'the', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'is', 'ka', 'ki', 'ke', 'se', 'mein', 'aur']);

/** Space to add under each line. A large line's tails reach further than the line below leaves free. */
function gaps(way: string[][], sizes: number[], g: Glyphs, lead: number, caps: boolean): number[] {
  return way.map((line, i) => {
    if (i === way.length - 1) return 0;
    const tail = /[gjpqy,;]/.test(line.join('')) && !(caps && !/[,;]/.test(line.join(''))) ? g.down / 1000 : 0;
    const under = (lead - g.cap / 1000) / 2, over = under - (caps ? 0 : (g.up - g.cap) / 1000);
    return tail ? Math.max(0, (tail - under + 0.05) * sizes[i] - over * sizes[i + 1]) : 0;
  });
}

/** The breaks that make the words as large as the space allows, each line running the full width when it may. */
export function stack(text: string, g: Glyphs, { width, height, lead, caps = false, max = 420, maxLines = 6, vary = 2.4 }: Room): Line[] {
  const words = text.trim().split(/\s+/);
  let best: Line[] = [], top = -Infinity;
  for (const way of breaks(words, maxLines, (line) => widthOf(line.join(' '), g, caps))) {
    const full = way.map((line) => Math.min(max, (width * 0.995) / widthOf(line.join(' '), g, caps)));
    const least = Math.min(...full);
    let sizes = full.map((size) => Math.min(size, least * vary));
    const tall = sizes.reduce((sum, size) => sum + size * lead, 0) + gaps(way, sizes, g, lead, caps).reduce((sum, gap) => sum + gap, 0);
    if (tall > height) sizes = sizes.map((size) => (size * height) / tall);
    const area = way.reduce((sum, line, i) => sum + widthOf(line.join(' '), g, caps) * sizes[i] * sizes[i] * lead, 0) / (width * height);
    // A line that ends on a small word reads badly, and so does one far smaller than the rest.
    const loose = way.slice(0, -1).filter((line) => SMALL.has(bare(line[line.length - 1]))).length;
    // With one size for all lines, a lone short word leaves a hole beside it.
    const lone = vary > 1 ? 0 : way.filter((line) => line.length === 1 && widthOf(line[0], g, caps) * sizes[0] < width * 0.4).length;
    const score = area - loose * 0.05 - lone * 0.12 - (Math.max(...sizes) / Math.min(...sizes) - 1) * 0.06 + Math.min(...sizes) / 2000;
    if (score > top) {
      top = score;
      let from = 0;
      const space = gaps(way, sizes, g, lead, caps);
      best = way.map((line, i) => { from += line.length; return { words: line, size: Math.floor(sizes[i]), from: from - line.length, gap: Math.floor(space[i]) }; });
    }
  }
  return best;
}
