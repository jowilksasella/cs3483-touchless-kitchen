// Variant 1 — "Warm Classic Drawer" (Round 2, spec section 3 column 1).
//
// The clearest V1 layout (4×2 grid, symmetric Overview, one big step card) in
// the warm paper palette, plus the Round-2 mechanisms:
//   Home     search + Mic, 5 filter pills (All / Easy / Medium / Hard / Saved),
//            every card "15 min · ●○○ Easy" (dots + text, colour-blind safe).
//   Overview symmetric two columns; Read-all-ingredients + Start cooking.
//   Focus    left  Ingredients drawer (0.6 s dwell) highlighting this step + "Read ingredients";
//            right Timers panel (modeless): new 1/3/5 min, per timer +1/−1 min, pause/resume,
//                  check (spoken), cancel; Cancel-all (asks to confirm when ≥ 2).
//   Bottom   one bar on every screen: voice cheat sheet when idle; for 5 s after a
//            command "✓ <what happened>" + [Undo: <label>]; when a command was not
//            understood / needs confirming, a dashed recovery box with what was heard,
//            why, and 2–3 grabbable "Did you mean…?" options + Cancel.
//
// View contract (HANDOFF ADR 17): createView({root, dispatch, helpers}) → {render, destroy, ownsFeedback}.
// Every actionable element carries data-gesture (helpers.gestureAttrs), so mouse,
// touch, dwell and grab all go through app.js's ONE delegated click handler.

import { createStepScroll } from './step_scroll.js';
import {
  difficultyBadge, undoButton, feedbackLine, countdownBar, recoveryBox,
  timerRow, timerQuickAdd, readIngredientsButton, patchTimers, recoveryKey,
} from './recovery_ui.js';
import { createTimerPager } from './timer_pager.js';

const SCREEN_LABEL = { home: 'Home', overview: 'Recipe overview', focus: 'Cooking focus mode' };

// #V6 dish photography: <img> for recipe.photo (alt = dish name in the UI language).
// Every attribute is escaped; there is no inline onerror — armDishPhotos() attaches
// an error listener that swaps in the recipe's static inline SVG if the photo fails.
export function dishPhoto(recipe, esc) {
  return `<img class="v1-dish-photo" src="${esc(recipe.photo)}" alt="${esc(recipe.name)}"`
    + ` loading="eager" decoding="async" data-dish="${esc(recipe.id)}">`;
}

/** Wire the SVG fallback for every dish photo under root (call right after innerHTML). */
export function armDishPhotos(root, recipes) {
  for (const img of root.querySelectorAll('img.v1-dish-photo')) {
    const fallback = () => {
      const r = recipes.find((x) => x.id === img.dataset.dish);
      if (!r || !img.isConnected) return;
      const frame = img.parentElement;
      img.insertAdjacentHTML('afterend', r.svg); // trusted static markup from recipes.js
      img.remove();
      frame?.classList.add('is-photo-fallback');
    };
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) fallback();
    else img.addEventListener('error', fallback, { once: true });
  }
}

// Durations ("5 minutes", "30 seconds", 5 分鐘) and quantities ("1 tbsp", "3 cm", "180 °C", 2 碗)
// inside a step sentence get a quiet terracotta emphasis (#V4-2 B3). Number + unit only.
const EMPHASIS_RE = new RegExp(
  '\\d+(?:[.,]\\d+)?(?:\\s*(?:-|–|to)\\s*\\d+)?\\s?(?:more\\s)?(?:'
  + '°\\s?C\\b|(?:minutes?|mins?|seconds?|secs?|hours?|hrs?|tbsp|tsp|tablespoons?|teaspoons?|cups?|bowls?'
  + '|cloves?|eggs?|balls?|slices?|pieces?|grams?|kg|g|ml|cm|mm)\\b'
  + '|分鐘|秒|小時|湯匙|茶匙|碗|杯|公斤|克|毫升|厘米|球|隻|個|片|瓣)', 'gi');

/** Escaped step text with durations / quantities wrapped in <b class="v1-em"> (no raw HTML ever passes through). */
export function emphasiseStep(text, esc) {
  const s = String(text ?? '');
  let out = '';
  let last = 0;
  for (const m of s.matchAll(EMPHASIS_RE)) {
    out += esc(s.slice(last, m.index)) + `<b class="v1-em">${esc(m[0])}</b>`;
    last = m.index + m[0].length;
  }
  return out + esc(s.slice(last));
}
const PILLS = [
  { filter: 'all', label: 'All' },
  { filter: 'easy', label: 'Easy', dots: 1 },
  { filter: 'medium', label: 'Medium', dots: 2 },
  { filter: 'hard', label: 'Hard', dots: 3 },
  { filter: 'saved', label: 'Saved' },
];

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, COMMANDS_BY_SCREEN, RECIPES, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  const stepScroll = createStepScroll(root, { body: '.v1-step-body', host: '.v1-step-card' });
  const pager = createTimerPager(root);

  root.classList.add('v1');

  // ---------------------------------------------------------------- bottom bar (cheat sheet / confirm + Undo / recovery)

  function cheatSheet(screen, gestureHint, list) {
    const cmds = list ?? COMMANDS_BY_SCREEN[screen] ?? [];
    return `<div class="v1-say v1-say--${screen}" aria-label="${esc(tr('Voice commands'))}">
      <span class="v1-say-label">${icon('mic')}${esc(tr('Say'))}</span>
      ${cmds.map((c) => `<span class="v1-say-cmd">${sayCmd(c, { quote: true })}</span>`).join('')}
      ${gestureHint ? `<span class="v1-say-gesture">${icon('hand')}${esc(tr(gestureHint))}</span>` : ''}
    </div>`;
  }

  function bottomBar(vm, screen, gestureHint, list) {
    let inner;
    let mode = 'say';
    if (vm.recovery) {
      mode = 'recovery';
      inner = recoveryBox(vm, { cls: 'v1-recovery' });
    } else if (vm.feedback) {
      mode = 'confirm';
      inner = `<div class="v1-confirm">${feedbackLine(vm, { cls: 'v1-fb' })}${undoButton(vm, { cls: 'v1-undo' })}${countdownBar(vm)}</div>`;
    } else {
      inner = cheatSheet(screen, gestureHint, list);
    }
    return `<div class="v1-bottom is-${mode}" data-bar="${mode}">${inner}</div>`;
  }

  // ---------------------------------------------------------------- timers (compact, Home / Overview)

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    if (m) return tr('Step {n}', { n: m[1] });
    return trLabel(label).replace(/ timer$/i, '').replace(/計時$/, '');
  }

  function timerPill(t) {
    const state = t.done ? 'done' : t.paused ? 'paused' : 'running';
    const action = t.done ? 'TIMER_CANCEL' : t.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = tr(t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause');
    const text = t.done ? tr('Done!') : formatClock(t.remainingMs);
    const label = trLabel(t.label);
    return `<button class="btn v1-timer is-${state}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        title="${esc(label)} — ${esc(verb)}" aria-label="${esc(label)}: ${esc(text)}. ${esc(verb)}">
      ${icon(t.done ? 'bell' : t.paused ? 'pause' : 'timer')}<span class="v1-timer-name">${esc(shortLabel(t.label))}</span>
      <span class="v1-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span>
    </button>`;
  }

  function timersTray(vm, max = 2) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    const more = ts.length > max ? `<span class="v1-timer-more">+${ts.length - max}</span>` : '';
    return `<div class="v1-timers${ts.length > 1 ? ' is-multi' : ''}">${ts.slice(0, max).map(timerPill).join('')}${more}</div>`;
  }

  function micButton(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const listening = mic === 'listening';
    const label = tr(listening ? 'Listening' : mic === 'unsupported' ? 'No mic' : mic === 'denied' || mic === 'error' ? 'Mic off' : 'Mic');
    return `<button class="btn v1-mic${listening ? ' is-listening' : ''}"${g('app:mic')}
      aria-label="${esc(tr('Microphone: {s}', { s: label }))}">${icon('mic')}<span>${esc(label)}</span></button>`;
  }

  // ---------------------------------------------------------------- Home

  function pill(p, state) {
    const on = state.filter === p.filter;
    let dots = '';
    if (p.dots) {
      for (let i = 0; i < 3; i++) dots += `<i class="${i < p.dots ? 'is-on' : ''}"></i>`;
      dots = `<span class="rx-dots" aria-hidden="true">${dots}</span>`;
    }
    const text = p.filter === 'saved' ? tr('Saved ({n})', { n: state.saved.length }) : tr(p.label);
    return `<button class="btn v1-pill v1-pill--${p.filter}${on ? ' is-active' : ''}"${g('SET_FILTER', { filter: p.filter })}
      aria-pressed="${on}">${p.filter === 'saved' ? icon('star') : ''}${dots}<span>${esc(text)}</span></button>`;
  }

  function home(state, vm) {
    const cards = vm.visibleRecipes.map((r) => {
      const saved = state.saved.includes(r.id);
      return `<button class="v1-card"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${esc(tr('{m} min', { m: r.minutes }))}, ${esc(r.difficulty)}${saved ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v1-card-img">${dishPhoto(r, esc)}${saved ? `<span class="v1-saved-tag">${icon('star')}${esc(tr('Saved'))}</span>` : ''}</span>
        <span class="v1-card-name">${esc(r.name)}</span>
        <span class="v1-card-meta"><span>${esc(tr('{m} min', { m: r.minutes }))}</span><i aria-hidden="true">·</i>${difficultyBadge(r)}</span>
      </button>`;
    }).join('');
    const what = [
      state.query ? tr('matching “{q}”', { q: esc(state.query) }) : '',
      state.filter === 'quick' ? tr('quick (15 min or less)') : '',
    ].filter(Boolean).join(' · ');
    const empty = vm.visibleRecipes.length ? '' : `<div class="v1-empty">
        <p>${state.filter === 'saved' && !state.query ? esc(tr('No recipes saved yet.')) : tr('No recipes {what}.', { what: what || esc(tr('in this filter')) })}</p>
        <p>${esc(tr('Say “Show all” or try “Search curry”.'))}</p></div>`;
    return `<section class="v1-home" aria-label="${esc(tr(SCREEN_LABEL.home))}">
      <header class="v1-home-head">
        <h1>${esc(tr('Recipes'))}</h1>
        <form class="v1-search" role="search" data-search-form>
          ${icon('search')}
          <input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="${esc(tr('Search a dish …   or say “Search curry”'))}" aria-label="${esc(tr('Search recipes'))}">
        </form>
        ${micButton(vm)}
      </header>
      <div class="v1-filter-row">
        <div class="v1-pills" role="group" aria-label="${esc(tr('Filter recipes'))}">${PILLS.map((p) => pill(p, state)).join('')}</div>
        <span class="v1-count">${tr('{a} of {b}', { a: vm.visibleRecipes.length, b: RECIPES.length })}${what ? ` · ${what}` : ''}</span>
        ${state.query ? `<button class="btn v1-chip-btn"${g('SEARCH', { query: '' })}>${icon('close')}${esc(tr('Clear search'))}</button>` : ''}
        ${timersTray(vm, 1)}
      </div>
      <div class="v1-grid">${cards}${empty}</div>
      ${bottomBar(vm, 'home', 'Point and hold on a card to open')}
    </section>`;
  }

  // ---------------------------------------------------------------- Overview

  function overview(state, vm) {
    const r = vm.recipe;
    const ingredients = r.ingredients.map((i) =>
      `<li><span class="v1-ing-name">${esc(i.name)}</span><span class="v1-leader"></span><span class="v1-ing-qty">${esc(i.qty)}</span></li>`).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v1-step-n">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
    return `<section class="v1-overview" aria-label="${esc(tr(SCREEN_LABEL.overview))}">
      <header class="v1-bar">
        <div class="v1-bar-left"><button class="btn v1-back"${g('BACK')}>${icon('left')}${esc(tr('Back'))}</button></div>
        <h1 class="v1-title">${esc(r.name)}</h1>
        <div class="v1-bar-right">
          ${timersTray(vm, 1)}
          <button class="btn v1-save${vm.isSaved ? ' is-active' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">
            ${icon(vm.isSaved ? 'check' : 'star')}${esc(tr(vm.isSaved ? 'Saved' : 'Save'))}</button>
        </div>
      </header>
      <div class="v1-ov-body">
        <div class="v1-ov-col">
          <div class="v1-ov-img">${dishPhoto(r, esc)}</div>
          <p class="v1-meta"><span>${icon('timer')}${esc(tr('{m} min', { m: r.minutes }))}</span><i>|</i><span>${esc(tr('{s} servings', { s: r.servings }))}</span><i>|</i>${difficultyBadge(r)}</p>
          <div class="v1-box v1-ingredients">
            <h2>${esc(tr('Ingredients'))} <span>${esc(tr('{n} ingredients', { n: r.ingredients.length }))}</span></h2>
            <ul>${ingredients}</ul>
          </div>
        </div>
        <div class="v1-ov-col">
          <div class="v1-box v1-steps">
            <h2>${esc(tr('Steps'))} <span>${esc(tr('({n} steps)', { n: r.steps.length }))}</span></h2>
            <ol>${steps}</ol>
          </div>
          <div class="v1-ov-actions">
            ${readIngredientsButton({ cls: 'v1-read-all', all: true })}
            <button class="btn btn--primary v1-start"${g('START_COOKING')}>${esc(tr('Start cooking'))}${icon('right')}</button>
          </div>
        </div>
      </div>
      ${bottomBar(vm, 'overview', 'Swipe right = back')}
    </section>`;
  }

  // ---------------------------------------------------------------- Focus

  function timerZone(vm) {
    const ts = vm.activeTimers;
    if (vm.completed) {
      // Closure (#V4-2 B5): no Timers toggle (the panel cannot open here); only a passive
      // countdown badge while a timer is still running, so the cook does not forget it.
      const live = ts.find((t) => !t.done) ?? ts[0];
      if (!live) return '';
      return `<span class="v1-tz-badge${live.done ? ' is-done' : ''}" role="status" aria-label="${esc(tr('Timer running'))}">${icon(live.done ? 'bell' : 'timer')}<span class="v1-tz-clock" data-timer-clock="${esc(live.id)}">${esc(live.done ? tr('Done!') : formatClock(live.remainingMs))}</span>${ts.length > 1 ? `<span class="v1-tz-count">×${ts.length}</span>` : ''}</span>`;
    }
    const open = vm.timersOpen;
    const first = ts[0];
    const anyDone = ts.some((t) => t.done);
    const clock = first ? `<span class="v1-tz-clock" data-timer-clock="${esc(first.id)}">${esc(first.done ? tr('Done!') : formatClock(first.remainingMs))}</span>` : '';
    const count = ts.length > 1 ? `<span class="v1-tz-count">×${ts.length}</span>` : '';
    return `<button class="btn v1-timer-zone${open ? ' is-active' : ''}${anyDone ? ' is-done' : ''}"${g('TOGGLE_TIMER_PANEL')}
      aria-expanded="${open}" aria-label="${esc(tr('Timers'))}">${icon(open ? 'close' : anyDone ? 'bell' : 'timer')}<span>${esc(tr('Timers'))}</span>${clock}${count}</button>`;
  }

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
      <div class="v1-bar-right">${timerZone(vm)}</div>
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
    if (!state.ingredientsOpen || vm.completed) return '';
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const items = vm.recipe.ingredients.map((i) =>
      `<li class="${here.has(i.name) ? 'is-now' : ''}"><span class="v1-ing-name">${esc(i.name)}</span><span class="v1-leader"></span><span class="v1-ing-qty">${esc(i.qty)}</span></li>`).join('');
    return `<aside class="drawer v1-drawer" aria-label="${esc(tr('Ingredients'))}">
      <div class="v1-panel-head"><h2>${icon('list')}${esc(tr('Ingredients'))}</h2>
        <button class="btn v1-panel-close"${g('CLOSE_INGREDIENTS')} aria-label="${esc(tr('Close ingredients'))}">${icon('close')}<span>${esc(tr('Close'))}</span></button></div>
      <ul class="v1-scroll">${items}</ul>
      <p class="v1-drawer-note">${here.size ? `<i class="v1-now-key"></i>${esc(tr('Highlighted = needed for this step'))}` : esc(tr('No new ingredients for this step'))}</p>
      ${readIngredientsButton({ cls: 'v1-read-step' })}
    </aside>`;
  }

  function timerPanel(vm) {
    if (!vm.timersOpen || vm.completed) return '';
    const ts = vm.activeTimers;
    const live = ts.filter((t) => !t.done).length;
    const list = ts.length ? pager.list(ts, { per: 3, cls: 'v1-tlist' })
      : `<p class="v1-tp-empty">${icon('timer')}${esc(tr('No active timers'))}</p>`;
    // Compact head = title + "new 1 / 3 / 5 min" (the top-bar Timers button, now "×", closes the panel).
    // The list never scrolls (a hand cursor cannot scroll): it pages with ‹ 1 / 2 › (timer_pager.js).
    const cancelAll = live >= 2 ? `<button class="btn v1-cancel-all"${g('TIMER_CANCEL_ALL')}>${icon('close')}${esc(tr('Cancel all timers'))}</button>` : '';
    return `<aside class="drawer v1-tpanel" aria-label="${esc(tr('Timers'))}">
      ${timerQuickAdd({ cls: 'v1-quick', label: `<b class="v1-tp-title">${esc(tr('New timer'))}</b>` })}
      ${list}
      ${pager.nav({ cls: 'v1-tfoot', extra: cancelAll })}
    </aside>`;
  }

  // [Repeat] + ONE compact speech toggle (#V4-2 B4): [Mute] · [Unmute] while muted · [Stop] while reading.
  function ttsButtons(vm) {
    const st = vm.tts.status;
    const muted = st === 'muted';
    const main = st === 'paused'
      ? `<button class="btn v1-read"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`
      : `<button class="btn v1-read"${g('TTS_REPEAT')}${muted ? ' aria-disabled="true"' : ''}>${icon('repeat')}${esc(tr('Repeat'))}</button>`;
    const toggle = st === 'speaking'
      ? `<button class="btn v1-tts-toggle"${g('TTS_STOP')} aria-label="${esc(tr('Stop reading'))}">${icon('stop')}${esc(tr('Stop'))}</button>`
      : muted
        ? `<button class="btn v1-tts-toggle is-active"${g('TTS_MUTE_TOGGLE')} aria-pressed="true" aria-label="${esc(tr('Turn reading back on'))}">${icon('mute')}${esc(tr('Unmute'))}</button>`
        : `<button class="btn v1-tts-toggle"${g('TTS_MUTE_TOGGLE')} aria-pressed="false" aria-label="${esc(tr('Mute reading'))}">${icon('speaker')}${esc(tr('Mute'))}</button>`;
    return `<div class="v1-tts-group" role="group" aria-label="${esc(tr('Read step'))}">${main}${toggle}</div>`;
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
    const stageCls = `${state.ingredientsOpen ? ' has-drawer' : ''}${vm.timersOpen ? ' has-timers' : ''}`;
    return `<section class="v1-focus" aria-label="${esc(tr(SCREEN_LABEL.focus))}">
      ${focusTopBar(state, vm)}
      <div class="v1-stage${stageCls}">
        ${drawer(state, vm)}
        <article class="v1-step-card" style="--font-scale:${vm.fontScale}">
          <div class="v1-step-label">${esc(tr('STEP {n}', { n: vm.stepNumber }))}</div>
          <div class="v1-step-body step-scroll" tabindex="0"><p class="v1-step-text">${emphasiseStep(step.text, esc)}</p></div>
          <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
          <footer class="v1-step-foot">
            ${tags ? `<div class="v1-step-ings"><span class="v1-foot-label">${esc(tr('Ingredients for this step:'))}</span>${tags}</div>` : '<div></div>'}
            ${timerChip}
          </footer>
        </article>
        ${timerPanel(vm)}
      </div>
      ${dots(vm)}
      <nav class="v1-controls" aria-label="${esc(tr('Step controls'))}">
        <button class="btn v1-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'}>${icon('left')}${esc(tr('Prev'))}</button>
        ${ttsButtons(vm)}
        <div class="v1-font-group" role="group" aria-label="${esc(tr('Text size'))}">
          <button class="btn v1-font"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Smaller text'))}">A−</button>
          <span class="v1-font-pct">${pct}%</span>
          <button class="btn v1-font"${g('FONT_UP')}${state.fontLevel >= helpers.FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Bigger text'))}">A+</button>
        </div>
        <button class="btn btn--primary v1-next"${g('NEXT_STEP')}>${vm.isLastStep ? `${esc(tr('Finish'))}${icon('check')}` : `${esc(tr('Next'))}${icon('right')}`}</button>
      </nav>
      ${bottomBar(vm, 'focus', 'Swipe left = next · right = back')}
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
      ${bottomBar(vm, 'closure', null, helpers.CLOSURE_COMMANDS)}
    </section>`;
  }

  // ---------------------------------------------------------------- render

  function structuralKey(state, vm) {
    return JSON.stringify([
      state.screen, state.recipeId, state.stepIndex, state.completed, state.ingredientsOpen, vm.timersOpen, state.fontLevel,
      state.saved, state.query, state.filter, state.tts.status,
      vm.activeTimers.map((t) => [t.id, t.done, t.paused, t.label]),
      vm.app?.mic, recoveryKey(vm),
    ]);
  }

  // One-row Focus cue bar: drop the gesture hint (also in the side legend) when the cues need the room.
  function fitSay() {
    const say = root.querySelector('.v1-say--focus');
    if (!say) return;
    say.classList.remove('is-tight');
    const gest = say.querySelector('.v1-say-gesture');
    if (gest && (say.scrollWidth > say.clientWidth + 1 || gest.scrollWidth > gest.clientWidth + 1)) say.classList.add('is-tight');
  }
  window.addEventListener('resize', fitSay);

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
      armDishPhotos(root, RECIPES);
      root.dataset.screen = vm.screen;
      if (searchFocused) {
        const q = root.querySelector('input[name="q"]');
        q?.focus();
        q?.setSelectionRange?.(q.value.length, q.value.length);
      }
      if (vm.screen === 'focus') { pager.fit(); stepScroll.update(); fitSay(); }
    } else {
      patchTimers(root, vm);
    }
  }

  function destroy() {
    stepScroll.destroy();
    pager.destroy();
    root.removeEventListener('submit', onSubmit);
    window.removeEventListener('resize', fitSay);
    root.classList.remove('v1');
    root.innerHTML = '';
  }

  // ownsFeedback: this view shows feedback, Undo and recovery in its bottom bar,
  // so app.js keeps the shell badge (#toast) hidden (edge glow still flashes).
  return { render, destroy, ownsFeedback: true };
}
