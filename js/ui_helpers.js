// Touchless Kitchen Interface — shared, DOM-free view helpers.
//
// Passed to every variant view as `helpers` (see app.js / HANDOFF ADR "view
// interface"). Everything here returns strings so views can build markup with
// template literals; nothing touches the store.

import { COMMANDS_BY_SCREEN, CLOSURE_COMMANDS } from './voice_parser.js';
import { RECIPES, getRecipe } from './recipes.js';
import { FONT_LEVELS, formatDuration } from './state.js';
import { t, gloss, trLabel, trDuration, isZh } from './i18n.js';

/** Escape text for HTML element content and double-quoted attributes. */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** "04:32" (m:ss under an hour, h:mm:ss above). Rounds up so 0.2 s left shows 00:01. */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Attributes that make an element a gesture/voice/touch target.
 *   type  : state.js action type ('NEXT_STEP') or an app command ('app:mic')
 *   args  : extra action fields, serialised to data-args JSON
 *   dwell : dwell time in ms (default 900; 600 for low-risk hot zones)
 *   key   : stable identity across re-renders (default = type + args)
 */
export function gestureAttrs(type, args = null, { dwell, key } = {}) {
  let s = ` data-gesture="${esc(type)}"`;
  if (args && Object.keys(args).length) s += ` data-args="${esc(JSON.stringify(args))}"`;
  if (dwell) s += ` data-dwell="${Number(dwell)}"`;
  if (key) s += ` data-key="${esc(key)}"`;
  return s;
}

// Minimal stroke icons (24x24, currentColor). Icons always sit next to text.
const P = {
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  repeat: '<path d="M4 12a8 8 0 0 1 14-5.3L20 8M20 4v4h-4M20 12a8 8 0 0 1-14 5.3L4 16M4 20v-4h4"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  star: '<path d="M12 3l2.8 5.9 6.2.8-4.6 4.3 1.2 6.2L12 17.2 6.4 20.2l1.2-6.2L3 9.7l6.2-.8z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
  home: '<path d="M3 11l9-7 9 7M5 10v10h14V10"/>',
  hand: '<path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 8-7 8-3 0-4.5-2-6-5l-1.3-2.6a1.5 1.5 0 0 1 2.6-1.4L8 14"/>',
  camera: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7l2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
};

export function icon(name, cls = '') {
  const body = P[name] ?? P.info;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

/**
 * One voice command for a cheat sheet. English mode: as before (`quote` adds “ ”).
 * Chinese mode: always the English phrase in quotes (it is what the user says —
 * recognition stays en-US) followed by a short Chinese gloss.
 */
export function sayCmd(cmd, { quote = false } = {}) {
  const g = gloss(cmd);
  if (!g) return quote ? `“${esc(cmd)}”` : esc(cmd);
  return `<span class="say-en">“${esc(cmd)}”</span><span class="say-gloss" lang="zh-Hant">${esc(g)}</span>`;
}

/** The helpers object every view receives (app.js adds a few runtime getters). */
export const baseHelpers = Object.freeze({
  esc, formatClock, gestureAttrs, icon,
  formatDuration: (ms) => trDuration(formatDuration(ms)),
  COMMANDS_BY_SCREEN, CLOSURE_COMMANDS, RECIPES, getRecipe, FONT_LEVELS,
  t, sayCmd, trLabel, isZh,
});
