// Run: node --test   (or node --test 'tests/*.test.mjs')
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseCommand, parseDuration, COMMANDS_BY_SCREEN, CLOSURE_COMMANDS, normaliseTranscript, matchRecipe, recipeCandidates, suggestForUnrecognised,
} from '../js/voice_parser.js';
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
  // Round 2: voice "cancel timer" → TIMER_CANCEL_ALL (identical with < 2 active timers; asks first with ≥ 2)
  ['cancel timer', F, { type: 'TIMER_CANCEL_ALL' }],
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
  assert.equal(parseCommand('stop timer', F).type, 'TIMER_CANCEL_ALL'); // Round 2 (was TIMER_CANCEL)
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

// Round 2: was "ambiguous dish -> SEARCH"; an ambiguous "open <partial>" now asks the user to pick (confirm bar).
test('ambiguous dish -> AMBIGUOUS_OPEN so the user picks one', () => {
  // "beef" + "rice" matches nothing by name and nothing in all fields
  assert.equal(parseCommand('open beef rice', H).type, 'UNRECOGNISED');
  assert.deepEqual(matchRecipe('chicken'), { ambiguous: 'chicken' }); // corn soup + curry
  assert.deepEqual(parseCommand('open chicken', H),
    { type: 'AMBIGUOUS_OPEN', query: 'chicken', ids: ['corn-soup', 'curry'], transcript: 'open chicken', source: 'voice' });
  assert.equal(parseCommand('open sweet', H).type, 'AMBIGUOUS_OPEN');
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
  // #V4-2: Focus shows exactly one row of 4–5 cues; Closure has its own short list
  assert.ok(COMMANDS_BY_SCREEN.focus.length >= 4 && COMMANDS_BY_SCREEN.focus.length <= 5);
  const expect = { Exit: 'EXIT_FOCUS', 'Go back': 'PREV_STEP', Repeat: 'TTS_REPEAT', Undo: 'UNDO' };
  assert.deepEqual([...CLOSURE_COMMANDS], Object.keys(expect));
  for (const label of CLOSURE_COMMANDS) {
    assert.equal(parseCommand(label, { screen: 'focus', completed: true }).type, expect[label], `closure: "${label}"`);
  }
  // commands dropped from the Focus cue row are still recognised
  for (const said of ['Go back', 'Ingredients', 'Check timer', 'Exit', 'Set timer for 5 minutes', 'Mute', 'Unmute']) {
    assert.notEqual(parseCommand(said, { screen: 'focus' }).type, 'UNRECOGNISED', said);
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

// ================================================================== Round 2 (#R2-1)

const R2_CASES = [
  // difficulty filters (Home)
  ['Easy recipes', H, { type: 'SET_FILTER', filter: 'easy' }],
  ['simple recipes', H, { type: 'SET_FILTER', filter: 'easy' }],
  ['show me the easy ones', H, { type: 'SET_FILTER', filter: 'easy' }],
  ['Medium recipes', H, { type: 'SET_FILTER', filter: 'medium' }],
  ['hard recipes', H, { type: 'SET_FILTER', filter: 'hard' }],
  ['difficult recipes', H, { type: 'SET_FILTER', filter: 'hard' }],
  // timer adjust / check / panel (any screen; the reducer explains when there is no timer)
  ['Add 1 minute', F, { type: 'TIMER_ADJUST', deltaMs: 60000 }],
  ['add 2 minutes', F, { type: 'TIMER_ADJUST', deltaMs: 120000 }],
  ['plus one minute', F, { type: 'TIMER_ADJUST', deltaMs: 60000 }],
  ['add a minute to the timer', F, { type: 'TIMER_ADJUST', deltaMs: 60000 }],
  ['another minute', F, { type: 'TIMER_ADJUST', deltaMs: 60000 }],
  ['30 more seconds', F, { type: 'TIMER_ADJUST', deltaMs: 30000 }],
  ['minus 1 minute', F, { type: 'TIMER_ADJUST', deltaMs: -60000 }],
  ['subtract 1 minute', F, { type: 'TIMER_ADJUST', deltaMs: -60000 }],
  ['take 2 minutes off the timer', F, { type: 'TIMER_ADJUST', deltaMs: -120000 }],
  ['Check timer', F, { type: 'TIMER_CHECK' }],
  ['How much time left?', F, { type: 'TIMER_CHECK' }],
  ['time left', H, { type: 'TIMER_CHECK' }],
  ['timer status', O, { type: 'TIMER_CHECK' }],
  ['open timers', F, { type: 'OPEN_TIMER_PANEL' }],
  ['show timers', F, { type: 'OPEN_TIMER_PANEL' }],
  ['manage timers', F, { type: 'OPEN_TIMER_PANEL' }],
  ['close timers', F, { type: 'CLOSE_TIMER_PANEL' }],
  ['cancel all timers', F, { type: 'TIMER_CANCEL_ALL' }],
  ['cancel all timers', H, { type: 'TIMER_CANCEL_ALL' }],
  // ingredients read-out
  ['What ingredients for this step?', F, { type: 'READ_INGREDIENTS' }],
  ['read ingredients', F, { type: 'READ_INGREDIENTS' }],
  ['step ingredients', F, { type: 'READ_INGREDIENTS' }],
  ['read the ingredients', O, { type: 'READ_INGREDIENTS' }],
  // undo — global, before every screen rule
  ['Undo', F, { type: 'UNDO' }], ['undo', H, { type: 'UNDO' }], ['Cancel that', O, { type: 'UNDO' }],
  ['wrong command', F, { type: 'UNDO' }], ['Take that back', F, { type: 'UNDO' }], ['Oops', H, { type: 'UNDO' }],
];

test(`Round-2 voice commands map ${R2_CASES.length} transcripts; existing ones unchanged`, () => {
  for (const [said, ctx, want] of R2_CASES) {
    const got = parseCommand(said, ctx);
    assert.equal(got.source, 'voice', said);
    for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k], v, `"${said}" on ${ctx.screen}: ${k} -> ${JSON.stringify(got)}`);
  }
  // look-alikes keep their old meaning
  assert.equal(parseCommand('set a 3 minute timer', F).type, 'TIMER_ADD');
  assert.equal(parseCommand('add a 5 minute timer', F).type, 'TIMER_ADD');
  assert.equal(parseCommand('one more time', F).type, 'TTS_REPEAT');
  assert.equal(parseCommand('what ingredients', F).type, 'OPEN_INGREDIENTS');
  assert.equal(parseCommand('remove from saved', O).type, 'UNSAVE');
  assert.equal(parseCommand('quick recipes', H).filter, 'quick');
  assert.equal(parseCommand('yes', F).type, 'UNRECOGNISED', 'yes means nothing without a pending confirm');
});

test('pending confirm: yes / no / ordinals / option labels; "cancel that" = dismiss while a bar shows', () => {
  const P = { screen: 'home', hasPendingConfirm: true, recoveryLabels: ['Tomato & Egg', 'Fried Rice', 'Pancakes', 'Cancel'] };
  const t = (s) => parseCommand(s, P);
  for (const s of ['Confirm', 'yes', 'Yes please', 'OK', 'go ahead']) assert.deepEqual([t(s).type, t(s).index], ['CONFIRM_RECOVERY', undefined], s);
  for (const s of ['No', 'never mind', 'Keep', 'keep timers', 'cancel', 'Cancel that']) assert.equal(t(s).type, 'DISMISS_RECOVERY', s);
  assert.equal(t('the second one').index, 1);
  assert.equal(t('third').index, 2);
  assert.equal(t('number one').index, 0);
  assert.deepEqual([t('fried rice').type, t('fried rice').index], ['CONFIRM_RECOVERY', 1]);
  assert.equal(t('undo').type, 'UNDO', 'undo still works while a bar shows');
  assert.equal(t('open curry').type, 'OPEN_RECIPE', 'a full new command still works');
});

test('"open egg" → AMBIGUOUS_OPEN → pick-one bar → "second" opens Fried Rice', () => {
  assert.deepEqual(recipeCandidates('egg'), ['tomato-egg', 'fried-rice', 'pancakes', 'cookies', 'corn-soup']);
  assert.deepEqual(recipeCandidates('fried rice'), ['fried-rice']);
  assert.deepEqual(recipeCandidates('beef'), ['beef-stew']);
  const a = parseCommand('Open egg', H);
  assert.equal(a.type, 'AMBIGUOUS_OPEN');
  assert.equal(a.query, 'egg');
  assert.equal(parseCommand('open beef', H).type, 'OPEN_RECIPE');
  assert.equal(parseCommand('egg', H).type, 'OPEN_RECIPE', 'bare dish word keeps the old confident match');
  let s = reduce(initialState(), { ...a, now: 1 });
  assert.equal(s.recovery.kind, 'confirm');
  assert.deepEqual(s.recovery.options.map((o) => o.label), ['Tomato & Egg', 'Fried Rice', 'Pancakes', 'Cancel']);
  const ctx = { screen: s.screen, hasPendingConfirm: !!s.recovery, recoveryLabels: s.recovery.options.map((o) => o.label) };
  s = reduce(s, { ...parseCommand('second', ctx), now: 2 });
  assert.deepEqual([s.screen, s.recipeId, s.recovery], ['overview', 'fried-rice', null]);
});

test('every UNRECOGNISED carries a reason and 2-3 executable suggestions', () => {
  const samples = [['banana helicopter', H], ['open pizza', H], ['blah', O], ['flibbertigibbet', F], ['set timer for banana', F], ['', F], ['next step', H]];
  for (const [said, ctx] of samples) {
    const a = parseCommand(said, ctx);
    assert.equal(a.type, 'UNRECOGNISED', said);
    assert.equal(typeof a.reason, 'string');
    assert.ok(a.suggestions.length >= 2 && a.suggestions.length <= 3, `${said}: ${a.suggestions.length}`);
  }
  assert.equal(parseCommand('open pizza', H).reason, 'no-dish');
  assert.equal(parseCommand('next step', H).reason, 'wrong-screen');
  // feeds straight into the reducer's recovery bar
  const s = reduce(initialState(), parseCommand('banana helicopter', H));
  assert.equal(s.recovery.options.length, 3);
});

test('suggestForUnrecognised: keyword fragments first, then screen defaults; labels parse back', () => {
  const labels = (said, ctx) => suggestForUnrecognised(said, ctx).map((o) => o.label);
  const fctx = { screen: 'focus', recipeName: 'Fried Rice', stepNumber: 3 };
  assert.deepEqual(labels('set the timmer', fctx), ['Set timer for 5 minutes', 'Check timer', 'Add 1 minute']);
  assert.equal(suggestForUnrecognised('set the timmer', fctx)[0].action.label, 'Fried Rice · Step 3');
  assert.equal(labels('how much flour', fctx)[0], 'Read ingredients');
  assert.deepEqual(labels('exxit', fctx).slice(0, 2), ['Go back', 'Exit']);
  assert.deepEqual(labels('zzz', fctx), ['Next step', 'Repeat', 'Ingredients']);
  assert.deepEqual(labels('zzz', { screen: 'focus', completed: true }), ['Exit', 'Go back', 'Repeat']);
  assert.equal(labels('fride rice', H)[0], 'Open Fried Rice');
  assert.equal(labels('easey ones', H)[0], 'Easy recipes');
  assert.deepEqual(labels('zzz', O), ['Start cooking', 'Read ingredients', 'Back']);
  assert.deepEqual(labels('zzz', H), ['Show all', 'Easy recipes', 'Open fried rice']);
  // recognition over recall: saying a suggestion label performs the same action
  const probes = [['set the timmer', fctx], ['how much flour', fctx], ['exxit', fctx], ['nexx', fctx], ['repeet', fctx], ['oopsie', fctx],
    ['fride rice', H], ['easey', H], ['medum', H], ['hardd', H], ['quik', H], ['zzz', H], ['bak', O], ['reed', O], ['zzz', O], ['oops', O]];
  for (const [said, ctx] of probes) {
    for (const o of suggestForUnrecognised(said, ctx)) {
      assert.equal(parseCommand(o.label, ctx).type, o.action.type, `${ctx.screen}: "${o.label}"`);
    }
  }
});

test('V9 phonetic & fuzzy suggestions: ASR near-homophones rank the intended command #1', () => {
  const top = (said, ctx) => suggestForUnrecognised(said, ctx).map((o) => o.label);
  const fctx = { screen: 'focus', recipeName: 'Fried Rice', stepNumber: 3 };
  assert.equal(top('heart recipes', H)[0], 'Hard recipes', JSON.stringify(top('heart recipes', H)));
  assert.equal(top('safe recipes', H)[0], 'Saved recipes', JSON.stringify(top('safe recipes', H)));
  assert.equal(top('media recipes', H)[0], 'Medium recipes', JSON.stringify(top('media recipes', H)));
  assert.equal(top('open carry', H)[0], 'Open Curry', JSON.stringify(top('open carry', H)));
  assert.equal(top('neck step', fctx)[0], 'Next step', JSON.stringify(top('neck step', fctx)));
  assert.equal(top('paws timer', fctx)[0], 'Pause timer', JSON.stringify(top('paws timer', fctx)));
  assert.equal(top('picker', fctx)[0], 'Bigger', JSON.stringify(top('picker', fctx)));
  assert.equal(top('and do', fctx)[0], 'Undo', JSON.stringify(top('and do', fctx)));
  assert.equal(top('accept', fctx)[0], 'Exit', JSON.stringify(top('accept', fctx)));
  // Every fuzzy suggestion parses back cleanly to its own action type
  for (const [said, ctx] of [['heart recipes', H], ['safe recipes', H], ['open carry', H], ['neck step', fctx], ['paws timer', fctx], ['picker', fctx], ['and do', fctx], ['accept', fctx]]) {
    for (const o of suggestForUnrecognised(said, ctx)) {
      assert.equal(parseCommand(o.label, ctx).type, o.action.type, `${ctx.screen}: "${o.label}"`);
    }
  }
});
