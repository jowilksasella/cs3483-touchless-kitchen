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
  home: ['Search curry', 'Open tomato and egg'],
  overview: ['Save this recipe', 'Start the recipe'],
  focus: ['Set a timer for 10 seconds', 'Show ingredients', 'Close ingredients', 'Read slower', 'Cancel timer', 'Banana phone'],
};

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
  function voiceChips(screen) {
    const cmds = [...(COMMANDS_BY_SCREEN[screen] ?? []), ...(EXTRA_VOICE[screen] ?? [])];
    q('[data-voice-chips]').innerHTML = cmds.map((c) => `<button class="dc-chip" data-say="${esc(c)}">${esc(c)}${gloss(c) ? ` <small class="say-gloss">${esc(gloss(c))}</small>` : ''}</button>`).join('');
  }

  // ---------------------------------------------------------------- status
  function refresh() {
    const state = app.store.getState();
    if (state.screen !== lastChipScreen) { lastChipScreen = state.screen; voiceChips(state.screen); }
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
        `timers    ${state.timers.map((t) => `${t.id}:${t.done ? 'done' : t.paused ? 'paused' : 'run'}`).join(' ') || '—'}`,
        `saved     ${state.saved.join(', ') || '—'}`,
        `hover     ${app.pointer.hoverKey ?? '—'}`,
      ].join('\n');
      q('[data-log]').textContent = logLines.slice(-60).join('\n');
    }
  }
  function onRender(state) {
    if (state.screen !== lastChipScreen) refresh();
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
  lastChipScreen = app.store.getState().screen;

  return { toggle, setOpen, toggleClean, refresh, relabel, onRender, onLog, runWalk, stopWalk, sim, get running() { return run?.id ?? null; } };
}
