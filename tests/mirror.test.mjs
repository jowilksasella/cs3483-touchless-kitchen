// Regression test for the mirroring bug reported on a real webcam (2026-11-29):
// the engine now feeds RAW (un-mirrored) keypoints with mirrorInput:true.
// A hand moving towards the camera image's right edge (= the user's own LEFT,
// because the camera faces the user) must be a swipe LEFT (= next step).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGestureCore } from '../js/gesture_core.js';

const W = 640, H = 480;

// Open hand centred at (cx, cy) in raw video pixels: palm size 60 px, fingers extended.
function openHand(cx, cy) {
  const k = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  k[0] = { x: cx, y: cy + 60 };            // wrist
  const fingers = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const dx = [-70, -30, 0, 25, 50];
  fingers.forEach((f, i) => f.forEach((idx, j) => {
    const s = (j + 1) / 4;
    k[idx] = { x: cx + dx[i] * s, y: cy + (i === 0 ? 10 : 0) - (i === 0 ? 20 : 90) * s };
  }));
  k[9] = { x: cx, y: cy };                 // middle-finger MCP = palm reference
  return k;
}

function runSwipe(fromX, toX, opts) {
  const core = createGestureCore(opts);
  const events = [];
  let t = 0;
  for (let i = 0; i < 10; i++) { events.push(...core.update({ t, hands: [{ keypoints: openHand(fromX, 240) }], videoW: W, videoH: H })); t += 33; }
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const x = fromX + ((toX - fromX) * i) / steps;
    events.push(...core.update({ t, hands: [{ keypoints: openHand(x, 240) }], videoW: W, videoH: H }));
    t += 33;
  }
  return events.filter((e) => e.type === 'swipe').map((e) => e.dir);
}

test('raw image motion to the right = user moves hand to their left = swipe left (next)', () => {
  assert.deepEqual(runSwipe(200, 440, { mirrorInput: true }), ['left']);
});

test('raw image motion to the left = user moves hand to their right = swipe right (previous)', () => {
  assert.deepEqual(runSwipe(440, 200, { mirrorInput: true }), ['right']);
});

test('cursor follows the mirror view: hand on the raw image left = cursor on screen right', () => {
  const core = createGestureCore({ mirrorInput: true });
  let cursor;
  for (let i = 0; i < 10; i++) {
    for (const e of core.update({ t: i * 33, hands: [{ keypoints: openHand(160, 240) }], videoW: W, videoH: H })) if (e.type === 'cursor') cursor = e;
  }
  assert.ok(cursor && cursor.x > 0.5, `cursor.x=${cursor?.x}`);
});
