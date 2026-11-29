// i18n layer: language detection, recipe translations, feedback/speech translation coverage.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectLang, setLang, t, trMsg, speechZh, localizeRecipe, trLabel, gloss, GLOSS, LANG_KEY,
} from '../js/i18n.js';
import { RECIPES, getRecipe, searchRecipes } from '../js/recipes.js';
import { reduce, initialState } from '../js/state.js';
import { parseCommand, COMMANDS_BY_SCREEN } from '../js/voice_parser.js';

const CJK = /[㐀-鿿]/;
const store = (v) => ({ getItem: (k) => (k === LANG_KEY ? v : null) });

test('detectLang: ?lang wins, then storage, default zh; throwing storage is safe', () => {
  assert.equal(detectLang('', null), 'zh');
  assert.equal(detectLang('?lang=en', store('zh')), 'en');
  assert.equal(detectLang('?variant=2', store('en')), 'en');
  assert.equal(detectLang('?lang=xx', store('fr')), 'zh');
  assert.equal(detectLang('', { getItem() { throw new Error('denied'); } }), 'zh');
});

test('t(): zh lookup with params, English fallback, en mode unchanged', () => {
  setLang('zh');
  assert.equal(t('Step {n} of {total}', { n: 3, total: 8 }), '第 3 步／共 8 步');
  assert.equal(t('Not in the dictionary {x}', { x: 1 }), 'Not in the dictionary 1');
  setLang('en');
  assert.equal(t('Step {n} of {total}', { n: 3, total: 8 }), 'Step 3 of 8');
  assert.equal(gloss('Next step'), '');
});

test('every recipe has complete Traditional Chinese fields; English stays canonical', () => {
  for (const r of RECIPES) {
    assert.match(r.nameZh, CJK, r.id);
    assert.ok(r.difficultyZh && r.tagsZh.length === r.tags.length, r.id);
    for (const i of r.ingredients) { assert.match(i.nameZh, CJK, `${r.id} ${i.name}`); assert.ok(i.qtyZh, `${r.id} ${i.name} qty`); }
    for (const s of r.steps) assert.match(s.textZh, CJK, `${r.id} step`);
  }
  assert.equal(getRecipe('fried-rice').name, 'Fried Rice');
  assert.equal(getRecipe('fried-rice').nameZh, '蛋炒飯');
  setLang('zh');
  const z = localizeRecipe(getRecipe('tomato-egg'));
  assert.equal(z.name, '番茄炒蛋');
  assert.equal(z.nameEn, 'Tomato & Egg');
  assert.ok(z.steps[0].ingredients.every((n) => CJK.test(n)), 'step ingredient links translated too');
  assert.deepEqual(z.tags, getRecipe('tomato-egg').tags, 'tags stay English ids (quick filter)');
});

test('English voice commands still match; Chinese typed search works', () => {
  assert.deepEqual(parseCommand('open fried rice', { screen: 'home' }), { type: 'OPEN_RECIPE', id: 'fried-rice', source: 'voice' });
  assert.equal(parseCommand('open tomato and egg', { screen: 'home' }).id, 'tomato-egg');
  assert.deepEqual(searchRecipes('番茄炒蛋').map((r) => r.id), ['tomato-egg']);
  assert.deepEqual(searchRecipes('番茄').map((r) => r.id), ['tomato-egg', 'beef-stew']); // 番茄膏 = tomato paste
  assert.ok(searchRecipes('雞蛋').length >= 4);
  assert.deepEqual(searchRecipes('curry').map((r) => r.id), ['curry']);
});

test('every cheat-sheet command has a Chinese gloss', () => {
  for (const cmds of Object.values(COMMANDS_BY_SCREEN)) for (const c of cmds) assert.ok(GLOSS[c], c);
});

test('trMsg translates every feedback message produced by a broad reducer sweep', () => {
  setLang('zh');
  const now = 1_000_000;
  const seq = [
    { type: 'BACK' }, { type: 'SWIPE', dir: 'left' }, { type: 'SWIPE', dir: 'up' }, { type: 'START_COOKING' }, { type: 'TOGGLE_SAVE' },
    { type: 'SET_FILTER', filter: 'quick' }, { type: 'SET_FILTER', filter: 'quick' }, { type: 'SET_FILTER', filter: 'saved' },
    { type: 'SET_FILTER', filter: 'all' }, { type: 'SET_FILTER', filter: 'nope' }, { type: 'SEARCH', query: 'egg' },
    { type: 'SEARCH', query: 'zzz' }, { type: 'SEARCH', query: '' }, { type: 'OPEN_RECIPE', id: 'nope' }, { type: 'OPEN_INGREDIENTS' },
    { type: 'TTS_PLAY' }, { type: 'EXIT_FOCUS' }, { type: 'OPEN_RECIPE', id: 'fried-rice' }, { type: 'SWIPE', dir: 'left' },
    { type: 'SAVE' }, { type: 'SAVE' }, { type: 'UNSAVE' }, { type: 'UNSAVE' }, { type: 'TTS_PLAY' }, { type: 'START_COOKING' },
    { type: 'START_COOKING' }, { type: 'SWIPE', dir: 'right' }, { type: 'PREV_STEP' }, { type: 'NEXT_STEP' }, { type: 'SEARCH', query: 'x' },
    { type: 'OPEN_INGREDIENTS' }, { type: 'OPEN_INGREDIENTS' }, { type: 'CLOSE_INGREDIENTS' }, { type: 'CLOSE_INGREDIENTS' },
    { type: 'FONT_UP' }, { type: 'FONT_UP' }, { type: 'FONT_UP' }, { type: 'FONT_UP' }, { type: 'SET_FONT', level: 0 }, { type: 'FONT_DOWN' },
    { type: 'SET_FONT', level: 0 }, { type: 'SET_FONT', level: 'x' },
    { type: 'TIMER_ADD', durationMs: 150000, label: 'Fried Rice · Step 2' }, { type: 'TIMER_ADD', durationMs: 30000, label: '' },
    { type: 'TIMER_ADD', durationMs: -1 }, { type: 'TIMER_PAUSE', id: 't1' }, { type: 'TIMER_PAUSE' }, { type: 'TIMER_RESUME', id: 't1' },
    { type: 'TIMER_PAUSE', id: 'zz' }, { type: 'TIMER_RESUME' }, { type: 'TIMER_PAUSE' }, { type: 'TIMER_RESUME' },
    { type: 'TIMER_TICK', at: 40000 }, { type: 'TIMER_CANCEL', id: 't1' }, { type: 'TIMER_CANCEL' }, { type: 'TIMER_CANCEL' },
    { type: 'TTS_PAUSE' }, { type: 'TTS_PAUSE' }, { type: 'TTS_RESUME' }, { type: 'TTS_RESUME' }, { type: 'TTS_STOP' }, { type: 'TTS_RESUME' },
    { type: 'TTS_REPEAT' }, { type: 'SET_TTS_RATE', rate: 0.9 }, { type: 'SET_TTS_RATE', rate: 0.9 }, { type: 'SET_TTS_RATE', rate: 1.2 },
    { type: 'SET_TTS_RATE', rate: 1 }, { type: 'SET_TTS_RATE', rate: 'x' }, { type: 'TTS_MUTE_TOGGLE' }, { type: 'TTS_PLAY' },
    { type: 'TTS_RESUME' }, { type: 'TTS_STOP' }, { type: 'TTS_MUTE_TOGGLE' },
    ...Array.from({ length: 8 }, () => ({ type: 'NEXT_STEP' })), { type: 'NEXT_STEP' }, { type: 'PREV_STEP' }, { type: 'NEXT_STEP' },
    { type: 'EXIT_FOCUS' }, { type: 'EXIT_FOCUS' }, { type: 'GO_HOME' }, { type: 'GO_HOME' }, { type: 'TOGGLE_SAVE', id: 'curry' },
    { type: 'UNRECOGNISED', transcript: 'banana helicopter' }, { type: 'UNRECOGNISED', transcript: '' }, { type: 'RESET' },
  ];
  let s = initialState();
  const seen = new Set();
  const check = (msg) => {
    if (seen.has(msg)) return;
    seen.add(msg);
    const zh = trMsg(msg);
    assert.match(zh, CJK, `untranslated: ${msg}`);
  };
  for (const a of seq) {
    const extra = a.at != null ? { now: now + a.at } : {};
    s = reduce(s, { now, ...a, ...extra });
    if (s.lastFeedback) check(s.lastFeedback.message);
  }
  // voice parser hints (UNRECOGNISED actions) on every screen
  for (const [screen, phrases] of Object.entries({
    home: ['banana', 'search', 'start cooking', 'open pizza', 'next step'],
    overview: ['banana', 'set a timer'],
    focus: ['banana', 'open curry', 'set timer for banana'],
  })) {
    for (const p of phrases) {
      const a = parseCommand(p, { screen });
      if (a.type !== 'UNRECOGNISED') continue;
      check(reduce({ ...initialState(), screen }, { ...a, now }).lastFeedback.message);
    }
  }
  assert.ok(seen.size >= 60, `swept ${seen.size} distinct messages`);
  assert.equal(trMsg('Already at step 1 — say "Exit" to return to overview'), '已在第 1 步 — 說 "Exit" 返回概覽');
  assert.match(trMsg(`Didn't catch "banana". Try "Next step", "Repeat" or "Set timer for 5 minutes"`), /"Next step"、"Repeat" 或 "Set timer for 5 minutes"/);
  setLang('en');
  assert.equal(trMsg('Recipe complete'), 'Recipe complete');
});

test('speechZh: step text, completion, overview and timer announcements', () => {
  const fr = getRecipe('fried-rice');
  assert.equal(speechZh('Step 3 of 8. Add the rice and stir for 5 minutes.', fr), '第 3 步，共 8 步。加入米飯，翻炒 5 分鐘。');
  assert.match(speechZh('Recipe complete. Enjoy your Fried Rice! Say "Exit" to return to the overview.', fr), /^食譜完成。請享用蛋炒飯！/);
  assert.match(speechZh('Fried Rice. 15 minutes, 2 servings. Say "Start cooking" to begin.', fr), /^蛋炒飯。15 分鐘，2 人份。/);
  assert.equal(speechZh('Timer finished for Fried Rice · Step 3', fr), '計時完成：蛋炒飯 · 第 3 步。');
  assert.equal(speechZh('Timer finished for 2 min 30 s timer', fr), '計時完成：2 分鐘 30 秒計時。');
  assert.equal(speechZh('something else', fr), null);
  setLang('zh');
  assert.equal(trLabel('Curry · Step 2'), '咖哩雞 · 第 2 步');
});
