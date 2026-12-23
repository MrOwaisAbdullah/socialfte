// How a reel moves: the camera over a photo, one scene giving way to the next, the words
// and the shapes behind them. Free of React and Remotion, so it can be tested on its own.

type Box = [number, number, number, number];
export type Keep = { size?: [number, number]; faces?: Box[]; subject?: Box | null };
/** Where the photo is drawn, and the part of it that must stay in view, in pixels of the frame. */
export type Place = { left: number; top: number; width: number; height: number; box: Box };

export type Move = 'push' | 'pull' | 'left' | 'right' | 'up' | 'down' | 'drift' | 'punch';
export type Enter = 'up' | 'down' | 'left' | 'right' | 'fade' | 'zoom' | 'wipe' | 'circle';
export type Words = 'rise' | 'side' | 'pop' | 'drop';
export type Shapes = 'grow' | 'across' | 'rise' | 'turn';
/** `camera` is one move per photo and `enter` one per change of scene, both in turn. `shape` and `tone` say where the backgrounds start. */
export type Motion = { camera: Move[]; enter: Enter[]; words: Words; shapes: Shapes; shape: number; tone: number };

// The worker picks one by name, never one the brand used lately (MOTIONS in engine/reels.py).
export const MOTIONS: Record<string, Motion> = {
  glide: { camera: ['left', 'pull', 'up'], enter: ['left', 'wipe'], words: 'side', shapes: 'across', shape: 0, tone: 0 },
  rise: { camera: ['up', 'right', 'push'], enter: ['up'], words: 'rise', shapes: 'rise', shape: 1, tone: 0 },
  focus: { camera: ['push', 'left', 'down'], enter: ['fade', 'zoom'], words: 'rise', shapes: 'grow', shape: 2, tone: 2 },
  reveal: { camera: ['pull', 'right', 'up'], enter: ['circle'], words: 'pop', shapes: 'turn', shape: 3, tone: 0 },
  punch: { camera: ['punch', 'left', 'pull'], enter: ['zoom', 'up'], words: 'pop', shapes: 'grow', shape: 4, tone: 2 },
  drop: { camera: ['down', 'push', 'right'], enter: ['down'], words: 'drop', shapes: 'rise', shape: 0, tone: 2 },
  drift: { camera: ['drift', 'pull', 'left'], enter: ['fade', 'right'], words: 'side', shapes: 'across', shape: 3, tone: 1 },
  sweep: { camera: ['right', 'up', 'pull'], enter: ['right', 'wipe'], words: 'drop', shapes: 'turn', shape: 4, tone: 1 },
};

/** The motion asked for. A reel from before there was a choice gets one from its own words, always the same. */
export function motionOf(name: string | undefined, words: string): Motion {
  if (name && MOTIONS[name]) return MOTIONS[name];
  let sum = 0;
  for (const letter of words) sum = (sum * 31 + letter.charCodeAt(0)) % 100_003;
  const names = Object.keys(MOTIONS);
  return MOTIONS[names[sum % names.length]];
}

const W = 1080, H = 1920;
// Where the subject belongs: above the words.
// A little narrower than the frame, so a slow push in shaves nothing off a wide subject.
const STAGE = { top: 180, height: 1040, width: 1020 };
/** The subject may never leave this, however the camera moves. */
export const LIMIT = { left: 4, right: W - 4, top: 150, bottom: 1250 };

/** Where to put the photo so its faces and subject are whole and above the words. Null when nothing is known. */
export function placePhoto(keep?: Keep): Place | null {
  const boxes = [...(keep?.faces ?? []), ...(keep?.subject ? [keep.subject] : [])];
  if (!keep?.size || !boxes.length) return null;
  const [width, height] = keep.size;
  const left = Math.min(...boxes.map((b) => b[0])), top = Math.min(...boxes.map((b) => b[1]));
  const boxWidth = Math.max(...boxes.map((b) => b[0] + b[2])) - left, boxHeight = Math.max(...boxes.map((b) => b[1] + b[3])) - top;
  // Fill the frame unless that would make the subject larger than its stage.
  const scale = Math.min(Math.max(W / width, H / height), STAGE.width / (boxWidth * width), STAGE.height / (boxHeight * height));
  const w = width * scale, h = height * scale;
  const along = (frame: number, drawn: number, wanted: number) =>
    drawn >= frame ? Math.min(0, Math.max(frame - drawn, wanted)) : (frame - drawn) / 2;
  const middle = STAGE.top + STAGE.height / 2 - (top + boxHeight / 2) * h;
  const x = along(W, w, W / 2 - (left + boxWidth / 2) * w), y = h >= H ? along(H, h, middle) : middle;
  return { left: x, top: y, width: w, height: h, box: [x + left * w, y + top * h, boxWidth * w, boxHeight * h] };
}

const between = (from: number, to: number, t: number) => from + (to - from) * t;
/** Starts and stops gently, without standing still at either end. */
const ease = (t: number) => (t + t * t * (3 - 2 * t)) / 2;
const settle = (t: number) => 1 - (1 - t) ** 3;
export type View = { x: number; y: number; scale: number };

/** The camera `t` of the way through a scene, 0 to 1: how far the photo has moved, and its size around its middle point. */
export function camera(move: Move, t: number, place: Place | null): View {
  const p = ease(Math.min(1, Math.max(0, t)));
  if (!place) {
    // Nothing is known of the picture, so it always covers the frame and the moves stay modest.
    const side = W * 0.06, tall = H * 0.06;
    switch (move) {
      case 'push': return { x: 0, y: 0, scale: between(1.03, 1.16, p) };
      case 'pull': return { x: 0, y: 0, scale: between(1.17, 1.03, p) };
      case 'left': return { x: between(side, -side, p), y: 0, scale: 1.14 };
      case 'right': return { x: between(-side, side, p), y: 0, scale: 1.14 };
      case 'up': return { x: 0, y: between(-tall, tall, p), scale: 1.14 };
      case 'down': return { x: 0, y: between(tall, -tall, p), scale: 1.14 };
      case 'drift': return { x: between(-0.045 * W, 0.045 * W, p), y: between(0.045 * H, -0.045 * H, p), scale: between(1.1, 1.18, p) };
      case 'punch': return { x: 0, y: 0, scale: t < 0.14 ? between(1.02, 1.13, settle(t / 0.14)) : between(1.13, 1.17, (t - 0.14) / 0.86) };
    }
  }

  const { left, top, width, height, box } = place;
  const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2;
  // As close as the subject allows.
  const near = Math.max(1.05, Math.min(1.16, (cx - LIMIT.left) / (box[2] / 2), (LIMIT.right - cx) / (box[2] / 2), (cy - LIMIT.top) / (box[3] / 2), (LIMIT.bottom - cy) / (box[3] / 2)));
  /** How far the photo can go either way at this size: the subject stays in view, and a photo that fills the frame goes on filling it. */
  const room = (scale: number) => {
    const span = (centre: number, half: number, low: number, high: number, start: number, size: number, frame: number, most: number) => {
      const edge = centre - (centre - start) * scale;
      const fills = size >= frame - 1;
      const lo = Math.max(-most, low - (centre - half * scale), fills ? frame - (edge + size * scale) : -most);
      const hi = Math.min(most, high - (centre + half * scale), fills ? -edge : most);
      return [Math.min(0, lo), Math.max(0, hi)];
    };
    return { x: span(cx, box[2] / 2, LIMIT.left, LIMIT.right, left, width, W, 110), y: span(cy, box[3] / 2, LIMIT.top, LIMIT.bottom, top, height, H, 100) };
  };
  const push = { x: 0, y: 0, scale: between(1, near, p) }, pull = { x: 0, y: 0, scale: between(near, 1, p) };
  const wide = Math.min(near, 1.1), free = room(wide);
  const enough = ([lo, hi]: number[]) => hi - lo >= 50;
  switch (move) {
    case 'push': return push;
    case 'pull': return pull;
    case 'punch': return { x: 0, y: 0, scale: t < 0.14 ? between(1, 1 + (near - 1) * 0.75, settle(t / 0.14)) : between(1 + (near - 1) * 0.75, near, (t - 0.14) / 0.86) };
    // Where the photo or the subject leaves no room to travel up or down, the camera goes sideways. With no room at all it moves in or out.
    case 'left': return enough(free.x) ? { x: between(free.x[1], free.x[0], p), y: 0, scale: wide } : pull;
    case 'right': return enough(free.x) ? { x: between(free.x[0], free.x[1], p), y: 0, scale: wide } : push;
    case 'up': return enough(free.y) ? { x: 0, y: between(free.y[0], free.y[1], p), scale: wide } : camera('right', t, place);
    case 'down': return enough(free.y) ? { x: 0, y: between(free.y[1], free.y[0], p), scale: wide } : camera('left', t, place);
    case 'drift': return enough(free.x) || enough(free.y)
      ? { x: between(free.x[0], free.x[1], p) * 0.8, y: between(free.y[1], free.y[0], p) * 0.8, scale: wide } : pull;
  }
}

/** How a scene comes in over the one before. `t` goes from 0 to 1. */
export function entering(kind: Enter, t: number): { transform?: string; opacity?: number; clipPath?: string } {
  if (t >= 1) return {};
  const p = settle(Math.max(0, t)), away = (1 - p) * 100;
  switch (kind) {
    case 'up': return { transform: `translateY(${away}%)` };
    case 'down': return { transform: `translateY(${-away}%)` };
    case 'left': return { transform: `translateX(${away}%)` };
    case 'right': return { transform: `translateX(${-away}%)` };
    case 'fade': return { opacity: p };
    case 'zoom': return { opacity: Math.min(1, p * 1.6), transform: `scale(${1.18 - 0.18 * p})` };
    case 'wipe': return { clipPath: `inset(0 ${away}% 0 0)` };
    case 'circle': return { clipPath: `circle(${p * 115}% at 50% 42%)` };
  }
}

/** How a word comes in. `t` goes from 0 to 1. `back` is for a language read from the right. */
export function wordIn(kind: Words, t: number, back = false): string {
  const rest = 1 - settle(Math.min(1, Math.max(0, t)));
  switch (kind) {
    case 'rise': return `translateY(${26 * rest}px)`;
    case 'drop': return `translateY(${-34 * rest}px)`;
    case 'side': return `translateX(${(back ? -44 : 44) * rest}px)`;
    case 'pop': return `scale(${1 - 0.28 * rest})`;
  }
}
