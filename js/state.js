// Touchless Kitchen Interface — pure application state.
//
// Zero DOM / browser dependency: this module imports and runs under Node.
// The UI layer, voice engine and gesture engine all translate raw input into
// the semantic actions below and dispatch them; the reducer answers with a new
// state plus a list of `effects` (sounds, speech) that the UI layer performs.
//
// Rules: reduce() never mutates its input and never reads the clock —
// time always arrives as `action.now` (ms since epoch).

import { RECIPES, getRecipe, searchRecipes } from './recipes.js';

export const SCREENS = Object.freeze({ HOME: 'home', OVERVIEW: 'overview', FOCUS: 'focus' });
export const FONT_LEVELS = Object.freeze([0.85, 1.0, 1.2, 1.4, 1.6]);
export const FILTERS = Object.freeze(['all', 'quick', 'saved']);
export const TTS_RATES = Object.freeze([0.9, 1.0, 1.15]);
export const TTS_STATUSES = Object.freeze(['idle', 'speaking', 'paused', 'muted']);

const DEFAULT_FONT_LEVEL = 1;

// ------------------------------------------------------------------ initial state

export function initialState(opts = { saved: [] }) {
  const saved = Array.isArray(opts?.saved)
    ? [...new Set(opts.saved.filter((id) => typeof id === 'string' && getRecipe(id)))]
    : [];
  return {
    screen: SCREENS.HOME,
    recipeId: null,
    query: '',
    filter: 'all',
    saved,
    stepIndex: 0,
    completed: false,
    ingredientsOpen: false,
    fontLevel: DEFAULT_FONT_LEVEL,
    timers: [],
    nextTimerId: 1,
    tts: { status: 'idle', rate: 1.0 },
    effects: [],
    lastFeedback: null,
  };
}

// ------------------------------------------------------------------ small helpers

const SOUND = (name) => ({ kind: 'sound', name });
const source = (a) => a.source ?? 'system';
const at = (a) => (typeof a.now === 'number' ? a.now : null);
const isMuted = (s) => s.tts.status === 'muted';

function feedback(kind, message, action) {
  return { kind, message, source: source(action), at: at(action) };
}

/** Successful change: confirm sound + ok feedback. */
function ok(state, action, message, effects = []) {
  return { ...state, effects: [...effects, SOUND('confirm')], lastFeedback: feedback('ok', message, action) };
}

/** Nothing changed, but tell the user why and what to do instead. */
function hint(state, action, message, { sound = 'error', effects = [] } = {}) {
  const fx = sound ? [...effects, SOUND(sound)] : effects;
  return { ...state, effects: fx, lastFeedback: feedback('info', message, action) };
}

/** Invalid request (bad id, bad value, not understood). */
function fail(state, action, message) {
  return { ...state, effects: [SOUND('error')], lastFeedback: feedback('error', message, action) };
}

function currentRecipe(state) {
  return state.recipeId ? getRecipe(state.recipeId) : null;
}

function stepSpeech(recipe, index) {
  return `Step ${index + 1} of ${recipe.steps.length}. ${recipe.steps[index].text}`;
}

/** Move to a step inside FOCUS: cancel current speech, read the new step unless muted. */
function enterStep(state, action, index) {
  const recipe = currentRecipe(state);
  const next = { ...state, screen: SCREENS.FOCUS, stepIndex: index, completed: false };
  const effects = [{ kind: 'cancelSpeech' }];
  if (!isMuted(state)) {
    effects.push({ kind: 'speak', text: stepSpeech(recipe, index) });
    next.tts = { ...state.tts, status: 'speaking' };
  }
  return ok(next, action, `Step ${index + 1} of ${recipe.steps.length}`, effects);
}

/** Leaving FOCUS (or Overview) — stop reading, close the drawer. */
function leaveCooking(state, screen) {
  return {
    ...state,
    screen,
    stepIndex: 0,
    completed: false,
    ingredientsOpen: false,
    tts: isMuted(state) ? state.tts : { ...state.tts, status: 'idle' },
  };
}

export function formatDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m && s) return `${m} min ${s} s`;
  if (m) return `${m} min`;
  return `${s} s`;
}

function homeHint(state) {
  if (state.screen === SCREENS.HOME) return "Point at a recipe card and grab, or say \"Open fried rice\"";
  if (state.screen === SCREENS.OVERVIEW) return "Say \"Start cooking\", or swipe right to go back";
  return "Say \"Next step\", \"Repeat\" or \"Exit\"";
}

// ------------------------------------------------------------------ handlers

function openRecipe(state, action) {
  const recipe = getRecipe(action.id);
  if (!recipe) return fail(state, action, `Recipe not found. ${homeHint(state)}`);
  const next = { ...leaveCooking(state, SCREENS.OVERVIEW), recipeId: recipe.id };
  return ok(next, action, `Opened ${recipe.name}`, [{ kind: 'cancelSpeech' }]);
}

function goHome(state, action) {
  if (state.screen === SCREENS.HOME) return hint(state, action, 'Already on Home', { sound: null });
  const next = { ...leaveCooking(state, SCREENS.HOME), recipeId: null };
  return ok(next, action, 'Home', [{ kind: 'cancelSpeech' }]);
}

function startCooking(state, action) {
  if (state.screen === SCREENS.FOCUS) return hint(state, action, 'Already cooking. Say "Next step" to continue', { sound: null });
  if (!currentRecipe(state)) return hint(state, action, 'Open a recipe first, e.g. say "Open curry"');
  return enterStep({ ...state, ingredientsOpen: false }, action, 0);
}

function exitFocus(state, action) {
  if (state.screen !== SCREENS.FOCUS) return hint(state, action, 'Not in cooking mode', { sound: null });
  return ok(leaveCooking(state, SCREENS.OVERVIEW), action, 'Back to overview', [{ kind: 'cancelSpeech' }]);
}

function nextStep(state, action) {
  if (state.screen !== SCREENS.FOCUS) return hint(state, action, homeHint(state));
  const recipe = currentRecipe(state);
  if (state.completed) return hint(state, action, 'Recipe already complete. Say "Exit" to return to overview');
  if (state.stepIndex >= recipe.steps.length - 1) {
    const text = `Recipe complete. Enjoy your ${recipe.name}! Say "Exit" to return to the overview.`;
    const effects = [{ kind: 'cancelSpeech' }];
    const next = { ...state, completed: true, ingredientsOpen: false };
    if (!isMuted(state)) {
      effects.push({ kind: 'speak', text });
      next.tts = { ...state.tts, status: 'speaking' };
    }
    return ok(next, action, 'Recipe complete', effects);
  }
  return enterStep(state, action, state.stepIndex + 1);
}

function prevStep(state, action) {
  if (state.screen !== SCREENS.FOCUS) return hint(state, action, homeHint(state));
  const recipe = currentRecipe(state);
  if (state.completed) return enterStep(state, action, recipe.steps.length - 1);
  // Boundary: step 1 never leaves Focus. Only EXIT_FOCUS does.
  if (state.stepIndex <= 0) return hint(state, action, 'Already at step 1 — say "Exit" to return to overview');
  return enterStep(state, action, state.stepIndex - 1);
}

function back(state, action) {
  switch (state.screen) {
    case SCREENS.FOCUS: // spoken "Go back" inside Focus = previous step (never leaves Focus)
      return prevStep(state, action);
    case SCREENS.OVERVIEW:
      return goHome(state, action);
    default:
      return hint(state, action, 'Already on Home', { sound: null });
  }
}

function swipe(state, action) {
  const dir = action.dir;
  if (dir !== 'left' && dir !== 'right') return fail(state, action, 'Unknown swipe direction');
  if (state.screen === SCREENS.FOCUS) return dir === 'left' ? nextStep(state, action) : prevStep(state, action);
  if (state.screen === SCREENS.OVERVIEW) {
    if (dir === 'right') return goHome(state, action);
    return hint(state, action, 'Swipe right to go back, or say "Start cooking"');
  }
  return hint(state, action, 'Swipes work inside a recipe. Point at a card and grab to open it');
}

function setSaved(state, action, want) {
  const id = action.id ?? state.recipeId;
  const recipe = getRecipe(id);
  if (!recipe) return hint(state, action, 'Open a recipe first, then say "Save this recipe"');
  const has = state.saved.includes(id);
  const target = want === 'toggle' ? !has : want;
  if (target === has) {
    return hint(state, action, has ? `${recipe.name} is already saved` : `${recipe.name} is not in Saved`, { sound: null });
  }
  const saved = target ? [...state.saved, id] : state.saved.filter((x) => x !== id);
  return ok({ ...state, saved }, action, target ? `Saved ${recipe.name}` : `Removed ${recipe.name} from Saved`, [
    { kind: 'persistSaved', saved },
  ]);
}

function search(state, action) {
  if (state.screen === SCREENS.FOCUS) return hint(state, action, 'Say "Exit" to leave cooking mode before searching');
  const query = String(action.query ?? '').trim();
  let next = { ...state, query };
  if (state.screen !== SCREENS.HOME) next = { ...leaveCooking(next, SCREENS.HOME), recipeId: null };
  if (!query) return ok(next, action, 'Showing all recipes');
  const n = visibleRecipes(next).length;
  if (n === 0) return hint(next, action, `No recipes match "${query}". Try "Search curry"`);
  return ok(next, action, `${n} recipe${n === 1 ? '' : 's'} match "${query}"`);
}

function setFilter(state, action) {
  if (!FILTERS.includes(action.filter)) return fail(state, action, 'Unknown filter');
  if (action.filter === state.filter) return hint(state, action, `Already showing ${action.filter}`, { sound: null });
  const label = { all: 'all recipes', quick: 'quick recipes (15 min or less)', saved: 'saved recipes' }[action.filter];
  return ok({ ...state, filter: action.filter }, action, `Showing ${label}`);
}

function setIngredients(state, action, want) {
  if (!currentRecipe(state)) return hint(state, action, 'Open a recipe first');
  const open = want === 'toggle' ? !state.ingredientsOpen : want;
  if (open === state.ingredientsOpen) {
    return hint(state, action, open ? 'Ingredients already open' : 'Ingredients already closed', { sound: null });
  }
  return ok({ ...state, ingredientsOpen: open }, action, open ? 'Ingredients' : 'Ingredients closed');
}

function setFont(state, action, level) {
  const max = FONT_LEVELS.length - 1;
  if (!Number.isInteger(level)) return fail(state, action, 'Unknown text size');
  const clamped = Math.min(max, Math.max(0, level));
  if (clamped === state.fontLevel) {
    if (level > max) return hint(state, action, 'Text is already at the largest size');
    if (level < 0) return hint(state, action, 'Text is already at the smallest size');
    return hint(state, action, 'Text size unchanged', { sound: null });
  }
  const pct = Math.round(FONT_LEVELS[clamped] * 100);
  return ok({ ...state, fontLevel: clamped }, action, `Text size ${pct}%`);
}

// ---- timers

function timerAdd(state, action) {
  const { durationMs, now } = action;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return fail(state, action, 'Timer length not understood. Try "Set timer for 5 minutes"');
  if (!Number.isFinite(now)) return fail(state, action, 'Timer needs the current time');
  const id = `t${state.nextTimerId}`;
  const label = String(action.label ?? '').trim() || `${formatDuration(durationMs)} timer`;
  const timer = { id, label, durationMs, endAt: now + durationMs, remainingMs: durationMs, paused: false, done: false };
  return ok({ ...state, timers: [...state.timers, timer], nextTimerId: state.nextTimerId + 1 }, action,
    `Timer set: ${formatDuration(durationMs)} — ${label}`);
}

function timerTick(state, action) {
  const now = action.now;
  if (!Number.isFinite(now)) return state.effects.length ? { ...state, effects: [] } : state;
  const effects = [];
  let changed = false;
  let finished = null;
  const timers = state.timers.map((t) => {
    if (t.done || t.paused) return t;
    const remainingMs = Math.max(0, t.endAt - now);
    if (remainingMs === t.remainingMs) return t;
    changed = true;
    if (remainingMs === 0) {
      effects.push(SOUND('timerDone'));
      if (!isMuted(state)) effects.push({ kind: 'speak', text: `Timer finished for ${t.label}` });
      finished = t.label;
      return { ...t, remainingMs: 0, done: true };
    }
    return { ...t, remainingMs };
  });
  if (!changed) return state.effects.length ? { ...state, effects: [] } : state;
  const next = { ...state, timers, effects };
  if (finished) next.lastFeedback = { kind: 'info', message: `Timer finished: ${finished}`, source: 'system', at: now };
  return next;
}

function pickTimers(state, id, predicate) {
  return state.timers.filter((t) => (id ? t.id === id : true) && predicate(t));
}

function timerPause(state, action) {
  const { now, id } = action;
  if (!Number.isFinite(now)) return fail(state, action, 'Timer needs the current time');
  const targets = new Set(pickTimers(state, id, (t) => !t.done && !t.paused).map((t) => t.id));
  if (!targets.size) return hint(state, action, 'No running timer to pause');
  const timers = state.timers.map((t) =>
    targets.has(t.id) ? { ...t, remainingMs: Math.max(0, t.endAt - now), endAt: null, paused: true } : t,
  );
  return ok({ ...state, timers }, action, targets.size === 1 ? 'Timer paused' : `${targets.size} timers paused`);
}

function timerResume(state, action) {
  const { now, id } = action;
  if (!Number.isFinite(now)) return fail(state, action, 'Timer needs the current time');
  const targets = new Set(pickTimers(state, id, (t) => !t.done && t.paused).map((t) => t.id));
  if (!targets.size) return hint(state, action, 'No paused timer to resume');
  const timers = state.timers.map((t) =>
    targets.has(t.id) ? { ...t, endAt: now + t.remainingMs, paused: false } : t,
  );
  return ok({ ...state, timers }, action, targets.size === 1 ? 'Timer resumed' : `${targets.size} timers resumed`);
}

function timerCancel(state, action) {
  const targets = new Set(pickTimers(state, action.id, () => true).map((t) => t.id));
  if (!targets.size) return hint(state, action, 'No timer to cancel');
  const timers = state.timers.filter((t) => !targets.has(t.id));
  return ok({ ...state, timers }, action, targets.size === 1 ? 'Timer cancelled' : `${targets.size} timers cancelled`);
}

// ---- text-to-speech

function readableText(state) {
  const recipe = currentRecipe(state);
  if (!recipe) return null;
  if (state.screen === SCREENS.FOCUS) {
    return state.completed
      ? `Recipe complete. Enjoy your ${recipe.name}!`
      : stepSpeech(recipe, state.stepIndex);
  }
  return `${recipe.name}. ${recipe.minutes} minutes, ${recipe.servings} servings. Say "Start cooking" to begin.`;
}

function ttsSpeak(state, action, message) {
  if (isMuted(state)) return hint(state, action, 'Voice is muted. Say "Unmute" to hear steps');
  const text = readableText(state);
  if (!text) return hint(state, action, 'Nothing to read here. Open a recipe first');
  return ok({ ...state, tts: { ...state.tts, status: 'speaking' } }, action, message, [
    { kind: 'cancelSpeech' },
    { kind: 'speak', text },
  ]);
}

function ttsPause(state, action) {
  if (state.tts.status !== 'speaking') return hint(state, action, 'Nothing is being read', { sound: null });
  return ok({ ...state, tts: { ...state.tts, status: 'paused' } }, action, 'Reading paused', [{ kind: 'pauseSpeech' }]);
}

function ttsResume(state, action) {
  if (state.tts.status === 'paused') {
    return ok({ ...state, tts: { ...state.tts, status: 'speaking' } }, action, 'Reading resumed', [{ kind: 'resumeSpeech' }]);
  }
  if (state.tts.status === 'idle') return ttsSpeak(state, action, 'Reading');
  return hint(state, action, isMuted(state) ? 'Voice is muted. Say "Unmute" first' : 'Already reading', { sound: null });
}

function ttsStop(state, action) {
  if (isMuted(state)) return hint(state, action, 'Voice is muted', { sound: null });
  return ok({ ...state, tts: { ...state.tts, status: 'idle' } }, action, 'Stopped reading', [{ kind: 'cancelSpeech' }]);
}

function ttsMuteToggle(state, action) {
  if (isMuted(state)) return ok({ ...state, tts: { ...state.tts, status: 'idle' } }, action, 'Voice on');
  return ok({ ...state, tts: { ...state.tts, status: 'muted' } }, action, 'Voice muted', [{ kind: 'cancelSpeech' }]);
}

function ttsStatus(state, action) {
  const status = action.status;
  if (!TTS_STATUSES.includes(status) || status === 'muted') return { ...state, effects: [] };
  // Engine reports cannot override a user mute.
  if (isMuted(state) || status === state.tts.status) return { ...state, effects: [] };
  return { ...state, tts: { ...state.tts, status }, effects: [] };
}

function setTtsRate(state, action) {
  const r = Number(action.rate);
  if (!Number.isFinite(r)) return fail(state, action, 'Unknown reading speed');
  const rate = TTS_RATES.reduce((best, x) => (Math.abs(x - r) < Math.abs(best - r) ? x : best), TTS_RATES[0]);
  if (rate === state.tts.rate) return hint(state, action, 'Reading speed unchanged', { sound: null });
  const label = rate < 1 ? 'slow' : rate > 1 ? 'fast' : 'normal';
  return ok({ ...state, tts: { ...state.tts, rate } }, action, `Reading speed: ${label}`);
}

function unrecognised(state, action) {
  const heard = String(action.transcript ?? '').trim();
  const suggestion = action.hint || homeHint(state);
  const msg = heard ? `Didn't catch "${heard}". ${suggestion}` : `Not recognised. ${suggestion}`;
  return fail(state, action, msg);
}

function reset(state, action) {
  const fresh = initialState({ saved: state.saved });
  return { ...fresh, effects: [{ kind: 'cancelSpeech' }], lastFeedback: feedback('info', 'Demo reset', action) };
}

// ------------------------------------------------------------------ reducer

export function reduce(state, action) {
  if (!action || typeof action.type !== 'string') return { ...state, effects: [] };
  switch (action.type) {
    case 'OPEN_RECIPE': return openRecipe(state, action);
    case 'BACK': return back(state, action);
    case 'GO_HOME': return goHome(state, action);
    case 'START_COOKING': return startCooking(state, action);
    case 'EXIT_FOCUS': return exitFocus(state, action);
    case 'NEXT_STEP': return nextStep(state, action);
    case 'PREV_STEP': return prevStep(state, action);
    case 'SWIPE': return swipe(state, action);
    case 'TOGGLE_SAVE': return setSaved(state, action, 'toggle');
    case 'SAVE': return setSaved(state, action, true);
    case 'UNSAVE': return setSaved(state, action, false);
    case 'SEARCH': return search(state, action);
    case 'SET_FILTER': return setFilter(state, action);
    case 'OPEN_INGREDIENTS': return setIngredients(state, action, true);
    case 'CLOSE_INGREDIENTS': return setIngredients(state, action, false);
    case 'TOGGLE_INGREDIENTS': return setIngredients(state, action, 'toggle');
    case 'FONT_UP': return setFont(state, action, state.fontLevel + 1);
    case 'FONT_DOWN': return setFont(state, action, state.fontLevel - 1);
    case 'SET_FONT': return setFont(state, action, action.level);
    case 'TIMER_ADD': return timerAdd(state, action);
    case 'TIMER_TICK': return timerTick(state, action);
    case 'TIMER_PAUSE': return timerPause(state, action);
    case 'TIMER_RESUME': return timerResume(state, action);
    case 'TIMER_CANCEL': return timerCancel(state, action);
    case 'TTS_PLAY': return ttsSpeak(state, action, 'Reading');
    case 'TTS_REPEAT': return ttsSpeak(state, action, 'Repeating');
    case 'TTS_PAUSE': return ttsPause(state, action);
    case 'TTS_RESUME': return ttsResume(state, action);
    case 'TTS_STOP': return ttsStop(state, action);
    case 'TTS_MUTE_TOGGLE': return ttsMuteToggle(state, action);
    case 'TTS_STATUS': return ttsStatus(state, action);
    case 'SET_TTS_RATE': return setTtsRate(state, action);
    case 'UNRECOGNISED': return unrecognised(state, action);
    case 'RESET': return reset(state, action);
    default: return { ...state, effects: [] };
  }
}

// ------------------------------------------------------------------ store

export function createStore(reducer = reduce, init = initialState()) {
  let state = init;
  const listeners = new Set();
  return {
    getState: () => state,
    dispatch(action) {
      state = reducer(state, action);
      for (const fn of [...listeners]) fn(state, action);
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

// ------------------------------------------------------------------ view model

function visibleRecipes(state) {
  let list = searchRecipes(state.query, RECIPES);
  if (state.filter === 'quick') list = list.filter((r) => r.tags.includes('quick'));
  else if (state.filter === 'saved') list = list.filter((r) => state.saved.includes(r.id));
  return list;
}

/**
 * Read-only view-model for the UI. `now` is optional: when given, running
 * timers report live remainingMs; otherwise the last ticked value is used.
 */
export function derive(state, now) {
  const recipe = currentRecipe(state);
  const stepCount = recipe ? recipe.steps.length : 0;
  const inFocus = state.screen === SCREENS.FOCUS && !!recipe;
  const step = inFocus && !state.completed ? recipe.steps[state.stepIndex] : null;
  const stepIngredients = step
    ? step.ingredients.map((name) => recipe.ingredients.find((i) => i.name === name) ?? { name, qty: '' })
    : [];
  const timers = state.timers
    .map((t) => ({
      ...t,
      remainingMs: !t.done && !t.paused && Number.isFinite(now) ? Math.max(0, t.endAt - now) : t.remainingMs,
    }))
    .sort((a, b) => Number(b.done) - Number(a.done) || a.remainingMs - b.remainingMs);
  return {
    screen: state.screen,
    recipe,
    isSaved: recipe ? state.saved.includes(recipe.id) : false,
    step,
    stepIndex: state.stepIndex,
    stepNumber: state.stepIndex + 1,
    stepCount,
    stepIngredients,
    completed: state.completed,
    canPrev: inFocus && (state.completed || state.stepIndex > 0),
    canNext: inFocus && !state.completed,
    isLastStep: inFocus && state.stepIndex === stepCount - 1,
    visibleRecipes: visibleRecipes(state),
    fontScale: FONT_LEVELS[state.fontLevel] ?? FONT_LEVELS[DEFAULT_FONT_LEVEL],
    activeTimers: timers,
    tts: state.tts,
    lastFeedback: state.lastFeedback,
  };
}
