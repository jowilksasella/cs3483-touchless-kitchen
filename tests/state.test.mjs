// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { RECIPES, searchRecipes, getRecipe } from '../js/recipes.js';
import { SCREENS, FONT_LEVELS, initialState, reduce, createStore, derive } from '../js/state.js';

/** Apply actions in order, return the final state. */
const run = (state, ...actions) => actions.reduce((s, a) => reduce(s, a), state);
const sounds = (s) => s.effects.filter((e) => e.kind === 'sound').map((e) => e.name);
const speaks = (s) => s.effects.filter((e) => e.kind === 'speak').map((e) => e.text);
const inFocus = (id = 'fried-rice') =>
  run(initialState(), { type: 'OPEN_RECIPE', id }, { type: 'START_COOKING' });

test('recipe library: 8 dishes, valid steps, timers and SVGs', () => {
  assert.deepEqual(RECIPES.map((r) => r.name),
    ['Fried Rice', 'Pancakes', 'Tomato & Egg', 'Beef Stew', 'Cookies', 'Corn Soup', 'Curry', 'Salad']);
  for (const r of RECIPES) {
    assert.ok(r.steps.length >= 6 && r.steps.length <= 8, `${r.id} step count`);
    assert.ok(r.steps.some((s) => typeof s.timerSec === 'number'), `${r.id} has a timer step`);
    assert.equal(r.tags.includes('quick'), r.minutes <= 15, `${r.id} quick tag`);
    const names = new Set(r.ingredients.map((i) => i.name));
    for (const s of r.steps) for (const n of s.ingredients) assert.ok(names.has(n), `${r.id}: ${n}`);
    assert.match(r.svg, /^<svg[^>]*viewBox="0 0 120 90"/);
    assert.doesNotMatch(r.svg, /https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
    assert.equal(getRecipe(r.id), r);
  }
  assert.equal(getRecipe('nope'), null);
});

test('navigation Home -> Overview -> Focus -> Overview -> Home', () => {
  let s = initialState();
  assert.equal(s.screen, SCREENS.HOME);
  s = reduce(s, { type: 'OPEN_RECIPE', id: 'curry', source: 'gesture', now: 5 });
  assert.equal(s.screen, SCREENS.OVERVIEW);
  assert.equal(s.recipeId, 'curry');
  assert.deepEqual(s.lastFeedback, { kind: 'ok', message: 'Opened Curry', source: 'gesture', at: 5 });
  s = reduce(s, { type: 'START_COOKING', source: 'voice' });
  assert.equal(s.screen, SCREENS.FOCUS);
  assert.equal(s.stepIndex, 0);
  assert.deepEqual(s.effects.map((e) => e.kind), ['cancelSpeech', 'speak', 'sound']);
  assert.match(speaks(s)[0], /^Step 1 of 7\. Cut the chicken/);
  assert.deepEqual(sounds(s), ['confirm']);
  s = reduce(s, { type: 'NEXT_STEP' });
  assert.equal(s.stepIndex, 1);
  assert.equal(s.lastFeedback.message, 'Step 2 of 7');
  s = reduce(s, { type: 'EXIT_FOCUS' });
  assert.equal(s.screen, SCREENS.OVERVIEW);
  assert.ok(s.effects.some((e) => e.kind === 'cancelSpeech'));
  s = reduce(s, { type: 'BACK' });
  assert.equal(s.screen, SCREENS.HOME);
  assert.equal(s.recipeId, null);
});

test('Step 1 boundary: swipe right / PREV_STEP / BACK stay in Focus at step 0', () => {
  const s0 = inFocus();
  for (const action of [{ type: 'SWIPE', dir: 'right' }, { type: 'PREV_STEP' }, { type: 'BACK' }]) {
    const s = reduce(s0, action);
    assert.equal(s.screen, SCREENS.FOCUS, action.type);
    assert.equal(s.stepIndex, 0);
    assert.equal(s.lastFeedback.kind, 'info');
    assert.match(s.lastFeedback.message, /Already at step 1.*Exit/);
    assert.deepEqual(sounds(s), ['error']);
    assert.deepEqual(speaks(s), []);
  }
  // swipe left = next step
  assert.equal(reduce(s0, { type: 'SWIPE', dir: 'left' }).stepIndex, 1);
});

test('Overview swipe right -> Home; Home swipes are no-op hints', () => {
  const ov = run(initialState(), { type: 'OPEN_RECIPE', id: 'salad' });
  const home = reduce(ov, { type: 'SWIPE', dir: 'right' });
  assert.equal(home.screen, SCREENS.HOME);
  const left = reduce(ov, { type: 'SWIPE', dir: 'left' });
  assert.equal(left.screen, SCREENS.OVERVIEW);
  assert.equal(left.lastFeedback.kind, 'info');
  for (const dir of ['left', 'right']) {
    const h = reduce(home, { type: 'SWIPE', dir });
    assert.equal(h.screen, SCREENS.HOME);
    assert.equal(h.lastFeedback.kind, 'info');
  }
});

test('completion closure stays in Focus; PREV_STEP returns to last step', () => {
  let s = inFocus('salad'); // 6 steps
  for (let i = 0; i < 5; i++) s = reduce(s, { type: 'NEXT_STEP' });
  assert.equal(s.stepIndex, 5);
  assert.equal(derive(s).isLastStep, true);
  s = reduce(s, { type: 'NEXT_STEP' });
  assert.equal(s.screen, SCREENS.FOCUS);
  assert.equal(s.completed, true);
  assert.match(speaks(s)[0], /^Recipe complete/);
  assert.equal(derive(s).canNext, false);
  assert.equal(derive(s).canPrev, true);
  const again = reduce(s, { type: 'NEXT_STEP' });
  assert.equal(again.completed, true);
  assert.equal(again.lastFeedback.kind, 'info');
  s = reduce(s, { type: 'PREV_STEP' });
  assert.equal(s.completed, false);
  assert.equal(s.stepIndex, 5);
  assert.equal(s.screen, SCREENS.FOCUS);
});

test('save / unsave emit persistSaved; duplicates are no-ops', () => {
  let s = run(initialState(), { type: 'OPEN_RECIPE', id: 'pancakes' });
  s = reduce(s, { type: 'SAVE' });
  assert.deepEqual(s.saved, ['pancakes']);
  assert.deepEqual(s.effects.find((e) => e.kind === 'persistSaved'), { kind: 'persistSaved', saved: ['pancakes'] });
  const dup = reduce(s, { type: 'SAVE' });
  assert.deepEqual(dup.saved, ['pancakes']);
  assert.equal(dup.effects.some((e) => e.kind === 'persistSaved'), false);
  s = reduce(s, { type: 'TOGGLE_SAVE' });
  assert.deepEqual(s.saved, []);
  assert.deepEqual(s.effects.find((e) => e.kind === 'persistSaved').saved, []);
  s = reduce(s, { type: 'TOGGLE_SAVE' });
  s = reduce(s, { type: 'UNSAVE' });
  assert.deepEqual(s.saved, []);
  // initialState sanitises persisted ids
  assert.deepEqual(initialState({ saved: ['curry', 'curry', 'ghost', 3] }).saved, ['curry']);
});

test('search tolerates speech forms; quick + saved filters', () => {
  assert.deepEqual(searchRecipes('tomato and egg').map((r) => r.id), ['tomato-egg']);
  assert.deepEqual(searchRecipes('Tomato & Egg').map((r) => r.id), ['tomato-egg']);
  const egg = searchRecipes('egg').map((r) => r.id);
  assert.ok(egg.includes('tomato-egg') && egg.includes('fried-rice') && !egg.includes('salad'));
  assert.deepEqual(searchRecipes('EGGS').map((r) => r.id), egg);
  assert.equal(searchRecipes('').length, 8);

  let s = reduce(initialState(), { type: 'SEARCH', query: 'tomato and egg' });
  assert.deepEqual(derive(s).visibleRecipes.map((r) => r.id), ['tomato-egg']);
  s = reduce(s, { type: 'SEARCH', query: 'zzz' });
  assert.equal(derive(s).visibleRecipes.length, 0);
  assert.equal(s.lastFeedback.kind, 'info');
  s = run(s, { type: 'SEARCH', query: '' }, { type: 'SET_FILTER', filter: 'quick' });
  assert.deepEqual(derive(s).visibleRecipes.map((r) => r.name), ['Fried Rice', 'Tomato & Egg', 'Salad']);
  assert.ok(derive(s).visibleRecipes.every((r) => r.minutes <= 15));
  s = run(s, { type: 'OPEN_RECIPE', id: 'curry' }, { type: 'SAVE' }, { type: 'GO_HOME' }, { type: 'SET_FILTER', filter: 'saved' });
  assert.deepEqual(derive(s).visibleRecipes.map((r) => r.id), ['curry']);
  // search is refused inside Focus (protects the cooking session)
  const f = reduce(inFocus(), { type: 'SEARCH', query: 'curry' });
  assert.equal(f.screen, SCREENS.FOCUS);
});

test('font size clamps at both ends', () => {
  let s = initialState();
  assert.equal(s.fontLevel, 1);
  assert.equal(derive(s).fontScale, 1.0);
  for (let i = 0; i < 10; i++) s = reduce(s, { type: 'FONT_UP' });
  assert.equal(s.fontLevel, FONT_LEVELS.length - 1);
  assert.equal(derive(s).fontScale, 1.6);
  assert.match(s.lastFeedback.message, /largest/);
  assert.deepEqual(sounds(s), ['error']);
  for (let i = 0; i < 10; i++) s = reduce(s, { type: 'FONT_DOWN' });
  assert.equal(s.fontLevel, 0);
  assert.equal(derive(s).fontScale, 0.85);
  assert.match(s.lastFeedback.message, /smallest/);
  assert.equal(reduce(s, { type: 'SET_FONT', level: 99 }).fontLevel, 4);
  assert.equal(reduce(s, { type: 'SET_FONT', level: -3 }).fontLevel, 0);
});

test('timer add / tick / done', () => {
  const now = 1_000_000;
  let s = reduce(inFocus(), { type: 'TIMER_ADD', durationMs: 10_000, label: 'Stir rice', now });
  assert.equal(s.timers.length, 1);
  const t = s.timers[0];
  assert.deepEqual(t, { id: 't1', label: 'Stir rice', durationMs: 10_000, endAt: now + 10_000, remainingMs: 10_000, paused: false, done: false });
  s = reduce(s, { type: 'TIMER_TICK', now: now + 4_000 });
  assert.equal(s.timers[0].remainingMs, 6_000);
  assert.equal(s.timers[0].done, false);
  assert.deepEqual(s.effects, []);
  s = reduce(s, { type: 'TIMER_TICK', now: now + 10_000 });
  assert.equal(s.timers[0].done, true);
  assert.equal(s.timers[0].remainingMs, 0);
  assert.deepEqual(sounds(s), ['timerDone']);
  assert.deepEqual(speaks(s), ['Timer finished for Stir rice']);
  // further ticks do not re-fire
  s = reduce(s, { type: 'TIMER_TICK', now: now + 11_000 });
  assert.deepEqual(s.effects, []);
  s = reduce(s, { type: 'TIMER_CANCEL', id: 't1' });
  assert.equal(s.timers.length, 0);
  // invalid duration rejected
  assert.equal(reduce(s, { type: 'TIMER_ADD', durationMs: 0, now }).lastFeedback.kind, 'error');
});

test('timer pause / resume keeps remaining time correct', () => {
  const now = 50_000;
  let s = reduce(initialState(), { type: 'TIMER_ADD', durationMs: 60_000, label: 'Boil', now });
  s = reduce(s, { type: 'TIMER_PAUSE', now: now + 20_000 }); // 40 s left
  assert.equal(s.timers[0].paused, true);
  assert.equal(s.timers[0].remainingMs, 40_000);
  s = reduce(s, { type: 'TIMER_TICK', now: now + 500_000 }); // paused: no change
  assert.equal(s.timers[0].remainingMs, 40_000);
  assert.equal(s.timers[0].done, false);
  s = reduce(s, { type: 'TIMER_RESUME', now: now + 100_000 });
  assert.equal(s.timers[0].endAt, now + 140_000);
  assert.equal(derive(s, now + 130_000).activeTimers[0].remainingMs, 10_000);
  s = reduce(s, { type: 'TIMER_TICK', now: now + 139_999 });
  assert.equal(s.timers[0].done, false);
  s = reduce(s, { type: 'TIMER_TICK', now: now + 140_000 });
  assert.equal(s.timers[0].done, true);
});

test('TTS controls and mute', () => {
  let s = inFocus();
  assert.equal(s.tts.status, 'speaking');
  s = reduce(s, { type: 'TTS_PAUSE' });
  assert.equal(s.tts.status, 'paused');
  assert.ok(s.effects.some((e) => e.kind === 'pauseSpeech'));
  s = reduce(s, { type: 'TTS_RESUME' });
  assert.equal(s.tts.status, 'speaking');
  s = reduce(s, { type: 'TTS_STATUS', status: 'idle' });
  assert.equal(s.tts.status, 'idle');
  assert.deepEqual(s.effects, []);
  s = reduce(s, { type: 'TTS_REPEAT' });
  assert.match(speaks(s)[0], /^Step 1 of 8/);
  s = reduce(s, { type: 'TTS_MUTE_TOGGLE' });
  assert.equal(s.tts.status, 'muted');
  s = reduce(s, { type: 'TTS_STATUS', status: 'idle' }); // engine cannot unmute
  assert.equal(s.tts.status, 'muted');
  s = reduce(s, { type: 'NEXT_STEP' });
  assert.deepEqual(speaks(s), []);
  assert.ok(s.effects.some((e) => e.kind === 'cancelSpeech'));
  s = reduce(s, { type: 'SET_TTS_RATE', rate: 1.15 });
  assert.equal(s.tts.rate, 1.15);
  assert.equal(reduce(s, { type: 'SET_TTS_RATE', rate: 0.5 }).tts.rate, 0.9);
});

test('UNRECOGNISED gives error feedback with a concrete command', () => {
  const s = reduce(inFocus(), { type: 'UNRECOGNISED', transcript: 'blah', source: 'voice' });
  assert.equal(s.lastFeedback.kind, 'error');
  assert.equal(s.lastFeedback.source, 'voice');
  assert.match(s.lastFeedback.message, /blah.*"Next step"/);
  assert.deepEqual(sounds(s), ['error']);
});

test('effects are reset on every action', () => {
  const s = inFocus();
  assert.ok(s.effects.length > 0);
  assert.deepEqual(reduce(s, { type: 'TTS_STATUS', status: 'speaking' }).effects, []);
  assert.deepEqual(reduce(s, { type: 'NOT_A_REAL_ACTION' }).effects, []);
});

test('purity: reducer never mutates its input', () => {
  const now = 1000;
  const actions = [
    { type: 'OPEN_RECIPE', id: 'beef-stew' }, { type: 'SAVE' }, { type: 'START_COOKING' },
    { type: 'TIMER_ADD', durationMs: 5000, label: 'x', now }, { type: 'TIMER_TICK', now: now + 1000 },
    { type: 'TIMER_PAUSE', now: now + 2000 }, { type: 'TIMER_RESUME', now: now + 3000 },
    { type: 'NEXT_STEP' }, { type: 'PREV_STEP' }, { type: 'SWIPE', dir: 'right' }, { type: 'SWIPE', dir: 'left' },
    { type: 'TOGGLE_INGREDIENTS' }, { type: 'FONT_UP' }, { type: 'TTS_PAUSE' }, { type: 'TTS_MUTE_TOGGLE' },
    { type: 'TIMER_TICK', now: now + 99_000 }, { type: 'TIMER_CANCEL' }, { type: 'EXIT_FOCUS' },
    { type: 'UNSAVE' }, { type: 'BACK' }, { type: 'SEARCH', query: 'egg' }, { type: 'SET_FILTER', filter: 'quick' },
    { type: 'UNRECOGNISED', transcript: '?' }, { type: 'RESET' },
  ];
  let s = initialState({ saved: ['salad'] });
  for (const a of actions) {
    const before = structuredClone(s);
    const next = reduce(s, a);
    assert.deepEqual(s, before, `mutated by ${a.type}`);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next, `${a.type} result not JSON-serialisable`);
    s = next;
  }
  assert.deepEqual(s.saved, ['salad']); // RESET keeps saved recipes
  assert.equal(s.screen, SCREENS.HOME);
});

test('createStore dispatch / subscribe / unsubscribe', () => {
  const store = createStore();
  const seen = [];
  const off = store.subscribe((st, a) => seen.push([st.screen, a.type]));
  store.dispatch({ type: 'OPEN_RECIPE', id: 'cookies' });
  off();
  store.dispatch({ type: 'START_COOKING' });
  assert.deepEqual(seen, [['overview', 'OPEN_RECIPE']]);
  assert.equal(store.getState().screen, SCREENS.FOCUS);
  assert.equal(derive(store.getState()).canPrev, false);
});
