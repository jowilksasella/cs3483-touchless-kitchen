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
// Home toolbar shows All / Easy / Medium / Hard / Saved; 'quick' stays reachable by voice.
export const FILTERS = Object.freeze(['all', 'easy', 'medium', 'hard', 'quick', 'saved']);
export const TTS_RATES = Object.freeze([0.9, 1.0, 1.15]);
export const TTS_STATUSES = Object.freeze(['idle', 'speaking', 'paused', 'muted']);
/** TIMER_ADJUST never shortens a timer below this (protects against an accidental "minus" zeroing it). */
export const TIMER_MIN_MS = 10_000;
/** Actions that record a one-level undo snapshot when they succeed (feedback kind 'ok'). */
export const UNDOABLE_ACTIONS = Object.freeze([
  'OPEN_RECIPE', 'BACK', 'GO_HOME', 'START_COOKING', 'EXIT_FOCUS', 'NEXT_STEP', 'PREV_STEP', 'SWIPE',
  'SAVE', 'UNSAVE', 'TOGGLE_SAVE', 'SEARCH', 'SET_FILTER',
  'OPEN_INGREDIENTS', 'CLOSE_INGREDIENTS', 'TOGGLE_INGREDIENTS',
  'OPEN_TIMER_PANEL', 'CLOSE_TIMER_PANEL', 'TOGGLE_TIMER_PANEL',
  'FONT_UP', 'FONT_DOWN', 'SET_FONT',
  'TIMER_ADD', 'TIMER_ADJUST', 'TIMER_PAUSE', 'TIMER_RESUME', 'TIMER_CANCEL', 'TIMER_CANCEL_ALL',
]);
const UNDOABLE = new Set(UNDOABLE_ACTIONS);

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
    timersOpen: false,
    fontLevel: DEFAULT_FONT_LEVEL,
    timers: [],
    nextTimerId: 1,
    tts: { status: 'idle', rate: 1.0 },
    effects: [],
    lastFeedback: null,
    // Round 2 — error recovery (see HANDOFF ADR 26):
    undoEntry: null, // { label, actionType, timersChanged, prev: {core fields} } — one level, never nested
    recovery: null, // { kind:'unrecognised'|'confirm', transcript, reason, message, options:[{label, action}] }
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

/** Leaving FOCUS (or Overview) — stop reading, close the drawer and the timer panel. */
function leaveCooking(state, screen) {
  return {
    ...state,
    screen,
    stepIndex: 0,
    completed: false,
    ingredientsOpen: false,
    timersOpen: false,
    tts: isMuted(state) ? state.tts : { ...state.tts, status: 'idle' },
  };
}

/** Speak `text` unless muted: returns the state (tts → speaking) and the effects to append. */
function withSpeech(state, text) {
  if (isMuted(state)) return { state, effects: [] };
  return {
    state: { ...state, tts: { ...state.tts, status: 'speaking' } },
    effects: [{ kind: 'cancelSpeech' }, { kind: 'speak', text }],
  };
}

/** "4 minutes 12 seconds" — for speech (formatDuration is the short on-screen form). */
function spokenDuration(ms) {
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const parts = [];
  if (m) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  if (s || !m) parts.push(`${s} second${s === 1 ? '' : 's'}`);
  return parts.join(' ');
}

/** Live remaining time of a timer (running ones need `now`, else the last ticked value). */
function liveRemaining(t, now) {
  if (t.done) return 0;
  if (t.paused || !Number.isFinite(now)) return t.remainingMs;
  return Math.max(0, t.endAt - now);
}

/** Done first, then least time left (same order as derive().activeTimers). */
function sortedTimers(timers, now) {
  return timers
    .map((t) => ({ ...t, remainingMs: liveRemaining(t, now) }))
    .sort((a, b) => Number(b.done) - Number(a.done) || a.remainingMs - b.remainingMs);
}

function stepIngredientList(recipe, index) {
  const step = recipe.steps[index];
  return step ? step.ingredients.map((name) => recipe.ingredients.find((i) => i.name === name) ?? { name, qty: '' }) : [];
}

/** "a; b; and c" for speech. */
function joinSpoken(items) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join('; ')}; and ${items[items.length - 1]}`;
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
  if (state.screen === SCREENS.HOME) return "Point and hold on a recipe card, or say \"Open fried rice\"";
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
    const next = { ...state, completed: true, ingredientsOpen: false, timersOpen: false };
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
  return hint(state, action, 'Swipes work inside a recipe. Point and hold on a card to open it');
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
  let next = { ...state, query, ...(query ? { filter: 'all' } : {}) };
  if (state.screen !== SCREENS.HOME) next = { ...leaveCooking(next, SCREENS.HOME), recipeId: null };
  if (!query) return ok(next, action, 'Showing all recipes');
  const n = visibleRecipes(next).length;
  if (n === 0) return hint(next, action, `No recipes match "${query}". Try "Search curry"`);
  return ok(next, action, `${n} recipe${n === 1 ? '' : 's'} match "${query}"`);
}

function setFilter(state, action) {
  if (!FILTERS.includes(action.filter)) return fail(state, action, 'Unknown filter');
  if (action.filter === state.filter && !state.query) return hint(state, action, `Already showing ${action.filter}`, { sound: null });
  const label = {
    all: 'all recipes', easy: 'easy recipes', medium: 'medium recipes', hard: 'hard recipes',
    quick: 'quick recipes (15 min or less)', saved: 'saved recipes',
  }[action.filter];
  return ok({ ...state, filter: action.filter, query: '' }, action, `Showing ${label}`);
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

/** High-risk: with ≥ 2 active timers ask first (confirm recovery) unless `force`. */
function timerCancelAll(state, action) {
  const active = state.timers.filter((t) => !t.done);
  if (active.length >= 2 && !action.force) {
    const message = `Cancel all ${active.length} active timers?`;
    const recovery = {
      kind: 'confirm',
      transcript: String(action.transcript ?? ''),
      reason: 'cancel-all-timers',
      message,
      options: [
        { label: 'Confirm cancel', action: { type: 'TIMER_CANCEL_ALL', force: true } },
        { label: 'Keep timers', action: { type: 'DISMISS_RECOVERY' } },
      ],
    };
    const sp = withSpeech({ ...state, recovery }, `${message} Say "Confirm" or "No".`);
    return hint(sp.state, action, message, { sound: null, effects: sp.effects });
  }
  const { id, ...rest } = action; // all timers, including finished ones
  return timerCancel(state, rest);
}

/** ± time on one timer (`id`, default = the active timer closest to done); never below TIMER_MIN_MS. */
function timerAdjust(state, action) {
  const { deltaMs, now } = action;
  if (!Number.isFinite(deltaMs) || deltaMs === 0) return fail(state, action, 'Unknown timer change');
  const candidates = sortedTimers(state.timers.filter((t) => !t.done && (action.id ? t.id === action.id : true)), now);
  if (!candidates.length) return hint(state, action, 'No active timer to adjust. Say "Set timer for 5 minutes"');
  const target = candidates[0];
  if (!target.paused && !Number.isFinite(now)) return fail(state, action, 'Timer needs the current time');
  const rem = target.remainingMs;
  let newRem = rem + deltaMs;
  let clamped = false;
  if (deltaMs < 0) {
    if (rem <= TIMER_MIN_MS) return hint(state, action, `${target.label} is already at the 10 s minimum`);
    if (newRem < TIMER_MIN_MS) { newRem = TIMER_MIN_MS; clamped = true; }
  }
  const applied = newRem - rem;
  const timers = state.timers.map((t) => (t.id !== target.id ? t : {
    ...t,
    remainingMs: newRem,
    durationMs: Math.max(newRem, t.durationMs + applied),
    endAt: t.paused ? null : now + newRem,
  }));
  const message = clamped
    ? `${target.label} shortened to the 10 s minimum`
    : applied > 0 ? `Added ${formatDuration(applied)} to ${target.label}` : `Removed ${formatDuration(-applied)} from ${target.label}`;
  return ok({ ...state, timers }, action, message);
}

/** Eyes-free status: speak the time left of one timer (`timerId`) or, without it, of every timer. Changes no timer. */
function timerCheck(state, action) {
  if (!state.timers.length) {
    const message = 'No active timers. Say "Set timer for 5 minutes".';
    const sp = withSpeech(state, message);
    return hint(sp.state, action, message, { sound: null, effects: sp.effects });
  }
  const only = action.timerId ?? null;
  const pool = only === null ? state.timers : state.timers.filter((t) => t.id === only);
  if (!pool.length) return hint(state, action, 'Timer not found');
  const list = sortedTimers(pool, action.now);
  const shown = list.map((t) => (t.done ? `done — ${t.label}` : `${formatDuration(t.remainingMs)}${t.paused ? ' (paused)' : ''} — ${t.label}`));
  const said = list.map((t) => (t.done
    ? `${t.label} is finished.`
    : `${spokenDuration(t.remainingMs)} left on ${t.label}${t.paused ? ', paused' : ''}.`));
  const sp = withSpeech(state, said.join(' '));
  return ok(sp.state, action, `Time left: ${shown.join('; ')}`, sp.effects);
}

function setTimerPanel(state, action, want) {
  if (state.screen !== SCREENS.FOCUS) return hint(state, action, 'The timer panel opens in cooking mode');
  const open = want === 'toggle' ? !state.timersOpen : want;
  // Guard: the panel only opens while a step is shown (Focus and not completed). Closing is always allowed.
  if (open && state.completed) return hint(state, action, 'Recipe already complete. Say "Exit" to return to overview');
  if (open === state.timersOpen) {
    return hint(state, action, open ? 'Timers already open' : 'Timers already closed', { sound: null });
  }
  return ok({ ...state, timersOpen: open }, action, open ? 'Timers' : 'Timers closed');
}

// ---- ingredients read-out

/** Focus: this step's ingredients with quantities; Overview (or after the last step): the full list. */
function readIngredients(state, action) {
  const recipe = currentRecipe(state);
  if (!recipe || state.screen === SCREENS.HOME) return hint(state, action, 'Open a recipe first');
  const shown = (i) => (i.qty ? `${i.name} (${i.qty})` : i.name);
  const said = (i) => (i.qty ? `${i.name}, ${i.qty}` : i.name);
  let items;
  let subject;
  if (state.screen === SCREENS.FOCUS && !state.completed) {
    items = stepIngredientList(recipe, state.stepIndex);
    subject = `Step ${state.stepIndex + 1}`;
    if (!items.length) {
      const message = 'No new ingredients for this step. Say "Ingredients" to view the full list.';
      const sp = withSpeech(state, message);
      return hint(sp.state, action, message, { sound: null, effects: sp.effects });
    }
  } else {
    items = recipe.ingredients;
    subject = recipe.name;
  }
  const sp = withSpeech(state, `${subject} needs ${joinSpoken(items.map(said))}.`);
  return ok(sp.state, action, `${subject} needs: ${items.map(shown).join(' · ')}`, sp.effects);
}

// ---- error recovery: undo, unrecognised suggestions, confirmations

/** Default 2–3 executable suggestions for the current screen (labels are speakable commands). */
export function defaultSuggestions({ screen, completed = false } = {}) {
  if (screen === SCREENS.FOCUS) {
    return completed
      ? [
        { label: 'Exit', action: { type: 'EXIT_FOCUS' } },
        { label: 'Go back', action: { type: 'PREV_STEP' } },
        { label: 'Repeat', action: { type: 'TTS_REPEAT' } },
      ]
      : [
        { label: 'Next step', action: { type: 'NEXT_STEP' } },
        { label: 'Repeat', action: { type: 'TTS_REPEAT' } },
        { label: 'Ingredients', action: { type: 'OPEN_INGREDIENTS' } },
      ];
  }
  if (screen === SCREENS.OVERVIEW) {
    return [
      { label: 'Start cooking', action: { type: 'START_COOKING' } },
      { label: 'Read ingredients', action: { type: 'READ_INGREDIENTS' } },
      { label: 'Back', action: { type: 'BACK' } },
    ];
  }
  return [
    { label: 'Show all', action: { type: 'SET_FILTER', filter: 'all' } },
    { label: 'Easy recipes', action: { type: 'SET_FILTER', filter: 'easy' } },
    { label: 'Open fried rice', action: { type: 'OPEN_RECIPE', id: 'fried-rice' } },
  ];
}

/** Keep only well-formed, JSON-safe options (max 3 suggestions). */
function cleanOptions(list, max = 3) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((o) => o && typeof o.label === 'string' && o.label.trim() && o.action && typeof o.action.type === 'string')
    .slice(0, max)
    .map((o) => ({ label: o.label.trim(), action: JSON.parse(JSON.stringify(o.action)) }));
}

const SNAPSHOT_FIELDS = ['screen', 'recipeId', 'query', 'filter', 'saved', 'stepIndex', 'completed',
  'ingredientsOpen', 'timersOpen', 'fontLevel', 'timers', 'nextTimerId', 'tts'];

/** Core fields only (never undoEntry / recovery / effects / feedback); running timers store live time left. */
function snapshot(state, now) {
  const prev = {};
  for (const k of SNAPSHOT_FIELDS) prev[k] = state[k];
  prev.timers = state.timers.map((t) => (!t.done && !t.paused && Number.isFinite(now)
    ? { ...t, remainingMs: Math.max(0, t.endAt - now) }
    : t));
  return prev;
}

function undoLabel(prev, action, next) {
  switch (action.type) {
    case 'OPEN_RECIPE': return 'Open recipe';
    case 'GO_HOME': return 'Go home';
    case 'START_COOKING': return 'Start cooking';
    case 'EXIT_FOCUS': return 'Exit cooking';
    case 'NEXT_STEP': return 'Next step';
    case 'PREV_STEP': return 'Previous step';
    case 'BACK': return prev.screen === SCREENS.FOCUS ? 'Previous step' : 'Back';
    case 'SWIPE':
      if (prev.screen === SCREENS.FOCUS) return action.dir === 'left' ? 'Next step' : 'Previous step';
      return 'Back';
    case 'SAVE': case 'UNSAVE': case 'TOGGLE_SAVE':
      return next.saved.length > prev.saved.length ? 'Save recipe' : 'Remove from Saved';
    case 'SEARCH': return 'Search';
    case 'SET_FILTER': return 'Change filter';
    case 'OPEN_INGREDIENTS': case 'CLOSE_INGREDIENTS': case 'TOGGLE_INGREDIENTS':
      return next.ingredientsOpen ? 'Open ingredients' : 'Close ingredients';
    case 'OPEN_TIMER_PANEL': case 'CLOSE_TIMER_PANEL': case 'TOGGLE_TIMER_PANEL':
      return next.timersOpen ? 'Open timers' : 'Close timers';
    case 'FONT_UP': case 'FONT_DOWN': case 'SET_FONT': return 'Text size';
    case 'TIMER_ADD': return 'Add timer';
    case 'TIMER_ADJUST': return 'Adjust timer';
    case 'TIMER_PAUSE': return 'Pause timer';
    case 'TIMER_RESUME': return 'Resume timer';
    case 'TIMER_CANCEL': case 'TIMER_CANCEL_ALL':
      return prev.timers.length - next.timers.length > 1 ? 'Cancel all timers' : 'Cancel timer';
    default: return 'Last action';
  }
}

function undo(state, action) {
  const entry = state.undoEntry;
  if (!entry) return hint(state, action, 'Nothing to undo');
  const p = entry.prev;
  const next = {
    ...state,
    screen: p.screen,
    recipeId: p.recipeId,
    query: p.query,
    filter: p.filter,
    saved: p.saved,
    stepIndex: p.stepIndex,
    completed: p.completed,
    ingredientsOpen: p.ingredientsOpen,
    timersOpen: p.timersOpen,
    fontLevel: p.fontLevel,
    undoEntry: null,
  };
  // Timers are restored only when the undone action changed them (undoing "Next step"
  // must not rewind running timers). Running ones continue from the time they showed
  // at the mistaken command: endAt = now + remainingMs (no jump).
  if (entry.timersChanged) {
    const now = action.now;
    next.timers = p.timers.map((t) => (!t.done && !t.paused && Number.isFinite(now) ? { ...t, endAt: now + t.remainingMs } : t));
    next.nextTimerId = p.nextTimerId;
  }
  // tts (mute / rate) is deliberately NOT restored: a mute after the action stays a mute.
  const effects = [];
  if (p.saved.join('|') !== state.saved.join('|')) effects.push({ kind: 'persistSaved', saved: p.saved });
  const backToStep = p.screen === SCREENS.FOCUS && !p.completed && getRecipe(p.recipeId);
  const sp = withSpeech(next, backToStep ? `Undone. Back to step ${p.stepIndex + 1}.` : `Undone: ${entry.label}.`);
  return ok(sp.state, action, `Undone: ${entry.label}`, [...effects, ...sp.effects]);
}

/** Ambiguous "open egg": one match opens it, several ask the user to pick (≤ 3 dishes + Cancel). */
function ambiguousOpen(state, action) {
  const ids = [...new Set((Array.isArray(action.ids) ? action.ids : []).filter((id) => getRecipe(id)))];
  if (!ids.length) return fail(state, action, `Recipe not found. ${homeHint(state)}`);
  if (ids.length === 1) return reduce(state, { ...action, type: 'OPEN_RECIPE', id: ids[0] });
  if (state.screen === SCREENS.FOCUS) return hint(state, action, 'Say "Exit" to leave cooking mode first');
  const query = String(action.query ?? '').trim();
  const picks = ids.slice(0, 3).map(getRecipe);
  const message = `Multiple dishes match "${query}" — pick one or say the full name`;
  const recovery = {
    kind: 'confirm',
    transcript: String(action.transcript ?? query),
    reason: 'ambiguous-open',
    message,
    options: [
      ...picks.map((r) => ({ label: r.name, action: { type: 'OPEN_RECIPE', id: r.id } })),
      { label: 'Cancel', action: { type: 'DISMISS_RECOVERY' } },
    ],
  };
  const names = picks.map((r) => r.name);
  const sp = withSpeech({ ...state, recovery }, `Did you mean ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}?`);
  return hint(sp.state, action, message, { sound: null, effects: sp.effects });
}

/** Run option `index` (default 0) of the pending recovery; the bar closes either way. */
function confirmRecovery(state, action) {
  const rec = state.recovery;
  if (!rec) return hint(state, action, 'Nothing to confirm', { sound: null });
  const index = action.index ?? 0;
  if (!Number.isInteger(index) || index < 0) return fail(state, action, 'Unknown option');
  const opt = rec.options[index];
  if (!opt) return hint(state, action, `There is no option ${index + 1}`);
  if (opt.action.type === 'DISMISS_RECOVERY') return dismissRecovery(state, action);
  const inner = { ...opt.action, source: source(action) };
  if (Number.isFinite(action.now)) inner.now = action.now;
  return reduce({ ...state, recovery: null }, inner);
}

function dismissRecovery(state, action) {
  if (!state.recovery) return hint(state, action, 'Nothing to cancel', { sound: null });
  return ok({ ...state, recovery: null }, action, 'Cancelled — nothing changed');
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
  let options = cleanOptions(action.suggestions);
  if (options.length < 2) options = defaultSuggestions(state);
  const recovery = {
    kind: 'unrecognised',
    transcript: heard,
    reason: String(action.reason ?? 'not-understood'),
    message: msg,
    options,
  };
  return { ...fail(state, action, msg), recovery };
}

function reset(state, action) {
  const fresh = initialState({ saved: state.saved });
  return { ...fresh, effects: [{ kind: 'cancelSpeech' }], lastFeedback: feedback('info', 'Demo reset', action) };
}

// ------------------------------------------------------------------ reducer

export function reduce(state, action) {
  if (!action || typeof action.type !== 'string') return { ...state, effects: [] };
  return finalize(state, route(state, action), action);
}

/**
 * Cross-cutting rules applied after every handler:
 *  - a successful (feedback 'ok') undoable action records a one-level undo snapshot;
 *  - any successful action clears a pending recovery bar.
 * Hints / errors leave both untouched.
 */
function finalize(prev, next, action) {
  if (next === prev) return next; // cheap TIMER_TICK path
  const succeeded = next.lastFeedback !== prev.lastFeedback && next.lastFeedback?.kind === 'ok';
  if (!succeeded) return next;
  let out = next;
  if (UNDOABLE.has(action.type)) {
    out = {
      ...out,
      undoEntry: {
        label: undoLabel(prev, action, next),
        actionType: action.type,
        timersChanged: next.timers !== prev.timers || next.nextTimerId !== prev.nextTimerId,
        prev: snapshot(prev, action.now),
      },
    };
  }
  if (out.recovery) out = { ...out, recovery: null };
  return out;
}

function route(state, action) {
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
    case 'TIMER_CANCEL_ALL': return timerCancelAll(state, action);
    case 'TIMER_ADJUST': return timerAdjust(state, action);
    case 'TIMER_CHECK': return timerCheck(state, action);
    case 'OPEN_TIMER_PANEL': return setTimerPanel(state, action, true);
    case 'CLOSE_TIMER_PANEL': return setTimerPanel(state, action, false);
    case 'TOGGLE_TIMER_PANEL': return setTimerPanel(state, action, 'toggle');
    case 'READ_INGREDIENTS': return readIngredients(state, action);
    case 'UNDO': return undo(state, action);
    case 'AMBIGUOUS_OPEN': return ambiguousOpen(state, action);
    case 'CONFIRM_RECOVERY': return confirmRecovery(state, action);
    case 'DISMISS_RECOVERY': return dismissRecovery(state, action);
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
  const q = String(state.query ?? '').trim();
  // Search always has #1 priority across all recipes regardless of filter state.
  if (q) return searchRecipes(q, RECIPES);
  if (state.filter === 'quick') return RECIPES.filter((r) => r.tags.includes('quick'));
  if (state.filter === 'saved') return RECIPES.filter((r) => state.saved.includes(r.id));
  if (state.filter === 'easy' || state.filter === 'medium' || state.filter === 'hard') {
    return RECIPES.filter((r) => r.difficultyId === state.filter);
  }
  return RECIPES;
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
  const stepIngredients = step ? stepIngredientList(recipe, state.stepIndex) : [];
  const timers = sortedTimers(state.timers, now);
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
    timersOpen: !!state.timersOpen,
    canUndo: !!state.undoEntry,
    undoLabel: state.undoEntry?.label ?? null,
    recovery: state.recovery ?? null,
    tts: state.tts,
    lastFeedback: state.lastFeedback,
  };
}
