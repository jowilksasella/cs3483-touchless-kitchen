// Touchless Kitchen Interface — gesture recognition core (PURE, Node-testable).
//
// Input:  one frame per call, as produced by ml5.handPose + the engine:
//   { t: ms, hands: [{ keypoints: [{x,y}] x21 (video pixels), handedness? }], videoW, videoH }
// Output: an array of events (often just one 'cursor' event):
//   { type:'cursor', x, y, visible, busy, grabbing, pinching, t }  every frame, x/y in 0..1 screen space
//   { type:'hand',   present, t }                          on change (absence debounced by lostMs)
//   { type:'grab', x, y, t } / { type:'release', t }       closed fist (edge-triggered) / reopened;
//                                                           x/y = cursor BEFORE the hand started closing
//   { type:'swipe',  dir:'left'|'right', t }               fast horizontal palm motion
//   { type:'pinch',  dir:'up'|'down', ratio, t }           thumb + index tips held together, then the
//                                                           hand moved UP (bigger) or DOWN (smaller)
//
// Cursor anchor (2026-11-29 real-webcam fix): the cursor follows the PALM CENTRE
// (mean of wrist + the four finger MCPs: kp 0,5,9,13,17), not the index tip. Closing
// a fist or pinching moves the fingertips a lot but the palm centre barely moves, so the
// cursor no longer jumps away from the target the user wanted to grab. While a pinch is
// engaged the cursor is frozen (and busy, so dwell pauses).
//
// Fist vs pinch are made mutually exclusive by the INDEX TIP: a fist needs the index tip
// curled onto the palm (dist(kp8,kp9)/palm < indexCurledRatio); a pinch needs it away from
// the palm and touching the thumb tip. Other fingers may be curled or extended in a pinch.
//
// Coordinates: keypoints are expected ALREADY MIRRORED (ml5.handPose({flipped:true})
// on a createCapture(VIDEO,{flipped:true})), i.e. "as the user sees themself".
// Pass opts.mirrorInput=true if you feed raw, un-mirrored camera keypoints.
// All posture thresholds are ratios divided by palmSize = dist(kp0, kp9), so they
// do not depend on how far the hand is from the camera.
//
// Busy flag: while a swipe motion is building (palm moved > swipeBusyFrac of the
// swipe distance inside the window) or during the post-swipe cooldown, `busy` is
// true on cursor events, grab is not allowed to fire and pinch is frozen.
// The UI must pause dwell timers while busy (createDwellTracker accepts {paused}).

// MediaPipe hand landmark indices
export const KP = Object.freeze({
  WRIST: 0, THUMB_TIP: 4, INDEX_PIP: 6, INDEX_TIP: 8, MIDDLE_MCP: 9, MIDDLE_PIP: 10, MIDDLE_TIP: 12,
  RING_PIP: 14, RING_TIP: 16, PINKY_PIP: 18, PINKY_TIP: 20,
});

export const DEFAULT_GESTURE_OPTS = Object.freeze({
  alpha: 0.35, // EMA smoothing of the cursor
  activeRegion: Object.freeze({ x0: 0.15, x1: 0.85, y0: 0.15, y1: 0.75 }), // C-D ratio sub-rectangle
  lostMs: 300, // hand counted as gone after this long without detections
  mirrorInput: false,
  // grab
  grabRatio: 0.72, // mean dist(tips 8,12,16,20 -> kp9) / palmSize below this = fist
  openRatio: 0.9, // must rise above this to re-arm (hysteresis)
  grabHoldMs: 220,
  indexCurledRatio: 0.55, // dist(index tip, kp9) / palmSize below this = index curled (fist, never pinch)
  grabLookbackMs: 250, // grab selects where the cursor was this long before the fist started
  // swipe
  swipeWindowMs: 280,
  swipeMinDx: 0.24, // fraction of viewport width
  swipeAxisRatio: 2.2, // |dx| must exceed this * |dy|
  swipeCooldownMs: 900,
  swipeBusyFrac: 0.5, // motion > this * swipeMinDx inside the window = "swipe in progress"
  // pinch (thumb + index tips together, then move the hand up / down)
  pinchEngageRatio: 0.35, // dist(thumb tip, index tip) / palmSize below this = tips touching
  pinchReleaseRatio: 0.55, // must open above this to end the pinch (hysteresis)
  pinchHoldMs: 150, // touching this long before the pinch engages (anchor taken)
  pinchMoveStep: 0.06, // vertical travel (fraction of camera height) for one font step
  pinchMinIntervalMs: 300,
  extendedFactor: 1.05, // finger extended when dist(tip,wrist) > factor * dist(pip,wrist)
});

// ------------------------------------------------------------------ course helpers (p5 names)

/** p5 dist(x1,y1,x2,y2) */
export function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}
/** p5 constrain(value,min,max) */
export function constrain(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
const kdist = (a, b) => dist(a.x, a.y, b.x, b.y);

// ------------------------------------------------------------------ posture measures (exported for tests/debug)

export function palmSize(kps) {
  return kdist(kps[KP.WRIST], kps[KP.MIDDLE_MCP]);
}

/** Mean fingertip-to-palm-centre distance / palmSize. Small = fist. */
export function curlRatio(kps) {
  const p = palmSize(kps) || 1e-6;
  const c = kps[KP.MIDDLE_MCP];
  const tips = [KP.INDEX_TIP, KP.MIDDLE_TIP, KP.RING_TIP, KP.PINKY_TIP];
  return tips.reduce((s, i) => s + kdist(kps[i], c), 0) / tips.length / p;
}

/** Thumb tip to index tip / palmSize. */
export function pinchRatio(kps) {
  const p = palmSize(kps) || 1e-6;
  return kdist(kps[KP.THUMB_TIP], kps[KP.INDEX_TIP]) / p;
}

export function fingerExtended(kps, tip, pip, factor = DEFAULT_GESTURE_OPTS.extendedFactor) {
  const w = kps[KP.WRIST];
  return kdist(kps[tip], w) > factor * kdist(kps[pip], w);
}

/** Index tip to palm centre (kp9) / palmSize. Small = index curled into the palm. */
export function indexReach(kps) {
  const p = palmSize(kps) || 1e-6;
  return kdist(kps[KP.INDEX_TIP], kps[KP.MIDDLE_MCP]) / p;
}

/** Pinch posture = thumb and index tips touching while the index is NOT curled into the palm. */
export function pinchPosture(kps, opts = DEFAULT_GESTURE_OPTS) {
  return pinchRatio(kps) < opts.pinchEngageRatio && indexReach(kps) >= opts.indexCurledRatio;
}

/** Palm centre = mean of wrist and the four finger MCP joints (stable while fingers move). */
export function palmCentre(kps) {
  const ids = [0, 5, 9, 13, 17];
  return { x: ids.reduce((s, i) => s + kps[i].x, 0) / ids.length, y: ids.reduce((s, i) => s + kps[i].y, 0) / ids.length };
}

// ------------------------------------------------------------------ core

export function createGestureCore(userOpts = {}) {
  const o = {
    ...DEFAULT_GESTURE_OPTS,
    ...userOpts,
    activeRegion: { ...DEFAULT_GESTURE_OPTS.activeRegion, ...(userOpts.activeRegion || {}) },
  };
  const R = o.activeRegion;

  let lastSeen = -Infinity;
  let present = false;
  let cursor = null; // {x,y} smoothed, clamped
  // grab
  let armed = false; // becomes true once an open hand has been seen
  let grabbing = false;
  let fistSince = null;
  // swipe
  let win = []; // [{t,x,y}]
  let cooldownUntil = -Infinity;
  let history = []; // [{t,x,y}] recent cursor positions (for grab lookback)
  // pinch
  let touchSince = null; // tips touching since
  let pinching = false; // engaged
  let anchorY = null; // camera-space y of the pinch point when engaged / after each step
  let lastPinchAt = -Infinity;

  const toScreen = (nx, ny) => ({ x: (nx - R.x0) / (R.x1 - R.x0), y: (ny - R.y0) / (R.y1 - R.y0) });

  function resetHandState(events, t) {
    if (grabbing) events.push({ type: 'release', t });
    grabbing = false;
    armed = false;
    fistSince = null;
    win = [];
    history = [];
    touchSince = null;
    pinching = false;
    anchorY = null;
  }

  /** Cursor position `ms` before time t (oldest sample if history is shorter). */
  function cursorAt(t) {
    let best = history[0];
    for (const h of history) { if (h.t <= t) best = h; else break; }
    return best ?? cursor;
  }

  function update(frame) {
    const t = Number(frame?.t) || 0;
    const events = [];
    const hand = frame?.hands?.[0];
    const kps = hand?.keypoints;
    const ok = Array.isArray(kps) && kps.length >= 21 && frame.videoW > 0 && frame.videoH > 0;

    if (!ok) {
      const gone = t - lastSeen > o.lostMs;
      if (gone && present) {
        present = false;
        resetHandState(events, t);
        events.push({ type: 'hand', present: false, t });
        cursor = null;
      }
      events.push({ type: 'cursor', x: cursor?.x ?? 0.5, y: cursor?.y ?? 0.5, visible: !gone && cursor != null, busy: false, grabbing, pinching, t });
      return events;
    }

    // ---- normalise to 0..1 camera space (mirrored view), then to screen via C-D region
    const W = frame.videoW;
    const H = frame.videoH;
    const nk = kps.map((k) => ({ x: o.mirrorInput ? 1 - k.x / W : k.x / W, y: k.y / H }));
    // Ratios are computed in pixel space so a non-square video does not skew them.
    const pk = nk.map((k) => ({ x: k.x * W, y: k.y * H }));

    lastSeen = t;
    if (!present) {
      present = true;
      cursor = null;
      events.push({ type: 'hand', present: true, t });
    }

    // ---- posture
    const curl = curlRatio(pk);
    const reach = indexReach(pk);
    const indexCurled = reach < o.indexCurledRatio;
    const isFist = curl < o.grabRatio && indexCurled;
    const isOpen = curl > o.openRatio;
    const pr = pinchRatio(pk);
    const touching = !indexCurled && pr < o.pinchEngageRatio;
    const pinchOpen = indexCurled || pr > o.pinchReleaseRatio;

    // ---- cursor (palm centre), EMA + clamp; frozen while a pinch is engaged
    if (!pinching) {
      const pc = palmCentre(nk);
      const c = toScreen(pc.x, pc.y);
      const tx = constrain(c.x, 0, 1);
      const ty = constrain(c.y, 0, 1);
      cursor = cursor ? { x: cursor.x + o.alpha * (tx - cursor.x), y: cursor.y + o.alpha * (ty - cursor.y) } : { x: tx, y: ty };
    }
    history.push({ t, x: cursor.x, y: cursor.y });
    while (history.length && t - history[0].t > 1000) history.shift();

    // ---- swipe (palm centre kp9, unclamped screen space)
    const palm = toScreen(nk[KP.MIDDLE_MCP].x, nk[KP.MIDDLE_MCP].y);
    let swipeBusy = false;
    if (t < cooldownUntil) {
      win = [];
      swipeBusy = true;
    } else {
      win.push({ t, x: palm.x, y: palm.y });
      while (win.length && t - win[0].t > o.swipeWindowMs) win.shift();
      const first = win[0];
      const dx = palm.x - first.x;
      const dy = palm.y - first.y;
      if (Math.abs(dx) > o.swipeBusyFrac * o.swipeMinDx) swipeBusy = true;
      if (!isFist && !grabbing && !pinching && Math.abs(dx) > o.swipeMinDx && Math.abs(dx) > o.swipeAxisRatio * Math.abs(dy)) {
        events.push({ type: 'swipe', dir: dx > 0 ? 'right' : 'left', t });
        cooldownUntil = t + o.swipeCooldownMs;
        win = [];
        swipeBusy = true;
        fistSince = null;
        touchSince = null;
      }
    }

    // ---- grab / release
    if (isOpen) armed = true;
    if (grabbing) {
      if (isOpen) {
        grabbing = false;
        events.push({ type: 'release', t });
      }
    } else if (isFist && armed && !swipeBusy && !pinching) {
      if (fistSince == null) fistSince = t;
      if (t - fistSince >= o.grabHoldMs) {
        grabbing = true;
        armed = false;
        // select where the cursor was before the hand started closing
        const at = cursorAt(fistSince - o.grabLookbackMs);
        fistSince = null;
        events.push({ type: 'grab', x: at.x, y: at.y, t });
      }
    } else {
      fistSince = null;
    }

    // ---- pinch: tips together, then move the hand up (bigger) / down (smaller)
    const pinchY = (nk[KP.THUMB_TIP].y + nk[KP.INDEX_TIP].y) / 2; // camera space, 0 = top
    if (grabbing || swipeBusy) {
      touchSince = null;
      pinching = false;
      anchorY = null;
    } else if (!pinching) {
      if (touching) {
        if (touchSince == null) touchSince = t;
        if (t - touchSince >= o.pinchHoldMs) { pinching = true; anchorY = pinchY; }
      } else {
        touchSince = null;
      }
    } else if (pinchOpen) {
      pinching = false;
      touchSince = null;
      anchorY = null;
    } else {
      const d = anchorY - pinchY; // > 0 = hand moved up
      if (Math.abs(d) >= o.pinchMoveStep && t - lastPinchAt >= o.pinchMinIntervalMs) {
        events.push({ type: 'pinch', dir: d > 0 ? 'up' : 'down', ratio: pr, t });
        lastPinchAt = t;
        anchorY = pinchY;
      }
    }

    events.push({ type: 'cursor', x: cursor.x, y: cursor.y, visible: true, busy: swipeBusy || pinching, grabbing, pinching, t });
    return events;
  }

  function reset() {
    lastSeen = -Infinity;
    present = false;
    cursor = null;
    resetHandState([], 0);
    cooldownUntil = -Infinity;
    lastPinchAt = -Infinity;
  }

  return { update, reset, opts: o };
}

// ------------------------------------------------------------------ dwell

/**
 * Dwell-to-select timer. update(targetId|null, t, {paused}) ->
 * { target, progress 0..1, fired } where fired is true exactly once per entry.
 * Leaving the target (or null) resets progress. paused=true freezes progress
 * (used while the gesture core reports busy, i.e. mid-swipe).
 */
export function createDwellTracker({ ms = 900 } = {}) {
  let target = null;
  let elapsed = 0;
  let lastT = null;
  let done = false;

  function update(id, t, { paused = false } = {}) {
    const now = Number(t) || 0;
    if (id == null) {
      target = null; elapsed = 0; lastT = now; done = false;
      return { target: null, progress: 0, fired: false };
    }
    if (id !== target) {
      target = id; elapsed = 0; lastT = now; done = false;
      return { target, progress: 0, fired: false };
    }
    if (!paused && lastT != null) elapsed += Math.max(0, now - lastT);
    lastT = now;
    const progress = Math.min(1, elapsed / ms);
    let fired = false;
    if (progress >= 1 && !done) { done = true; fired = true; }
    return { target, progress, fired };
  }

  function reset() {
    target = null; elapsed = 0; lastT = null; done = false;
  }

  return { update, reset, get ms() { return ms; } };
}
