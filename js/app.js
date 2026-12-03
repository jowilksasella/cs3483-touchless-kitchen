// Touchless Kitchen Interface — app controller (browser).
//
//   input adapters ──► semantic actions ──► state.js store ──► effects + view
//   voice_engine (Web Speech)  ┐
//   gesture_engine (ml5)       ├─► dispatch(action, source) ─► reduce() ─► view.render(state, vm)
//   pointer (dwell / grab)     │                                        └► sounds, TTS, localStorage
//   mouse / touch / keyboard   ┘
//
// Single app (V4, HANDOFF ADR 34): the locked "Warm Classic Drawer" view is
// mounted directly with createView({root, dispatch, helpers}). Any element with
// [data-gesture] is a target for mouse, touch, dwell and grab alike; the ONE
// delegated click handler below turns it into an action. See HANDOFF ADR 17–19.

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
import { createView } from './views/variant1_view.js';

const SAVED_KEY = 'touchlessKitchen.saved.v1';
const TICK_MS = 250;
/** How long a view may show the last feedback (and its Undo offer) — HANDOFF ADR 29. */
export const FEEDBACK_WINDOW_MS = 5000;
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ language (default en; ?lang= / localStorage)
function safeStorage() { try { return window.localStorage; } catch { return null; } }
setLang(detectLang(location.search, safeStorage()));
document.documentElement.lang = htmlLang();

// ------------------------------------------------------------------ DOM
const $ = (id) => document.getElementById(id);
const body = document.body;

/** Static index.html text marked data-i18n (innerHTML) / data-i18n-attr="aria-label" — the English original is the key. */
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
      voice.noteSpeaking?.();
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

const QUICK_FEEDBACK_ACTIONS = new Set(['TTS_STOP', 'TTS_PAUSE', 'TTS_RESUME', 'TTS_PLAY', 'TTS_REPEAT', 'TTS_MUTE_TOGGLE']);
const QUICK_FEEDBACK_MS = 1800;

function showFeedback(fb, action) {
  const kind = action?.type === 'TIMER_TICK' && /^Timer finished/.test(fb.message) ? 'timer' : fb.kind;
  edgeEl.className = `edge edge--${kind}`;
  void edgeEl.offsetWidth; // restart the animation
  edgeEl.classList.add('is-on');
  clearTimeout(edgeTimer);
  edgeTimer = setTimeout(() => edgeEl.classList.remove('is-on'), kind === 'timer' ? 2500 : 1200);

  // Views that place feedback + Undo + recovery inside the screen get it via vm.feedback for
  // windowMs (5 s Undo window; 1.8 s for quick non-undoable TTS controls), then one re-render hides it.
  const windowMs = QUICK_FEEDBACK_ACTIONS.has(action?.type) ? QUICK_FEEDBACK_MS : FEEDBACK_WINDOW_MS;
  recentFeedback = { kind, message: fb.message, source: fb.source, at: Date.now(), windowMs };
  clearTimeout(fbTimer);
  fbTimer = setTimeout(() => render(), windowMs + 30);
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
    default: note('app', `unknown app command ${cmd}${args && Object.keys(args).length ? ` ${JSON.stringify(args)}` : ''}`);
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

// ------------------------------------------------------------------ view + render
let view = null;

const helpers = Object.freeze({
  ...baseHelpers,
  get app() { return { ...appStatus }; },
});

/** derive() + language: views receive recipes/steps/ingredients already in the UI language
 *  (recipe.nameEn stays English so timer labels built by views match voice-built ones). */
function vmFor(state) {
  const now = Date.now();
  const vm = derive(state, now);
  const recipe = localizeRecipe(vm.recipe);
  const age = recentFeedback ? now - recentFeedback.at : Infinity;
  const winMs = recentFeedback?.windowMs ?? FEEDBACK_WINDOW_MS;
  return {
    ...vm,
    // fresh feedback (≤ winMs old) for views that own feedback display; text in the UI language
    feedback: age < winMs
      ? { ...recentFeedback, text: trMsg(recentFeedback.message), ageMs: age, windowMs: winMs }
      : null,
    recipe,
    step: vm.step && recipe ? recipe.steps[vm.stepIndex] : vm.step,
    stepIngredients: vm.stepIngredients.map((i) => localizeIngredient(vm.recipe, i)),
    visibleRecipes: vm.visibleRecipes.map(localizeRecipe),
    lang: getLang(),
    app: { mic: appStatus.mic, camera: appStatus.camera, heard: appStatus.heard, heardInterim: appStatus.heardInterim },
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

/** (Re)mount the view: a fresh instance resets its render cache (used at boot and on a language switch). */
function mountView() {
  try { view?.destroy(); } catch (e) { console.error(e); }
  viewRoot.innerHTML = '';
  view = createView({ root: viewRoot, dispatch: (a) => dispatch(a, 'touch'), helpers });
  const p = new URLSearchParams(location.search);
  p.delete('variant'); // legacy multi-variant links (app.html?variant=n) land here too
  p.set('lang', getLang());
  history.replaceState(null, '', `${location.pathname}?${p}`);
  document.title = t('Touchless Kitchen');
  renderLangToggle();
  render();
  demo?.refresh?.();
}

/** Discreet EN / 中文 toggle in the side column (.dev-chrome: hidden in [C] clean mode). */
const langToggle = $('lang-toggle');
function renderLangToggle() {
  for (const b of langToggle?.querySelectorAll('button[data-lang]') ?? []) {
    b.setAttribute('aria-pressed', String(b.dataset.lang === getLang()));
  }
}
langToggle?.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-lang]');
  if (b) setLanguage(b.dataset.lang);
});

/** Switch UI language in place: store, timers and step are kept; the view is rebuilt. */
function setLanguage(l) {
  if (l === getLang()) return;
  setLang(l);
  try { safeStorage()?.setItem(LANG_KEY, getLang()); } catch { /* private mode */ }
  document.documentElement.lang = htmlLang();
  applyStatic();
  demo?.relabel?.();
  mountView(); // fresh view + toggle + URL + title
  tts.cancel();
  const st = store.getState();
  if (st.screen === SCREENS.FOCUS && st.tts.status !== 'muted') dispatch({ type: 'TTS_REPEAT' }, 'touch');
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
  setLanguage,
  get lang() { return getLang(); },
  resetAll,
  startCamera: () => (gesture ? gesture.start() : startCamera()),
  stopCamera: () => gesture?.stop(),
  get status() { return { ...appStatus, lang: getLang(), ttsSupported: tts.isSupported, ttsBackend: tts.backend, ttsVoice: tts.voiceName, ttsZhVoice: tts.zhVoiceName, voiceSupported: voice.isSupported }; },
  log,
  screenEl,
};
window.TK = app; // dev handle (console + automated checks)

demo = initDemoControls(app);
app.demo = demo;
mountView();
updateChips();
startCamera();
