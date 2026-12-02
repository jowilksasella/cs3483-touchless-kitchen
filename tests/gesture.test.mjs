// Run: node --test   (or node --test 'tests/*.test.mjs')
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  createGestureCore, createDwellTracker, curlRatio, otherFingersCurl, pinchRatio, pinchPosture, palmSize, palmCentre, indexReach, DEFAULT_GESTURE_OPTS,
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
  assert.ok(curlRatio(hand('open')) > o.fistCurlRatio, `open curl ${curlRatio(hand('open'))}`);
  assert.ok(curlRatio(hand('fist')) < o.fistCurlRatio, `fist curl ${curlRatio(hand('fist'))}`);
  assert.ok(otherFingersCurl(hand('fist')) < o.otherFingersFistRatio);
  assert.ok(otherFingersCurl(hand('pinch')) >= o.otherFingersFistRatio);
  assert.ok(pinchPosture(hand('pinch', { spread: 0 })), 'touching tips = pinch');
  assert.ok(!pinchPosture(hand('pinch', { spread: 1 })), 'spread tips = not a pinch');
  assert.ok(!pinchPosture(hand('open')), 'open hand is not a pinch');
  assert.ok(!pinchPosture(hand('fist')), 'fist: index + other fingers curled into palm, never a pinch');
  assert.ok(indexReach(hand('fist')) < o.indexCurledRatio && indexReach(hand('pinch')) >= o.indexCurledRatio);
  assert.ok(pinchRatio(hand('pinch', { spread: 1 })) > o.pinchReleaseRatio);
});

test('scale invariance: ratios and pinch timeline identical at 2x palm size', () => {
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
      // pinch held, then the whole hand moves up by one palm length
      ...hold(300, 700, (t) => hand('pinch', { L, spread: 0, wy: t < 650 ? 400 : 400 - L })),
    ];
    return run(core, fr).map((e) => `${e.type}${e.dir ? ':' + e.dir : ''}@${e.t}`);
  };
  const small = scenario(60);
  assert.deepEqual(scenario(120), small);
  assert.ok(small.some((s) => s.startsWith('pinch:up')), small.join(' '));
});

// ------------------------------------------------------------------ V8 retired closed-fist grab guard

test('V8 closed-fist grab retired: closing hand never fires grab or pinch and never freezes cursor', () => {
  const core = createGestureCore();
  const open = hand('open', { wx: 300 });
  const fist = hand('fist', { wx: 340, wy: 430 });
  const evs = run(core, [
    ...hold(0, 400, open),
    ...hold(400, 200, (t) => lerpHand(open, fist, (t - 400) / 200)),
    ...hold(600, 500, fist),
    ...hold(1100, 300, open),
  ]);
  assert.deepEqual(types(evs), ['hand']);
  assert.ok(evs.all.filter((e) => e.type === 'cursor').every((c) => !c.grabbing));
});

// ------------------------------------------------------------------ pinch

test('pinch + move: small wobble never fires, steps respect the minimum interval, cursor frozen', () => {
  const o = DEFAULT_GESTURE_OPTS;
  const core = createGestureCore();
  const wobble = run(core, hold(0, 1200, (t) => hand('pinch', { spread: 0, wy: 400 + 8 * Math.sin(t / 60) })));
  assert.deepEqual(types(wobble), ['hand']);
  const cur = wobble.all.filter((e) => e.type === 'cursor').slice(-10);
  assert.ok(cur.every((c) => c.pinching && c.busy && c.x === cur[0].x && c.y === cur[0].y));
  const up = run(core, hold(1200, 1200, (t) => hand('pinch', { spread: 0, wy: 400 - 0.25 * (t - 1200) })));
  const steps = up.filter((e) => e.type === 'pinch');
  assert.ok(steps.length >= 2 && steps.every((e) => e.dir === 'up'), types(up).join(' '));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i].t - steps[i - 1].t >= o.pinchMinIntervalMs);
  const after = run(core, [
    ...hold(2400, 200, hand('pinch', { spread: 1, wy: 100 })),
    ...hold(2600, 600, (t) => hand('pinch', { spread: 1, wy: 100 + 0.4 * (t - 2600) })),
  ]);
  assert.ok(!after.some((e) => e.type === 'pinch'), types(after).join(' '));
});

test('V7/V8 real-webcam frontal pinch: foreshortened index near palm still zooms up/down', () => {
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
    ...hold(350, 300, frontPinch(340)),
    ...hold(650, 300, frontPinch(400)),
  ]);
  assert.deepEqual(types(evs).filter((t) => t.startsWith('pinch')), ['pinch:up', 'pinch:down']);
});

// ------------------------------------------------------------------ swipe

/** Open hand palm moving horizontally from x0 to x1 (video px) over ms. */
const move = (t0, ms, x0, x1, y = 400) => hold(t0, ms + 1, (t) => hand('open', { wx: x0 + (x1 - x0) * Math.min(1, (t - t0) / ms), wy: y }));

test('swipe fires once; a rebound within 900 ms is ignored; a later swipe fires', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 200 })));
  const first = run(core, move(300, 200, 200, 420));
  assert.deepEqual(types(first), ['swipe:right']);
  const tSwipe = first[0].t;
  const rebound = run(core, move(tSwipe + 100, 200, 420, 200));
  assert.deepEqual(types(rebound), []);
  run(core, hold(tSwipe + 300, 700, hand('open', { wx: 200 + 220 })));
  const later = run(core, move(tSwipe + 1000, 200, 420, 200));
  assert.deepEqual(types(later), ['swipe:left']);
  assert.ok(later[0].t - tSwipe >= 900);
});

test('V7/V8 real-webcam swipe: 15 FPS natural 360 ms arced swipe with wind-up fires first try', () => {
  const core = createGestureCore();
  const frames = [];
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

test('slow drift and diagonal motion do not swipe; fist motion does not swipe', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 150 })));
  assert.deepEqual(types(run(core, move(300, 3000, 150, 500))), []); // 350 px over 3 s
  const core2 = createGestureCore();
  run(core2, hold(0, 300, hand('open', { wx: 200, wy: 450 })));
  const diag = run(core2, hold(300, 201, (t) => {
    const u = Math.min(1, (t - 300) / 200);
    return hand('open', { wx: 200 + 200 * u, wy: 450 - 150 * u });
  }));
  assert.deepEqual(types(diag), []);
  const core3 = createGestureCore();
  run(core3, [...hold(0, 300, hand('open', { wx: 200 })), ...hold(300, 300, hand('fist', { wx: 200 }))]);
  const drag = run(core3, hold(600, 201, (t) => hand('fist', { wx: 200 + 220 * Math.min(1, (t - 600) / 200) })));
  assert.ok(!drag.some((e) => e.type === 'swipe'), types(drag).join(' '));
});

test('cursor is busy while a swipe builds and during post-swipe cooldown (pausing dwell)', () => {
  const core = createGestureCore();
  run(core, hold(0, 300, hand('open', { wx: 200 })));
  const evs = run(core, move(300, 200, 200, 420));
  const cursors = evs.all.filter((e) => e.type === 'cursor');
  assert.ok(cursors.some((c) => c.busy));
});

// ------------------------------------------------------------------ cursor & presence

test('cursor: C-D region maps to full screen, clamps, smooths; hand lost after 300 ms', () => {
  const core = createGestureCore({ alpha: 1 });
  const kps = hand('open');
  const pc = palmCentre(kps);
  const dx = 0.15 * VW - pc.x;
  const dy = 0.45 * VH - pc.y;
  const shifted = kps.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  let c = core.update(frame(0, shifted)).find((e) => e.type === 'cursor');
  assert.ok(Math.abs(c.x - 0) < 1e-9 && Math.abs(c.y - 0.5) < 1e-9, JSON.stringify(c));
  c = core.update(frame(33, shifted.map((p) => ({ x: p.x - 50, y: p.y + 300 })))).find((e) => e.type === 'cursor');
  assert.deepEqual([c.x, c.y], [0, 1]);

  const ema = createGestureCore();
  ema.update(frame(0, hand('open', { wx: 200 })));
  const a = ema.update(frame(33, hand('open', { wx: 200 }))).at(-1).x;
  const b = ema.update(frame(66, hand('open', { wx: 300 }))).at(-1).x;
  const target = createGestureCore({ alpha: 1 }).update(frame(0, hand('open', { wx: 300 }))).at(-1).x;
  assert.ok(Math.abs(b - (a + 0.35 * (target - a))) < 1e-9);

  const p = createGestureCore();
  assert.deepEqual(types(run(p, hold(0, 100, hand('open')))), ['hand']);
  const blip = p.update(frame(300, null));
  assert.equal(blip.at(-1).visible, true);
  const lost = p.update(frame(500, null));
  assert.deepEqual(lost.map((e) => e.type), ['hand', 'cursor']);
  assert.equal(lost[0].present, false);
  assert.equal(lost[1].visible, false);
});

test('mirrorInput flips raw camera x', () => {
  const raw = createGestureCore({ alpha: 1, mirrorInput: true });
  const mir = createGestureCore({ alpha: 1 });
  const k = hand('open', { wx: 200 });
  const kFlipped = k.map((p) => ({ x: VW - p.x, y: p.y }));
  assert.ok(Math.abs(raw.update(frame(0, kFlipped)).at(-1).x - mir.update(frame(0, k)).at(-1).x) < 1e-9);
});

// ------------------------------------------------------------------ dwell

test('dwell tracker: 800 ms default & 600 ms hot zone, fires once per entry, resets on leave, pauses when busy', () => {
  const d = createDwellTracker();
  assert.equal(d.ms, 800);
  assert.deepEqual(d.update('card-1', 0), { target: 'card-1', progress: 0, fired: false });
  assert.equal(d.update('card-1', 400).progress, 0.5);
  assert.equal(d.update('card-1', 799).fired, false);
  const hit = d.update('card-1', 800);
  assert.deepEqual([hit.progress, hit.fired], [1, true]);
  assert.equal(d.update('card-1', 2000).fired, false);
  assert.equal(d.update(null, 2100).progress, 0);
  d.update('card-1', 2200);
  assert.equal(d.update('card-1', 2700).fired, false);
  assert.equal(d.update('card-1', 3000).fired, true);
  d.update('card-2', 3200);
  assert.equal(d.update('card-2', 3600).progress, 0.5);
  d.update('card-2', 4000, { paused: true });
  assert.equal(d.update('card-2', 4100).progress, (400 + 100) / 800);

  const zone = createDwellTracker({ ms: 600 });
  zone.update('ingredients', 0);
  assert.equal(zone.update('ingredients', 599).fired, false);
  assert.equal(zone.update('ingredients', 600).fired, true);
});
