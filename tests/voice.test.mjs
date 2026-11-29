// Run: node --test   (or node --test 'tests/*.test.mjs')
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseCommand, parseDuration, COMMANDS_BY_SCREEN, normaliseTranscript, matchRecipe } from '../js/voice_parser.js';
import { initialState, reduce } from '../js/state.js';
import { SOUND_SPECS, FREQ_MIN, FREQ_MAX } from '../js/audio_feedback.js';

const H = { screen: 'home' };
const O = { screen: 'overview' };
const F = { screen: 'focus' };

// [transcript, ctx, expected subset]
const CASES = [
  // Home
  ['search fried rice', H, { type: 'SEARCH', query: 'fried rice' }],
  ['Find curry', H, { type: 'SEARCH', query: 'curry' }],
  ['can you please look for pancakes', H, { type: 'SEARCH', query: 'pancakes' }],
  ['Open tomato and egg', H, { type: 'OPEN_RECIPE', id: 'tomato-egg' }],
  ['open Tomato & Egg.', H, { type: 'OPEN_RECIPE', id: 'tomato-egg' }],
  ['show me the beef stew', H, { type: 'OPEN_RECIPE', id: 'beef-stew' }],
  ['cook curry please', H, { type: 'OPEN_RECIPE', id: 'curry' }],
  ['corn soup', H, { type: 'OPEN_RECIPE', id: 'corn-soup' }],
  ['open beef', H, { type: 'OPEN_RECIPE', id: 'beef-stew' }], // dish-name word match
  ['saved recipes', H, { type: 'SET_FILTER', filter: 'saved' }],
  ['show saved', H, { type: 'SET_FILTER', filter: 'saved' }],
  ['show all', H, { type: 'SET_FILTER', filter: 'all' }],
  ['all recipes', H, { type: 'SET_FILTER', filter: 'all' }],
  ['quick recipes', H, { type: 'SET_FILTER', filter: 'quick' }],
  ['clear search', H, { type: 'SEARCH', query: '' }],
  ['bigger', H, { type: 'FONT_UP' }],
  // Overview
  ['save this recipe', O, { type: 'SAVE' }],
  ['Save', O, { type: 'SAVE' }],
  ['unsave', O, { type: 'UNSAVE' }],
  ['remove from saved', O, { type: 'UNSAVE' }],
  ['start cooking', O, { type: 'START_COOKING' }],
  ['start the recipe', O, { type: 'START_COOKING' }],
  ["let's cook", O, { type: 'START_COOKING' }],
  ['go back', O, { type: 'BACK' }],
  ['back', O, { type: 'BACK' }],
  ['go home', O, { type: 'GO_HOME' }],
  ['home', O, { type: 'GO_HOME' }],
  ['read aloud', O, { type: 'TTS_PLAY' }],
  // Focus
  ['next step', F, { type: 'NEXT_STEP' }],
  ['okay next please', F, { type: 'NEXT_STEP' }],
  ['go back', F, { type: 'PREV_STEP' }],
  ['previous step', F, { type: 'PREV_STEP' }],
  ['back', F, { type: 'PREV_STEP' }],
  ['back to overview', F, { type: 'EXIT_FOCUS' }],
  ['exit', F, { type: 'EXIT_FOCUS' }],
  ['exit cooking', F, { type: 'EXIT_FOCUS' }],
  ['go home', F, { type: 'EXIT_FOCUS' }], // documented: Focus never jumps straight Home
  ['ingredients', F, { type: 'OPEN_INGREDIENTS' }],
  ['show ingredients', F, { type: 'OPEN_INGREDIENTS' }],
  ['close ingredients', F, { type: 'CLOSE_INGREDIENTS' }],
  ['hide ingredients', F, { type: 'CLOSE_INGREDIENTS' }],
  ['set timer for 10 seconds', F, { type: 'TIMER_ADD', durationMs: 10000 }],
  ['set a timer for two and a half minutes', F, { type: 'TIMER_ADD', durationMs: 150000 }],
  ['timer 5 minutes', F, { type: 'TIMER_ADD', durationMs: 300000 }],
  ['set a 3 minute timer', F, { type: 'TIMER_ADD', durationMs: 180000 }],
  ['cancel timer', F, { type: 'TIMER_CANCEL' }],
  ['pause timer', F, { type: 'TIMER_PAUSE' }],
  ['resume timer', F, { type: 'TIMER_RESUME' }],
  ['pause', F, { type: 'TTS_PAUSE' }],
  ['stop reading', F, { type: 'TTS_STOP' }],
  ['resume', F, { type: 'TTS_RESUME' }],
  ['continue', F, { type: 'TTS_RESUME' }],
  ['repeat', F, { type: 'TTS_REPEAT' }],
  ['read again', F, { type: 'TTS_REPEAT' }],
  ['read aloud', F, { type: 'TTS_PLAY' }],
  ['read', F, { type: 'TTS_PLAY' }],
  ['mute', F, { type: 'TTS_MUTE_TOGGLE' }],
  ['unmute', F, { type: 'TTS_MUTE_TOGGLE' }],
  ['bigger', F, { type: 'FONT_UP' }],
  ['increase font size', F, { type: 'FONT_UP' }],
  ['zoom in', F, { type: 'FONT_UP' }],
  ['smaller', F, { type: 'FONT_DOWN' }],
  ['decrease font', F, { type: 'FONT_DOWN' }],
  ['zoom out', F, { type: 'FONT_DOWN' }],
  ['read slower', F, { type: 'SET_TTS_RATE', rate: 0.9 }],
  ['read faster', F, { type: 'SET_TTS_RATE', rate: 1.15 }],
  ['normal speed', F, { type: 'SET_TTS_RATE', rate: 1.0 }],
];

test(`parseCommand maps ${CASES.length} transcripts across all screens`, () => {
  for (const [said, ctx, want] of CASES) {
    const got = parseCommand(said, ctx);
    assert.equal(got.source, 'voice', said);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `"${said}" on ${ctx.screen}: ${k} -> ${JSON.stringify(got)}`);
  }
});

test('ordering: in Focus "go back" is PREV_STEP while "back to overview" exits; bare stop/close do not exit', () => {
  assert.equal(parseCommand('go back', F).type, 'PREV_STEP');
  assert.equal(parseCommand('please go back', F).type, 'PREV_STEP');
  assert.equal(parseCommand('back to the overview', F).type, 'EXIT_FOCUS');
  assert.equal(parseCommand('stop', F).type, 'TTS_STOP');
  assert.equal(parseCommand('stop timer', F).type, 'TIMER_CANCEL');
  assert.equal(parseCommand('close', F).type, 'CLOSE_INGREDIENTS');
  assert.equal(parseCommand('stop cooking', F).type, 'EXIT_FOCUS');
  assert.equal(parseCommand('read slower', F).type, 'SET_TTS_RATE');
});

test('unrecognised commands carry a concrete hint valid for the screen', () => {
  const dish = parseCommand('open pizza', H);
  assert.equal(dish.type, 'UNRECOGNISED');
  assert.equal(dish.transcript, 'open pizza');
  assert.match(dish.hint, /"Open Fried Rice" or "Open Curry"/);

  const f = parseCommand('flibbertigibbet', F);
  assert.equal(f.type, 'UNRECOGNISED');
  assert.match(f.hint, /Next step/);
  assert.match(parseCommand('blah', O).hint, /Start cooking/);
  assert.match(parseCommand('next step', H).hint, /Start cooking/); // command exists, wrong screen
  assert.match(parseCommand('open curry', F).hint, /Exit/);
  assert.match(parseCommand('set timer for banana', F).hint, /Set timer for 5 minutes/);
  assert.equal(parseCommand('', F).type, 'UNRECOGNISED');

  // feeds straight into the reducer's error feedback
  const s = reduce(initialState(), dish);
  assert.equal(s.lastFeedback.kind, 'error');
  assert.match(s.lastFeedback.message, /Didn't catch "open pizza"\. No dish called "pizza"/);
});

test('ambiguous dish -> SEARCH so the user sees the candidates', () => {
  // "beef" + "rice" matches nothing by name and nothing in all fields
  assert.equal(parseCommand('open beef rice', H).type, 'UNRECOGNISED');
  assert.deepEqual(matchRecipe('chicken'), { ambiguous: 'chicken' }); // corn soup + curry
  assert.deepEqual(parseCommand('open chicken', H), { type: 'SEARCH', query: 'chicken', source: 'voice' });
  assert.equal(parseCommand('open sweet', H).type, 'SEARCH');
  assert.equal(matchRecipe('tomato and egg').recipe.id, 'tomato-egg');
});

test('TIMER_ADD leaves `now` for the adapter and uses the step label when given', () => {
  const a = parseCommand('set timer for 10 seconds', F);
  assert.equal(a.now, undefined);
  assert.equal(a.label, '10 s timer');
  const b = parseCommand('set a timer for 5 minutes', { screen: 'focus', recipeName: 'Fried Rice', stepNumber: 3 });
  assert.equal(b.label, 'Fried Rice · Step 3');
  const c = parseCommand('set timer', { screen: 'focus', stepTimerSec: 300, stepLabel: 'Stir the rice' });
  assert.deepEqual([c.type, c.durationMs, c.label], ['TIMER_ADD', 300000, 'Stir the rice']);
  assert.equal(parseCommand('set timer', F).type, 'UNRECOGNISED');
  // round trip through the reducer once the adapter adds now
  const focus = [{ type: 'OPEN_RECIPE', id: 'fried-rice' }, { type: 'START_COOKING' }].reduce(reduce, initialState());
  const s = reduce(focus, { ...a, now: 1000 });
  assert.equal(s.timers.length, 1);
  assert.equal(s.timers[0].endAt, 11000);
});

test('redundant mute/unmute keeps the user intent when ctx.ttsStatus is known', () => {
  assert.equal(parseCommand('mute', { screen: 'focus', ttsStatus: 'muted' }).type, 'TTS_STOP');
  assert.equal(parseCommand('unmute', { screen: 'focus', ttsStatus: 'idle' }).type, 'TTS_PLAY');
  assert.equal(parseCommand('unmute', { screen: 'focus', ttsStatus: 'muted' }).type, 'TTS_MUTE_TOGGLE');
});

test('parseDuration: digits, words, halves, compounds', () => {
  const cases = {
    '10 seconds': 10000,
    'ten seconds': 10000,
    'a minute': 60000,
    'half a minute': 30000,
    'one and a half minutes': 90000,
    'two and a half minutes': 150000,
    'a minute and a half': 90000,
    '1 min': 60000,
    '5min': 300000,
    '90 seconds': 90000,
    '2 minutes 30 seconds': 150000,
    '2 minutes and 30 seconds': 150000,
    'twenty-five minutes': 1500000,
    'ninety nine seconds': 99000,
    '1.5 minutes': 90000,
    'an hour': 3600000,
    'half an hour': 1800000,
    'quarter of an hour': 900000,
    '1 hour 15 minutes': 4500000,
    'a couple of minutes': 120000,
    '5:30': 330000,
    'for 5 minutes': 300000,
    'two minutes': 120000,
    'to minutes': 120000, // recogniser homophone
  };
  for (const [text, ms] of Object.entries(cases)) assert.equal(parseDuration(text), ms, text);
  for (const bad of ['', 'banana', '10', 'for', 'zero seconds', '30 hours']) assert.equal(parseDuration(bad), null, bad);
});

test('normaliseTranscript strips punctuation and fillers but keeps numbers', () => {
  assert.equal(normaliseTranscript('Okay, can you please go back?'), 'go back');
  assert.equal(normaliseTranscript("Let's cook!"), 'lets cook');
  assert.equal(normaliseTranscript('Set timer for 1.5 min.'), 'set timer for 1.5 min');
});

test('COMMANDS_BY_SCREEN cheat sheet: every label parses to a real action on its screen', () => {
  for (const [screen, labels] of Object.entries(COMMANDS_BY_SCREEN)) {
    assert.ok(labels.length >= 4, screen);
    for (const label of labels) {
      const a = parseCommand(label, { screen });
      assert.notEqual(a.type, 'UNRECOGNISED', `${screen}: "${label}"`);
    }
  }
});

test('audio cues stay inside the 260-660 Hz band', () => {
  for (const name of ['confirm', 'error', 'nav', 'timerDone', 'listen']) {
    assert.ok(SOUND_SPECS[name]?.length, name);
    for (const n of SOUND_SPECS[name]) {
      assert.ok(n.f >= FREQ_MIN && n.f <= FREQ_MAX, `${name} ${n.f}`);
      assert.ok(n.dur > 0.03 && n.gain > 0 && n.gain <= 0.5, name);
    }
  }
  const end = Math.max(...SOUND_SPECS.timerDone.map((n) => n.at + n.dur));
  assert.ok(end > 1.2 && end < 1.8, `timerDone ~1.5 s, got ${end}`);
  assert.ok(Math.max(...SOUND_SPECS.timerDone.map((n) => n.gain)) > Math.max(...SOUND_SPECS.confirm.map((n) => n.gain)));
  const [a, b] = SOUND_SPECS.confirm;
  assert.ok(b.f > a.f, 'confirm rises');
  const [e1, e2] = SOUND_SPECS.error;
  assert.ok(e2.f < e1.f && e1.f <= 330, 'error falls, low');
});
