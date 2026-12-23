// How reels move. The code belongs to packages/remotion, which has no tests of its own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { camera, entering, LIMIT, MOTIONS, motionOf, placePhoto, wordIn } from '../../../packages/remotion/src/camera.ts';

const MOVES = ['push', 'pull', 'left', 'right', 'up', 'down', 'drift', 'punch'];
const STEPS = Array.from({ length: 61 }, (_, i) => i / 60);

test('a subject stays whole and above the words through every camera move', () => {
  let checked = 0;
  for (const size of [[1200, 900], [900, 1200], [1080, 1920], [1600, 700], [800, 800]])
    for (const w of [0.15, 0.4, 0.7, 0.95]) for (const h of [0.15, 0.5, 0.9]) for (const at of [0, 0.5, 1]) for (const up of [0, 0.5, 1]) {
      const place = placePhoto({ size, faces: [], subject: [(1 - w) * at, (1 - h) * up, w, h] });
      const [bx, by, bw, bh] = place.box;
      const cx = bx + bw / 2, cy = by + bh / 2;
      // A subject at the edge of its photo can only be as far in as the photo allows.
      const low = Math.min(LIMIT.left, bx), high = Math.max(LIMIT.right, bx + bw), roof = Math.min(LIMIT.top, by), floor = Math.max(LIMIT.bottom, by + bh);
      for (const move of MOVES) for (const t of STEPS) {
        const { x, y, scale } = camera(move, t, place);
        const slack = 0.03 * Math.max(bw, bh); // the smallest push there is
        assert.ok(cx - bw / 2 * scale + x >= low - slack && cx + bw / 2 * scale + x <= high + slack, `${move} cuts a ${w} wide subject of ${size} at ${t}`);
        assert.ok(cy - bh / 2 * scale + y >= roof - slack && cy + bh / 2 * scale + y <= floor + slack, `${move} moves a ${h} high subject of ${size} out at ${t}`);
        const left = cx - (cx - place.left) * scale + x, top = cy - (cy - place.top) * scale + y;
        if (place.width >= 1080) assert.ok(left <= 0.5 && left + place.width * scale >= 1079.5, `${move} shows an edge of ${size}`);
        if (place.height >= 1920) assert.ok(top <= 0.5 && top + place.height * scale >= 1919.5, `${move} shows an edge of ${size}`);
        checked++;
      }
    }
  assert.ok(checked > 80_000);
});

test('a photo with nothing known about it fills the frame through every move', () => {
  for (const move of MOVES) for (const t of STEPS) {
    const { x, y, scale } = camera(move, t, null);
    assert.ok(Math.abs(x) <= 540 * (scale - 1) + 0.01 && Math.abs(y) <= 960 * (scale - 1) + 0.01, `${move} at ${t}`);
  }
});

test('the moves can be told apart, and nothing jumps', () => {
  const place = placePhoto({ size: [1200, 1600], faces: [], subject: [0.4, 0.1, 0.2, 0.3] });
  for (const where of [null, place]) {
    const path = (move) => STEPS.map((t) => camera(move, t, where));
    assert.equal(new Set(MOVES.map((m) => JSON.stringify([path(m)[0], path(m)[30], path(m)[60]]))).size, MOVES.length);
    for (const move of MOVES) {
      const steps = path(move);
      steps.slice(1).forEach((now, i) => assert.ok(Math.hypot(now.x - steps[i].x, now.y - steps[i].y) < 8 && Math.abs(now.scale - steps[i].scale) < 0.04, move));
      assert.ok(Math.hypot(steps[60].x - steps[0].x, steps[60].y - steps[0].y) >= 40 || Math.abs(steps[60].scale - steps[0].scale) > 0.045, `${move} is too small to notice`);
    }
  }
});

test('every style starts differently and ends its changes of scene in place', () => {
  const styles = Object.values(MOTIONS);
  assert.equal(new Set(styles.map((s) => s.camera[0])).size, styles.length, 'the first photo moves in its own way in each');
  for (const style of styles) for (const kind of style.enter) {
    assert.deepEqual(entering(kind, 1), {});
    assert.notDeepEqual(entering(kind, 0), {});
  }
  for (const kind of ['rise', 'side', 'pop', 'drop']) assert.match(wordIn(kind, 1), /\((0px|1)\)$|\(-0px\)$/);
  assert.equal(motionOf('glide', ''), MOTIONS.glide);
  assert.equal(motionOf(undefined, 'an old reel'), motionOf('gone', 'an old reel'));
});
