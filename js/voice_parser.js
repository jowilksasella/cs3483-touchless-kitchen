// Touchless Kitchen Interface — voice command parser (PURE, Node-testable).
//
// parseCommand(transcript, ctx) turns one final speech transcript into a
// state.js action (always tagged source:'voice') or
// { type:'UNRECOGNISED', transcript, hint, source:'voice' } where `hint` is a
// concrete command that is valid on the current screen.
//
// ctx = { screen: 'home'|'overview'|'focus',
//         // optional, used only to enrich some results:
//         recipeName?, stepNumber?, stepLabel?, stepTimerSec?, ttsStatus? }
//
// Rules are matched in order per screen; the first match wins. Ordering is
// part of the contract: in Focus "back to overview" (EXIT_FOCUS) is tested
// before "back" (PREV_STEP), timer commands before bare "pause"/"stop", and
// "read slower" before "read".

import { RECIPES, searchRecipes, normaliseText } from './recipes.js';

const SCREEN = { HOME: 'home', OVERVIEW: 'overview', FOCUS: 'focus' };

// ------------------------------------------------------------------ cheat sheet

/** Short on-screen command labels (recognition over recall), per screen. */
export const COMMANDS_BY_SCREEN = Object.freeze({
  home: Object.freeze(['Open fried rice', 'Search egg', 'Quick recipes', 'Saved recipes', 'Show all', 'Bigger']),
  overview: Object.freeze(['Start cooking', 'Save', 'Read aloud', 'Back', 'Go home']),
  focus: Object.freeze([
    'Next step', 'Go back', 'Repeat', 'Ingredients', 'Set timer for 5 minutes',
    'Pause', 'Resume', 'Bigger', 'Exit',
  ]),
});

const DEFAULT_HINT = Object.freeze({
  home: 'Try "Open fried rice" or "Search curry"',
  overview: 'Try "Start cooking", "Save" or "Back"',
  focus: 'Try "Next step", "Repeat" or "Set timer for 5 minutes"',
});

// ------------------------------------------------------------------ text normalisation

// Spoken fillers removed anywhere in the utterance (multi-word first).
const FILLERS = [
  'can you please', 'could you please', 'would you please', 'can you', 'could you', 'would you', 'will you',
  'i want to', 'i would like to', 'i d like to', 'id like to', 'let me',
  'thank you', 'thanks', 'please', 'okay', 'ok', 'hey', 'alright', 'all right',
  'um', 'umm', 'uh', 'erm', 'er', 'hmm', 'just', 'now',
];
const FILLER_RE = new RegExp(`\\b(?:${FILLERS.map((f) => f.replace(/ /g, '\\s+')).join('|')})\\b`, 'g');

/** Lowercase, '&'->'and', keep digits/decimals/colons in times, drop other punctuation and fillers. */
export function normaliseTranscript(s) {
  let t = String(s ?? '').toLowerCase();
  t = t.replace(/&/g, ' and ');
  t = t.replace(/[’']/g, ''); // let's -> lets, i'd -> id
  t = t.replace(/(\d)[.](\d)/g, '$1\u0001$2').replace(/(\d):(\d)/g, '$1\u0002$2');
  t = t.replace(/[^a-z0-9\u0001\u0002]+/g, ' ');
  t = t.replace(/\u0001/g, '.').replace(/\u0002/g, ':');
  t = t.replace(/(\d)([a-z])/g, '$1 $2'); // "5min" -> "5 min"
  t = ` ${t} `.replace(FILLER_RE, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------------ durations

const ONES = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  // common speech-recogniser homophones
  won: 1, to: 2, too: 2, for: 4, fore: 4, ate: 8,
};
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const UNIT_MS = {
  s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000,
  m: 60000, min: 60000, mins: 60000, minute: 60000, minutes: 60000, minit: 60000, minits: 60000,
  h: 3600000, hr: 3600000, hrs: 3600000, hour: 3600000, hours: 3600000,
};
const MAX_DURATION_MS = 24 * 3600000;

// Homophones ("to", "for") only count as numbers when a unit follows them.
const HOMOPHONES = new Set(['won', 'to', 'too', 'for', 'fore', 'ate', 'oh']);

/**
 * Convert a spoken duration to milliseconds, or null if none is found.
 * Handles digits, number words up to ninety-nine, "a minute", "half a minute",
 * "one and a half minutes", "a minute and a half", "1.5 min", "90 seconds",
 * "2 minutes 30 seconds", "1 hour 15 minutes", "5:30" (= m:ss), "quarter of an hour",
 * "a couple of minutes". A bare number without a unit returns null.
 */
export function parseDuration(text) {
  const t = normaliseTranscript(text);
  if (!t) return null;
  const clock = t.match(/\b(\d{1,2}):([0-5]\d)\b/);
  if (clock) {
    const ms = (Number(clock[1]) * 60 + Number(clock[2])) * 1000;
    return ms > 0 ? ms : null;
  }
  const tok = t.split(' ');
  let total = 0;
  let found = false;
  let pending = null; // number waiting for a unit
  const isUnit = (w) => w != null && Object.prototype.hasOwnProperty.call(UNIT_MS, w);

  // "and a half" / "and half" starting at index j -> length consumed (0 if absent)
  const andHalf = (j) => {
    if (tok[j] !== 'and') return 0;
    if (tok[j + 1] === 'half') return 2;
    if ((tok[j + 1] === 'a' || tok[j + 1] === 'an') && tok[j + 2] === 'half') return 3;
    return 0;
  };

  for (let i = 0; i < tok.length; i++) {
    const w = tok[i];
    let num = null;
    let used = 1;

    if (/^\d+(\.\d+)?$/.test(w)) {
      num = Number(w);
    } else if (Object.prototype.hasOwnProperty.call(TENS, w)) {
      num = TENS[w];
      const nx = tok[i + 1];
      if (nx && Object.prototype.hasOwnProperty.call(ONES, nx) && ONES[nx] > 0 && ONES[nx] < 10 && !HOMOPHONES.has(nx)) {
        num += ONES[nx];
        used = 2;
      }
    } else if (Object.prototype.hasOwnProperty.call(ONES, w)) {
      if (HOMOPHONES.has(w) && !isUnit(tok[i + 1]) && !andHalf(i + 1)) continue;
      num = ONES[w];
    } else if (w === 'half') {
      // "half a minute", "half an hour", "half minute"
      num = 0.5;
      if (tok[i + 1] === 'a' || tok[i + 1] === 'an') used = 2;
    } else if (w === 'quarter') {
      num = 0.25;
      if (tok[i + 1] === 'of') used++;
      if (tok[i + used] === 'a' || tok[i + used] === 'an') used++;
    } else if (w === 'couple') {
      num = 2;
      if (tok[i + 1] === 'of') used = 2;
    } else if ((w === 'a' || w === 'an') && (isUnit(tok[i + 1]) || tok[i + 1] === 'couple' || tok[i + 1] === 'quarter')) {
      if (tok[i + 1] === 'couple' || tok[i + 1] === 'quarter') continue; // let next token produce the number
      num = 1;
    } else if (isUnit(w)) {
      if (pending != null) {
        let n = pending;
        pending = null;
        const h = andHalf(i + 1); // "a minute and a half"
        if (h) { n += 0.5; i += h; }
        total += n * UNIT_MS[w];
        found = true;
      }
      continue;
    } else {
      continue;
    }

    i += used - 1;
    const h = andHalf(i + 1); // "one and a half minutes"
    if (h) { num += 0.5; i += h; }
    pending = num;
  }

  if (!found) return null;
  total = Math.round(total);
  if (!(total > 0) || total > MAX_DURATION_MS) return null;
  return total;
}

/** Short spoken-style text for a duration: 150000 -> "2 min 30 s". */
function durationText(ms) {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [];
  if (h) parts.push(`${h} h`);
  if (m) parts.push(`${m} min`);
  if (sec) parts.push(`${sec} s`);
  return parts.join(' ') || '0 s';
}

// ------------------------------------------------------------------ recipe matching

const stem = (w) => w.replace(/(es|s)$/, '');
const NAME_WORDS = new Map(RECIPES.map((r) => [r.id, normaliseText(r.name).split(' ').filter((w) => w !== 'and').map(stem)]));

/**
 * Best recipe for a spoken dish phrase.
 * -> { recipe } single best match, { ambiguous: query } several plausible ones, or null.
 * Priority: exact name/id, then all words in the dish *name*, then the shared
 * searchRecipes() (ingredients/tags) when it yields exactly one recipe.
 */
export function matchRecipe(text) {
  const q = normaliseText(text);
  if (!q) return null;
  const exact = RECIPES.find((r) => normaliseText(r.name) === q || r.id.replace(/-/g, ' ') === q);
  if (exact) return { recipe: exact };
  const words = q.split(' ').filter((w) => w && w !== 'and').map(stem);
  if (!words.length) return null;
  const byName = RECIPES.filter((r) => words.every((w) => NAME_WORDS.get(r.id).some((n) => n === w || (w.length >= 3 && n.startsWith(w)))));
  if (byName.length >= 1) return { recipe: byName[0] };
  const hits = searchRecipes(q);
  if (hits.length === 1) return { recipe: hits[0] };
  if (hits.length > 1) return { ambiguous: q };
  return null;
}

const DISH_HINT = `Try "Open ${RECIPES[0].name}" or "Open ${RECIPES[6]?.name ?? RECIPES[1].name}"`;

// ------------------------------------------------------------------ rule helpers

const A = (type, extra = {}) => ({ type, ...extra });
const re = (src) => new RegExp(`^(?:${src})$`);

// Global rules shared by every screen (font size, reading speed, mute, read/repeat).
function globalRule(t, ctx) {
  if (re('read slower|slower|slow down|(?:speak|talk|read) (?:more )?slow(?:er|ly)?|slower please')
    .test(t)) return A('SET_TTS_RATE', { rate: 0.9 });
  if (re('read faster|faster|speed up|(?:speak|talk|read) (?:more )?(?:fast|quick)(?:er|ly)?')
    .test(t)) return A('SET_TTS_RATE', { rate: 1.15 });
  if (re('normal speed|normal (?:reading )?speed|(?:read|speak) normally|reset (?:the )?speed|normal rate')
    .test(t)) return A('SET_TTS_RATE', { rate: 1.0 });

  if (re('(?:make (?:it|the text|text|font) )?(?:bigger|larger)(?: text| font| please)?|increase (?:the )?(?:font|text)(?: size)?|zoom in|bigger text|larger text|text bigger')
    .test(t)) return A('FONT_UP');
  if (re('(?:make (?:it|the text|text|font) )?smaller(?: text| font)?|decrease (?:the )?(?:font|text)(?: size)?|zoom out|smaller text|text smaller')
    .test(t)) return A('FONT_DOWN');

  // Mute is a toggle in state.js; when ctx.ttsStatus tells us the command is
  // redundant we map it to the action that preserves the user's intent instead.
  if (re('unmute|un mute|voice on|sound on|turn (?:the )?voice on|speak again')
    .test(t)) return ctx.ttsStatus && ctx.ttsStatus !== 'muted' ? A('TTS_PLAY') : A('TTS_MUTE_TOGGLE');
  if (re('mute|voice off|sound off|turn (?:the )?voice off|be quiet|quiet|silence|shut up')
    .test(t)) return ctx.ttsStatus === 'muted' ? A('TTS_STOP') : A('TTS_MUTE_TOGGLE');

  if (re('repeat(?: that| it| this| step| this step| the step)?|read (?:it |that |this )?again|say (?:it|that) again|again|pardon|what did you say|come again|one more time')
    .test(t)) return A('TTS_REPEAT');
  if (re('read(?: it| this| that| the step| step| the recipe| recipe)?(?: aloud| out loud| out)?|read aloud|read to me|read it to me')
    .test(t)) return A('TTS_PLAY');
  return null;
}

function homeRule(t, transcript) {
  if (re('clear(?: the)? search|clear|reset(?: the)? search|cancel search').test(t)) return A('SEARCH', { query: '' });
  if (re('(?:show )?(?:my )?saved(?: recipes| ones| dishes)?|show saved|favou?rites|my favou?rites').test(t)) return A('SET_FILTER', { filter: 'saved' });
  if (re('(?:show )?all(?: the)?(?: recipes| dishes)?|show everything|everything|all recipes').test(t)) return A('SET_FILTER', { filter: 'all' });
  if (re('(?:show )?(?:me )?quick(?: recipes| meals| dishes| ones)?|fast recipes|quick ones').test(t)) return A('SET_FILTER', { filter: 'quick' });

  let m = t.match(/^(?:search(?: for)?|find(?: me)?|look(?:ing)? for|look up)\s+(.+)$/);
  if (m) return A('SEARCH', { query: m[1].trim() });
  if (re('search|find').test(t)) return unrec(transcript, 'Say "Search" and a dish, e.g. "Search fried rice"');
  if (re('(?:go )?back|go back|previous').test(t)) return A('BACK');
  if (re('(?:start|begin)(?: the)?(?: cooking| recipe)?|lets cook').test(t)) return unrec(transcript, 'Open a recipe first, e.g. "Open curry"');

  return openRule(t, transcript, true);
}

function openRule(t, transcript, allowBare) {
  const m = t.match(/^(?:open|show(?: me)?|cook|make|start|go to|select|choose|pick|lets (?:cook|make))\s+(.+)$/);
  const phrase = m ? m[1] : allowBare ? t : null;
  if (phrase == null) return null;
  const hit = matchRecipe(phrase);
  if (hit?.recipe) return A('OPEN_RECIPE', { id: hit.recipe.id });
  if (hit?.ambiguous && m) return A('SEARCH', { query: hit.ambiguous });
  if (m) return unrec(transcript, `No dish called "${phrase.trim()}". ${DISH_HINT}`);
  return null;
}

function overviewRule(t, transcript) {
  if (re('un ?save(?: this| it| this recipe| recipe)?|remove(?: it| this| this recipe)?(?: from (?:my )?saved| from favou?rites)?|delete from saved|unbookmark|forget (?:it|this)')
    .test(t)) return A('UNSAVE');
  if (re('save(?: this| it| the recipe| this recipe| recipe)?(?: for later)?|bookmark(?: it| this)?|add (?:it |this )?to (?:my )?saved|keep (?:it|this)')
    .test(t)) return A('SAVE');
  if (re('start(?: the)?(?: recipe| cooking| cook)?|start cooking(?: now)?|lets (?:cook|start|go|begin)|let us cook|begin(?: cooking)?|cook(?: it| this| now)?|go|ready|im ready')
    .test(t)) return A('START_COOKING');
  if (re('(?:go )?back|go back|previous|return').test(t)) return A('BACK');
  if (/^(?:search(?: for)?|find(?: me)?|look for)\s+(.+)$/.test(t)) return A('SEARCH', { query: t.replace(/^(?:search(?: for)?|find(?: me)?|look for)\s+/, '') });
  return openRule(t, transcript, false);
}

function focusRule(t, transcript, ctx) {
  // 1. leave cooking — must win over the "back" family below
  // Bare "stop" / "close" / "finish" are NOT exit (they mean stop reading / close panel / next).
  if (re('back to (?:the )?(?:overview|recipe|recipe page|summary)|(?:exit|leave|quit)(?: the)?(?: cooking| focus| recipe| cooking mode| mode)?|(?:stop|close|end|finish) (?:the )?(?:cooking|recipe|cooking mode)|go (?:to )?(?:the )?home(?: page| screen)?|home|main menu|go to overview|overview')
    .test(t)) return A('EXIT_FOCUS');

  // 2. timers (before generic pause / resume / stop)
  if (re('(?:cancel|stop|delete|remove|clear|end|dismiss)(?: the| my| all| all the)? timers?|timers? (?:off|cancel)|no timer')
    .test(t)) return A('TIMER_CANCEL');
  if (re('pause(?: the| my| all)? timers?|hold(?: the)? timers?|timers? pause').test(t)) return A('TIMER_PAUSE');
  if (re('(?:resume|continue|restart|unpause)(?: the| my| all)? timers?|timers? resume').test(t)) return A('TIMER_RESUME');
  const timer = timerRule(t, transcript, ctx);
  if (timer) return timer;

  // 3. reading control
  if (re('stop reading|stop talking|stop speaking|stop|stop it').test(t)) return A('TTS_STOP');
  if (re('pause(?: reading| it| that| please)?|hold on|wait|wait a (?:moment|minute|second)|one moment').test(t)) return A('TTS_PAUSE');
  if (re('resume(?: reading)?|continue(?: reading)?|carry on|keep (?:reading|going)|go on|unpause').test(t)) return A('TTS_RESUME');

  // 4. ingredients panel
  if (re('(?:close|hide|dismiss)(?: the)?(?: ingredients?| ingredient list| list| panel)?|no ingredients|ingredients? (?:off|close)').test(t)) return A('CLOSE_INGREDIENTS');
  if (re('(?:show|open|see|view|list)?(?: me)?(?: the)? ?ingredients?(?: list| please)?|what do i need|what ingredients').test(t)) return A('OPEN_INGREDIENTS');

  // 5. step navigation ("go back" = previous step, NOT exit)
  if (re('next(?: step| one| please)?|go next|go forward|forward|step forward|done|finished|whats next|what next|skip').test(t)) return A('NEXT_STEP');
  if (re('(?:go )?back|go back|previous(?: step| one)?|last step|step back|back (?:a|one) step|go back (?:a|one) step|before').test(t)) return A('PREV_STEP');
  return null;
}

function timerRule(t, transcript, ctx) {
  const m = t.match(/^(?:(?:set|start|add|make|put|create)\s+)?(?:(?:a|an|the|me a|one)\s+)?(?:timer|alarm|countdown)(?:\s+(?:for|of|at|on|to))?(?:\s+(.+))?$/)
    || t.match(/^(?:(?:set|start|add|make|put|create)\s+)(?:(?:a|an|the|me a)\s+)?(.+?)\s+(?:timer|alarm|countdown)$/)
    || t.match(/^(?:remind me|count down|countdown)(?:\s+(?:in|for|after))?\s+(.+)$/);
  if (!m) return null;
  const spoken = (m[1] ?? '').trim();
  let durationMs = spoken ? parseDuration(spoken) : null;
  if (durationMs == null && !spoken && Number.isFinite(ctx.stepTimerSec) && ctx.stepTimerSec > 0) {
    durationMs = ctx.stepTimerSec * 1000; // "set timer" -> this step's suggested time
  }
  if (durationMs == null) return unrec(transcript, 'Say a length, e.g. "Set timer for 5 minutes"');
  const label = ctx.stepLabel
    || (ctx.recipeName && ctx.stepNumber ? `${ctx.recipeName} · Step ${ctx.stepNumber}` : `${durationText(durationMs)} timer`);
  return A('TIMER_ADD', { durationMs, label });
}

function unrec(transcript, hint) {
  return { type: 'UNRECOGNISED', transcript: String(transcript ?? '').trim(), hint };
}

// ------------------------------------------------------------------ public entry

/**
 * @param {string} transcript final speech-recognition text
 * @param {{screen:string}} ctx current screen plus optional enrichments (see header)
 * @returns {object} state.js action with source:'voice' (TIMER_ADD has no `now`; the adapter adds Date.now())
 */
export function parseCommand(transcript, ctx = { screen: SCREEN.HOME }) {
  const c = ctx ?? {};
  const screen = Object.values(SCREEN).includes(c.screen) ? c.screen : SCREEN.HOME;
  const t = normaliseTranscript(transcript);
  const tag = (a) => ({ ...a, source: 'voice' });

  if (!t) return tag(unrec(transcript, DEFAULT_HINT[screen]));

  // Home navigation. In Focus "go home" maps to EXIT_FOCUS (handled in focusRule)
  // so a stray "home" never throws away the cooking position in one step.
  if (screen !== SCREEN.FOCUS && re('(?:go )?home|go (?:to )?(?:the )?home(?: page| screen)?|back (?:to )?home|main menu|start over|home page')
    .test(t)) return tag(A('GO_HOME'));

  let action = null;
  if (screen === SCREEN.FOCUS) action = focusRule(t, transcript, c);
  if (!action) action = globalRule(t, c);
  if (!action && screen === SCREEN.HOME) action = homeRule(t, transcript);
  if (!action && screen === SCREEN.OVERVIEW) action = overviewRule(t, transcript);

  if (!action) {
    // Screen-specific nudges for commands that exist elsewhere.
    let hint = DEFAULT_HINT[screen];
    if (screen !== SCREEN.FOCUS && /\b(?:timer|next|previous)\b/.test(t)) {
      hint = screen === SCREEN.OVERVIEW
        ? 'Say "Start cooking" first, then "Next step" or "Set timer for 5 minutes"'
        : 'Open a recipe and say "Start cooking" first';
    } else if (screen === SCREEN.FOCUS && /^(?:open|search|find|show me)\b/.test(t)) {
      hint = 'Say "Exit" to leave cooking mode first';
    }
    action = unrec(transcript, hint);
  }
  return tag(action);
}
