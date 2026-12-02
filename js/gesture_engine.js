// Touchless Kitchen Interface — hand-tracking adapter (browser).
//
// p5.js (instance mode) draws a small mirrored camera PiP with the 21-keypoint
// skeleton; ml5.handPose produces keypoints which are fed to the pure
// gesture_core, whose events are forwarded to onEvent. Course pattern
// (CS3483 Handpose.pdf p.2–5): handPose = ml5.handPose(options);
// handPose.detectStart(video, gotResults). Here options = {flipped:false, maxHands:1}
// on a raw createCapture(VIDEO, {flipped:false}). Mirroring is done ONCE, explicitly and
// under our control: the PiP is drawn with translate+scale(-1,1), and gesture_core gets
// mirrorInput:true (x -> 1 - x). Relying on p5's and ml5's own `flipped` options flipped
// the view twice on a real webcam (user-reported 2026-11-29: right hand shown on the left,
// moving the hand left fired "previous"), so neither library flips anything any more.
//
// Library loading order (only if window.p5 / window.ml5 are not already present):
//   1. local  vendor/p5.min.js (p5 1.11.13), vendor/ml5.min.js (ml5 1.4.0)
//   2. CDN    cdn.jsdelivr.net p5@1.11.13, unpkg.com ml5@1.4.0
// p5 is loaded before ml5 (ml5 detects p5 at load time). The handPose MODEL
// WEIGHTS are always downloaded at runtime from tfhub.dev / kaggle (not vendored).
//
// Never throws on missing camera / denied permission / model failure: status
// becomes 'no-camera' | 'denied' | 'model-error' and simulate() keeps working.

import { createGestureCore, curlRatio, otherFingersCurl, pinchRatio, palmSize, pinchPosture } from './gesture_core.js';

export const GESTURE_STATUSES = Object.freeze(['loading', 'ready', 'tracking', 'no-camera', 'denied', 'model-error', 'stopped']);

const P5_VERSION = '1.11.13';
const ML5_VERSION = '1.4.0';
const LIBS = {
  p5: {
    global: 'p5',
    urls: [new URL('../vendor/p5.min.js', import.meta.url).href, `https://cdn.jsdelivr.net/npm/p5@${P5_VERSION}/lib/p5.min.js`],
  },
  ml5: {
    global: 'ml5',
    urls: [new URL('../vendor/ml5.min.js', import.meta.url).href, `https://unpkg.com/ml5@${ML5_VERSION}/dist/ml5.min.js`],
  },
};
const SCRIPT_TIMEOUT_MS = 20000;
const MODEL_TIMEOUT_MS = 45000;

// MediaPipe hand skeleton
const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

const STATUS_TEXT = {
  loading: 'Camera: starting…',
  ready: 'Camera: show your hand',
  tracking: 'Camera: hand detected',
  'no-camera': 'Camera: not found',
  denied: 'Camera: permission denied',
  'model-error': 'Camera: hand model failed',
  stopped: 'Camera: off',
};

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    const timer = setTimeout(() => { s.remove(); reject(new Error(`timeout loading ${src}`)); }, SCRIPT_TIMEOUT_MS);
    s.onload = () => { clearTimeout(timer); resolve(src); };
    s.onerror = () => { clearTimeout(timer); s.remove(); reject(new Error(`failed to load ${src}`)); };
    document.head.appendChild(s);
  });
}

async function ensureLib({ global, urls }) {
  if (window[global]) return 'preloaded';
  let lastErr = null;
  for (const url of urls) {
    try {
      await loadScript(url);
      if (window[global]) return url;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error(`${global} unavailable`);
}

/** Load p5 then ml5. Resolves to {p5, ml5} sources; rejects if either is unavailable. */
export async function loadGestureLibraries() {
  const p5 = await ensureLib(LIBS.p5);
  const ml5 = await ensureLib(LIBS.ml5);
  return { p5, ml5 };
}

const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms)),
]);

/**
 * @param {{container: HTMLElement, onEvent?:(ev)=>void, onStatus?:(status, message)=>void,
 *          opts?: {width?:number, height?:number, debug?:boolean, core?:object, autoLoad?:boolean}}} args
 */
export async function createGestureEngine({ container, onEvent, onStatus, opts = {} } = {}) {
  const W = opts.width ?? 240;
  const H = opts.height ?? 180;
  // Raw (un-mirrored) keypoints in; the core mirrors them so motion matches a mirror view.
  const core = createGestureCore({ mirrorInput: true, ...(opts.core ?? {}) });
  let status = 'stopped';
  let message = '';
  let debug = Boolean(opts.debug);
  let libs = null;
  let libError = null;
  let p5inst = null;
  let video = null;
  let model = null;
  let latest = []; // last ml5 results (mirrored keypoints, video px)
  let lastCursor = null;
  let lastMetrics = null;
  let startToken = 0;
  let modelPromise = null;

  const setStatus = (s, msg = '') => {
    if (s === status && msg === message) return;
    status = s;
    message = msg;
    try { onStatus?.(s, msg); } catch (e) { console.error(e); }
  };
  const emit = (ev) => {
    if (ev.type === 'cursor') lastCursor = ev;
    try { onEvent?.(ev); } catch (e) { console.error(e); }
  };

  // Library loading happens up-front (vendor first, CDN fallback) but never throws.
  if (opts.autoLoad !== false && typeof window !== 'undefined') {
    try {
      libs = await loadGestureLibraries();
    } catch (e) {
      libError = e;
    }
  }

  function videoSize() {
    const el = video?.elt;
    return { w: el?.videoWidth || video?.width || 640, h: el?.videoHeight || video?.height || 480 };
  }

  function onResults(results) {
    latest = Array.isArray(results) ? results : [];
    const { w, h } = videoSize();
    const frame = { t: performance.now(), hands: latest, videoW: w, videoH: h };
    let events = [];
    try {
      events = core.update(frame);
    } catch (e) {
      console.error('gesture core', e);
    }
    const k = latest[0]?.keypoints;
    lastMetrics = k && k.length >= 21
      ? { palm: palmSize(k), curl: curlRatio(k), other: otherFingersCurl(k), pinch: pinchRatio(k), pinchPose: pinchPosture(k) }
      : null;
    for (const ev of events) {
      if (ev.type === 'hand') setStatus(ev.present ? 'tracking' : 'ready');
      emit(ev);
    }
  }

  function sketch(p) {
    p.setup = () => {
      p.createCanvas(W, H);
      p.pixelDensity(1);
      p.frameRate(30);
      p.textFont('Segoe UI, sans-serif');
    };
    p.draw = () => {
      p.background(34);
      const ready = video && video.loadedmetadata;
      // Mirror the raw video AND the raw keypoints together (selfie view): the user's
      // right hand appears on the right, and moving it left moves it left on screen.
      p.push();
      p.translate(W, 0);
      p.scale(-1, 1);
      if (ready) p.image(video, 0, 0, W, H);
      const { w, h } = videoSize();
      const sx = W / w;
      const sy = H / h;
      const hand = latest[0];
      if (hand?.keypoints?.length >= 21) {
        const k = hand.keypoints;
        p.stroke(255, 232, 220);
        p.strokeWeight(2);
        for (const [a, b] of HAND_CONNECTIONS) p.line(k[a].x * sx, k[a].y * sy, k[b].x * sx, k[b].y * sy);
        p.noStroke();
        for (let j = 0; j < k.length; j++) {
          if (j === 8) p.fill(217, 72, 15); else p.fill(255);
          p.circle(k[j].x * sx, k[j].y * sy, j === 8 ? 9 : 5);
        }
      }
      p.pop();
      // status strip
      p.noStroke();
      p.fill(0, 160);
      p.rect(0, H - 22, W, 22);
      p.fill(status === 'tracking' ? p.color(255, 232, 220) : 255);
      p.textSize(12);
      p.textAlign(p.LEFT, p.CENTER);
      p.text(STATUS_TEXT[status] ?? status, 6, H - 11);
      if (debug) {
        p.fill(0, 160);
        p.rect(0, 0, W, 34);
        p.fill(255);
        p.textSize(10);
        const m = lastMetrics;
        const c = lastCursor;
        p.text(m ? `curl ${m.curl.toFixed(2)} oth ${m.other.toFixed(2)} pin ${m.pinch.toFixed(2)} ${m.pinchPose ? 'P' : '-'}` : 'no hand', 6, 9);
        p.text(c ? `cur ${c.x.toFixed(2)},${c.y.toFixed(2)} ${c.closing ? 'LOCK' : ''} ${c.grabbing ? 'GRAB' : ''} ${c.pinching ? 'PINCH' : ''} ${c.busy && !c.closing && !c.pinching ? 'SWIPE' : ''}` : '', 6, 24);
      }
    };
  }

  /**
   * Course pattern: handPose = ml5.handPose(options) ... handPose.detectStart(video, cb).
   * ml5 1.4.0 returns the model object synchronously (loading in the background,
   * `.ready` resolves when done) when p5 1.x is on the page, or a Promise when it
   * is not. Both are awaited here so detectStart() never runs on an unloaded model.
   */
  async function loadModel() {
    const m = window.ml5.handPose({ flipped: false, maxHands: 1 });
    if (m && typeof m.then === 'function') return m;
    if (m?.ready) await m.ready;
    return m;
  }

  async function probeCamera(token) {
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia) return { status: 'no-camera', message: 'This browser cannot access a camera (needs https or localhost)' };
    // A permission prompt the user has not answered yet keeps this pending; say so.
    const nag = setTimeout(() => {
      if (token === startToken) setStatus('loading', 'Waiting for camera permission — click "Allow" in the address bar');
    }, 3000);
    try {
      const stream = await md.getUserMedia({ video: true, audio: false });
      stream.getTracks().forEach((t) => t.stop());
      return null;
    } catch (e) {
      const name = e?.name || '';
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        return { status: 'denied', message: 'Camera permission denied — allow it in the address bar, or use the simulated gesture buttons' };
      }
      if (name === 'NotReadableError' || name === 'TrackStartError') {
        return { status: 'no-camera', message: 'Camera is busy in another app (Teams/Zoom?) — close it and retry' };
      }
      return { status: 'no-camera', message: `No camera found (${name || e?.message || 'unknown'}) — use the simulated gesture buttons` };
    } finally {
      clearTimeout(nag);
    }
  }

  let inFlight = null;
  /** Idempotent: a second call while starting returns the same promise; while running it is a no-op. */
  function start() {
    if (inFlight) return inFlight;
    if (p5inst) return Promise.resolve(status);
    const p = doStart().finally(() => { if (inFlight === p) inFlight = null; });
    inFlight = p;
    return p;
  }

  async function doStart() {
    const token = ++startToken;
    setStatus('loading', 'Starting camera');
    if (!libs) {
      try { libs = await loadGestureLibraries(); libError = null; } catch (e) { libError = e; }
    }
    if (!libs || !window.p5 || !window.ml5) {
      setStatus('model-error', `Hand-tracking library failed to load (${libError?.message ?? 'unknown'}) — use the simulated gesture buttons`);
      return status;
    }
    const camErr = await probeCamera(token);
    if (token !== startToken) return status;
    if (camErr) {
      setStatus(camErr.status, camErr.message);
      return status;
    }
    // Start the model download BEFORE creating the p5 instance: ml5 wraps
    // ml5.handPose() in a p5-preload helper once a p5 instance exists, and that
    // helper leaves a rejected `.ready` unhandled (console "Uncaught (in promise)").
    // The model promise is cached, so stop() + start() does not download again.
    if (!modelPromise) {
      const mp = loadModel();
      modelPromise = mp;
      mp.catch(() => { if (modelPromise === mp) modelPromise = null; }); // marks it handled; allows a retry
    }
    const pendingModel = modelPromise;
    try {
      p5inst = new window.p5(sketch, container);
      await new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('camera stream timed out')), 15000);
        video = p5inst.createCapture(p5inst.VIDEO, { flipped: false }, () => { clearTimeout(t); resolve(); });
        video.hide();
      });
    } catch (e) {
      if (token !== startToken) return status;
      teardown();
      setStatus('no-camera', `Camera could not start: ${e?.message ?? e}`);
      return status;
    }
    if (token !== startToken) return status;
    setStatus('loading', 'Loading hand model (downloads from the internet the first time)');
    try {
      const m = await withTimeout(pendingModel, MODEL_TIMEOUT_MS, 'hand model');
      if (!m?.detectStart) throw new Error('handPose returned no model');
      if (token !== startToken) return status; // stop() ran meanwhile
      model = m;
      model.detectStart(video, onResults);
      setStatus('ready', 'Show your open hand to the camera');
    } catch (e) {
      if (token !== startToken) return status;
      modelPromise = null;
      setStatus('model-error', `Hand model failed to load (${e?.message ?? e}) — check the internet/VPN, or use the simulated gesture buttons`);
    }
    return status;
  }

  function teardown() {
    try { model?.detectStop?.(); } catch { /* ignore */ } // model object itself is kept (cached)
    try { video?.elt?.srcObject?.getTracks?.().forEach((t) => t.stop()); } catch { /* ignore */ }
    try { video?.remove?.(); } catch { /* ignore */ }
    try { p5inst?.remove?.(); } catch { /* ignore */ }
    model = null;
    video = null;
    p5inst = null;
    latest = [];
  }

  function stop() {
    startToken += 1;
    inFlight = null;
    teardown();
    core.reset();
    setStatus('stopped', '');
  }

  /** Inject an event with the same shape the core produces (demo buttons, keyboard, tests). */
  function simulate(event) {
    if (!event || typeof event.type !== 'string') return null;
    const ev = { ...event, t: Number.isFinite(event.t) ? event.t : (typeof performance !== 'undefined' ? performance.now() : Date.now()), simulated: true };
    if (ev.type === 'cursor') {
      ev.visible = ev.visible ?? true;
      ev.busy = ev.busy ?? false;
      ev.grabbing = ev.grabbing ?? false;
    }
    if (ev.type === 'grab' && lastCursor && ev.x == null) { ev.x = lastCursor.x; ev.y = lastCursor.y; }
    emit(ev);
    return ev;
  }

  return {
    start,
    stop,
    simulate,
    setDebug(b) { debug = Boolean(b); },
    get status() { return status; },
    get message() { return message; },
    get libraries() { return libs; },
    get metrics() { return lastMetrics; },
  };
}
