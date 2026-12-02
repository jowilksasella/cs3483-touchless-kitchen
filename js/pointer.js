// Touchless Kitchen Interface — hand-cursor hit-testing, dwell and grab (browser).
//
// Consumes gesture_core cursor events (x/y 0..1, mirrored, "as the user sees
// themself") and maps them onto the tablet SCREEN element, not the window.
//
// Target convention (shared by all variants):
//   any element inside the screen with [data-gesture] is a target;
//   [data-dwell="600"] overrides the 900 ms dwell (hot zones);
//   [data-key] gives a stable identity across re-renders (else gesture+args).
// Hit test: document.elementFromPoint first, then every target's rect grown by
// PAD px (Fitts: invisible padding), nearest centre wins.
// Activation = el.click() while `activeSource` is set, so the app's single
// delegated click handler dispatches the action with source 'gesture'/'sim'.
// Midas-touch guard: after an activation (or a screen change) dwell is
// suspended until the cursor has moved LOCK_MOVE of the screen away.

import { createDwellTracker } from './gesture_core.js';

const PAD = 12; // px of invisible padding around every target
const LOCK_MOVE = 0.03; // normalised distance the cursor must travel after a fire
const RING_C = 2 * Math.PI * 25; // circumference of the ring circle (r = 25)

export function targetKey(el) {
  return el?.dataset?.key || `${el?.dataset?.gesture ?? ''}|${el?.dataset?.args ?? ''}`;
}

export function createPointer({ screenEl, cursorEl, onActivate, onGrabMiss } = {}) {
  const ringEl = cursorEl?.querySelector('.cursor-ring-fg');
  const trackers = new Map(); // dwell ms -> tracker
  let cursor = null; // last cursor event {x,y,visible,busy,grabbing,simulated}
  let hoverEl = null;
  let raf = 0;
  let lock = null; // {x,y} while suspended
  let activeSource = null;
  let lastFire = null;

  const trackerFor = (ms) => {
    if (!trackers.has(ms)) trackers.set(ms, createDwellTracker({ ms }));
    return trackers.get(ms);
  };

  function toPx(c) {
    const r = screenEl.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, c.x));
    const y = Math.min(1, Math.max(0, c.y));
    return { px: r.left + x * r.width, py: r.top + y * r.height, rect: r };
  }

  function usable(el) {
    if (!el || !screenEl.contains(el) || el.closest('[hidden]')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  /** Target under (px,py) with PAD px of slack; null if none. */
  function hitTest(px, py) {
    const direct = document.elementFromPoint(px, py)?.closest?.('[data-gesture]');
    if (direct && usable(direct)) return direct;
    let best = null;
    let bestD = Infinity;
    for (const el of screenEl.querySelectorAll('[data-gesture]')) {
      if (!usable(el)) continue;
      const r = el.getBoundingClientRect();
      if (px < r.left - PAD || px > r.right + PAD || py < r.top - PAD || py > r.bottom + PAD) continue;
      const d = Math.hypot(px - (r.left + r.width / 2), py - (r.top + r.height / 2));
      if (d < bestD) { bestD = d; best = el; }
    }
    return best;
  }

  function findByKey(key) {
    for (const el of screenEl.querySelectorAll('[data-gesture]')) if (targetKey(el) === key && usable(el)) return el;
    return null;
  }

  function setHover(el) {
    if (hoverEl === el) return;
    hoverEl?.classList.remove('is-gesture-hover');
    hoverEl = el;
    hoverEl?.classList.add('is-gesture-hover');
  }

  function setRing(p) {
    if (!cursorEl) return;
    cursorEl.style.setProperty('--dwell', String(p));
    if (ringEl) ringEl.style.strokeDashoffset = String(RING_C * (1 - p));
    cursorEl.classList.toggle('is-dwelling', p > 0 && p < 1);
  }

  function activate(el, how) {
    if (!el) return false;
    const src = cursor?.simulated ? 'sim' : 'gesture';
    activeSource = src;
    try {
      el.click();
    } finally {
      activeSource = null;
    }
    lastFire = { key: targetKey(el), how, at: performance.now() };
    if (cursor) lock = { x: cursor.x, y: cursor.y };
    cursorEl?.classList.remove('is-fired');
    void cursorEl?.offsetWidth; // restart animation
    cursorEl?.classList.add('is-fired');
    try { onActivate?.(el, how, src); } catch (e) { console.error(e); }
    return true;
  }

  function frame() {
    raf = 0;
    if (!cursor || !cursor.visible) { hide(); return; }
    const { px, py } = toPx(cursor);
    if (cursorEl) {
      cursorEl.hidden = false;
      cursorEl.style.transform = `translate(${px}px, ${py}px)`;
      cursorEl.classList.toggle('is-closing', Boolean(cursor.closing));
      cursorEl.classList.toggle('is-grabbing', Boolean(cursor.grabbing));
      cursorEl.classList.toggle('is-pinching', Boolean(cursor.pinching));
      cursorEl.classList.toggle('is-busy', Boolean(cursor.busy));
    }
    if (lock && Math.hypot(cursor.x - lock.x, cursor.y - lock.y) > LOCK_MOVE) lock = null;
    const el = hitTest(px, py);
    setHover(el);
    const t = performance.now();
    const ms = el ? Number(el.dataset.dwell) || 900 : 900;
    for (const [k, tr] of trackers) if (k !== ms) tr.update(null, t);
    let progress = 0;
    if (el && !lock) {
      const key = targetKey(el);
      const res = trackerFor(ms).update(key, t, { paused: Boolean(cursor.busy) });
      progress = res.progress;
      if (res.fired) {
        const fresh = findByKey(key) ?? el;
        setRing(1);
        activate(fresh, 'dwell');
        progress = 0;
      }
    } else {
      trackerFor(ms).update(null, t);
    }
    cursorEl?.classList.toggle('is-locked', Boolean(el && lock));
    setRing(progress);
    raf = requestAnimationFrame(frame);
  }

  function hide() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    setHover(null);
    setRing(0);
    for (const tr of trackers.values()) tr.reset();
    if (cursorEl) cursorEl.hidden = true;
  }

  return {
    /** gesture 'cursor' event */
    update(ev) {
      cursor = { ...ev };
      if (!cursor.visible) { hide(); return; }
      if (!raf) raf = requestAnimationFrame(frame);
    },
    /** gesture 'grab' event: instant select of the hovered target */
    grab(ev) {
      if (!cursor?.visible) { onGrabMiss?.('no-cursor'); return false; }
      // Use the position the gesture core reports (where the cursor was BEFORE the
      // hand started closing), so the fist motion itself cannot move the selection.
      const at = ev && Number.isFinite(ev.x) && Number.isFinite(ev.y) ? { x: ev.x, y: ev.y } : cursor;
      const { px, py } = toPx(at);
      const el = hitTest(px, py);
      if (!el) { onGrabMiss?.('no-target'); return false; }
      return activate(el, 'grab');
    },
    release() { /* nothing to do: grab is edge-triggered */ },
    /** Suspend dwell until the cursor moves (call on screen changes). */
    lock() { if (cursor) lock = { x: cursor.x, y: cursor.y }; },
    hide() { cursor = null; hide(); },
    hitTest,
    get activeSource() { return activeSource; },
    get hoverKey() { return hoverEl ? targetKey(hoverEl) : null; },
    get hovering() { return hoverEl; },
    get cursor() { return cursor; },
    get lastFire() { return lastFire; },
  };
}
