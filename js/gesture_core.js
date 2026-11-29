// Touchless Kitchen Interface — gesture recognition core (PURE, Node-testable).
//
// Input:  one frame per call, as produced by ml5.handPose + the engine:
//   { t: ms, hands: [{ keypoints: [{x,y}] x21 (video pixels), handedness? }], videoW, videoH }
// Output: an array of events (often just one 'cursor' event):
//   { type:'cursor', x, y, visible, busy, grabbing, t }   every frame, x/y in 0..1 screen space
//   { type:'hand',   present, t }                          on change (absence debounced by lostMs)
//   { type:'grab', x, y, t } / { type:'release', t }       closed fist (edge-triggered) / reopened
//   { type:'swipe',  dir:'left'|'right', t }               fast horizontal palm motion
//   { type:'pinch',  dir:'up'|'down', ratio, t }           thumb–index spread / close (zoom);
//                                                           starts from an engaged pinch (tips touching)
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
  // swipe
  swipeWindowMs: 280,
  swipeMinDx: 0.24, // fraction of viewport width
  swipeAxisRatio: 2.2, // |dx| must exceed this * |dy|
  swipeCooldownMs: 900,
  swipeBusyFrac: 0.5, // motion > this * swipeMinDx inside the window = "swipe in progress"
  // pinch
  pinchHoldMs: 250, // engaged pinch held this long before the first baseline is taken
  pinchEngageRatio: 0.45, // first baseline only while thumb & index are (nearly) touching
  pinchDeadzone: 0.08,
  pinchStep: 0.25,
  pinchMinIntervalMs: 450,
  pinchConfirmMs: 100, // threshold crossing must persist this long with posture intact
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

/** Pinch posture = ring AND pinky extended (so it can never be a fist). */
export function pinchPosture(kps, factor) {
  return fingerExtended(kps, KP.RING_TIP, KP.RING_PIP, factor) && fingerExtended(kps, KP.PINKY_TIP, KP.PINKY_PIP, factor);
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
  // pinch
  let postureSince = null;
  let baseline = null;
  let lastPinchAt = -Infinity;
  let candidate = null; // {dir, since}

  const toScreen = (nx, ny) => ({ x: (nx - R.x0) / (R.x1 - R.x0), y: (ny - R.y0) / (R.y1 - R.y0) });

  function resetHandState(events, t) {
    if (grabbing) events.push({ type: 'release', t });
    grabbing = false;
    armed = false;
    fistSince = null;
    win = [];
    postureSince = null;
    baseline = null;
    candidate = null;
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
      events.push({ type: 'cursor', x: cursor?.x ?? 0.5, y: cursor?.y ?? 0.5, visible: !gone && cursor != null, busy: false, grabbing, t });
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

    // ---- cursor (index tip), EMA + clamp
    const tip = toScreen(nk[KP.INDEX_TIP].x, nk[KP.INDEX_TIP].y);
    const tx = constrain(tip.x, 0, 1);
    const ty = constrain(tip.y, 0, 1);
    cursor = cursor ? { x: cursor.x + o.alpha * (tx - cursor.x), y: cursor.y + o.alpha * (ty - cursor.y) } : { x: tx, y: ty };

    // ---- posture
    const curl = curlRatio(pk);
    const isFist = curl < o.grabRatio;
    const isOpen = curl > o.openRatio;
    const pinchPose = !isFist && pinchPosture(pk, o.extendedFactor);
    const pr = pinchRatio(pk);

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
      if (!isFist && !grabbing && Math.abs(dx) > o.swipeMinDx && Math.abs(dx) > o.swipeAxisRatio * Math.abs(dy)) {
        events.push({ type: 'swipe', dir: dx > 0 ? 'right' : 'left', t });
        cooldownUntil = t + o.swipeCooldownMs;
        win = [];
        swipeBusy = true;
        fistSince = null;
        candidate = null;
        baseline = null;
        postureSince = null;
      }
    }

    // ---- grab / release
    if (isOpen) armed = true;
    if (grabbing) {
      if (isOpen) {
        grabbing = false;
        events.push({ type: 'release', t });
      }
    } else if (isFist && armed && !swipeBusy) {
      if (fistSince == null) fistSince = t;
      if (t - fistSince >= o.grabHoldMs) {
        grabbing = true;
        armed = false;
        fistSince = null;
        events.push({ type: 'grab', x: cursor.x, y: cursor.y, t });
      }
    } else {
      fistSince = null;
    }

    // ---- pinch zoom
    if (pinchPose && !grabbing) {
      if (postureSince == null) postureSince = t;
      if (swipeBusy) {
        baseline = null; // re-baseline after the motion settles
        candidate = null;
        postureSince = t;
      } else if (baseline == null) {
        // An open hand also has ring+pinky extended, so the FIRST baseline needs an
        // engaged pinch (thumb near index). Otherwise relaxing the thumb of an open
        // hand would read as "pinch down". Later baselines follow each emit.
        if (pr >= o.pinchEngageRatio) postureSince = t;
        else if (t - postureSince >= o.pinchHoldMs) baseline = pr;
      } else {
        const need = o.pinchDeadzone + o.pinchStep;
        const dir = pr > baseline + need ? 'up' : pr < baseline - need ? 'down' : null;
        if (!dir) candidate = null;
        else if (!candidate || candidate.dir !== dir) candidate = { dir, since: t };
        else if (t - candidate.since >= o.pinchConfirmMs && t - lastPinchAt >= o.pinchMinIntervalMs) {
          events.push({ type: 'pinch', dir, ratio: pr, t });
          lastPinchAt = t;
          baseline = pr;
          candidate = null;
        }
      }
    } else {
      postureSince = null;
      baseline = null;
      candidate = null;
    }

    events.push({ type: 'cursor', x: cursor.x, y: cursor.y, visible: true, busy: swipeBusy, grabbing, t });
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
