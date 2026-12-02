// Touchless Kitchen Interface — voice command parser (PURE, Node-testable).
//
// parseCommand(transcript, ctx) turns one final speech transcript into a
// state.js action (always tagged source:'voice') or
// { type:'UNRECOGNISED', transcript, hint, source:'voice' } where `hint` is a
// concrete command that is valid on the current screen.
//
// ctx = { screen: 'home'|'overview'|'focus',
//         // optional, used only to enrich some results:
//         recipeName?, stepNumber?, stepLabel?, stepTimerSec?, ttsStatus?, completed?,
//         // Round 2 — error recovery (app sets them from state.recovery):
//         hasPendingConfirm?: boolean,   // a recovery bar is showing → yes/no/first/second… are live
//         recoveryLabels?: string[] }    // its option labels → saying one picks it
//
// Rules are matched in order per screen; the first match wins. Ordering is
// part of the contract: pending-confirm answers, then UNDO, then the global
// timer / ingredient read-out rules, then per-screen rules. In Focus "back to
// overview" (EXIT_FOCUS) is tested before "back" (PREV_STEP), timer commands
// before bare "pause"/"stop", and "read slower" before "read".
//
// Every UNRECOGNISED result also carries `reason` and `suggestions`
// (2–3 {label, action} from suggestForUnrecognised) for the recovery bar.

import { RECIPES, searchRecipes, normaliseText } from './recipes.js';
import { defaultSuggestions } from './state.js';

const SCREEN = { HOME: 'home', OVERVIEW: 'overview', FOCUS: 'focus' };

// ------------------------------------------------------------------ cheat sheet

/** Short on-screen command labels (recognition over recall), per screen. */
export const COMMANDS_BY_SCREEN = Object.freeze({
  home: Object.freeze(['Open fried rice', 'Search egg', 'Easy recipes', 'Saved recipes', 'Show all', 'Bigger']),
  overview: Object.freeze(['Start cooking', 'Save', 'Read ingredients', 'Back', 'Undo']),
  // Focus shows ONE row of the 5 most useful cues (#V4-2 "keep the cooking step page cleaner");
  // every other command is still recognised and listed in the [D] console.
  focus: Object.freeze(['Next step', 'Repeat', 'Read ingredients', 'Set timer for 5 min', 'Undo']),
});

/** Closure ("Recipe complete") cues: only what makes sense once every step is done. */
export const CLOSURE_COMMANDS = Object.freeze(['Exit', 'Go back', 'Repeat', 'Undo']);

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

/**
 * Candidate recipe ids for a spoken dish phrase, best first: an exact name
 * gives one id; otherwise dish-name word matches, then ingredient/tag matches.
 * "egg" → [tomato-egg, fried-rice, pancakes, cookies, corn-soup].
 */
export function recipeCandidates(text) {
  const q = normaliseText(text);
  if (!q) return [];
  const exact = RECIPES.find((r) => normaliseText(r.name) === q || r.id.replace(/-/g, ' ') === q);
  if (exact) return [exact.id];
  const words = q.split(' ').filter((w) => w && w !== 'and').map(stem);
  if (!words.length) return [];
  const byName = RECIPES.filter((r) => words.every((w) => NAME_WORDS.get(r.id).some((n) => n === w || (w.length >= 3 && n.startsWith(w)))));
  return [...new Set([...byName, ...searchRecipes(q)].map((r) => r.id))];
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
  const LEVEL = '(?:show )?(?:me )?(?:the |only )?';
  const KIND = '(?: recipes?| dishes| ones| meals| level| difficulty)?';
  if (re(`${LEVEL}(?:easy|easier|simple|simpler|simplest|beginner)${KIND}`).test(t)) return A('SET_FILTER', { filter: 'easy' });
  if (re(`${LEVEL}(?:medium|intermediate|moderate|middle)${KIND}`).test(t)) return A('SET_FILTER', { filter: 'medium' });
  if (re(`${LEVEL}(?:hard|harder|hardest|difficult|advanced|challenging|tough)${KIND}`).test(t)) return A('SET_FILTER', { filter: 'hard' });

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
  if (!m) { // a bare dish name: open only a confident match, never ask
    const hit = matchRecipe(phrase);
    return hit?.recipe ? A('OPEN_RECIPE', { id: hit.recipe.id }) : null;
  }
  // "open <partial>": one candidate opens it; several → AMBIGUOUS_OPEN (pick-one confirm bar)
  const ids = recipeCandidates(phrase);
  if (ids.length === 1) return A('OPEN_RECIPE', { id: ids[0] });
  if (ids.length > 1) return A('AMBIGUOUS_OPEN', { query: normaliseText(phrase), ids, transcript: String(transcript ?? '').trim() });
  return unrec(transcript, `No dish called "${phrase.trim()}". ${DISH_HINT}`, 'no-dish');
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

  // 2. timers (before generic pause / resume / stop); cancel / adjust / check are global rules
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
  if (durationMs == null) return unrec(transcript, 'Say a length, e.g. "Set timer for 5 minutes"', 'no-duration');
  return A('TIMER_ADD', { durationMs, label: timerLabel(ctx, durationMs) });
}

function timerLabel(ctx, durationMs) {
  return ctx.stepLabel
    || (ctx.recipeName && ctx.stepNumber ? `${ctx.recipeName} · Step ${ctx.stepNumber}` : `${durationText(durationMs)} timer`);
}

function unrec(transcript, hint, reason = 'not-understood') {
  return { type: 'UNRECOGNISED', transcript: String(transcript ?? '').trim(), hint, reason };
}

// ------------------------------------------------------------------ Round 2: recovery + timers + ingredients

const ORDINALS = [
  ['first', '1st', 'one', 'number one', 'option one', 'option 1', '1'],
  ['second', '2nd', 'two', 'number two', 'option two', 'option 2', '2'],
  ['third', '3rd', 'three', 'number three', 'option three', 'option 3', '3'],
  ['fourth', '4th', 'four', 'number four', 'option four', 'option 4', '4'],
];

/** Answers that only mean something while a recovery / confirm bar is showing. */
function pendingRule(t, raw, ctx) {
  if (!t && /^\s*(?:ok|okay|alright|all right)\s*[.!]?\s*$/i.test(raw)) return A('CONFIRM_RECOVERY');
  if (re('yes|yeah|yep|yup|sure|confirm(?:ed)?|confirm cancel|do it|go ahead|correct|thats right|right|yes (?:please|confirm|do it|cancel(?: them| all| all timers| the timers)?)')
    .test(t)) return A('CONFIRM_RECOVERY');
  if (re('no|nope|never ?mind|keep(?: them| it| the timers| timers| my timers| all| going)?|dont|do not|cancel(?: that| it)?|forget it|dismiss|leave it|no cancel|stop|close')
    .test(t)) return A('DISMISS_RECOVERY');
  const ord = t.replace(/^(?:the |pick |choose |select |open )+/, '');
  const ordShort = ord.replace(/ (?:one|option)$/, ''); // "the second one" → "second"; "number one" stays
  const idx = ORDINALS.findIndex((words) => words.includes(ord) || words.includes(ordShort));
  if (idx >= 0) return A('CONFIRM_RECOVERY', { index: idx });
  if (Array.isArray(ctx.recoveryLabels)) {
    const said = normaliseText(t);
    const i = ctx.recoveryLabels.findIndex((l) => said && normaliseText(l) === said);
    if (i >= 0) return A('CONFIRM_RECOVERY', { index: i });
  }
  return null;
}

const UNDO_RE = re('undo(?: that| it| please| the last(?: one| command| action)?| last(?: command| action)?)?|cancel that|cancel (?:the )?last(?: command| action| one)?|wrong command|wrong one|that was wrong|take (?:that|it) back|oops(?: undo)?|whoops|revert(?: that)?|go back one command');

/** "another minute" → "1 minute" so parseDuration accepts a bare unit. */
const durationOf = (s) => parseDuration(/^(?:minute|min|second|sec)s?$/.test(s) ? `1 ${s}` : s);

/** Timer + ingredient commands valid on every screen (timers keep running everywhere). */
function anyScreenRule(t) {
  if (re('(?:cancel|stop|delete|remove|clear|end|dismiss|kill)(?: the| my| all| all the| all of the| all my)? timers?|timers? (?:off|cancel)|no timers?|all timers off')
    .test(t)) return A('TIMER_CANCEL_ALL');

  let m = t.match(/^(?:add|plus|extend(?: (?:the|my) timer)?(?: by)?|another|one more)\s+(.+?)(?:\s+(?:more|extra))?(?:\s+(?:to|on)(?: the| my)? timers?)?$/)
    || t.match(/^(.+?)\s+(?:more|extra)(?:\s+(minutes?|seconds?|mins?|secs?))?(?:\s+(?:on|to)(?: the| my)? timers?)?$/);
  if (m && !/\b(?:timer|alarm|countdown)\b/.test(m[1])) {
    const ms = durationOf(m[2] ? `${m[1]} ${m[2]}` : m[1]);
    if (ms) return A('TIMER_ADJUST', { deltaMs: ms });
  }
  m = t.match(/^(?:minus|subtract|remove|take off|take away|cut|less|reduce(?: (?:the|my) timer)?(?: by)?|shorten(?: (?:the|my) timer)?(?: by)?)\s+(.+?)(?:\s+(?:from|off)(?: the| my)? timers?)?$/)
    || t.match(/^take\s+(.+?)\s+off(?: the| my)?(?: timers?)?$/);
  if (m && !/\b(?:timer|alarm|countdown)\b/.test(m[1])) {
    const ms = durationOf(m[1]);
    if (ms) return A('TIMER_ADJUST', { deltaMs: -ms });
  }

  if (re('check(?: the| my)?(?: timers?| time)|timers? (?:status|check|left)|(?:how much )?time (?:is )?(?:left|remaining)|remaining time|how much time(?: is| do i have)?(?: left| remaining)?|how long(?: is)?(?: left| remaining)|how much longer|whats left(?: on the timers?)?|how long until (?:the )?timer')
    .test(t)) return A('TIMER_CHECK');
  if (re('(?:open|show|view|see|manage|display)(?: me)?(?: the| my| all)? timers?(?: panel| list)?|timers? panel|my timers|all timers')
    .test(t)) return A('OPEN_TIMER_PANEL');
  if (re('(?:close|hide)(?: the| my)? timers?(?: panel| list)?').test(t)) return A('CLOSE_TIMER_PANEL');

  if (re('read(?: out| me)?(?: the)?(?: step)? ingredients?(?: for (?:this|the) step| please| list)?|(?:what|which) ingredients(?: do i need| are needed)? (?:for|in) (?:this|the) step|step ingredients|ingredients for (?:this|the) step|what do i need for (?:this|the) step|what goes in(?: this step)?|whats in this step|say (?:the )?ingredients')
    .test(t)) return A('READ_INGREDIENTS');
  return null;
}

// ------------------------------------------------------------------ "Did you mean…?" suggestions

/**
 * 2–3 executable suggestions for an utterance that was not understood:
 * multi-word high-confidence phonetic hits first, then keyword fragments,
 * then full phonetic + Levenshtein ranking (e.g. "heart recipes" → "Hard recipes"),
 * then screen defaults. Labels parse back to the same action.
 *
 */
export function suggestForUnrecognised(transcript, ctx = {}) {
  const c = ctx ?? {};
  const screen = Object.values(SCREEN).includes(c.screen) ? c.screen : SCREEN.HOME;
  const t = normaliseTranscript(transcript);
  const focus = screen === SCREEN.FOCUS;
  const overview = screen === SCREEN.OVERVIEW;
  const home = screen === SCREEN.HOME;
  const out = [];
  const add = (label, action) => {
    if (out.length < 3 && !out.some((o) => o.label === label)) out.push({ label, action });
  };
  const has = (rx) => rx.test(t);
  const fuzzy = t ? rankFuzzyCandidates(t, screen, c) : [];
  if (t.includes(' ')) { for (const { cand, score } of fuzzy) { if (score >= 0.84) add(cand.label, cand.action); } }
  if (has(/\b(?:tim|min|sec|clock|alarm|count|hour)/)) {
    if (focus) add('Set timer for 5 minutes', A('TIMER_ADD', { durationMs: 300000, label: timerLabel(c, 300000) }));
    add('Check timer', A('TIMER_CHECK'));
    if (focus) add('Add 1 minute', A('TIMER_ADJUST', { deltaMs: 60000 }));
  }
  if ((focus || overview) && has(/\b(?:ing|how much|need|what do|quant|amount)/)) {
    add('Read ingredients', A('READ_INGREDIENTS'));
    if (focus) add('Ingredients', A('OPEN_INGREDIENTS'));
  }
  if (has(/\b(?:back|ex|prev|leav|return|quit)/)) {
    if (focus) { add('Go back', A('PREV_STEP')); add('Exit', A('EXIT_FOCUS')); }
    if (overview) add('Back', A('BACK'));
  }
  if (focus && has(/\b(?:nex|skip|done|fin|forw)/)) add('Next step', A('NEXT_STEP'));
  if (has(/\b(?:rea|rep|again|say)/)) {
    if (focus) add('Repeat', A('TTS_REPEAT'));
    if (overview) add('Read aloud', A('TTS_PLAY'));
  }
  if (has(/\b(?:und|wron|oop|mist)/)) add('Undo', A('UNDO'));
  if (home) {
    if (has(/\b(?:eas|simp|begin)/)) add('Easy recipes', A('SET_FILTER', { filter: 'easy' }));
    if (has(/\b(?:med|inter|mod)/)) add('Medium recipes', A('SET_FILTER', { filter: 'medium' }));
    if (has(/\b(?:har|dif|adv)/)) add('Hard recipes', A('SET_FILTER', { filter: 'hard' }));
    if (has(/\b(?:qui|fast)/)) add('Quick recipes', A('SET_FILTER', { filter: 'quick' }));
  }
  if (home || overview) { // dish-like fragment: "fride rice" → Open Fried Rice
    const words = t.split(' ').filter((w) => w.length >= 3).map((w) => w.slice(0, 3));
    for (const r of RECIPES) {
      if (NAME_WORDS.get(r.id).some((n) => words.some((w) => n.startsWith(w)))) add(`Open ${r.name}`, A('OPEN_RECIPE', { id: r.id }));
    }
  }
  for (const { cand } of fuzzy) add(cand.label, cand.action);
  for (const d of defaultSuggestions({ screen, completed: !!c.completed })) add(d.label, d.action);
  return out;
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
  const tag = (a) => (a.type === 'UNRECOGNISED'
    ? { ...a, suggestions: suggestForUnrecognised(transcript, { ...c, screen }), source: 'voice' }
    : { ...a, source: 'voice' });

  // Error recovery first: answers to a showing recovery bar, then global UNDO.
  if (c.hasPendingConfirm) {
    const answer = pendingRule(t, String(transcript ?? ''), c);
    if (answer) return tag(answer);
  }
  if (!t) return tag(unrec(transcript, DEFAULT_HINT[screen], 'empty'));
  if (UNDO_RE.test(t)) return tag(A('UNDO'));
  const any = anyScreenRule(t);
  if (any) return tag(any);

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
    let reason = 'not-understood';
    if (screen !== SCREEN.FOCUS && /\b(?:timer|next|previous)\b/.test(t)) {
      hint = screen === SCREEN.OVERVIEW
        ? 'Say "Start cooking" first, then "Next step" or "Set timer for 5 minutes"'
        : 'Open a recipe and say "Start cooking" first';
      reason = 'wrong-screen';
    } else if (screen === SCREEN.FOCUS && /^(?:open|search|find|show me)\b/.test(t)) {
      hint = 'Say "Exit" to leave cooking mode first';
      reason = 'wrong-screen';
    }
    action = unrec(transcript, hint, reason);
  }
  return tag(action);
}


// ------------------------------------------------------------------ V9 phonetic + Levenshtein fuzzy ranking

function levSim(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  let cur = new Array(n + 1);
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return 1 - prev[n] / Math.max(m, n);
}

/** Lightweight English phonetic skeleton for ASR near-homophones (heart↔hard, safe↔saved, carry↔curry, paws↔pause). */
export function phoneticKey(word) {
  let s = String(word ?? '').toLowerCase().replace(/[^a-z]/g, '');
  if (!s) return '';
  s = s
    .replace(/aw|ow|ew/g, 'o')
    .replace(/cc(?=[ei])|x/g, 'ks')
    .replace(/ph/g, 'f')
    .replace(/ck|qu|c|q/g, 'k')
    .replace(/sh|ch|zh/g, 's')
    .replace(/th/g, 't')
    .replace(/z/g, 's')
    .replace(/d/g, 't')
    .replace(/b/g, 'p')
    .replace(/g/g, 'k')
    .replace(/v|w/g, 'f');
  const head = /^[aeiouy]/.test(s) ? 'a' : '';
  const body = s.replace(/[aeiouy]+/g, '').replace(/(.)\1+/g, '$1');
  return head + body;
}

const GENERIC_WORDS = new Set(['the', 'a', 'an', 'to', 'for', 'my', 'me', 'of', 'this', 'please', 'recipe', 'recipes', 'dish', 'open', 'show', 'all']);

function wordSim(h, c) {
  if (h === c) return 1;
  const charS = levSim(h, c);
  const phH = phoneticKey(h);
  const phC = phoneticKey(c);
  const phonS = phH && phC ? levSim(phH, phC) * 0.94 : 0;
  const pref = h.length >= 3 && c.length >= 3 && (c.startsWith(h.slice(0, 3)) || h.startsWith(c.slice(0, 3))) ? 0.65 : 0;
  return Math.max(charS, phonS, pref);
}

function phraseSimilarity(heardNorm, candLabel) {
  const cNorm = normaliseTranscript(candLabel);
  if (!heardNorm || !cNorm) return 0;
  const hw = heardNorm.split(' ').filter((w) => w.length >= 2);
  const cw = cNorm.split(' ').filter((w) => w.length >= 2);
  if (!hw.length || !cw.length) return 0;
  let hSum = 0; let hWeight = 0;
  for (const h of hw) {
    const w = GENERIC_WORDS.has(h) ? 0.42 : 1.0;
    let best = 0;
    for (const c of cw) best = Math.max(best, wordSim(h, c));
    hSum += best * w; hWeight += w;
  }
  let cSum = 0; let cWeight = 0;
  for (const c of cw) {
    const w = GENERIC_WORDS.has(c) ? 0.42 : 1.0;
    let best = 0;
    for (const h of hw) best = Math.max(best, wordSim(h, c));
    cSum += best * w; cWeight += w;
  }
  const compactHeard = heardNorm.replace(/\s+/g, '');
  const compactCand = cNorm.replace(/\s+/g, '');
  const compactSim = Math.max(levSim(compactHeard, compactCand), levSim(phoneticKey(compactHeard), phoneticKey(compactCand)) * 0.92);
  return Math.max(0.55 * (hWeight ? hSum / hWeight : 0) + 0.45 * (cWeight ? cSum / cWeight : 0), compactSim * 0.96);
}

function candidatesForScreen(screen, c) {
  if (screen === SCREEN.FOCUS) {
    if (c.completed) {
      return [
        { label: 'Exit', action: A('EXIT_FOCUS') },
        { label: 'Go back', action: A('PREV_STEP') },
        { label: 'Repeat', action: A('TTS_REPEAT') },
        { label: 'Undo', action: A('UNDO') },
      ];
    }
    return [
      { label: 'Next step', action: A('NEXT_STEP') },
      { label: 'Go back', action: A('PREV_STEP') },
      { label: 'Repeat', action: A('TTS_REPEAT') },
      { label: 'Ingredients', action: A('OPEN_INGREDIENTS') },
      { label: 'Read ingredients', action: A('READ_INGREDIENTS') },
      { label: 'Set timer for 5 minutes', action: A('TIMER_ADD', { durationMs: 300000, label: timerLabel(c, 300000) }) },
      { label: 'Open timers', action: A('OPEN_TIMER_PANEL') },
      { label: 'Check timer', action: A('TIMER_CHECK') },
      { label: 'Add 1 minute', action: A('TIMER_ADJUST', { deltaMs: 60000 }) },
      { label: 'Pause timer', action: A('TIMER_PAUSE') },
      { label: 'Cancel all timers', action: A('TIMER_CANCEL_ALL') },
      { label: 'Bigger', action: A('FONT_UP') },
      { label: 'Smaller', action: A('FONT_DOWN') },
      { label: 'Mute', action: A('TTS_MUTE_TOGGLE') },
      { label: 'Undo', action: A('UNDO') },
      { label: 'Exit', action: A('EXIT_FOCUS') },
    ];
  }
  if (screen === SCREEN.OVERVIEW) {
    return [
      { label: 'Start cooking', action: A('START_COOKING') },
      { label: 'Save', action: A('SAVE') },
      { label: 'Read ingredients', action: A('READ_INGREDIENTS') },
      { label: 'Read aloud', action: A('TTS_PLAY') },
      { label: 'Back', action: A('BACK') },
      { label: 'Check timer', action: A('TIMER_CHECK') },
      { label: 'Undo', action: A('UNDO') },
    ];
  }
  return [
    { label: 'Easy recipes', action: A('SET_FILTER', { filter: 'easy' }) },
    { label: 'Medium recipes', action: A('SET_FILTER', { filter: 'medium' }) },
    { label: 'Hard recipes', action: A('SET_FILTER', { filter: 'hard' }) },
    { label: 'Saved recipes', action: A('SET_FILTER', { filter: 'saved' }) },
    { label: 'Quick recipes', action: A('SET_FILTER', { filter: 'quick' }) },
    { label: 'Show all', action: A('SET_FILTER', { filter: 'all' }) },
    { label: 'Undo', action: A('UNDO') },
    ...RECIPES.map((r) => ({ label: `Open ${r.name}`, action: A('OPEN_RECIPE', { id: r.id }) })),
  ];
}

function rankFuzzyCandidates(t, screen, c) {
  return candidatesForScreen(screen, c)
    .map((cand) => ({ cand, score: phraseSimilarity(t, cand.label) }))
    .filter((x) => x.score >= 0.56)
    .sort((a, b) => b.score - a.score);
}
