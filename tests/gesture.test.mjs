// Run: node --test   (or node --test 'tests/*.test.mjs')
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createGestureCore, createDwellTracker, curlRatio, pinchRatio, pinchPosture, palmSize, palmCentre, indexReach, DEFAULT_GESTURE_OPTS,
} from '../js/gesture_core.js';

// ------------------------------------------------------------------ synthetic hand generator
// Upright right hand, palm to camera, in video pixels (640x480). L = palm length (kp0->kp9).
// Offsets are in units of L relative to the wrist; y grows downwards.
const VW = 640;
const VH = 480;
const DT = 33; // ~30 fps

const MCP = { index: [-0.35, -0.95], middle: [0, -1], ring: [0.3, -0.95], pinky: [0.55, -0.85] };
const LEN = { index: 1.0, middle: 1.05, ring: 1.0, pinky: 0.8 };
const THUMB_BASE = [[-0.35, -0.25], [-0.6, -0.45], [-0.75, -0.65]];

function fingerOpen(name) {
  const [mx, my] = MCP[name];
  const l = LEN[name];
  return [[mx, my], [mx, my - 0.45 * l], [mx, my - 0.75 * l], [mx, my - 1.0 * l]];
}
function fingerFist(name) {
  const [mx, my] = MCP[name];
  return [[mx, my], [mx, my - 0.3], [mx, my - 0.1], [mx, my + 0.25]];
}

/**
 * pose: 'open' | 'fist' | 'pinch'. spread (pinch only): 0 = thumb touching index, 1 = wide.
 * Returns 21 {x,y} keypoints in video pixels for a wrist at (wx, wy) with palm length L px.
 */
function hand(pose, { wx = 320, wy = 400, L = 80, spread = 0 } = {}) {
  let pts;
  if (pose === 'open') {
    pts = [[0, 0], ...THUMB_BASE, [-0.9, -0.85], ...fingerOpen('index'), ...fingerOpen('middle'), ...fingerOpen('ring'), ...fingerOpen('pinky')];
  } else if (pose === 'fist') {
    pts = [[0, 0], [-0.3, -0.25], [-0.45, -0.45], [-0.35, -0.65], [-0.15, -0.75],
      ...fingerFist('index'), ...fingerFist('middle'), ...fingerFist('ring'), ...fingerFist('pinky')];
  } else if (pose === 'pinch') {
    // index bends toward the thumb; thumb tip follows `spread`
    const touch = [-0.62, -1.3];
    const thumbTip = [touch[0] - 0.3 * spread, touch[1] + 0.05 * spread];
    const indexTip = [touch[0] + 0.27 * spread, touch[1] - 0.6 * spread];
    const [mx, my] = MCP.index;
    pts = [[0, 0], ...THUMB_BASE, thumbTip,
      [mx, my], [mx - 0.1, my - 0.35], [(mx + indexTip[0]) / 2 - 0.05, (my + indexTip[1]) / 2], indexTip,
      ...fingerOpen('middle'), ...fingerOpen('ring'), ...fingerOpen('pinky')];
  } else {
    throw new Error(pose);
  }
  return pts.map(([x, y]) => ({ x: wx + x * L, y: wy + y * L }));
}

const lerpHand = (a, b, u) => a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * u, y: p.y + (b[i].y - p.y) * u }));
const frame = (t, kps) => ({ t, hands: kps ? [{ keypoints: kps, handedness: 'Right' }] : [], videoW: VW, videoH: VH });

/** Feed frames; returns non-cursor events (plus all events in .all). */
function run(core, frames) {
  const all = [];
  for (const f of frames) all.push(...core.update(f));
  const ev = all.filter((e) => e.type !== 'cursor');
  ev.all = all;
  return ev;
}
const types = (evs) => evs.map((e) => e.type + (e.dir ? `:${e.dir}` : ''));
/** Hold one pose from t0 for `ms`. */
const hold = (t0, ms, kpsAt) => {
  const out = [];
  for (let t = t0; t < t0 + ms; t += DT) out.push(frame(t, typeof kpsAt === 'function' ? kpsAt(t) : kpsAt));
  return out;
};

// ------------------------------------------------------------------ posture sanity

test('synthetic poses: open / fist / pinch ratios sit on the right side of the thresholds', () => {
  const o = DEFAULT_GESTURE_OPTS;
  assert.ok(curlRatio(hand('open')) > o.openRatio, `open curl ${curlRatio(hand('open'))}`);
  assert.ok(curlRatio(hand('fist')) < o.grabRatio, `fist curl ${curlRatio(hand('fist'))}`);
  assert.ok(curlRatio(hand('pinch')) > o.grabRatio, 'pinch is not a fist');
  assert.ok(pinchPosture(hand('pinch', { spread: 0 })), 'touching tips = pinch');
  assert.ok(!pinchPosture(hand('pinch', { spread: 1 })), 'spread tips = not a pinch');
  assert.ok(!pinchPosture(hand('open')), 'open hand is not a pinch');
  assert.ok(!pinchPosture(hand('fist')), 'fist: index curled into palm, never a pinch');
  assert.ok(indexReach(hand('fist')) < o.indexCurledRatio && indexReach(hand('pinch')) >= o.indexCurledRatio);
  assert.ok(pinchRatio(hand('pinch', { spread: 1 })) > o.pinchReleaseRatio);
});

test('scale invariance: ratios and event timeline identical at 2x palm size', () => {
  for (const pose of ['open', 'fist', 'pinch']) {
    const a = hand(pose, { L: 60 });
    const b = hand(pose, { L: 120 });
    assert.equal(palmSize(b) / palmSize(a), 2);
    assert.ok(Math.abs(curlRatio(a) - curlRatio(b)) < 1e-9, pose);
    assert.ok(Math.abs(pinchRatio(a) - pinchRatio(b)) < 1e-9, pose);
  }
  const scenario = (L) => {
    const core = createGestureCore();
    const fr = [
      ...hold(0, 300, hand('open', { L })),
      ...hold(300, 400, hand('fist', { L })),
      ...hold(700, 300, hand('open', { L })),
      // pinch held, then the whole hand moves up by one palm length
      ...hold(1000, 700, (t) => hand('pinch', { L, spread: 0, wy: t < 1350 ? 400 : 400 - L })),
    ];
    return run(core, fr).map((e) => `${e.type}${e.dir ? ':' + e.dir : ''}@${e.t}`);
  };
  const small = scenario(60);
  assert.deepEqual(scenario(120), small);
  assert.ok(small.some((s) => s.startsWith('grab')) && small.some((s) => s.startsWith('pinch:up')), small.join(' '));
});

// ------------------------------------------------------------------ grab

test('grab fires once after >=grabHoldMs of fist, not before; release re-arms', () => {
  const o = DEFAULT_GESTURE_OPTS;
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open')));
  const fistStart = 300;
  const evs = run(core, hold(fistStart, 600, hand('fist')));
  const grabs = evs.filter((e) => e.type === 'grab');
  assert.equal(grabs.length, 1);
  assert.ok(grabs[0].t - fistStart >= o.grabHoldMs, `fired after ${grabs[0].t - fistStart} ms`);
  assert.ok(grabs[0].t - fistStart < o.grabHoldMs + 2 * DT);
  assert.ok(typeof grabs[0].x === 'number' && typeof grabs[0].y === 'number');

  // a short squeeze (< grabHoldMs) never fires
  const core2 = createGestureCore();
  run(core2, hold(0, 300, hand('open')));
  const short = run(core2, [...hold(300, o.grabHoldMs - 40, hand('fist')), ...hold(300 + o.grabHoldMs - 40, 300, hand('open'))]);
  assert.deepEqual(types(short), []);

  // reopen -> release, fist again -> second grab
  const again = run(core, [...hold(900, 200, hand('open')), ...hold(1100, 400, hand('fist'))]);
  assert.deepEqual(types(again), ['release', 'grab']);
});

test('a hand that appears already closed does not grab (edge-triggered open -> fist)', () => {
  const core = createGestureCore();
  const evs = run(core, hold(0, 800, hand('fist')));
  assert.deepEqual(types(evs), ['hand']);
});

test('pinch does not trigger grab and a grab does not trigger pinch', () => {
  const core = createGestureCore();
  const pinchEvs = run(core, [
    ...hold(0, 300, hand('open')),
    ...hold(300, 400, hand('pinch', { spread: 0 })), // tips together -> pinch engages
    ...hold(700, 400, hand('pinch', { spread: 0, wy: 340 })), // hand moves up 60 px
    ...hold(1100, 400, hand('pinch', { spread: 0, wy: 400 })), // and back down
  ]);
  assert.ok(!pinchEvs.some((e) => e.type === 'grab'), types(pinchEvs).join(' '));
  assert.deepEqual(types(pinchEvs).filter((t) => t.startsWith('pinch')), ['pinch:up', 'pinch:down']);

  // realistic open -> fist transition over ~165 ms (blended keypoints)
  const core2 = createGestureCore();
  const open = hand('open');
  const fist = hand('fist');
  const grabEvs = run(core2, [
    ...hold(0, 500, open),
    ...hold(500, 165, (t) => lerpHand(open, fist, (t - 500) / 165)),
    ...hold(665, 500, fist),
  ]);
  assert.deepEqual(types(grabEvs), ['hand', 'grab']);
});

test('pinch + move: small wobble never fires, steps respect the minimum interval, cursor frozen', () => {
  const o = DEFAULT_GESTURE_OPTS;
  const core = createGestureCore();
  // pinched and holding still with a little vertical wobble (< pinchMoveStep) never fires
  const wobble = run(core, hold(0, 1200, (t) => hand('pinch', { spread: 0, wy: 400 + 8 * Math.sin(t / 60) })));
  assert.deepEqual(types(wobble), ['hand']);
  // while pinching the cursor does not move and is busy (dwell paused)
  const cur = wobble.all.filter((e) => e.type === 'cursor').slice(-10);
  assert.ok(cur.every((c) => c.pinching && c.busy && c.x === cur[0].x && c.y === cur[0].y));
  // a long continuous upward move -> several 'up' steps, spaced >= pinchMinIntervalMs
  const up = run(core, hold(1200, 1200, (t) => hand('pinch', { spread: 0, wy: 400 - 0.25 * (t - 1200) })));
  const steps = up.filter((e) => e.type === 'pinch');
  assert.ok(steps.length >= 2 && steps.every((e) => e.dir === 'up'), types(up).join(' '));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].t - steps[i - 1].t >= o.pinchMinIntervalMs);
  // opening the fingers ends the pinch: moving down afterwards does nothing
  const after = run(core, [
    ...hold(2400, 200, hand('pinch', { spread: 1, wy: 100 })),
    ...hold(2600, 600, (t) => hand('pinch', { spread: 1, wy: 100 + 0.4 * (t - 2600) })),
  ]);
  assert.ok(!after.some((e) => e.type === 'pinch'), types(after).join(' '));
});

test('grab selects where the cursor was BEFORE the hand closed (no jump on fist)', () => {
  const core = createGestureCore();
  const open = hand('open', { wx: 300 });
  const evs = run(core, hold(0, 600, open));
  const before = evs.all.filter((e) => e.type === 'cursor').at(-1);
  // closing the fist while the hand drifts 40 px sideways and 30 px down
  const fist = hand('fist', { wx: 340, wy: 430 });
  const g = run(core, [
    ...hold(600, 165, (t) => lerpHand(open, fist, (t - 600) / 165)),
    ...hold(765, 400, fist),
  ]).find((e) => e.type === 'grab');
  assert.ok(g, 'grab fired');
  assert.ok(Math.abs(g.x - before.x) < 0.01 && Math.abs(g.y - before.y) < 0.01, `grab ${g.x},${g.y} vs before ${before.x},${before.y}`);
});

test('V7 real-webcam grab: slow 360 ms fist closure with 70 px drift freezes cursor on target', () => {
  const core = createGestureCore();
  const open = hand('open', { wx: 300, wy: 360 });
  const evs = run(core, hold(0, 500, open));
  const before = evs.all.filter((e) => e.type === 'cursor').at(-1);
  const fist = hand('fist', { wx: 370, wy: 415 }); // big real-hand dip during closing
  const closeRun = run(core, [
    ...hold(500, 360, (t) => lerpHand(open, fist, (t - 500) / 360)),
    ...hold(860, 300, fist),
  ]);
  const g = closeRun.find((e) => e.type === 'grab');
  assert.ok(g, 'slow fist grab fired');
  assert.ok(Math.abs(g.x - before.x) < 0.015 && Math.abs(g.y - before.y) < 0.015, `grab ${g.x},${g.y} vs before ${before.x},${before.y}`);
  const lockedCursors = closeRun.all.filter((e) => e.type === 'cursor' && (e.closing || e.grabbing));
  assert.ok(lockedCursors.length > 0, 'cursor entered closing/grabbing freeze state');
  assert.ok(lockedCursors.every((c) => Math.abs(c.x - before.x) < 0.015 && Math.abs(c.y - before.y) < 0.015), 'visible cursor stayed frozen while closing');
});

test('V7 real-webcam frontal pinch: foreshortened index near palm still zooms up/down', () => {
  const core = createGestureCore();
  const frontPinch = (wy) => {
    const pts = [
      [0, 0], ...THUMB_BASE, [-0.15, -0.95],
      [-0.35, -0.95], [-0.30, -1.05], [-0.22, -1.00], [-0.15, -0.95],
      ...fingerOpen('middle'), ...fingerOpen('ring'), ...fingerOpen('pinky'),
    ];
    return pts.map(([x, y]) => ({ x: 320 + x * 80, y: wy + y * 80 }));
  };
  assert.ok(indexReach(frontPinch(400)) < 0.3, 'simulated frontal foreshortening');
  assert.ok(pinchPosture(frontPinch(400)), 'frontal pinch recognised despite foreshortened index');
  const evs = run(core, [
    ...hold(0, 200, hand('open')),
    ...hold(200, 150, frontPinch(400)),
    ...hold(350, 300, frontPinch(340)), // move hand up while pinched (even with slight sideways sway)
    ...hold(650, 300, frontPinch(400)), // move hand down
  ]);
  assert.deepEqual(types(evs).filter((t) => t.startsWith('pinch')), ['pinch:up', 'pinch:down']);
  assert.ok(!evs.some((e) => e.type === 'grab'), 'frontal pinch must not trigger grab');
});

test('V7 real-webcam swipe: 15 FPS natural 360 ms arced swipe with wind-up fires first try', () => {
  const core = createGestureCore();
  const frames = [];
  // 15 FPS (~66 ms/frame): rest -> slight 25 px right wind-up -> 160 px left arc with 35 px vertical arc
  let t = 0;
  for (let i = 0; i < 6; i++) { frames.push(frame(t, hand('open', { wx: 340, wy: 380 }))); t += 66; }
  frames.push(frame(t, hand('open', { wx: 365, wy: 380 }))); t += 66; // wind-up right
  for (let i = 1; i <= 5; i++) {
    const u = i / 5;
    frames.push(frame(t, hand('open', { wx: 365 - 165 * u, wy: 380 - 35 * Math.sin(u * Math.PI) })));
    t += 66;
  }
  const evs = run(core, frames);
  assert.deepEqual(types(evs).filter((x) => x.startsWith('swipe')), ['swipe:left']);
});

// ------------------------------------------------------------------ swipe

/** Open hand palm moving horizontally from x0 to x1 (video px) over ms. */
const move = (t0, ms, x0, x1, y = 400) => hold(t0, ms + 1, (t) => hand('open', { wx: x0 + (x1 - x0) * Math.min(1, (t - t0) / ms), wy: y }));

test('swipe fires once; a rebound within 900 ms is ignored; a later swipe fires', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 200 })));
  // user moves hand to THEIR right in the mirrored view: x increases
  const first = run(core, move(300, 200, 200, 420));
  assert.deepEqual(types(first), ['swipe:right']);
  const tSwipe = first[0].t;
  // natural rebound back to the left, finishing inside the cooldown
  const rebound = run(core, move(tSwipe + 100, 200, 420, 200));
  assert.deepEqual(types(rebound), []);
  // rest, then a deliberate left swipe after the cooldown
  run(core, hold(tSwipe + 300, 700, hand('open', { wx: 200 + 220 })));
  const later = run(core, move(tSwipe + 1000, 200, 420, 200));
  assert.deepEqual(types(later), ['swipe:left']);
  assert.ok(later[0].t - tSwipe >= 900);
});

test('slow drift and diagonal motion do not swipe; fist motion does not swipe', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 150 })));
  assert.deepEqual(types(run(core, move(300, 3000, 150, 500))), []); // 350 px over 3 s
  // diagonal: dx ~ dy
  const core2 = createGestureCore();
  run(core2, hold(0, 300, hand('open', { wx: 200, wy: 450 })));
  const diag = run(core2, hold(300, 201, (t) => {
    const u = Math.min(1, (t - 300) / 200);
    return hand('open', { wx: 200 + 200 * u, wy: 450 - 150 * u });
  }));
  assert.deepEqual(types(diag), []);
  // fast motion with a closed fist (dragging) is not a swipe
  const core3 = createGestureCore();
  run(core3, [...hold(0, 300, hand('open', { wx: 200 })), ...hold(300, 300, hand('fist', { wx: 200 }))]);
  const drag = run(core3, hold(600, 201, (t) => hand('fist', { wx: 200 + 220 * Math.min(1, (t - 600) / 200) })));
  assert.ok(!drag.some((e) => e.type === 'swipe'), types(drag).join(' '));
});

test('cursor is busy while a swipe builds, so grab cannot fire mid-swipe', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 200 })));
  const evs = run(core, move(300, 200, 200, 420));
  const cursors = evs.all.filter((e) => e.type === 'cursor');
  assert.ok(cursors.some((c) => c.busy));
  // during cooldown a fist is not a grab
  const tSwipe = evs.find((e) => e.type === 'swipe').t;
  const during = run(core, hold(tSwipe + 33, 400, hand('fist', { wx: 420 })));
  assert.ok(!during.some((e) => e.type === 'grab'));
});

// ------------------------------------------------------------------ cursor & presence

test('cursor: C-D region maps to full screen, clamps, smooths; hand lost after 300 ms', () => {
  const core = createGestureCore({ alpha: 1 }); // no smoothing for exact mapping checks
  const kps = hand('open');
  // put the palm centre exactly at camera x=0.15 (left edge of the active region) and y=0.45
  const pc = palmCentre(kps);
  const dx = 0.15 * VW - pc.x;
  const dy = 0.45 * VH - pc.y;
  const shifted = kps.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  let c = core.update(frame(0, shifted)).find((e) => e.type === 'cursor');
  assert.ok(Math.abs(c.x - 0) < 1e-9 && Math.abs(c.y - 0.5) < 1e-9, JSON.stringify(c));
  // beyond the region -> clamped
  c = core.update(frame(33, shifted.map((p) => ({ x: p.x - 50, y: p.y + 300 })))).find((e) => e.type === 'cursor');
  assert.deepEqual([c.x, c.y], [0, 1]);

  // EMA with default alpha 0.35 moves 35 % of the way
  const ema = createGestureCore();
  ema.update(frame(0, hand('open', { wx: 200 })));
  const a = ema.update(frame(33, hand('open', { wx: 200 }))).at(-1).x;
  const b = ema.update(frame(66, hand('open', { wx: 300 }))).at(-1).x;
  const target = createGestureCore({ alpha: 1 }).update(frame(0, hand('open', { wx: 300 }))).at(-1).x;
  assert.ok(Math.abs(b - (a + 0.35 * (target - a))) < 1e-9);

  // presence: visible for < 300 ms after loss, then hand:false + visible:false
  const p = createGestureCore();
  assert.deepEqual(types(run(p, hold(0, 100, hand('open')))), ['hand']);
  const blip = p.update(frame(300, null));
  assert.equal(blip.at(-1).visible, true);
  const lost = p.update(frame(500, null));
  assert.deepEqual(lost.map((e) => e.type), ['hand', 'cursor']);
  assert.equal(lost[0].present, false);
  assert.equal(lost[1].visible, false);
});

test('losing the hand while grabbing emits release', () => {
  const core = createGestureCore();
  run(core, [...hold(0, 300, hand('open')), ...hold(300, 300, hand('fist'))]);
  const evs = run(core, [frame(700, null), frame(1100, null)]);
  assert.deepEqual(types(evs), ['release', 'hand']);
});

test('mirrorInput flips raw camera x', () => {
  const raw = createGestureCore({ alpha: 1, mirrorInput: true });
  const mir = createGestureCore({ alpha: 1 });
  const k = hand('open', { wx: 200 });
  const kFlipped = k.map((p) => ({ x: VW - p.x, y: p.y }));
  assert.ok(Math.abs(raw.update(frame(0, kFlipped)).at(-1).x - mir.update(frame(0, k)).at(-1).x) < 1e-9);
});

// ------------------------------------------------------------------ dwell

test('dwell tracker: progress, fires once per entry, resets on leave, pauses when busy', () => {
  const d = createDwellTracker({ ms: 900 });
  assert.deepEqual(d.update('card-1', 0), { target: 'card-1', progress: 0, fired: false });
  assert.equal(d.update('card-1', 450).progress, 0.5);
  assert.equal(d.update('card-1', 899).fired, false);
  const hit = d.update('card-1', 900);
  assert.deepEqual([hit.progress, hit.fired], [1, true]);
  assert.equal(d.update('card-1', 2000).fired, false); // only once per entry
  assert.equal(d.update(null, 2100).progress, 0); // leave
  d.update('card-1', 2200);
  assert.equal(d.update('card-1', 2700).fired, false);
  assert.equal(d.update('card-1', 3100).fired, true); // re-entry fires again after full dwell
  // switching target restarts
  d.update('card-2', 3200);
  assert.equal(d.update('card-2', 3500).progress, 300 / 900);
  // paused frames do not accumulate
  d.update('card-2', 4000, { paused: true });
  assert.equal(d.update('card-2', 4100).progress, (300 + 100) / 900);

  const zone = createDwellTracker({ ms: 600 });
  zone.update('ingredients', 0);
  assert.equal(zone.update('ingredients', 599).fired, false);
  assert.equal(zone.update('ingredients', 600).fired, true);
});
