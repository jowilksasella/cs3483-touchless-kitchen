// Touchless Kitchen Interface — dev / simulation console + keyboard fallbacks.
//
// [D] toggles the console, [C] clean screenshot mode, [1]/[2]/[3] variants.
// Every simulated input goes through the SAME path as the real one:
//   gesture buttons -> app.simulateGesture() -> gesture_engine.simulate() -> handleGestureEvent
//   voice bar/chips -> app.submitVoice()      -> voice_engine.submit()     -> parseCommand -> dispatch
// Guided walkthroughs drive those same calls with delays and captions, and
// record pass/fail checks (used by the automated headless verification).

import { COMMANDS_BY_SCREEN } from './voice_parser.js';
import { esc } from './ui_helpers.js';
import { t, gloss } from './i18n.js';

const EXTRA_VOICE = {
  home: ['Search curry', 'Open tomato and egg', 'Medium recipes', 'Hard recipes', 'Open egg', 'Undo', 'Banana phone'],
  overview: ['Save this recipe', 'Start the recipe', 'Go home', 'Wrong command'],
  focus: ['Set a timer for 10 seconds', 'Add 1 minute', 'Minus 1 minute', 'How much time left', 'Open timers', 'Close timers',
    'Cancel all timers', 'What ingredients for this step', 'Show ingredients', 'Close ingredients', 'Cancel that', 'Read slower', 'Banana phone', 'Timmy'],
};
/** Extra chips while a recovery bar waits for an answer (ADR 28 voice rules). */
const RECOVERY_VOICE = ['Yes', 'No', 'First', 'Second', 'Never mind'];

export function initDemoControls(app) {
  const panel = document.getElementById('dev-console');
  const captionEl = document.getElementById('caption');
  const body = document.body;
  let tab = 'sim';
  let mouseHand = false;
  let lastChipScreen = null;
  let run = null; // {id, abort:boolean}
  const logLines = [];

  // ---------------------------------------------------------------- panel markup (rebuilt on language change)
  function buildPanel() {
    const L = (s) => esc(t(s));
    const walkResult = panel.querySelector('[data-walk-result]')?.textContent ?? '—';
    panel.innerHTML = `
    <div class="dc-head"><h2>${t('Dev &amp; simulation')}</h2>
      <button class="dc-btn" data-dc="clean" title="Clean screenshot mode [C]">${L('Clean [C]')}</button>
      <button class="dc-btn" data-dc="close" title="Close [D]">${L('Close [D]')}</button></div>
    <div class="dc-tabs" role="tablist">
      <button role="tab" data-tab="sim" aria-selected="true">${L('Simulate')}</button>
      <button role="tab" data-tab="walk" aria-selected="false">${L('Guided walkthroughs')}</button>
      <button role="tab" data-tab="status" aria-selected="false">${L('Status')}</button>
    </div>
    <div class="dc-body" data-pane="sim">
      <h3>${L('Gestures (same path as the camera)')}</h3>
      <div class="dc-grid">
        <button class="dc-btn" data-sim="swipe-left">${L('Swipe left = next [→]')}</button>
        <button class="dc-btn" data-sim="swipe-right">${L('Swipe right = back [←]')}</button>
        <button class="dc-btn" data-sim="grab">${L('Grab hovered [Enter]')}</button>
        <button class="dc-btn" data-sim="release">${L('Release')}</button>
        <button class="dc-btn" data-sim="pinch-up">${L('Pinch up = A+ [+]')}</button>
        <button class="dc-btn" data-sim="pinch-down">${L('Pinch down = A− [−]')}</button>
        <button class="dc-btn${mouseHand ? ' is-on' : ''}" data-sim="mouse-hand">${L('Mouse = hand cursor')}</button>
        <button class="dc-btn" data-sim="cursor-hide">${L('Hide cursor')}</button>
      </div>
      <p class="dc-hint">${L('“Mouse = hand cursor”: move the mouse over the tablet and hold still 0.9 s to dwell-select (0.6 s on Ingredients).')}</p>
      <h3>${L('Voice (same parser as the microphone)')}</h3>
      <form class="dc-voice" data-voice-form>
        <input name="t" placeholder="${L('Type what the cook says…')}" autocomplete="off" aria-label="${L('Simulated voice command')}">
        <button class="dc-btn" type="submit">${L('Say')}</button>
      </form>
      <div class="dc-row" data-voice-chips style="margin-top:6px"></div>
      <h3>${L('Engines')}</h3>
      <div class="dc-row">
        <button class="dc-btn" data-dc="mic">${L('Mic on/off [V]')}</button>
        <button class="dc-btn" data-dc="cam-start">${L('Camera start')}</button>
        <button class="dc-btn" data-dc="cam-stop">${L('Camera stop')}</button>
        <button class="dc-btn" data-dc="mute">${L('TTS mute')}</button>
        <button class="dc-btn" data-dc="reset">${L('Reset demo')}</button>
      </div>
      <p class="dc-hint">${L('Reset clears saved recipes and returns to Home.')}</p>
    </div>
    <div class="dc-body" data-pane="walk" hidden>
      <div class="dc-walk">
        <button class="dc-btn" data-walk="1"><b>${L('① Full touchless cooking flow')}</b><span>${L('Dwell a card → voice save → grab Start → swipe steps → Ingredients hot zone → voice timer → pinch text → finish → Exit')}</span></button>
        <button class="dc-btn" data-walk="2"><b>${L('② Step-1 swipe-right boundary')}</b><span>${L('Swipe right on Step 1 stays in Focus and explains; only “Exit” leaves; on Overview swipe right = Home')}</span></button>
        <button class="dc-btn" data-walk="3"><b>${L('③ 10-second voice timer')}</b><span>${L('“Set a timer for 10 seconds” → countdown → ring + spoken alert + pulse (closed loop)')}</span></button>
        <button class="dc-btn" data-walk="4"><b>${L('④ Error recovery: Undo, “Did you mean”, confirm')}</b><span>${L('Mis-heard “Next step” → grab Undo · unrecognised “timmy” → grab a suggestion · “Open egg” → pick one · “Cancel all timers” → confirm, then Undo')}</span></button>
        <button class="dc-btn" data-walk="5"><b>${L('⑤ Ingredients + timers while cooking')}</b><span>${L('Ingredients drawer → read this step aloud → “Set timer” → “Add 1 minute” → “Check timer” → timer panel: new 1 min, pause, cancel')}</span></button>
        <button class="dc-btn" data-walk="stop">${L('Stop walkthrough [Esc]')}</button>
      </div>
      <p class="dc-hint">${L('The console closes while a walkthrough runs; captions appear at the top.')}</p>
      <h3>${L('Last result')}</h3>
      <div class="dc-status" data-walk-result>${esc(walkResult)}</div>
    </div>
    <div class="dc-body" data-pane="status" hidden>
      <div class="dc-status" data-status></div>
      <h3>${L('Event log')}</h3>
      <div class="dc-log" data-log></div>
    </div>`;
  }
  buildPanel();

  const q = (sel) => panel.querySelector(sel);

  /** Language changed: rebuild the console text, keep tab + toggles + last result. */
  function relabel() {
    buildPanel();
    voiceChips(app.store.getState().screen);
    selectTab(tab);
    setOpen(!panel.hidden);
  }

  // ---------------------------------------------------------------- visibility
  function setOpen(open) {
    panel.hidden = !open;
    body.classList.toggle('dev-open', open);
    if (open) refresh();
  }
  const toggle = () => setOpen(panel.hidden);
  const toggleClean = () => body.classList.toggle('clean');

  function selectTab(t) {
    tab = t;
    for (const b of panel.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === t));
    for (const p of panel.querySelectorAll('[data-pane]')) p.hidden = p.dataset.pane !== t;
    refresh();
  }

  // ---------------------------------------------------------------- simulated gestures
  function sim(kind) {
    switch (kind) {
      case 'swipe-left': return app.simulateGesture({ type: 'swipe', dir: 'left' });
      case 'swipe-right': return app.simulateGesture({ type: 'swipe', dir: 'right' });
      case 'grab': return app.simulateGesture({ type: 'grab' });
      case 'release': return app.simulateGesture({ type: 'release' });
      case 'pinch-up': return app.simulateGesture({ type: 'pinch', dir: 'up', ratio: 1.2 });
      case 'pinch-down': return app.simulateGesture({ type: 'pinch', dir: 'down', ratio: 0.8 });
      case 'mouse-hand':
        mouseHand = !mouseHand;
        q('[data-sim="mouse-hand"]').classList.toggle('is-on', mouseHand);
        if (!mouseHand) app.simulateGesture({ type: 'cursor', x: 0, y: 0, visible: false });
        return null;
      case 'cursor-hide': return app.simulateGesture({ type: 'cursor', x: 0, y: 0, visible: false });
      default: return null;
    }
  }

  document.addEventListener('mousemove', (e) => {
    if (!mouseHand) return;
    const r = app.screenEl.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    app.simulateGesture({ type: 'cursor', x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, visible: inside });
  });

  // ---------------------------------------------------------------- voice chips
  const chipKey = (state) => `${state.screen}|${state.recovery ? state.recovery.options.length : 0}`;
  function voiceChips(screen) {
    const pending = Boolean(app.store.getState().recovery);
    const cmds = [...new Set([...(pending ? RECOVERY_VOICE : []), ...(COMMANDS_BY_SCREEN[screen] ?? []), ...(EXTRA_VOICE[screen] ?? [])])];
    const chip = (c) => `<button class="dc-chip${pending && RECOVERY_VOICE.includes(c) ? ' is-on' : ''}" data-say="${esc(c)}">${esc(c)}${gloss(c) ? ` <small class="say-gloss">${esc(gloss(c))}</small>` : ''}</button>`;
    q('[data-voice-chips]').innerHTML = (pending ? `<span class="dc-hint" style="width:100%;margin:0">${esc(t('Recovery (pending answer)'))}</span>` : '')
      + cmds.map(chip).join('');
  }

  // ---------------------------------------------------------------- status
  function refresh() {
    const state = app.store.getState();
    if (chipKey(state) !== lastChipScreen) { lastChipScreen = chipKey(state); voiceChips(state.screen); }
    if (panel.hidden) return;
    if (tab === 'status') {
      const s = app.status;
      const g = app.gesture;
      q('[data-status]').textContent = [
        `variant   ${s.variant}`,
        `screen    ${state.screen}${state.completed ? ' (complete)' : ''}  step ${state.stepIndex + 1}  font ${state.fontLevel}`,
        `camera    ${s.camera}${s.cameraMsg ? `\n          ${s.cameraMsg}` : ''}`,
        `libraries ${g?.libraries ? JSON.stringify(g.libraries) : 'loading…'}`,
        `mic       ${s.mic}${s.micMsg ? `\n          ${s.micMsg}` : ''}  (supported ${s.voiceSupported})`,
        `tts       ${state.tts.status}  rate ${state.tts.rate}  supported ${s.ttsSupported}  voice ${s.ttsVoice ?? '—'}`,
        `timers    ${state.timers.map((t) => `${t.id}:${t.done ? 'done' : t.paused ? 'paused' : 'run'}`).join(' ') || '—'}${state.timersOpen ? '  (panel open)' : ''}`,
        `undo      ${state.undoEntry ? state.undoEntry.label : '—'}`,
        `recovery  ${state.recovery ? `${state.recovery.kind} [${state.recovery.options.map((o) => o.label).join(' | ')}]` : '—'}`,
        `saved     ${state.saved.join(', ') || '—'}`,
        `hover     ${app.pointer.hoverKey ?? '—'}`,
      ].join('\n');
      q('[data-log]').textContent = logLines.slice(-60).join('\n');
    }
  }
  function onRender(state) {
    if (chipKey(state) !== lastChipScreen) refresh();
  }
  function onLog(kind, detail) {
    const d = typeof detail === 'string' ? detail : JSON.stringify(detail);
    logLines.push(`${new Date().toLocaleTimeString('en-GB')} ${kind} ${d}`);
    if (logLines.length > 200) logLines.splice(0, logLines.length - 200);
    if (!panel.hidden && tab === 'status') q('[data-log]').textContent = logLines.slice(-60).join('\n');
  }

  // ---------------------------------------------------------------- panel events
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) return selectTab(b.dataset.tab);
    if (b.dataset.sim) return sim(b.dataset.sim);
    if (b.dataset.say) return app.submitVoice(b.dataset.say);
    if (b.dataset.walk) return b.dataset.walk === 'stop' ? stopWalk() : runWalk(Number(b.dataset.walk));
    switch (b.dataset.dc) {
      case 'close': setOpen(false); break;
      case 'clean': toggleClean(); break;
      case 'mic': app.toggleVoice(); break;
      case 'cam-start': app.startCamera(); break;
      case 'cam-stop': app.stopCamera(); break;
      case 'mute': app.dispatch({ type: 'TTS_MUTE_TOGGLE' }, 'sim'); break;
      case 'reset': stopWalk(); app.resetAll(); break;
      default: break;
    }
    refresh();
  });
  panel.addEventListener('submit', (e) => { // delegated: the form is rebuilt by relabel()
    if (!e.target.matches?.('[data-voice-form]')) return;
    e.preventDefault();
    const input = e.target.t;
    if (input.value.trim()) app.submitVoice(input.value);
    input.value = '';
  });

  // ---------------------------------------------------------------- keyboard fallbacks
  window.addEventListener('keydown', (e) => {
    const typing = e.target.closest?.('input, textarea, select, [contenteditable="true"]');
    if (e.key === 'Escape') { if (run) stopWalk(); else if (!panel.hidden) setOpen(false); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    switch (k) {
      case 'd': toggle(); break;
      case 'c': toggleClean(); break;
      case '1': case '2': case '3': app.switchVariant(Number(k)); break;
      case 'ArrowRight': sim('swipe-left'); break; // → key = "next" = hand swipe left
      case 'ArrowLeft': sim('swipe-right'); break; // ← key = "back" = hand swipe right
      case 'Enter':
        if (!app.pointer.hovering) return; // let Enter activate a focused button normally
        sim('grab');
        break;
      case '+': case '=': app.dispatch({ type: 'FONT_UP' }, 'sim'); break;
      case '-': case '_': app.dispatch({ type: 'FONT_DOWN' }, 'sim'); break;
      case 'v': app.toggleVoice(); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------------------------------------------------------------- walkthroughs
  class Aborted extends Error {}
  const sleep = (ms) => new Promise((resolve, reject) => {
    const r = run;
    setTimeout(() => (r && r.abort ? reject(new Aborted()) : resolve()), ms);
  });

  function caption(text, step, total) {
    captionEl.hidden = false;
    captionEl.innerHTML = `<span class="cap-step">${run ? `${esc(t('Walkthrough {id}', { id: run.id }))} · ` : ''}${step}/${total}</span><span>${esc(t(text))}</span>`
      + `<button class="cap-stop" type="button">${esc(t('Stop [Esc]'))}</button>`;
    captionEl.querySelector('.cap-stop').onclick = stopWalk;
    app.log.push({ t: Date.now(), kind: 'caption', detail: text });
  }

  let cursorPos = { x: 0.5, y: 0.6 };
  async function pointAt(selector, glideMs = 600) {
    const el = app.screenEl.querySelector(selector);
    if (!el) throw new Error(`walkthrough target not found: ${selector}`);
    const r = el.getBoundingClientRect();
    const s = app.screenEl.getBoundingClientRect();
    const to = { x: (r.left + r.width / 2 - s.left) / s.width, y: (r.top + r.height / 2 - s.top) / s.height };
    const from = { ...cursorPos };
    const n = Math.max(1, Math.round(glideMs / 40));
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; // ease in-out
      cursorPos = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      app.simulateGesture({ type: 'cursor', ...cursorPos, visible: true });
      await sleep(40);
    }
    return el;
  }
  const hideCursor = () => app.simulateGesture({ type: 'cursor', ...cursorPos, visible: false });
  const say = (t) => app.submitVoice(t);
  const st = () => app.store.getState();

  const WALKS = {
    1: async (step, check) => {
      const N = 10;
      app.dispatch({ type: 'RESET' }, 'sim');
      app.dispatch({ type: 'CLOSE_INGREDIENTS' }, 'sim');
      await sleep(400);
      step('Home. Hands are messy, so the cook points at “Fried Rice” and holds still for 0.9 s — the orange ring fills and selects (dwell).', 1, N);
      await pointAt('[data-gesture="OPEN_RECIPE"][data-args*="fried-rice"]', 700);
      await sleep(1300);
      check('dwell opened Fried Rice overview', st().screen === 'overview' && st().recipeId === 'fried-rice');
      step('Voice: “Save this recipe”. Edge glow + chime confirm it; the Save button turns to “Saved”.', 2, N);
      say('save this recipe');
      await sleep(1800);
      check('voice save', st().saved.includes('fried-rice'));
      step('Point at “Start cooking” and close the hand (grab) — selects instantly, no waiting.', 3, N);
      await pointAt('[data-gesture="START_COOKING"]', 600);
      await sleep(250);
      app.simulateGesture({ type: 'grab' });
      await sleep(1600);
      check('grab started cooking at step 1', st().screen === 'focus' && st().stepIndex === 0);
      step('Swipe left = next step (twice). The step is read aloud each time.', 4, N);
      app.simulateGesture({ type: 'swipe', dir: 'left' });
      await sleep(1400);
      app.simulateGesture({ type: 'swipe', dir: 'left' });
      await sleep(1400);
      check('two swipes -> step 3', st().stepIndex === 2);
      step('Hover the Ingredients hot zone for just 0.6 s — the drawer opens without blocking the step (modeless).', 5, N);
      await pointAt('[data-gesture="TOGGLE_INGREDIENTS"]', 600);
      await sleep(1000);
      check('600 ms dwell opened drawer', st().ingredientsOpen === true);
      step('Voice: “Set timer for 5 minutes”. The timer appears top-right and keeps running in every screen.', 6, N);
      await pointAt('.v1-step-text, [data-gesture="NEXT_STEP"]', 500);
      hideCursor();
      say('set timer for 5 minutes');
      await sleep(1800);
      check('voice timer added', st().timers.length >= 1);
      step('Pinch and move up = bigger text, readable from the worktop.', 7, N);
      app.simulateGesture({ type: 'pinch', dir: 'up', ratio: 1.2 });
      await sleep(700);
      app.simulateGesture({ type: 'pinch', dir: 'up', ratio: 1.3 });
      await sleep(1400);
      check('pinch up x2 -> font level 3', st().fontLevel === 3);
      step('Voice: “Close ingredients”, then “Next step” to the end of the recipe.', 8, N);
      say('close ingredients');
      await sleep(1000);
      for (let i = 0; i < 6; i++) { say('next step'); await sleep(900); }
      check('reached closure screen', st().completed === true);
      step('Recipe complete. Voice: “Exit” returns to the overview (one level up).', 9, N);
      await sleep(1600);
      say('exit');
      await sleep(1500);
      check('exit -> overview', st().screen === 'overview');
      app.dispatch({ type: 'SET_FONT', level: 1 }, 'sim');
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      step('Done — the whole recipe was cooked without touching the screen.', 10, N);
      await sleep(1800);
    },
    2: async (step, check) => {
      const N = 6;
      app.dispatch({ type: 'RESET' }, 'sim');
      hideCursor();
      await sleep(300);
      step('Voice: “Open fried rice”, then “Start cooking” → Step 1 of 8.', 1, N);
      say('open fried rice');
      await sleep(1200);
      say('start cooking');
      await sleep(1500);
      check('in focus at step 1', st().screen === 'focus' && st().stepIndex === 0);
      step('Swipe right on Step 1. It does NOT leave cooking mode — the badge explains: “Already at step 1 — say Exit”.', 2, N);
      app.simulateGesture({ type: 'swipe', dir: 'right' });
      await sleep(2600);
      check('swipe right at step 1 stays in focus', st().screen === 'focus' && st().stepIndex === 0);
      check('boundary hint shown', /Already at step 1/.test(st().lastFeedback?.message ?? ''));
      step('“Prev” stays visible but disabled (dashed). Grabbing it gives the same explanation instead of silence.', 3, N);
      await pointAt('[data-gesture="PREV_STEP"]', 600);
      await sleep(200);
      app.simulateGesture({ type: 'grab' });
      await sleep(2200);
      check('prev at step 1 stays in focus', st().screen === 'focus');
      hideCursor();
      step('Only an explicit “Exit” leaves cooking mode.', 4, N);
      say('exit');
      await sleep(1600);
      check('exit -> overview', st().screen === 'overview');
      step('On the Overview, swipe right = Back to Home.', 5, N);
      app.simulateGesture({ type: 'swipe', dir: 'right' });
      await sleep(1600);
      check('overview swipe right -> home', st().screen === 'home');
      step('Done — swipe right means “back” everywhere, but never throws away the cooking position.', 6, N);
      await sleep(1800);
    },
    3: async (step, check) => {
      const N = 5;
      app.dispatch({ type: 'RESET' }, 'sim');
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      hideCursor();
      await sleep(300);
      say('open fried rice');
      await sleep(600);
      say('start cooking');
      await sleep(1000);
      step('Voice: “Set a timer for 10 seconds”.', 1, N);
      const t0 = Date.now();
      say('set a timer for 10 seconds');
      await sleep(1500);
      const timer = st().timers[st().timers.length - 1];
      check('10 s timer added', timer?.durationMs === 10000);
      step('The countdown runs top-right while cooking continues — “Next step”.', 2, N);
      say('next step');
      let waited = 0;
      while (!st().timers.some((t) => t.done) && waited < 14000) { await sleep(250); waited += 250; }
      const done = st().timers.find((t) => t.done);
      check('timer reached done', Boolean(done));
      check(`done after ~10 s (${((Date.now() - t0) / 1000).toFixed(1)} s, real clock)`, Date.now() - t0 >= 9500 && Date.now() - t0 < 13000);
      const spoke = app.log.some((l) => l.kind === 'speak' && /^Timer finished/.test(l.detail) && l.t >= t0);
      const rang = app.log.some((l) => l.kind === 'sound' && l.detail === 'timerDone' && l.t >= t0);
      check('timerDone sound + spoken alert emitted', spoke && rang);
      step('Time is up: a ring, a spoken “Timer finished…”, an orange pulse on the timer and the screen edge.', 3, N);
      await sleep(3500);
      step('Voice: “Cancel timer” dismisses it.', 4, N);
      say('cancel timer');
      await sleep(1500);
      check('timer dismissed', st().timers.length === 0);
      step('Done — a closed loop: speak → see the countdown → hear and see the alert.', 5, N);
      await sleep(1800);
    },
    // ④ Round 2 error recovery (professor comment B): one-level Undo, unrecognised → suggestions, ambiguous / risky → confirm.
    4: async (step, check) => {
      const N = 8;
      const opt = (i) => `[data-gesture="CONFIRM_RECOVERY"][data-args*='"index":${i}}']`;
      /** Point at a recovery/undo target and grab it; if this variant has no on-screen target, answer by voice instead. */
      const grabOr = async (selector, spoken, label) => {
        const present = Boolean(app.screenEl.querySelector(selector));
        check(`on-screen target for ${label}`, present);
        if (present) { await pointAt(selector, 600); await sleep(250); app.simulateGesture({ type: 'grab' }); } else { hideCursor(); say(spoken); }
        await sleep(1400);
      };
      app.dispatch({ type: 'RESET' }, 'sim');
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      hideCursor();
      await sleep(300);
      say('open fried rice'); await sleep(500);
      say('start cooking'); await sleep(500);
      say('next step'); await sleep(400);
      say('next step'); await sleep(900);
      step('Cooking: Fried Rice, Step 3. The cook says “Next step”, but the microphone also hears it a second time — now on Step 4 by mistake.', 1, N);
      say('next step');
      await sleep(1300);
      check('mis-heard next -> step 4', st().stepIndex === 3 && st().undoEntry?.label === 'Next step');
      step('An “Undo: Next step” button appears (V1 bottom bar · V2 top capsule · V3 safety strip). Point at it and close the hand — back to Step 3.', 2, N);
      await grabOr('[data-gesture="UNDO"]:not([aria-disabled="true"])', 'undo', 'Undo');
      check('Undo restored step 3', st().screen === 'focus' && st().stepIndex === 2 && /^Undone/.test(st().lastFeedback?.message ?? ''));
      hideCursor();
      step('Unrecognised: the mic hears “timmy”. The dashed recovery box shows what was heard, why it failed, and timer suggestions.', 3, N);
      say('timmy');
      await sleep(1800);
      const rec = st().recovery;
      check('unrecognised -> recovery with 2-3 suggestions', rec?.kind === 'unrecognised' && rec.options.length >= 2 && rec.options.length <= 3);
      check('suggestion 1 = Set timer for 5 minutes', rec?.options[0]?.label === 'Set timer for 5 minutes');
      step('Grab suggestion 1 “Set timer for 5 minutes” — it runs at once, no need to repeat the command.', 4, N);
      await grabOr(opt(0), 'first', 'suggestion 1');
      check('suggestion executed: timer added, box closed', st().timers.length === 1 && st().recovery === null);
      hideCursor();
      say('exit'); await sleep(500);
      say('back'); await sleep(700);
      step('Back on Home, “Open egg” matches several dishes: pick one instead of guessing. Hold still on option 2 (dwell).', 5, N);
      say('open egg');
      await sleep(1600);
      const amb = st().recovery;
      check('open egg -> pick-one confirm (3 dishes + Cancel)', st().screen === 'home' && amb?.kind === 'confirm' && amb.reason === 'ambiguous-open' && amb.options.length === 4);
      const want = amb?.options[1]?.action?.id;
      if (app.screenEl.querySelector(opt(1))) {
        check('on-screen target for dish option 2', true);
        await pointAt(opt(1), 700);
        await sleep(1400); // 0.9 s dwell
      } else { check('on-screen target for dish option 2', false); say('second'); await sleep(1200); }
      check(`dwell on option 2 opened ${want}`, st().screen === 'overview' && st().recipeId === want && st().recovery === null);
      hideCursor();
      say('start cooking'); await sleep(600);
      say('set timer for 3 minutes'); await sleep(600);
      step('Two timers are running. “Cancel all timers” is high-risk, so it asks first: grab “Confirm cancel”.', 6, N);
      say('cancel all timers');
      await sleep(1600);
      check('cancel all (2 timers) -> confirm first, nothing cancelled yet', st().recovery?.reason === 'cancel-all-timers' && st().timers.length === 2);
      await grabOr(opt(0), 'confirm', 'Confirm cancel');
      check('confirmed: all timers cancelled', st().timers.length === 0 && st().recovery === null);
      hideCursor();
      step('Changed your mind? Say “Undo” — both timers come back with the time they had.', 7, N);
      say('undo');
      await sleep(1600);
      check('voice Undo restored both timers', st().timers.length === 2 && st().timers.every((t) => !t.done));
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      step('Done — mis-heard, unrecognised and risky commands can all be recovered in one step.', 8, N);
      await sleep(1600);
    },
    // ⑤ Round 2 in-cooking ingredients + timers (professor comment A).
    5: async (step, check) => {
      const N = 8;
      app.dispatch({ type: 'RESET' }, 'sim');
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      app.dispatch({ type: 'CLOSE_INGREDIENTS' }, 'sim');
      hideCursor();
      await sleep(300);
      say('open fried rice'); await sleep(500);
      say('start cooking'); await sleep(500);
      say('next step'); await sleep(400);
      say('next step'); await sleep(700);
      step('Cooking: Fried Rice, Step 3. Hover “Ingredients” for 0.6 s — the drawer highlights what this step needs.', 1, N);
      await pointAt('[data-gesture="TOGGLE_INGREDIENTS"]', 600);
      await sleep(1100);
      check('0.6 s dwell opened the ingredients drawer at step 3', st().ingredientsOpen === true && st().stepIndex === 2);
      step('Grab “Read ingredients”: “Step 3 needs cooked rice, 2 bowls.” — no need to look at the screen.', 2, N);
      const t0 = Date.now();
      const readSel = '[data-gesture="READ_INGREDIENTS"]';
      if (app.screenEl.querySelector(readSel)) { await pointAt(readSel, 600); await sleep(250); app.simulateGesture({ type: 'grab' }); } else { hideCursor(); say('read ingredients'); }
      await sleep(1600);
      check('step ingredients read aloud', app.log.some((l) => l.kind === 'speak' && /^Step 3 needs/.test(l.detail) && l.t >= t0));
      hideCursor();
      step('Voice: “Set timer for 5 minutes”, then “Add 1 minute” — now 6 minutes.', 3, N);
      say('set timer for 5 minutes'); await sleep(1200);
      say('add 1 minute'); await sleep(1400);
      const stepTimer = st().timers[0];
      check('voice timer + 1 min = 6 min', st().timers.length === 1 && stepTimer?.durationMs === 360000);
      step('Voice: “Check timer” — the time left is spoken aloud.', 4, N);
      const t1 = Date.now();
      say('check timer');
      await sleep(1800);
      check('time left spoken', app.log.some((l) => l.kind === 'speak' && /left on/.test(l.detail) && l.t >= t1));
      step('Hold still on “Timers” — the modeless timer panel opens beside the step.', 5, N);
      const tz = '[data-gesture="TOGGLE_TIMER_PANEL"]';
      if (app.screenEl.querySelector(tz)) { await pointAt(tz, 600); await sleep(1400); } else { check('on-screen timer panel toggle', false); say('open timers'); await sleep(900); }
      check('timer panel open, step still shown', st().timersOpen === true && st().screen === 'focus' && st().stepIndex === 2);
      step('In the panel: grab “+ 1 min” to add a second timer, then pause it.', 6, N);
      const addSel = `[data-gesture="TIMER_ADD"][data-args*='"durationMs":60000,']`;
      check('on-screen “new 1 min timer” button', Boolean(app.screenEl.querySelector(addSel)));
      if (app.screenEl.querySelector(addSel)) { await pointAt(addSel, 600); await sleep(250); app.simulateGesture({ type: 'grab' }); } else { say('set timer for 1 minute'); }
      await sleep(1200);
      const extra = st().timers.find((t) => t.id !== stepTimer?.id);
      check('second timer added', st().timers.length === 2 && extra?.durationMs === 60000);
      const pauseSel = `[data-gesture="TIMER_PAUSE"][data-args*='"id":"${extra?.id}"']`;
      check('on-screen pause for that timer', Boolean(app.screenEl.querySelector(pauseSel)));
      if (app.screenEl.querySelector(pauseSel)) { await pointAt(pauseSel, 600); await sleep(250); app.simulateGesture({ type: 'grab' }); }
      await sleep(1200);
      check('that timer paused, step timer still running', st().timers.find((t) => t.id === extra?.id)?.paused === true && st().timers.find((t) => t.id === stepTimer?.id)?.paused === false);
      step('Grab “Cancel” on the paused timer — the step timer keeps running.', 7, N);
      const cancelSel = `[data-gesture="TIMER_CANCEL"][data-args*='"id":"${extra?.id}"']`;
      check('on-screen cancel for that timer', Boolean(app.screenEl.querySelector(cancelSel)));
      if (app.screenEl.querySelector(cancelSel)) { await pointAt(cancelSel, 600); await sleep(250); app.simulateGesture({ type: 'grab' }); }
      await sleep(1300);
      check('only the step timer is left', st().timers.length === 1 && st().timers[0].id === stepTimer?.id && !st().timers[0].paused);
      hideCursor();
      app.dispatch({ type: 'CLOSE_TIMER_PANEL' }, 'sim');
      app.dispatch({ type: 'CLOSE_INGREDIENTS' }, 'sim');
      app.dispatch({ type: 'TIMER_CANCEL' }, 'sim');
      step('Done — ingredients and timers are checked and controlled without leaving the step.', 8, N);
      await sleep(1600);
    },
  };

  async function runWalk(id) {
    if (!WALKS[id]) return null;
    stopWalk();
    const me = { id, abort: false };
    run = me;
    const checks = [];
    const check = (label, pass) => { checks.push({ label, pass: Boolean(pass) }); app.log.push({ t: Date.now(), kind: 'check', detail: `${pass ? 'PASS' : 'FAIL'} ${label}` }); };
    const wasOpen = !panel.hidden;
    setOpen(false);
    let error = null;
    try {
      await WALKS[id]((text, i, n) => { if (run === me) caption(text, i, n); }, check);
    } catch (e) {
      if (!(e instanceof Aborted)) { error = String(e?.message ?? e); console.error(e); }
    }
    if (run === me) run = null;
    captionEl.hidden = true;
    hideCursor();
    const result = { id, aborted: me.abort, error, checks, pass: !me.abort && !error && checks.every((c) => c.pass) };
    q('[data-walk-result]').textContent = `Walkthrough ${id}: ${result.pass ? 'PASS' : me.abort ? 'stopped' : 'FAIL'}\n`
      + checks.map((c) => `${c.pass ? '✓' : '✗'} ${c.label}`).join('\n') + (error ? `\nerror: ${error}` : '');
    if (wasOpen) { setOpen(true); selectTab('walk'); }
    return result;
  }

  function stopWalk() {
    if (run) run.abort = true;
    run = null;
    captionEl.hidden = true;
  }

  voiceChips(app.store.getState().screen);
  lastChipScreen = chipKey(app.store.getState());

  return { toggle, setOpen, toggleClean, refresh, relabel, onRender, onLog, runWalk, stopWalk, sim, get running() { return run?.id ?? null; } };
}
