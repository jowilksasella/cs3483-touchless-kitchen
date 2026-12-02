// Run: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';

import {
  RECIPES, searchRecipes, getRecipe, DIFFICULTIES, difficultyRank, difficultyMeta, groupByDifficulty,
} from '../js/recipes.js';
import { SCREENS, FONT_LEVELS, FILTERS, TIMER_MIN_MS, initialState, reduce, createStore, derive } from '../js/state.js';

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

test('#V6 every recipe has a real dish photo (relative assets/dishes/<id>.jpg that exists) and keeps its SVG fallback', () => {
  const dir = new URL('../assets/dishes/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort();
  assert.deepEqual(files, RECIPES.map((r) => `${r.id}.jpg`).sort(), 'one photo per recipe, none extra');
  for (const r of RECIPES) {
    assert.equal(r.photo, `assets/dishes/${r.id}.jpg`, `${r.id} photo path`);
    assert.match(r.photo, /^assets\/dishes\/[a-z]+(?:-[a-z]+)*\.jpg$/, `${r.id}: relative, lower-case, no URL`);
    assert.ok(existsSync(new URL(`../${r.photo}`, import.meta.url)), `${r.photo} exists`);
    assert.match(r.svg, /^<svg[^>]*viewBox="0 0 120 90"/, `${r.id} keeps the SVG fallback`);
  }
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

// ================================================================== Round 2 (#R2-1)

const T0 = 1_000_000;
const withTimer = (s, ms, label, now = T0) => reduce(s, { type: 'TIMER_ADD', durationMs: ms, label, now });
const ids = (s) => derive(s).visibleRecipes.map((r) => r.id);

test('difficulty: 3 easy / 3 medium / 2 hard, metadata, rank and grouping', () => {
  const by = (d) => RECIPES.filter((r) => r.difficultyId === d).map((r) => r.id);
  assert.deepEqual(by('easy'), ['fried-rice', 'tomato-egg', 'salad']);
  assert.deepEqual(by('medium'), ['pancakes', 'corn-soup', 'curry']);
  assert.deepEqual(by('hard'), ['beef-stew', 'cookies']);
  assert.deepEqual(DIFFICULTIES.map((d) => [d.id, d.label, d.labelZh, d.dots]),
    [['easy', 'Easy', '簡單', '●○○'], ['medium', 'Medium', '中等', '●●○'], ['hard', 'Hard', '困難', '●●●']]);
  assert.deepEqual(DIFFICULTIES.map((d) => [d.bg, d.fg]), [['#DCEBE5', '#1F5244'], ['#F6E9D2', '#7A4B12'], ['#F7E2D6', '#9E3410']]);
  for (const r of RECIPES) {
    assert.equal(r.difficulty, difficultyMeta(r.difficultyId).label, r.id); // display label kept for existing views
    assert.equal(r.difficultyZh, difficultyMeta(r).labelZh, r.id);
    assert.doesNotMatch(r.svg, /#F1F1F1/i, `${r.id}: no cold grey backdrop`);
    assert.match(r.svg, /var\(--art-bg, transparent\)/);
  }
  assert.deepEqual([difficultyRank('easy'), difficultyRank('Medium'), difficultyRank(getRecipe('cookies')), difficultyRank('x')], [0, 1, 2, -1]);
  const groups = groupByDifficulty();
  assert.deepEqual(groups.map((g) => [g.id, g.recipes.length, g.minMinutes, g.maxMinutes]),
    [['easy', 3, 10, 15], ['medium', 3, 20, 40], ['hard', 2, 35, 90]]);
  assert.deepEqual(groupByDifficulty([getRecipe('curry')]).map((g) => g.recipes.length), [0, 1, 0]);
  assert.deepEqual(RECIPES.map((r) => r.id).slice(0, 3), ['fried-rice', 'pancakes', 'tomato-egg'], 'library order unchanged');
});

test('difficulty filters: easy / medium / hard (+ quick kept for voice)', () => {
  assert.deepEqual([...FILTERS], ['all', 'easy', 'medium', 'hard', 'quick', 'saved']);
  let s = reduce(initialState(), { type: 'SET_FILTER', filter: 'easy' });
  assert.deepEqual(ids(s), ['fried-rice', 'tomato-egg', 'salad']);
  assert.equal(s.lastFeedback.message, 'Showing easy recipes');
  s = reduce(s, { type: 'SET_FILTER', filter: 'medium' });
  assert.deepEqual(ids(s), ['pancakes', 'corn-soup', 'curry']);
  s = reduce(s, { type: 'SET_FILTER', filter: 'hard' });
  assert.deepEqual(ids(s), ['beef-stew', 'cookies']);
  assert.equal(reduce(s, { type: 'SET_FILTER', filter: 'hard' }).lastFeedback.message, 'Already showing hard');
  s = run(s, { type: 'SEARCH', query: 'beef' });
  assert.deepEqual(ids(s), ['beef-stew'], 'search matches beef stew');
});

test('V9 search priority: search overrides Easy/Medium/Hard/Saved filters and filter click clears search', () => {
  // User is on Easy filter -> searches "curry" (Medium) -> Curry MUST show and filter resets to all
  let s = run(initialState(), { type: 'SET_FILTER', filter: 'easy' });
  assert.deepEqual(ids(s), ['fried-rice', 'tomato-egg', 'salad']);
  s = reduce(s, { type: 'SEARCH', query: 'curry' });
  assert.deepEqual(ids(s), ['curry']);
  assert.equal(s.filter, 'all');

  // Undo restores back to Easy filter with empty query
  s = reduce(s, { type: 'UNDO' });
  assert.equal(s.filter, 'easy');
  assert.equal(s.query, '');
  assert.deepEqual(ids(s), ['fried-rice', 'tomato-egg', 'salad']);

  // Empty Saved filter -> searching "curry" still finds Curry across all recipes
  s = reduce(s, { type: 'SET_FILTER', filter: 'saved' });
  assert.deepEqual(ids(s), []);
  s = reduce(s, { type: 'SEARCH', query: 'curry' });
  assert.deepEqual(ids(s), ['curry']);

  // Clicking a filter pill after searching clears the old search query
  s = reduce(s, { type: 'SET_FILTER', filter: 'hard' });
  assert.equal(s.query, '');
  assert.deepEqual(ids(s), ['beef-stew', 'cookies']);
});

test('TIMER_ADJUST: +/- 1 min on the timer nearest to done, clamped at 10 s', () => {
  let s = withTimer(inFocus(), 300_000, 'Fried Rice · Step 3');
  s = withTimer(s, 60_000, 'Fried Rice · Step 2');
  s = reduce(s, { type: 'TIMER_ADJUST', deltaMs: 60_000, now: T0 + 1_000 }); // default target = 59 s left
  const t2 = s.timers.find((t) => t.id === 't2');
  assert.equal(t2.remainingMs, 119_000);
  assert.equal(t2.endAt, T0 + 1_000 + 119_000);
  assert.equal(s.timers.find((t) => t.id === 't1').endAt, T0 + 300_000, 'other timer untouched');
  assert.equal(s.lastFeedback.message, 'Added 1 min to Fried Rice · Step 2');
  assert.deepEqual(sounds(s), ['confirm']);
  s = reduce(s, { type: 'TIMER_ADJUST', id: 't1', deltaMs: -60_000, now: T0 + 1_000 });
  assert.equal(s.timers.find((t) => t.id === 't1').remainingMs, 239_000);
  assert.equal(s.lastFeedback.message, 'Removed 1 min from Fried Rice · Step 3');
  s = reduce(s, { type: 'TIMER_ADJUST', id: 't2', deltaMs: -600_000, now: T0 + 2_000 });
  assert.equal(s.timers.find((t) => t.id === 't2').remainingMs, TIMER_MIN_MS);
  assert.equal(s.lastFeedback.message, 'Fried Rice · Step 2 shortened to the 10 s minimum');
  const again = reduce(s, { type: 'TIMER_ADJUST', id: 't2', deltaMs: -60_000, now: T0 + 2_000 });
  assert.equal(again.lastFeedback.kind, 'info');
  assert.match(again.lastFeedback.message, /already at the 10 s minimum/);
  assert.equal(reduce(initialState(), { type: 'TIMER_ADJUST', deltaMs: 60_000, now: T0 }).lastFeedback.kind, 'info');
  assert.equal(reduce(s, { type: 'TIMER_ADJUST', deltaMs: 'x', now: T0 }).lastFeedback.kind, 'error');
  // paused timer: only remainingMs changes, endAt stays null
  let p = reduce(withTimer(initialState(), 120_000, 'Boil'), { type: 'TIMER_PAUSE', now: T0 + 20_000 });
  p = reduce(p, { type: 'TIMER_ADJUST', deltaMs: 60_000 });
  assert.deepEqual([p.timers[0].remainingMs, p.timers[0].endAt, p.timers[0].paused], [160_000, null, true]);
});

test('TIMER_CHECK speaks time left without changing timers; no timers -> spoken hint', () => {
  const s0 = withTimer(inFocus(), 300_000, 'Fried Rice · Step 3');
  const s = reduce(s0, { type: 'TIMER_CHECK', now: T0 + 47_800 });
  assert.deepEqual(s.timers, s0.timers);
  assert.deepEqual(speaks(s), ['4 minutes 12 seconds left on Fried Rice · Step 3.']);
  assert.equal(s.lastFeedback.message, 'Time left: 4 min 12 s — Fried Rice · Step 3');
  assert.deepEqual(sounds(s), ['confirm']);
  const two = reduce(reduce(withTimer(s0, 30_000, 'Rest', T0), { type: 'TIMER_PAUSE', id: 't2', now: T0 }), { type: 'TIMER_CHECK', now: T0 + 1_000 });
  assert.deepEqual(speaks(two), ['30 seconds left on Rest, paused. 4 minutes 59 seconds left on Fried Rice · Step 3.']);
  const none = reduce(inFocus(), { type: 'TIMER_CHECK', now: T0 });
  assert.equal(none.lastFeedback.kind, 'info');
  assert.deepEqual(speaks(none), ['No active timers. Say "Set timer for 5 minutes".']);
  const muted = reduce(reduce(s0, { type: 'TTS_MUTE_TOGGLE' }), { type: 'TIMER_CHECK', now: T0 });
  assert.deepEqual(speaks(muted), []);
  assert.match(muted.lastFeedback.message, /^Time left: 5 min/);
});

test('READ_INGREDIENTS: this step with quantities, none-hint, overview = full list', () => {
  let s = inFocus(); // fried rice step 1
  s = reduce(s, { type: 'READ_INGREDIENTS' });
  assert.deepEqual(speaks(s), ['Step 1 needs Eggs, 2; and Salt, 1 pinch.']);
  assert.equal(s.lastFeedback.message, 'Step 1 needs: Eggs (2) · Salt (1 pinch)');
  s = run(s, { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }, { type: 'READ_INGREDIENTS' });
  assert.deepEqual(speaks(s), ['Step 3 needs Cooked rice, 2 bowls.']);
  const pan = run(inFocus('pancakes'), { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }, { type: 'READ_INGREDIENTS' });
  assert.equal(pan.lastFeedback.kind, 'info');
  assert.deepEqual(speaks(pan), ['No new ingredients for this step. Say "Ingredients" to view the full list.']);
  const ov = run(initialState(), { type: 'OPEN_RECIPE', id: 'salad' }, { type: 'READ_INGREDIENTS' });
  assert.match(speaks(ov)[0], /^Salad needs Lettuce, 1 head; .*; and Salt, 1 pinch\.$/);
  assert.equal(reduce(initialState(), { type: 'READ_INGREDIENTS' }).lastFeedback.kind, 'info');
});

test('timer panel: open / toggle in Focus only, closed when leaving Focus', () => {
  let s = reduce(inFocus(), { type: 'OPEN_TIMER_PANEL' });
  assert.equal(s.timersOpen, true);
  assert.equal(derive(s).timersOpen, true);
  assert.equal(reduce(s, { type: 'OPEN_TIMER_PANEL' }).lastFeedback.message, 'Timers already open');
  assert.equal(reduce(s, { type: 'TOGGLE_TIMER_PANEL' }).timersOpen, false);
  s = reduce(s, { type: 'EXIT_FOCUS' });
  assert.equal(s.timersOpen, false);
  assert.equal(reduce(s, { type: 'OPEN_TIMER_PANEL' }).lastFeedback.kind, 'info');
});

test('UNDO restores the previous step; then "Nothing to undo"', () => {
  let s = run(inFocus(), { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }); // step 3
  s = reduce(s, { type: 'NEXT_STEP' }); // mistaken -> step 4
  assert.equal(s.stepIndex, 3);
  assert.deepEqual([s.undoEntry.label, s.undoEntry.actionType], ['Next step', 'NEXT_STEP']);
  assert.equal(derive(s).canUndo, true);
  s = reduce(s, { type: 'UNDO', source: 'voice', now: T0 });
  assert.equal(s.stepIndex, 2);
  assert.equal(s.screen, SCREENS.FOCUS);
  assert.equal(s.lastFeedback.message, 'Undone: Next step');
  assert.equal(s.lastFeedback.kind, 'ok');
  assert.deepEqual(speaks(s), ['Undone. Back to step 3.']);
  assert.deepEqual(sounds(s), ['confirm']);
  assert.equal(s.undoEntry, null);
  const again = reduce(s, { type: 'UNDO' });
  assert.equal(again.lastFeedback.kind, 'info');
  assert.equal(again.lastFeedback.message, 'Nothing to undo');
  // a swipe is labelled by what it did
  assert.equal(reduce(s, { type: 'SWIPE', dir: 'right' }).undoEntry.label, 'Previous step');
  // hints do not replace the entry
  const s1 = reduce(inFocus(), { type: 'NEXT_STEP' });
  assert.equal(reduce(s1, { type: 'START_COOKING' }).undoEntry.label, 'Next step');
});

test('UNDO an accidental EXIT_FOCUS returns to the same step with the drawer open', () => {
  let s = run(inFocus(), { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }, { type: 'OPEN_INGREDIENTS' }, { type: 'OPEN_TIMER_PANEL' });
  s = reduce(s, { type: 'EXIT_FOCUS' });
  assert.equal(s.screen, SCREENS.OVERVIEW);
  assert.equal(s.undoEntry.label, 'Exit cooking');
  s = reduce(s, { type: 'UNDO', now: T0 });
  assert.deepEqual([s.screen, s.stepIndex, s.ingredientsOpen, s.timersOpen], [SCREENS.FOCUS, 2, true, true]);
  assert.deepEqual(speaks(s), ['Undone. Back to step 3.']);
});

test('UNDO a cancelled timer restores it with the time it showed (endAt = now + remaining)', () => {
  let s = withTimer(inFocus(), 300_000, 'Fried Rice · Step 3');
  s = reduce(s, { type: 'TIMER_CANCEL', id: 't1', now: T0 + 60_000 });
  assert.equal(s.timers.length, 0);
  assert.equal(s.undoEntry.label, 'Cancel timer');
  s = reduce(s, { type: 'UNDO', now: T0 + 65_000 });
  assert.equal(s.timers.length, 1);
  assert.deepEqual([s.timers[0].id, s.timers[0].remainingMs, s.timers[0].endAt], ['t1', 240_000, T0 + 305_000]);
  assert.equal(derive(s, T0 + 65_000).activeTimers[0].remainingMs, 240_000);
  assert.equal(s.lastFeedback.message, 'Undone: Cancel timer');
  // undoing a non-timer action never rewinds running timers
  let n = withTimer(inFocus(), 300_000, 'x');
  n = reduce(n, { type: 'NEXT_STEP', now: T0 + 10_000 });
  n = reduce(n, { type: 'UNDO', now: T0 + 20_000 });
  assert.equal(n.timers[0].endAt, T0 + 300_000);
  // undoing TIMER_ADD removes the timer and reuses its id
  const a = reduce(reduce(inFocus(), { type: 'TIMER_ADD', durationMs: 5_000, label: 'x', now: T0 }), { type: 'UNDO', now: T0 });
  assert.deepEqual([a.timers.length, a.nextTimerId], [0, 1]);
});

test('UNDO font change and save (persistSaved re-emitted)', () => {
  let s = reduce(inFocus(), { type: 'FONT_UP' });
  assert.equal(s.fontLevel, 2);
  s = reduce(s, { type: 'UNDO' });
  assert.equal(s.fontLevel, 1);
  assert.equal(s.lastFeedback.message, 'Undone: Text size');
  let v = run(initialState(), { type: 'OPEN_RECIPE', id: 'curry' }, { type: 'SAVE' });
  assert.equal(v.undoEntry.label, 'Save recipe');
  v = reduce(v, { type: 'UNDO' });
  assert.deepEqual(v.saved, []);
  assert.deepEqual(v.effects.find((e) => e.kind === 'persistSaved'), { kind: 'persistSaved', saved: [] });
  assert.deepEqual(speaks(v), ['Undone: Save recipe.']);
});

test('undo snapshot is one level: never nested, core fields only', () => {
  let s = inFocus();
  for (let i = 0; i < 5; i++) s = reduce(s, { type: 'NEXT_STEP' });
  s = run(s, { type: 'UNRECOGNISED', transcript: 'zzz' }, { type: 'FONT_UP' });
  const keys = Object.keys(s.undoEntry.prev).sort();
  assert.deepEqual(keys, ['completed', 'filter', 'fontLevel', 'ingredientsOpen', 'nextTimerId', 'query', 'recipeId', 'saved',
    'screen', 'stepIndex', 'timers', 'timersOpen', 'tts']);
  assert.ok(!JSON.stringify(s.undoEntry).includes('undoEntry'), 'no nested undoEntry');
  assert.ok(JSON.stringify(s.undoEntry).length < 600);
});

test('UNRECOGNISED opens a recovery bar with 2-3 executable suggestions; picking one runs it', () => {
  let s = reduce(inFocus(), { type: 'UNRECOGNISED', transcript: 'blorp', source: 'voice' });
  assert.equal(s.recovery.kind, 'unrecognised');
  assert.equal(s.recovery.transcript, 'blorp');
  assert.equal(s.recovery.reason, 'not-understood');
  assert.equal(s.recovery.message, s.lastFeedback.message);
  assert.deepEqual(s.recovery.options.map((o) => o.action.type), ['NEXT_STEP', 'TTS_REPEAT', 'OPEN_INGREDIENTS']);
  const custom = reduce(inFocus(), {
    type: 'UNRECOGNISED', transcript: 'timmer', reason: 'not-understood',
    suggestions: [{ label: 'Check timer', action: { type: 'TIMER_CHECK' } }, { label: 'Set timer for 5 minutes', action: { type: 'TIMER_ADD', durationMs: 300000, label: '5 min timer' } }, { bad: 1 }],
  });
  assert.deepEqual(custom.recovery.options.map((o) => o.label), ['Check timer', 'Set timer for 5 minutes']);
  const picked = reduce(custom, { type: 'CONFIRM_RECOVERY', index: 1, now: T0, source: 'gesture' });
  assert.equal(picked.timers.length, 1);
  assert.equal(picked.timers[0].endAt, T0 + 300000);
  assert.equal(picked.recovery, null);
  assert.equal(picked.lastFeedback.source, 'gesture');
  assert.equal(picked.undoEntry.label, 'Add timer', 'the picked action is undoable');
  // any successful action clears the bar; a hint keeps it
  assert.equal(reduce(s, { type: 'NEXT_STEP' }).recovery, null);
  assert.equal(reduce(s, { type: 'START_COOKING' }).recovery.kind, 'unrecognised');
  assert.equal(reduce(s, { type: 'CONFIRM_RECOVERY', index: 7 }).lastFeedback.message, 'There is no option 8');
});

test('ambiguous "open egg": pick-one confirm, pick by index, cancel', () => {
  const amb = { type: 'AMBIGUOUS_OPEN', query: 'egg', ids: ['tomato-egg', 'fried-rice', 'pancakes', 'cookies'], source: 'voice' };
  const s = reduce(initialState(), amb);
  assert.equal(s.screen, SCREENS.HOME);
  assert.equal(s.recovery.kind, 'confirm');
  assert.equal(s.recovery.reason, 'ambiguous-open');
  assert.equal(s.recovery.message, 'Multiple dishes match "egg" — pick one or say the full name');
  assert.deepEqual(s.recovery.options.map((o) => o.label), ['Tomato & Egg', 'Fried Rice', 'Pancakes', 'Cancel']);
  assert.deepEqual(speaks(s), ['Did you mean Tomato & Egg, Fried Rice or Pancakes?']);
  const picked = reduce(s, { type: 'CONFIRM_RECOVERY', index: 1 });
  assert.deepEqual([picked.screen, picked.recipeId, picked.recovery], [SCREENS.OVERVIEW, 'fried-rice', null]);
  assert.equal(reduce(picked, { type: 'UNDO' }).screen, SCREENS.HOME);
  const cancelled = reduce(s, { type: 'CONFIRM_RECOVERY', index: 3 });
  assert.deepEqual([cancelled.screen, cancelled.recovery, cancelled.lastFeedback.message], [SCREENS.HOME, null, 'Cancelled — nothing changed']);
  assert.equal(reduce(s, { type: 'OPEN_RECIPE', id: 'curry' }).recovery, null, 'saying a full name also resolves it');
  assert.equal(reduce(initialState(), { ...amb, ids: ['curry'] }).recipeId, 'curry', 'one match opens directly');
  assert.equal(reduce(initialState(), { type: 'CONFIRM_RECOVERY' }).lastFeedback.message, 'Nothing to confirm');
  assert.equal(reduce(initialState(), { type: 'DISMISS_RECOVERY' }).lastFeedback.message, 'Nothing to cancel');
});

test('cancel all timers: >= 2 active asks first; dismiss keeps, confirm cancels, undo restores', () => {
  let s = withTimer(withTimer(inFocus(), 300_000, 'A'), 120_000, 'B');
  s = reduce(s, { type: 'TIMER_CANCEL_ALL', now: T0 + 1_000 });
  assert.equal(s.timers.length, 2);
  assert.equal(s.recovery.kind, 'confirm');
  assert.equal(s.recovery.message, 'Cancel all 2 active timers?');
  assert.deepEqual(s.recovery.options.map((o) => o.label), ['Confirm cancel', 'Keep timers']);
  assert.deepEqual(speaks(s), ['Cancel all 2 active timers? Say "Confirm" or "No".']);
  const kept = reduce(s, { type: 'DISMISS_RECOVERY' });
  assert.deepEqual([kept.timers.length, kept.recovery], [2, null]);
  const keptByOption = reduce(s, { type: 'CONFIRM_RECOVERY', index: 1 });
  assert.deepEqual([keptByOption.timers.length, keptByOption.recovery], [2, null]);
  let gone = reduce(s, { type: 'CONFIRM_RECOVERY', now: T0 + 2_000 });
  assert.deepEqual([gone.timers.length, gone.recovery, gone.lastFeedback.message], [0, null, '2 timers cancelled']);
  assert.equal(gone.undoEntry.label, 'Cancel all timers');
  gone = reduce(gone, { type: 'UNDO', now: T0 + 3_000 });
  assert.deepEqual(gone.timers.map((t) => [t.id, t.endAt]), [['t1', T0 + 3_000 + 298_000], ['t2', T0 + 3_000 + 118_000]]);
  // one active timer (or force) cancels straight away
  assert.equal(reduce(withTimer(inFocus(), 5_000, 'x'), { type: 'TIMER_CANCEL_ALL' }).timers.length, 0);
  assert.equal(reduce(withTimer(withTimer(inFocus(), 5_000, 'x'), 6_000, 'y'), { type: 'TIMER_CANCEL_ALL', force: true }).timers.length, 0);
});

test('purity: Round-2 actions never mutate and stay JSON-serialisable', () => {
  const actions = [
    { type: 'SET_FILTER', filter: 'hard' }, { type: 'AMBIGUOUS_OPEN', query: 'egg', ids: ['tomato-egg', 'fried-rice'] },
    { type: 'CONFIRM_RECOVERY', index: 0 }, { type: 'START_COOKING' }, { type: 'TIMER_ADD', durationMs: 60_000, label: 'a', now: T0 },
    { type: 'TIMER_ADD', durationMs: 90_000, label: 'b', now: T0 }, { type: 'TIMER_ADJUST', deltaMs: 60_000, now: T0 + 1 },
    { type: 'TIMER_CHECK', now: T0 + 2 }, { type: 'READ_INGREDIENTS' }, { type: 'TOGGLE_TIMER_PANEL' },
    { type: 'TIMER_CANCEL_ALL', now: T0 + 3 }, { type: 'DISMISS_RECOVERY' }, { type: 'TIMER_CANCEL_ALL', now: T0 + 4 },
    { type: 'CONFIRM_RECOVERY', now: T0 + 5 }, { type: 'UNDO', now: T0 + 6 }, { type: 'UNRECOGNISED', transcript: 'x' },
    { type: 'CONFIRM_RECOVERY', index: 0 }, { type: 'EXIT_FOCUS' }, { type: 'UNDO', now: T0 + 7 }, { type: 'UNDO' }, { type: 'RESET' },
  ];
  let s = initialState();
  for (const a of actions) {
    const before = structuredClone(s);
    const next = reduce(s, a);
    assert.deepEqual(s, before, `mutated by ${a.type}`);
    assert.deepEqual(JSON.parse(JSON.stringify(next)), next, `${a.type} result not JSON-serialisable`);
    s = next;
  }
  assert.deepEqual([s.undoEntry, s.recovery, s.timersOpen], [null, null, false]);
});
// ------------------------------------------------------------------ V4 lock-in (#V4-1): guards + regression checks

test('V4 timer panel guard: blocked on Closure (open / toggle), completion closes an open panel', () => {
  let s = run(inFocus(), { type: 'OPEN_TIMER_PANEL' });
  assert.equal(s.timersOpen, true);
  s = run(s, ...Array.from({ length: 8 }, () => ({ type: 'NEXT_STEP' }))); // fried rice: 8 steps -> Closure
  assert.equal(s.completed, true);
  assert.equal(s.screen, SCREENS.FOCUS);
  assert.equal(s.timersOpen, false, 'completing the recipe closes the panel');
  for (const type of ['OPEN_TIMER_PANEL', 'TOGGLE_TIMER_PANEL']) {
    const b = reduce(s, { type, now: T0 });
    assert.equal(b.timersOpen, false, `${type} blocked on Closure`);
    assert.equal(b.lastFeedback.kind, 'info');
    assert.equal(b.lastFeedback.message, 'Recipe already complete. Say "Exit" to return to overview');
    assert.equal(b.undoEntry, s.undoEntry, 'a blocked request records no undo entry');
  }
  assert.equal(reduce(s, { type: 'CLOSE_TIMER_PANEL' }).timersOpen, false);
  // back to the last step (not completed) -> the panel opens again
  const back = run(s, { type: 'PREV_STEP' }, { type: 'OPEN_TIMER_PANEL' });
  assert.deepEqual([back.completed, back.timersOpen], [false, true]);
  // outside Focus it is still refused
  assert.equal(reduce(run(initialState(), { type: 'OPEN_RECIPE', id: 'curry' }), { type: 'TOGGLE_TIMER_PANEL' }).timersOpen, false);
});

test('V4 TIMER_CHECK: timerId = only that timer; omitted = all active; unknown id = hint', () => {
  let s = withTimer(inFocus(), 300_000, 'Fried Rice · Step 3');
  s = withTimer(s, 30_000, 'Rest', T0);
  const all = reduce(s, { type: 'TIMER_CHECK', now: T0 + 1_000 });
  assert.deepEqual(speaks(all), ['29 seconds left on Rest. 4 minutes 59 seconds left on Fried Rice · Step 3.']);
  assert.equal(all.lastFeedback.message, 'Time left: 29 s — Rest; 4 min 59 s — Fried Rice · Step 3');
  const one = reduce(s, { type: 'TIMER_CHECK', timerId: 't1', now: T0 + 1_000 });
  assert.deepEqual(speaks(one), ['4 minutes 59 seconds left on Fried Rice · Step 3.']);
  assert.equal(one.lastFeedback.message, 'Time left: 4 min 59 s — Fried Rice · Step 3');
  assert.deepEqual(one.timers, s.timers, 'checking changes no timer');
  const rest = reduce(s, { type: 'TIMER_CHECK', timerId: 't2', now: T0 + 1_000 });
  assert.deepEqual(speaks(rest), ['29 seconds left on Rest.']);
  const bad = reduce(s, { type: 'TIMER_CHECK', timerId: 'zz', now: T0 + 1_000 });
  assert.equal(bad.lastFeedback.kind, 'info');
  assert.equal(bad.lastFeedback.message, 'Timer not found');
  assert.deepEqual(speaks(bad), []);
  assert.deepEqual(bad.timers, s.timers);
});

test('V4 EXIT_FOCUS -> UNDO restores Focus, the exact step and a running timer with the right time left', () => {
  let s = run(inFocus(), { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }, { type: 'NEXT_STEP' }); // step 4 (index 3)
  s = withTimer(s, 120_000, 'Fried Rice · Step 4', T0);
  s = reduce(s, { type: 'EXIT_FOCUS', now: T0 + 10_000 });
  assert.equal(s.screen, SCREENS.OVERVIEW);
  assert.equal(s.stepIndex, 0);
  s = reduce(s, { type: 'UNDO', now: T0 + 25_000 });
  assert.deepEqual([s.screen, s.stepIndex, s.completed], [SCREENS.FOCUS, 3, false]);
  assert.equal(s.timers.length, 1);
  const tm = derive(s, T0 + 30_000).activeTimers[0];
  assert.deepEqual([tm.id, tm.done, tm.paused], ['t1', false, false]);
  assert.equal(tm.remainingMs, 90_000, 'the timer kept running through exit + undo (120 s - 30 s)');
  assert.deepEqual(speaks(s), ['Undone. Back to step 4.']);
});

test('V4 Focus swipe right at step 1 stays in Focus (repeatable); only EXIT_FOCUS leaves', () => {
  let s = inFocus();
  for (let i = 0; i < 3; i++) {
    s = reduce(s, { type: 'SWIPE', dir: 'right', source: 'gesture', now: T0 + i });
    assert.deepEqual([s.screen, s.stepIndex, s.completed], [SCREENS.FOCUS, 0, false]);
    assert.equal(s.lastFeedback.kind, 'info');
    assert.equal(s.lastFeedback.message, 'Already at step 1 — say "Exit" to return to overview');
  }
  // swipe right from step 2 = previous step, still Focus
  s = run(s, { type: 'SWIPE', dir: 'left' }, { type: 'SWIPE', dir: 'right' });
  assert.deepEqual([s.screen, s.stepIndex], [SCREENS.FOCUS, 0]);
  assert.equal(reduce(s, { type: 'EXIT_FOCUS' }).screen, SCREENS.OVERVIEW);
});
