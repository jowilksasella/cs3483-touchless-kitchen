// Touchless Kitchen Interface — app controller (browser).
//
//   input adapters ──► semantic actions ──► state.js store ──► effects + view
//   voice_engine (Web Speech)  ┐
//   gesture_engine (ml5)       ├─► dispatch(action, source) ─► reduce() ─► view.render(state, vm)
//   pointer (dwell / grab)     │                                        └► sounds, TTS, localStorage
//   mouse / touch / keyboard   ┘
//
// Variants only render: views are loaded from VARIANTS[n].view and receive
// createView({root, dispatch, helpers}). Any element with [data-gesture] is a
// target for mouse, touch, dwell and grab alike; the ONE delegated click
// handler below turns it into an action. See HANDOFF ADR 17–19.

import { createStore, reduce, initialState, derive, SCREENS } from './state.js';
import { createVoiceEngine, createTTS } from './voice_engine.js';
import { createAudioFeedback } from './audio_feedback.js';
import { createGestureEngine } from './gesture_engine.js';
import { createPointer } from './pointer.js';
import { baseHelpers, icon, esc } from './ui_helpers.js';
import { initDemoControls } from './demo_controls.js';
import {
  LANG_KEY, detectLang, setLang, getLang, htmlLang, t, trMsg, speechZh, localizeRecipe, localizeIngredient,
} from './i18n.js';
import { getRecipe } from './recipes.js';

/** Variant registry. All three stylesheets are linked in app.html (each is
 *  scoped under .vN / body.variant-N), so switching is instant and in place:
 *  the store, timers and TTS keep running; only the view module is swapped. */
export const VARIANTS = {
  1: { n: 1, name: 'Swiss Kitchen Minimal', short: 'Swiss Minimal', view: './views/variant1_view.js' },
  2: { n: 2, name: 'Culinary Editorial Flow', short: 'Editorial Flow', view: './views/variant2_view.js' },
  3: { n: 3, name: 'High-Contrast Accessibility Studio', short: 'Accessibility Studio', view: './views/variant3_view.js' },
};

const SAVED_KEY = 'touchlessKitchen.saved.v1';
const TICK_MS = 250;
/** How long a view may show the last feedback (and its Undo offer) — HANDOFF ADR 29. */
export const FEEDBACK_WINDOW_MS = 5000;
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ language (default zh; ?lang= / localStorage)
function safeStorage() { try { return window.localStorage; } catch { return null; } }
setLang(detectLang(location.search, safeStorage()));
document.documentElement.lang = htmlLang();

// ------------------------------------------------------------------ DOM
const $ = (id) => document.getElementById(id);
const body = document.body;

/** Static app.html text marked data-i18n (innerHTML) / data-i18n-attr="aria-label" — the English original is the key. */
function applyStatic() {
  for (const el of document.querySelectorAll('[data-i18n]')) {
    el.dataset.i18nEn ??= el.innerHTML.trim();
    el.innerHTML = t(el.dataset.i18nEn);
  }
  for (const el of document.querySelectorAll('[data-i18n-attr]')) {
    const attr = el.dataset.i18nAttr;
    el.dataset.i18nAttrEn ??= el.getAttribute(attr) ?? '';
    el.setAttribute(attr, t(el.dataset.i18nAttrEn));
  }
}
applyStatic();
const screenEl = $('screen');
const viewRoot = $('view-root');
const edgeEl = $('edge');
const toastEl = $('toast');
const chips = { camera: $('chip-camera'), mic: $('chip-mic'), heard: $('chip-heard'), tts: $('chip-tts') };

// ------------------------------------------------------------------ persistence
function loadSaved() {
  try {
    const v = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch { return []; }
}
function persistSaved(saved) {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(saved)); } catch { /* private mode: keep in memory */ }
}

// ------------------------------------------------------------------ runtime log (dev console + tests)
let demo = null; // demo_controls instance (set at boot)
const log = [];
function note(kind, detail) {
  log.push({ t: Date.now(), kind, detail });
  if (log.length > 400) log.splice(0, log.length - 400);
  demo?.onLog?.(kind, detail);
}

// ------------------------------------------------------------------ engines
const audio = createAudioFeedback();
const appStatus = { camera: 'loading', cameraMsg: '', mic: 'idle', micMsg: '', heard: '', heardInterim: false };
const tts = createTTS({
  onStatus: (s) => queueMicrotask(() => dispatch({ type: 'TTS_STATUS', status: s }, 'system')),
});
let ttsMuted = false;

const voice = createVoiceEngine({
  getContext: () => {
    const s = store.getState();
    const vm = derive(s);
    return {
      screen: s.screen,
      recipeName: vm.recipe?.name,
      stepNumber: vm.step ? vm.stepNumber : undefined,
      stepTimerSec: vm.step?.timerSec ?? undefined,
      ttsStatus: s.tts.status,
      completed: s.completed,
      // Round 2 (ADR 28): "Yes" / "No" / "second" / an option label answer a pending recovery bar
      hasPendingConfirm: Boolean(s.recovery),
      recoveryLabels: s.recovery ? s.recovery.options.map((o) => o.label) : undefined,
    };
  },
  onInterim: (t) => setHeard(t, true),
  onFinal: (t) => { setHeard(t, false); note('heard', t); },
  onCommand: (action) => { note('voice', action); dispatch(action, 'voice'); },
  onStatus: (s, msg) => {
    appStatus.mic = s;
    appStatus.micMsg = msg;
    if (s === 'listening') audio.play('listen');
    updateChips();
    rerender();
  },
});
appStatus.mic = voice.status;

let gesture = null; // created asynchronously (loads p5 + ml5)

// ------------------------------------------------------------------ store
let store = null;
let prevFeedback = null;
let prevScreen = null;

function makeStore(saved) {
  store = createStore(reduce, initialState({ saved }));
  prevFeedback = null;
  prevScreen = store.getState().screen;
  store.subscribe(onState);
  return store;
}

/** Single entry point for every input channel. */
function dispatch(action, source) {
  if (!action || typeof action.type !== 'string') return null;
  const a = { ...action };
  if (!a.source && source) a.source = source;
  if (!Number.isFinite(a.now)) a.now = Date.now(); // timers need it; feedback uses it as `at`
  if (a.type !== 'TIMER_TICK' && a.type !== 'TTS_STATUS') note('action', a);
  return store.dispatch(a);
}

function onState(state, action) {
  // 1. feedback first (a nested dispatch from an effect must not swallow it)
  if (state.lastFeedback && state.lastFeedback !== prevFeedback) {
    prevFeedback = state.lastFeedback;
    showFeedback(state.lastFeedback, action);
  }
  if (state.screen !== prevScreen) {
    prevScreen = state.screen;
    pointer.lock(); // Midas guard: new screen, cursor must move before dwell
  }
  // 2. effects, in order
  for (const fx of state.effects) runEffect(fx, state);
  // 3. keep TTS engine in sync with mute/rate
  const wantMuted = state.tts.status === 'muted';
  if (wantMuted !== ttsMuted) { ttsMuted = wantMuted; tts.setMuted(wantMuted); }
  tts.setRate(state.tts.rate);
  // 4. render
  render();
}

function runEffect(fx, state) {
  switch (fx.kind) {
    case 'sound': audio.play(fx.name); note('sound', fx.name); break;
    case 'speak': {
      tts.setRate(state.tts.rate);
      // zh mode: Chinese text with a zh-HK/zh-TW/zh-CN voice; no Chinese voice installed → English text + voice.
      const zh = getLang() === 'zh' && tts.hasChinese() ? speechZh(fx.text, getRecipe(state.recipeId)) : null;
      tts.speak(zh ?? fx.text, { zh: Boolean(zh) });
      note('speak', fx.text); // log keeps the canonical English effect text (walkthrough checks)
      if (zh) note('speak-zh', zh);
      break;
    }
    case 'cancelSpeech': tts.cancel(); break;
    case 'pauseSpeech': tts.pause(); break;
    case 'resumeSpeech': tts.resume(); break;
    case 'persistSaved': persistSaved(fx.saved); break;
    default: break;
  }
}

// ------------------------------------------------------------------ feedback (edge + badge)
const ICON = { ok: 'check', error: 'alert', info: 'info', timer: 'bell' };
const SRC = { voice: 'Voice', gesture: 'Gesture', sim: 'Simulated', touch: 'Touch', system: 'System' };
let toastTimer = 0;
let edgeTimer = 0;
let fbTimer = 0;
/** Last feedback for views that show it themselves (view.ownsFeedback): {kind, message, source, at}. */
let recentFeedback = null;

function showFeedback(fb, action) {
  const kind = action?.type === 'TIMER_TICK' && /^Timer finished/.test(fb.message) ? 'timer' : fb.kind;
  edgeEl.className = `edge edge--${kind}`;
  void edgeEl.offsetWidth; // restart the animation
  edgeEl.classList.add('is-on');
  clearTimeout(edgeTimer);
  edgeTimer = setTimeout(() => edgeEl.classList.remove('is-on'), kind === 'timer' ? 2500 : 1200);

  // Views that place feedback + Undo + recovery inside the screen get it via vm.feedback for
  // FEEDBACK_WINDOW_MS, then one re-render hides it again. The shell badge stays hidden for them
  // (it would sit over the status bar and repeat the same text).
  recentFeedback = { kind, message: fb.message, source: fb.source, at: Date.now() };
  clearTimeout(fbTimer);
  fbTimer = setTimeout(() => render(), FEEDBACK_WINDOW_MS + 30);
  if (view?.ownsFeedback) {
    clearTimeout(toastTimer);
    toastEl.hidden = true;
    note('feedback', `${kind}: ${fb.message}`);
    return;
  }

  toastEl.hidden = false;
  toastEl.dataset.kind = kind;
  toastEl.innerHTML = `${icon(ICON[kind] ?? 'info')}<span class="toast-msg">${esc(trMsg(fb.message))}</span>`
    + (SRC[fb.source] && fb.source !== 'system' ? `<span class="toast-src">${esc(t(SRC[fb.source]))}</span>` : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, kind === 'error' ? 4200 : kind === 'timer' ? 5000 : 2600);
  note('feedback', `${kind}: ${fb.message}`);
}

// ------------------------------------------------------------------ status chips
const CAMERA_TEXT = {
  loading: 'Camera: starting…',
  ready: 'Camera: show your hand',
  tracking: 'Camera: hand detected',
  'no-camera': 'Camera: not found',
  denied: 'Camera: blocked',
  'model-error': 'Camera: hand model failed',
  stopped: 'Camera: off',
};
const MIC_TEXT = {
  idle: 'Mic: off (click to start)',
  listening: 'Mic: listening',
  error: 'Mic: unavailable',
  denied: 'Mic: blocked',
  unsupported: 'Mic: needs Chrome',
};
const TTS_TEXT = { idle: 'Voice: on', speaking: 'Voice: reading', paused: 'Voice: paused', muted: 'Voice: muted' };

function setChip(el, state, text, title = '') {
  el.dataset.state = state;
  el.querySelector('.txt').textContent = text;
  el.title = title || text;
}
function updateChips() {
  setChip(chips.camera, appStatus.camera, CAMERA_TEXT[appStatus.camera] ? t(CAMERA_TEXT[appStatus.camera]) : `Camera: ${appStatus.camera}`, t(appStatus.cameraMsg));
  setChip(chips.mic, appStatus.mic, MIC_TEXT[appStatus.mic] ? t(MIC_TEXT[appStatus.mic]) : `Mic: ${appStatus.mic}`, appStatus.micMsg);
  const st = store?.getState().tts.status ?? 'idle';
  setChip(chips.tts, st, TTS_TEXT[st] ? t(TTS_TEXT[st]) : st);
  chips.heard.classList.toggle('is-interim', appStatus.heardInterim);
  chips.heard.querySelector('.txt').textContent = appStatus.heard ? t('Heard: “{h}”', { h: appStatus.heard }) : t('Heard: —');
  const keys = $('chip-keys')?.querySelector('.txt');
  if (keys) keys.textContent = t('[D] dev · [C] clean');
}
function setHeard(text, interim) {
  appStatus.heard = text;
  appStatus.heardInterim = interim;
  updateChips();
  rerender(); // views that show "last heard" patch it in place (no full re-render)
}

// ------------------------------------------------------------------ pointer (hand cursor)
const pointer = createPointer({
  screenEl,
  cursorEl: $('cursor'),
  onActivate: (el, how, src) => note('activate', `${how}/${src} ${el.dataset.gesture} ${el.dataset.args ?? ''}`),
  onGrabMiss: (why) => note('grab-miss', why),
});

function handleGestureEvent(ev) {
  const source = ev.simulated ? 'sim' : 'gesture';
  switch (ev.type) {
    case 'cursor': pointer.update(ev); break;
    case 'grab': pointer.grab(ev); break; // ev.x/y = cursor before the hand closed
    case 'release': pointer.release(); break;
    case 'swipe': dispatch({ type: 'SWIPE', dir: ev.dir }, source); break;
    case 'pinch':
      if (store.getState().screen === SCREENS.FOCUS) dispatch({ type: ev.dir === 'up' ? 'FONT_UP' : 'FONT_DOWN' }, source);
      else note('pinch-ignored', 'text size works in cooking mode');
      break;
    default: break;
  }
}

/** Simulated gesture: through the engine when it exists (same path), else directly. */
function simulateGesture(ev) {
  if (gesture) return gesture.simulate(ev);
  const e = { ...ev, simulated: true, t: performance.now() };
  if (e.type === 'cursor') { e.visible = e.visible ?? true; e.busy = e.busy ?? false; e.grabbing = e.grabbing ?? false; }
  handleGestureEvent(e);
  return e;
}

// ------------------------------------------------------------------ targets: ONE delegated click handler
function activateTarget(el, source) {
  const type = el.dataset.gesture;
  let args = {};
  try { args = el.dataset.args ? JSON.parse(el.dataset.args) : {}; } catch { args = {}; }
  if (type.startsWith('app:')) return appCommand(type.slice(4), args);
  if (type.startsWith('ui:')) return null; // view-local UI (e.g. V2 prep checklist), handled by the view itself
  return dispatch({ type, ...args }, source);
}

screenEl.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-gesture]');
  if (!el || !screenEl.contains(el)) return;
  e.preventDefault();
  const source = e.isTrusted ? 'touch' : (pointer.activeSource ?? 'sim');
  activateTarget(el, source);
});

function appCommand(cmd, args) {
  switch (cmd) {
    case 'mic': toggleVoice(); break;
    case 'variant': switchVariant(args.n); break;
    case 'step': goToStep(args.index, pointer.activeSource ?? 'touch'); break;
    default: note('app', `unknown app command ${cmd}`);
  }
}

/** Jump to a step (V2 segmented progress bar) with the reducer's own NEXT/PREV
 *  actions, so every boundary rule and the "read the step" effect still apply. */
function goToStep(index, source) {
  const s0 = store.getState();
  const vm = derive(s0);
  if (s0.screen !== SCREENS.FOCUS || !vm.recipe || !Number.isInteger(index)) return;
  const target = Math.max(0, Math.min(vm.stepCount - 1, index));
  if (s0.completed) dispatch({ type: 'PREV_STEP' }, source);
  let guard = 0;
  while (store.getState().stepIndex !== target && guard++ < 32) {
    dispatch({ type: store.getState().stepIndex < target ? 'NEXT_STEP' : 'PREV_STEP' }, source);
  }
  if (store.getState().stepIndex === target && !s0.completed && s0.stepIndex === target) {
    dispatch({ type: 'TTS_REPEAT' }, source); // same segment = "read it again"
  }
}

// ------------------------------------------------------------------ voice + audio unlock
let userStarted = false;
let voiceWanted = params.get('voice') !== '0';

function toggleVoice(force) {
  const on = force ?? !(voice.enabled || voice.status === 'listening');
  audio.unlock();
  voiceWanted = on;
  if (on) voice.start(); else voice.stop();
  appStatus.mic = voice.status;
  appStatus.micMsg = voice.message;
  updateChips();
  rerender();
}

function onFirstUserGesture() {
  if (userStarted) return;
  userStarted = true;
  audio.unlock();
  if (voiceWanted && voice.isSupported) voice.start();
}
window.addEventListener('pointerdown', onFirstUserGesture, { capture: true });
window.addEventListener('keydown', onFirstUserGesture, { capture: true });

// ------------------------------------------------------------------ variants + render
let view = null;
let variant = VARIANTS[Number(params.get('variant'))] ?? VARIANTS[1];
let loadToken = 0;

const helpers = Object.freeze({
  ...baseHelpers,
  get app() { return { ...appStatus, variant: variant.n }; },
});

/** derive() + language: views receive recipes/steps/ingredients already in the UI language
 *  (recipe.nameEn stays English so timer labels built by views match voice-built ones). */
function vmFor(state) {
  const now = Date.now();
  const vm = derive(state, now);
  const recipe = localizeRecipe(vm.recipe);
  const age = recentFeedback ? now - recentFeedback.at : Infinity;
  return {
    ...vm,
    // fresh feedback (≤ FEEDBACK_WINDOW_MS old) for views that own feedback display; text in the UI language
    feedback: age < FEEDBACK_WINDOW_MS
      ? { ...recentFeedback, text: trMsg(recentFeedback.message), ageMs: age, windowMs: FEEDBACK_WINDOW_MS }
      : null,
    recipe,
    step: vm.step && recipe ? recipe.steps[vm.stepIndex] : vm.step,
    stepIngredients: vm.stepIngredients.map((i) => localizeIngredient(vm.recipe, i)),
    visibleRecipes: vm.visibleRecipes.map(localizeRecipe),
    lang: getLang(),
    app: { mic: appStatus.mic, camera: appStatus.camera, heard: appStatus.heard, heardInterim: appStatus.heardInterim, variant: variant.n },
  };
}

function render() {
  updateChips();
  if (!view) return;
  const state = store.getState();
  body.classList.remove('screen-home', 'screen-overview', 'screen-focus');
  body.classList.add(`screen-${state.screen}`);
  try { view.render(state, vmFor(state)); } catch (e) { console.error('view.render', e); }
  demo?.onRender?.(state);
}
const rerender = () => render();

async function switchVariant(n) {
  const v = VARIANTS[Number(n)] ?? VARIANTS[1];
  const token = ++loadToken;
  let mod;
  try {
    mod = await import(v.view);
  } catch (e) {
    console.error('variant load failed', e);
    return;
  }
  if (token !== loadToken) return;
  try { view?.destroy(); } catch (e) { console.error(e); }
  viewRoot.innerHTML = '';
  variant = v;
  for (const k of Object.keys(VARIANTS)) body.classList.remove(`variant-${k}`);
  body.classList.add(`variant-${v.n}`);
  view = mod.createView({ root: viewRoot, dispatch: (a) => dispatch(a, 'touch'), helpers, variant: v });
  const p = new URLSearchParams(location.search);
  p.set('variant', String(v.n));
  p.set('lang', getLang());
  history.replaceState(null, '', `${location.pathname}?${p}`);
  document.title = `${t('Touchless Kitchen')} — ${t(v.name)}`;
  renderSwitcher();
  render();
  demo?.refresh?.();
}

function renderSwitcher() {
  const sw = $('switcher');
  const ns = Object.keys(VARIANTS).map(Number);
  const i = ns.indexOf(variant.n);
  const prev = ns[(i - 1 + ns.length) % ns.length];
  const next = ns[(i + 1) % ns.length];
  const lang = getLang();
  sw.innerHTML = `<span class="sw-label">${esc(t('Design'))}</span>`
    + `<button type="button" class="sw-step" data-variant="${prev}" title="${esc(t('Previous design'))}" aria-label="${esc(t('Previous design'))}">‹</button>`
    + Object.values(VARIANTS).map((v) =>
      `<button type="button" data-variant="${v.n}" aria-current="${v.n === variant.n}" title="${esc(t(v.name))} — key ${v.n}">`
      + `<kbd>${v.n}</kbd>${esc(t(v.short))}</button>`).join('')
    + `<button type="button" class="sw-step" data-variant="${next}" title="${esc(t('Next design'))}" aria-label="${esc(t('Next design'))}">›</button>`
    + `<span class="sw-sep" aria-hidden="true"></span>`
    + `<span class="sw-lang" role="group" aria-label="${esc(t('Language'))}">`
    + `<button type="button" data-lang="zh" lang="zh-Hant" aria-pressed="${lang === 'zh'}">中文</button>`
    + `<button type="button" data-lang="en" lang="en" aria-pressed="${lang === 'en'}">EN</button></span>`;
}
$('switcher').addEventListener('click', (e) => {
  const l = e.target.closest('button[data-lang]');
  if (l) { setLanguage(l.dataset.lang); return; }
  const b = e.target.closest('button[data-variant]');
  if (b) switchVariant(b.dataset.variant);
});

/** Switch UI language in place: store, timers, step and variant are kept; the view is rebuilt. */
async function setLanguage(l) {
  if (l === getLang()) return;
  setLang(l);
  try { safeStorage()?.setItem(LANG_KEY, getLang()); } catch { /* private mode */ }
  document.documentElement.lang = htmlLang();
  applyStatic();
  demo?.relabel?.();
  await switchVariant(variant.n); // fresh view (resets its render cache) + switcher + URL + title
  updateChips();
  note('lang', getLang());
}

// ------------------------------------------------------------------ timers
setInterval(() => {
  if (store.getState().timers.some((t) => !t.done && !t.paused)) dispatch({ type: 'TIMER_TICK' }, 'system');
}, TICK_MS);

// ------------------------------------------------------------------ camera
async function startCamera() {
  try {
    gesture = await createGestureEngine({
      container: $('pip'),
      opts: { width: 240, height: 180 },
      onEvent: handleGestureEvent,
      onStatus: (s, msg) => {
        appStatus.camera = s;
        appStatus.cameraMsg = msg;
        note('camera', `${s}${msg ? ` — ${msg}` : ''}`);
        updateChips();
        rerender();
        demo?.refresh?.();
      },
    });
    if (params.get('camera') === '0') {
      appStatus.camera = 'stopped';
      appStatus.cameraMsg = 'Camera disabled by ?camera=0 — use mouse or [D] simulation';
      updateChips();
    } else {
      await gesture.start();
    }
  } catch (e) {
    appStatus.camera = 'model-error';
    appStatus.cameraMsg = `Gesture engine failed: ${e?.message ?? e}`;
    updateChips();
  }
  demo?.refresh?.();
}

// ------------------------------------------------------------------ reset (dev console)
function resetAll() {
  try { localStorage.removeItem(SAVED_KEY); } catch { /* ignore */ }
  tts.cancel();
  makeStore([]);
  showFeedback({ kind: 'info', message: 'Demo reset — saved recipes cleared', source: 'system' }); // trMsg translates
  render();
}

// ------------------------------------------------------------------ boot
makeStore(loadSaved());

const app = {
  get store() { return store; },
  dispatch,
  derive: () => derive(store.getState(), Date.now()),
  get gesture() { return gesture; },
  voice, tts, audio, pointer,
  simulateGesture,
  submitVoice: (text) => voice.submit(text),
  toggleVoice,
  switchVariant,
  setLanguage,
  get lang() { return getLang(); },
  resetAll,
  startCamera: () => (gesture ? gesture.start() : startCamera()),
  stopCamera: () => gesture?.stop(),
  get status() { return { ...appStatus, variant: variant.n, lang: getLang(), ttsSupported: tts.isSupported, ttsVoice: tts.voiceName, ttsZhVoice: tts.zhVoiceName, voiceSupported: voice.isSupported }; },
  log,
  screenEl,
  VARIANTS,
};
window.TK = app; // dev handle (console + automated checks)

demo = initDemoControls(app);
app.demo = demo;
await switchVariant(variant.n);
updateChips();
startCamera();
