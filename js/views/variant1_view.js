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

import { createStepScroll } from './step_scroll.js';

const SCREEN_LABEL = { home: 'Home', overview: 'Recipe overview', focus: 'Cooking focus mode' };

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, COMMANDS_BY_SCREEN, RECIPES, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  const stepScroll = createStepScroll(root, { body: '.v1-step-body', host: '.v1-step-card' });

  root.classList.add('v1');

  // ---------------------------------------------------------------- pieces

  function cheatSheet(screen, gestureHint) {
    const cmds = COMMANDS_BY_SCREEN[screen] ?? [];
    return `<div class="v1-say" aria-label="${esc(tr('Voice commands'))}">
      <span class="v1-say-label">${icon('mic')}${esc(tr('Say'))}</span>
      ${cmds.map((c) => `<span class="v1-say-cmd">${sayCmd(c, { quote: true })}</span>`).join('')}
      ${gestureHint ? `<span class="v1-say-gesture">${icon('hand')}${esc(tr(gestureHint))}</span>` : ''}
    </div>`;
  }

  function timerPill(t) {
    const state = t.done ? 'done' : t.paused ? 'paused' : 'running';
    const action = t.done ? 'TIMER_CANCEL' : t.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = tr(t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause');
    const ico = t.done ? 'bell' : t.paused ? 'pause' : 'timer';
    const text = t.done ? tr('Done!') : formatClock(t.remainingMs);
    const label = trLabel(t.label);
    return `<button class="btn v1-timer is-${state}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        title="${esc(label)} — ${verb}" aria-label="${esc(label)}: ${esc(text)}. ${verb}">
      ${icon(ico)}<span class="v1-timer-name">${esc(shortLabel(t.label))}</span>
      <span class="v1-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span>
    </button>`;
  }

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    if (m) return tr('Step {n}', { n: m[1] });
    return trLabel(label).replace(/ timer$/i, '').replace(/計時$/, '');
  }

  function timersTray(vm, { max = 2, emptyHint = false } = {}) {
    const ts = vm.activeTimers;
    if (!ts.length) {
      return emptyHint
        ? `<div class="v1-timers"><span class="v1-timer-empty">${icon('timer')}${tr('Say {cmd}', { cmd: sayCmd('Set timer for 5 minutes', { quote: true }) })}</span></div>`
        : '';
    }
    const shown = ts.slice(0, max).map(timerPill).join('');
    const more = ts.length > max ? `<span class="v1-timer-more">+${ts.length - max}</span>` : '';
    return `<div class="v1-timers${ts.length > 1 ? ' is-multi' : ''}">${shown}${more}</div>`;
  }

  function micButton(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const listening = mic === 'listening';
    const label = tr(listening ? 'Listening' : mic === 'unsupported' ? 'No mic' : mic === 'denied' || mic === 'error' ? 'Mic off' : 'Mic');
    return `<button class="btn v1-mic${listening ? ' is-listening' : ''}"${g('app:mic')}
      aria-label="${esc(tr('Microphone: {s}', { s: label }))}">${icon('mic')}<span>${esc(label)}</span></button>`;
  }

  // ---------------------------------------------------------------- Home (A1)

  function home(state, vm) {
    const nSaved = state.saved.length;
    const filterSaved = state.filter === 'saved';
    const filtered = state.filter !== 'all' || state.query;
    const filterText = [
      state.query ? tr('matching “{q}”', { q: esc(state.query) }) : '',
      state.filter === 'quick' ? tr('quick (15 min or less)') : '',
      filterSaved ? tr('saved') : '',
    ].filter(Boolean).join(' · ');
    const cards = vm.visibleRecipes.map((r) => {
      const saved = state.saved.includes(r.id);
      return `<button class="v1-card"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${esc(tr('{m} min', { m: r.minutes }))}${saved ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v1-card-img">${r.svg}${saved ? `<span class="v1-saved-tag">${icon('star')}${esc(tr('Saved'))}</span>` : ''}</span>
        <span class="v1-card-name">${esc(r.name)}</span>
        <span class="v1-card-meta">${esc(tr('{m} min', { m: r.minutes }))}</span>
      </button>`;
    }).join('');
    const empty = vm.visibleRecipes.length ? '' : `<div class="v1-empty">
        <p>${tr('No recipes {what}.', { what: filterText })}</p>
        <p>${esc(tr('Say “Show all” or try “Search curry”.'))}</p></div>`;
    return `<section class="v1-home" aria-label="${esc(tr(SCREEN_LABEL.home))}">
      <header class="v1-home-head">
        <h1>${esc(tr('Recipes'))}</h1>
        ${timersTray(vm)}
      </header>
      <div class="v1-search-row">
        <form class="v1-search" role="search" data-search-form>
          ${icon('search')}
          <input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="${esc(tr('Search a dish …   or say “Search curry”'))}" aria-label="${esc(tr('Search recipes'))}">
        </form>
        ${micButton(vm)}
        <button class="btn v1-saved${filterSaved ? ' is-active' : ''}"${g('SET_FILTER', { filter: filterSaved ? 'all' : 'saved' })}
          aria-pressed="${filterSaved}">${icon('star')}${esc(tr('Saved ({n})', { n: nSaved }))}</button>
      </div>
      ${filtered ? `<div class="v1-filter-line">
          <span>${tr('Showing {a} of {b} · {what}', { a: vm.visibleRecipes.length, b: RECIPES.length, what: filterText })}</span>
          ${state.query ? `<button class="btn v1-chip-btn"${g('SEARCH', { query: '' })}>${icon('close')}${esc(tr('Clear search'))}</button>` : ''}
          ${state.filter !== 'all' ? `<button class="btn v1-chip-btn"${g('SET_FILTER', { filter: 'all' })}>${esc(tr('Show all'))}</button>` : ''}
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
    return `<section class="v1-overview" aria-label="${esc(tr(SCREEN_LABEL.overview))}">
      <header class="v1-bar">
        <button class="btn v1-back"${g('BACK')}>${icon('left')}${esc(tr('Back'))}</button>
        <h1 class="v1-title">${esc(r.name)}</h1>
        <div class="v1-bar-right">
          ${timersTray(vm, { max: 1 })}
          <button class="btn v1-save${vm.isSaved ? ' is-active' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">
            ${icon(vm.isSaved ? 'check' : 'star')}${esc(tr(vm.isSaved ? 'Saved' : 'Save'))}</button>
        </div>
      </header>
      <div class="v1-ov-body">
        <div class="v1-ov-left">
          <div class="v1-ov-img">${r.svg}</div>
          <p class="v1-meta">${esc(tr('{m} min', { m: r.minutes }))} <i>|</i> ${esc(tr('{s} servings', { s: r.servings }))} <i>|</i> ${esc(r.difficulty)}</p>
          <div class="v1-box v1-ingredients">
            <h2>${esc(tr('Ingredients'))}</h2>
            <ul>${ingredients}</ul>
          </div>
        </div>
        <div class="v1-ov-right">
          <div class="v1-box v1-steps">
            <h2>${esc(tr('Steps'))} <span>${esc(tr('({n} steps)', { n: r.steps.length }))}</span></h2>
            <ol>${steps}</ol>
          </div>
          <button class="btn btn--primary v1-start"${g('START_COOKING')}>${esc(tr('Start cooking'))}${icon('right')}</button>
        </div>
      </div>
      ${cheatSheet('overview', 'Swipe right = back')}
    </section>`;
  }

  // ---------------------------------------------------------------- Focus (A3)

  function focusTopBar(state, vm) {
    const open = state.ingredientsOpen;
    const progress = vm.completed ? tr('All {n} steps done', { n: vm.stepCount }) : tr('Step {n} of {total}', { n: vm.stepNumber, total: vm.stepCount });
    return `<header class="v1-bar v1-focus-bar">
      <div class="v1-bar-left">
        <button class="btn v1-exit"${g('EXIT_FOCUS')} aria-label="${esc(tr('Exit cooking mode to the overview'))}">${icon('close')}${esc(tr('Exit'))}</button>
        ${vm.completed ? '' : `<button class="btn v1-ing-zone${open ? ' is-active' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })}
          aria-expanded="${open}">${icon(open ? 'close' : 'list')}${esc(tr('Ingredients'))}</button>`}
      </div>
      <div class="v1-progress" aria-live="polite">${esc(progress)}</div>
      <div class="v1-bar-right">${timersTray(vm, { max: 2, emptyHint: !vm.completed })}</div>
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
    return `<aside class="drawer v1-drawer" aria-label="${esc(tr('Ingredients'))}">
      <div class="v1-drawer-head"><h2>${esc(tr('Ingredients'))}</h2>
        <button class="btn v1-drawer-close"${g('CLOSE_INGREDIENTS')} aria-label="${esc(tr('Close ingredients'))}">${icon('close')}${esc(tr('Close'))}</button></div>
      <ul>${items}</ul>
      <p class="v1-drawer-note">${here.size ? esc(tr('Highlighted = needed for this step')) : ''}</p>
    </aside>`;
  }

  function ttsButton(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v1-read"${g('TTS_REPEAT')}>${icon('repeat')}${esc(tr('Repeat'))}</button>`;
    if (st === 'paused') return `<button class="btn v1-read"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`;
    if (st === 'muted') return `<button class="btn v1-read"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}${esc(tr('Unmute'))}</button>`;
    return `<button class="btn v1-read"${g('TTS_PLAY')}>${icon('speaker')}${esc(tr('Read step'))}</button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const step = vm.step;
    const tags = vm.stepIngredients.map((i) => `<span class="v1-tag">${esc(i.name)}${i.qty ? ` <b>${esc(i.qty)}</b>` : ''}</span>`).join('');
    let timerChip = '';
    if (step.timerSec) {
      const label = `${vm.recipe.nameEn ?? vm.recipe.name} · Step ${vm.stepNumber}`; // canonical English (matches voice timers)
      const running = vm.activeTimers.find((t) => t.label === label && !t.done);
      timerChip = running
        ? `<span class="v1-timer-chip is-running">${icon('timer')}${esc(tr('Step timer running'))}</span>`
        : `<button class="btn v1-timer-chip"${g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })}>
            ${icon('timer')}${esc(tr('Start {d} timer', { d: helpers.formatDuration(step.timerSec * 1000) }))}</button>`;
    }
    const pct = Math.round(vm.fontScale * 100);
    return `<section class="v1-focus" aria-label="${esc(tr(SCREEN_LABEL.focus))}">
      ${focusTopBar(state, vm)}
      <div class="v1-stage${state.ingredientsOpen ? ' has-drawer' : ''}">
        <article class="v1-step-card" style="--font-scale:${vm.fontScale}">
          <div class="v1-step-label">${esc(tr('STEP {n}', { n: vm.stepNumber }))}</div>
          <div class="v1-step-body step-scroll" tabindex="0"><p class="v1-step-text">${esc(step.text)}</p></div>
          <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
          <footer class="v1-step-foot">
            ${tags ? `<div class="v1-step-ings"><span class="v1-foot-label">${esc(tr('Ingredients for this step:'))}</span>${tags}</div>` : '<div></div>'}
            ${timerChip}
          </footer>
        </article>
        ${drawer(state, vm)}
      </div>
      ${dots(vm)}
      <nav class="v1-controls" aria-label="Step controls">
        <button class="btn v1-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'}>${icon('left')}${esc(tr('Prev'))}</button>
        ${ttsButton(vm)}
        <div class="v1-font-group" role="group" aria-label="${esc(tr('Text size'))}">
          <button class="btn v1-font"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Smaller text'))}">A−</button>
          <span class="v1-font-pct">${pct}%</span>
          <button class="btn v1-font"${g('FONT_UP')}${state.fontLevel >= helpers.FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Bigger text'))}">A+</button>
        </div>
        <button class="btn btn--primary v1-next"${g('NEXT_STEP')}>${vm.isLastStep ? `${esc(tr('Finish'))}${icon('check')}` : `${esc(tr('Next'))}${icon('right')}`}</button>
      </nav>
      ${cheatSheet('focus', 'Swipe left = next · right = back')}
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v1-focus v1-closure-screen" aria-label="${esc(tr('Recipe complete'))}">
      ${focusTopBar(state, vm)}
      <div class="v1-stage">
        <article class="v1-closure">
          <span class="v1-closure-icon">${icon('check')}</span>
          <h1>${esc(tr('Recipe complete'))}</h1>
          <p>${tr('Enjoy your {name}! All {n} steps done.', { name: esc(vm.recipe.name), n: vm.stepCount })}</p>
          <div class="v1-closure-actions">
            <button class="btn v1-prev"${g('PREV_STEP')}>${icon('left')}${esc(tr('Last step'))}</button>
            <button class="btn btn--primary"${g('EXIT_FOCUS')}>${esc(tr('Back to overview'))}</button>
            <button class="btn"${g('GO_HOME')}>${icon('home')}${esc(tr('Home'))}</button>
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
      if (vm.screen === 'focus') stepScroll.update();
    } else {
      for (const t of vm.activeTimers) {
        const el = root.querySelector(`[data-timer-clock="${t.id}"]`);
        const text = t.done ? tr('Done!') : formatClock(t.remainingMs);
        if (el && el.textContent !== text) el.textContent = text;
      }
    }
  }

  function destroy() {
    stepScroll.destroy();
    root.removeEventListener('submit', onSubmit);
    root.classList.remove('v1');
    root.innerHTML = '';
  }

  return { render, destroy };
}
