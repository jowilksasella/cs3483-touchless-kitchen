// Variant 1 — "Swiss Kitchen Minimal" (wireframes A1–A3, Version 3 of the report).
//
// View contract (shared by every variant, see HANDOFF ADR 17):
//   createView({root, dispatch, helpers}) -> {render(state, vm), destroy()}
//   - render() is pure DOM output from (state, vm = derive(state, now) + vm.app).
//   - Every actionable element carries gestureAttrs(type, args, {dwell}) →
//     data-gesture/data-args/data-dwell. app.js owns the ONE delegated click
//     handler that turns those into store actions (mouse, touch, dwell, grab),
//     so the view never dispatches for them. `dispatch` is only used for
//     non-target input (the typed search box).
//   - Full re-render only when the structural key changes; timer clocks are
//     patched in place every tick so hover/dwell is not disturbed.

const SCREEN_LABEL = { home: 'Home', overview: 'Recipe overview', focus: 'Cooking focus mode' };

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, COMMANDS_BY_SCREEN, RECIPES } = helpers;
  let lastKey = null;
  let fitRaf = 0;

  root.classList.add('v1');

  // ---------------------------------------------------------------- pieces

  function cheatSheet(screen, gestureHint) {
    const cmds = COMMANDS_BY_SCREEN[screen] ?? [];
    return `<div class="v1-say" aria-label="Voice commands">
      <span class="v1-say-label">${icon('mic')}Say</span>
      ${cmds.map((c) => `<span class="v1-say-cmd">“${esc(c)}”</span>`).join('')}
      ${gestureHint ? `<span class="v1-say-gesture">${icon('hand')}${esc(gestureHint)}</span>` : ''}
    </div>`;
  }

  function timerPill(t) {
    const state = t.done ? 'done' : t.paused ? 'paused' : 'running';
    const action = t.done ? 'TIMER_CANCEL' : t.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause';
    const ico = t.done ? 'bell' : t.paused ? 'pause' : 'timer';
    const text = t.done ? 'Done!' : formatClock(t.remainingMs);
    return `<button class="btn v1-timer is-${state}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        title="${esc(t.label)} — ${verb}" aria-label="${esc(t.label)}: ${esc(text)}. ${verb}">
      ${icon(ico)}<span class="v1-timer-name">${esc(shortLabel(t.label))}</span>
      <span class="v1-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span>
    </button>`;
  }

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    if (m) return `Step ${m[1]}`;
    return label.replace(/ timer$/i, '');
  }

  function timersTray(vm, { max = 2, emptyHint = false } = {}) {
    const ts = vm.activeTimers;
    if (!ts.length) {
      return emptyHint
        ? `<div class="v1-timers"><span class="v1-timer-empty">${icon('timer')}Say “Set timer for 5 minutes”</span></div>`
        : '';
    }
    const shown = ts.slice(0, max).map(timerPill).join('');
    const more = ts.length > max ? `<span class="v1-timer-more">+${ts.length - max}</span>` : '';
    return `<div class="v1-timers${ts.length > 1 ? ' is-multi' : ''}">${shown}${more}</div>`;
  }

  function micButton(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const listening = mic === 'listening';
    const label = listening ? 'Listening' : mic === 'unsupported' ? 'No mic' : mic === 'denied' || mic === 'error' ? 'Mic off' : 'Mic';
    return `<button class="btn v1-mic${listening ? ' is-listening' : ''}"${g('app:mic')}
      aria-label="Microphone: ${esc(label)}">${icon('mic')}<span>${esc(label)}</span></button>`;
  }

  // ---------------------------------------------------------------- Home (A1)

  function home(state, vm) {
    const nSaved = state.saved.length;
    const filterSaved = state.filter === 'saved';
    const filtered = state.filter !== 'all' || state.query;
    const filterText = [
      state.query ? `matching “${esc(state.query)}”` : '',
      state.filter === 'quick' ? 'quick (15 min or less)' : '',
      filterSaved ? 'saved' : '',
    ].filter(Boolean).join(' · ');
    const cards = vm.visibleRecipes.map((r) => {
      const saved = state.saved.includes(r.id);
      return `<button class="v1-card"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${r.minutes} minutes${saved ? ', saved' : ''}">
        <span class="v1-card-img">${r.svg}${saved ? `<span class="v1-saved-tag">${icon('star')}Saved</span>` : ''}</span>
        <span class="v1-card-name">${esc(r.name)}</span>
        <span class="v1-card-meta">${r.minutes} min</span>
      </button>`;
    }).join('');
    const empty = vm.visibleRecipes.length ? '' : `<div class="v1-empty">
        <p>No recipes ${filterText}.</p>
        <p>Say “Show all” or try “Search curry”.</p></div>`;
    return `<section class="v1-home" aria-label="${SCREEN_LABEL.home}">
      <header class="v1-home-head">
        <h1>Recipes</h1>
        ${timersTray(vm)}
      </header>
      <div class="v1-search-row">
        <form class="v1-search" role="search" data-search-form>
          ${icon('search')}
          <input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="Search a dish …   or say “Search curry”" aria-label="Search recipes">
        </form>
        ${micButton(vm)}
        <button class="btn v1-saved${filterSaved ? ' is-active' : ''}"${g('SET_FILTER', { filter: filterSaved ? 'all' : 'saved' })}
          aria-pressed="${filterSaved}">${icon('star')}Saved (${nSaved})</button>
      </div>
      ${filtered ? `<div class="v1-filter-line">
          <span>Showing ${vm.visibleRecipes.length} of ${RECIPES.length} · ${filterText}</span>
          ${state.query ? `<button class="btn v1-chip-btn"${g('SEARCH', { query: '' })}>${icon('close')}Clear search</button>` : ''}
          ${state.filter !== 'all' ? `<button class="btn v1-chip-btn"${g('SET_FILTER', { filter: 'all' })}>Show all</button>` : ''}
        </div>` : ''}
      <div class="v1-grid">${cards}${empty}</div>
      ${cheatSheet('home', 'Point at a card, hold or grab')}
    </section>`;
  }

  // ---------------------------------------------------------------- Overview (A2)

  function overview(state, vm) {
    const r = vm.recipe;
    const ingredients = r.ingredients.map((i) =>
      `<li><span class="v1-ing-name">${esc(i.name)}</span><span class="v1-leader"></span><span class="v1-ing-qty">${esc(i.qty)}</span></li>`).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v1-step-n">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
    return `<section class="v1-overview" aria-label="${SCREEN_LABEL.overview}">
      <header class="v1-bar">
        <button class="btn v1-back"${g('BACK')}>${icon('left')}Back</button>
        <h1 class="v1-title">${esc(r.name)}</h1>
        <div class="v1-bar-right">
          ${timersTray(vm, { max: 1 })}
          <button class="btn v1-save${vm.isSaved ? ' is-active' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">
            ${icon(vm.isSaved ? 'check' : 'star')}${vm.isSaved ? 'Saved' : 'Save'}</button>
        </div>
      </header>
      <div class="v1-ov-body">
        <div class="v1-ov-left">
          <div class="v1-ov-img">${r.svg}</div>
          <p class="v1-meta">${r.minutes} min <i>|</i> ${r.servings} servings <i>|</i> ${esc(r.difficulty)}</p>
          <div class="v1-box v1-ingredients">
            <h2>Ingredients</h2>
            <ul>${ingredients}</ul>
          </div>
        </div>
        <div class="v1-ov-right">
          <div class="v1-box v1-steps">
            <h2>Steps <span>(${r.steps.length} steps)</span></h2>
            <ol>${steps}</ol>
          </div>
          <button class="btn btn--primary v1-start"${g('START_COOKING')}>Start cooking${icon('right')}</button>
        </div>
      </div>
      ${cheatSheet('overview', 'Swipe right = back')}
    </section>`;
  }

  // ---------------------------------------------------------------- Focus (A3)

  function focusTopBar(state, vm) {
    const open = state.ingredientsOpen;
    const progress = vm.completed ? `All ${vm.stepCount} steps done` : `Step ${vm.stepNumber} of ${vm.stepCount}`;
    return `<header class="v1-bar v1-focus-bar">
      <div class="v1-bar-left">
        <button class="btn v1-exit"${g('EXIT_FOCUS')} aria-label="Exit cooking mode to the overview">${icon('close')}Exit</button>
        ${vm.completed ? '' : `<button class="btn v1-ing-zone${open ? ' is-active' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })}
          aria-expanded="${open}">${icon(open ? 'close' : 'list')}Ingredients</button>`}
      </div>
      <div class="v1-progress" aria-live="polite">${esc(progress)}</div>
      <div class="v1-bar-right">${timersTray(vm, { max: 2, emptyHint: true })}</div>
    </header>`;
  }

  function dots(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const cls = vm.completed || i < vm.stepIndex ? 'is-done' : i === vm.stepIndex ? 'is-current' : '';
      s += `<i class="${cls}"></i>`;
    }
    return `<div class="v1-dots" aria-hidden="true">${s}</div>`;
  }

  function drawer(state, vm) {
    if (!state.ingredientsOpen) return '';
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const items = vm.recipe.ingredients.map((i) =>
      `<li class="${here.has(i.name) ? 'is-now' : ''}"><span class="v1-ing-name">${esc(i.name)}</span><span class="v1-leader"></span><span class="v1-ing-qty">${esc(i.qty)}</span></li>`).join('');
    return `<aside class="drawer v1-drawer" aria-label="Ingredients">
      <div class="v1-drawer-head"><h2>Ingredients</h2>
        <button class="btn v1-drawer-close"${g('CLOSE_INGREDIENTS')} aria-label="Close ingredients">${icon('close')}Close</button></div>
      <ul>${items}</ul>
      <p class="v1-drawer-note">${here.size ? 'Highlighted = needed for this step' : ''}</p>
    </aside>`;
  }

  function ttsButton(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v1-read"${g('TTS_REPEAT')}>${icon('repeat')}Repeat</button>`;
    if (st === 'paused') return `<button class="btn v1-read"${g('TTS_RESUME')}>${icon('play')}Resume</button>`;
    if (st === 'muted') return `<button class="btn v1-read"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}Unmute</button>`;
    return `<button class="btn v1-read"${g('TTS_PLAY')}>${icon('speaker')}Read step</button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const step = vm.step;
    const tags = vm.stepIngredients.map((i) => `<span class="v1-tag">${esc(i.name)}${i.qty ? ` <b>${esc(i.qty)}</b>` : ''}</span>`).join('');
    let timerChip = '';
    if (step.timerSec) {
      const label = `${vm.recipe.name} · Step ${vm.stepNumber}`;
      const running = vm.activeTimers.find((t) => t.label === label && !t.done);
      timerChip = running
        ? `<span class="v1-timer-chip is-running">${icon('timer')}Step timer running</span>`
        : `<button class="btn v1-timer-chip"${g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })}>
            ${icon('timer')}Start ${esc(helpers.formatDuration(step.timerSec * 1000))} timer</button>`;
    }
    const pct = Math.round(vm.fontScale * 100);
    return `<section class="v1-focus" aria-label="${SCREEN_LABEL.focus}">
      ${focusTopBar(state, vm)}
      <div class="v1-stage${state.ingredientsOpen ? ' has-drawer' : ''}">
        <article class="v1-step-card" style="--font-scale:${vm.fontScale}">
          <div class="v1-step-label">STEP ${vm.stepNumber}</div>
          <div class="v1-step-body"><p class="v1-step-text">${esc(step.text)}</p></div>
          <footer class="v1-step-foot">
            ${tags ? `<div class="v1-step-ings"><span class="v1-foot-label">Ingredients for this step:</span>${tags}</div>` : '<div></div>'}
            ${timerChip}
          </footer>
        </article>
        ${drawer(state, vm)}
      </div>
      ${dots(vm)}
      <nav class="v1-controls" aria-label="Step controls">
        <button class="btn v1-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'}>${icon('left')}Prev</button>
        ${ttsButton(vm)}
        <div class="v1-font-group" role="group" aria-label="Text size">
          <button class="btn v1-font"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="Smaller text">A−</button>
          <span class="v1-font-pct">${pct}%</span>
          <button class="btn v1-font"${g('FONT_UP')}${state.fontLevel >= helpers.FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="Bigger text">A+</button>
        </div>
        <button class="btn btn--primary v1-next"${g('NEXT_STEP')}>${vm.isLastStep ? `Finish${icon('check')}` : `Next${icon('right')}`}</button>
      </nav>
      ${cheatSheet('focus', 'Swipe left = next · right = back')}
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v1-focus v1-closure-screen" aria-label="Recipe complete">
      ${focusTopBar(state, vm)}
      <div class="v1-stage">
        <article class="v1-closure">
          <span class="v1-closure-icon">${icon('check')}</span>
          <h1>Recipe complete</h1>
          <p>Enjoy your ${esc(vm.recipe.name)}! All ${vm.stepCount} steps done.</p>
          <div class="v1-closure-actions">
            <button class="btn v1-prev"${g('PREV_STEP')}>${icon('left')}Last step</button>
            <button class="btn btn--primary"${g('EXIT_FOCUS')}>Back to overview</button>
            <button class="btn"${g('GO_HOME')}>${icon('home')}Home</button>
          </div>
        </article>
      </div>
      ${dots(vm)}
      ${cheatSheet('focus', 'Say “Exit” for the overview')}
    </section>`;
  }

  // ---------------------------------------------------------------- render

  function structuralKey(state, vm) {
    return JSON.stringify([
      state.screen, state.recipeId, state.stepIndex, state.completed, state.ingredientsOpen, state.fontLevel,
      state.saved, state.query, state.filter, state.tts.status,
      vm.activeTimers.map((t) => [t.id, t.done, t.paused, t.label]),
      vm.app?.mic,
    ]);
  }

  /** Shrink the step text only if it would overflow the card (never clip). */
  function fitStep() {
    fitRaf = 0;
    const body = root.querySelector('.v1-step-body');
    const card = root.querySelector('.v1-step-card');
    if (!body || !card) return;
    let fit = 1;
    card.style.setProperty('--fit', '1');
    for (let i = 0; i < 16 && body.scrollHeight > body.clientHeight + 1; i++) {
      fit = Math.round((fit - 0.04) * 100) / 100;
      card.style.setProperty('--fit', String(fit));
    }
    card.dataset.fit = String(fit);
  }
  const onResize = () => { if (!fitRaf) fitRaf = requestAnimationFrame(fitStep); };
  window.addEventListener('resize', onResize);

  function onSubmit(e) {
    const form = e.target.closest('[data-search-form]');
    if (!form) return;
    e.preventDefault();
    dispatch({ type: 'SEARCH', query: form.q.value });
  }
  root.addEventListener('submit', onSubmit);

  function render(state, vm) {
    const key = structuralKey(state, vm);
    if (key !== lastKey) {
      lastKey = key;
      const searchFocused = document.activeElement?.name === 'q' && root.contains(document.activeElement);
      let html;
      if (vm.screen === 'focus' && vm.recipe) html = focus(state, vm);
      else if (vm.screen === 'overview' && vm.recipe) html = overview(state, vm);
      else html = home(state, vm);
      root.innerHTML = html;
      root.dataset.screen = vm.screen;
      if (searchFocused) {
        const q = root.querySelector('input[name="q"]');
        q?.focus();
        q?.setSelectionRange?.(q.value.length, q.value.length);
      }
      if (vm.screen === 'focus') fitStep();
    } else {
      for (const t of vm.activeTimers) {
        const el = root.querySelector(`[data-timer-clock="${t.id}"]`);
        const text = t.done ? 'Done!' : formatClock(t.remainingMs);
        if (el && el.textContent !== text) el.textContent = text;
      }
    }
  }

  function destroy() {
    window.removeEventListener('resize', onResize);
    root.removeEventListener('submit', onSubmit);
    if (fitRaf) cancelAnimationFrame(fitRaf);
    root.classList.remove('v1');
    root.innerHTML = '';
  }

  return { render, destroy };
}
