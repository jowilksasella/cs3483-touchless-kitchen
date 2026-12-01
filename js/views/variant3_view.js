// Variant 3 — "Warm Kitchen Dock" (Round 2, spec section 3 column 3).
//
// Same engines and view contract (HANDOFF ADR 17/18/29). Structure:
//   Home     V1-style 4 × 2 grid, but every selector is a big Fitts target:
//            search + Mic + one-tap text-size presets (標準 / 大字 / 特大) on top,
//            then a full-width row of 64 px DIFFICULTY TABS (All / Easy / Medium /
//            Hard / Saved); each card shows a large time + a 3-cell difficulty meter.
//   Overview two columns: ingredients as big check rows (view-local ticks, also
//            shown in the Dock) | method + Start; a summary bar on top
//            (total time / difficulty / steps / servings).
//   Focus    main step card (72 %) + a collapsible right QUICK-LOOK DOCK (28 %):
//              top    = this step's ingredients + [All] (0.6 s dwell) + [Read];
//              bottom = every active timer with +1 min / pause / check / cancel,
//                       a quick "+5 min", [Manage] expands the timer area
//                       (new 1 / 3 / 5 min, paging, cancel all).
//            The Dock folds into a 64 px rail (the card grows to ~94 %).
//   Safety   a PERSISTENT bottom strip on every screen: last command + a big,
//            always-visible [Undo]; a not-understood / risky command turns the
//            strip into a striped recovery mode with the reason and 3 grabbable
//            options (Undo stays reachable next to them).

import { createStepScroll } from './step_scroll.js';
import { difficultyMeta } from '../recipes.js';
import {
  undoButton, feedbackLine, recoveryBox, timerQuickAdd, patchTimers, recoveryKey,
} from './recovery_ui.js';
import { createTimerPager } from './timer_pager.js';
import { trUndoLabel } from '../i18n.js';

const PRESETS = [
  { level: 1, label: 'Standard' },
  { level: 3, label: 'Large' },
  { level: 4, label: 'Extra large' },
];
const TABS = [
  { filter: 'all', label: 'All' },
  { filter: 'easy', label: 'Easy', dots: 1 },
  { filter: 'medium', label: 'Medium', dots: 2 },
  { filter: 'hard', label: 'Hard', dots: 3 },
  { filter: 'saved', label: 'Saved' },
];

// Dock folded or not survives a variant / language rebuild of the view (page-local, not in the store).
let dockCollapsed = false;

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, formatDuration, COMMANDS_BY_SCREEN, RECIPES, FONT_LEVELS, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  let last = null;
  let prevPanels = { ing: false, tim: false };
  const checked = new Map(); // recipeId -> Set(ingredient name)   (view-local)
  let checkVersion = 0;
  const stepScroll = createStepScroll(root, { body: '.v3-step-body', host: '.v3-card' });
  const pager = createTimerPager(root);

  root.classList.add('v3');

  // ---------------------------------------------------------------- shared pieces

  const dotsHtml = (n) => {
    let s = '';
    for (let i = 0; i < 3; i++) s += `<i class="${i < n ? 'is-on' : ''}"></i>`;
    return `<span class="rx-dots" aria-hidden="true">${s}</span>`;
  };

  /** 3-cell difficulty meter + text (shape + text + colour). */
  function meter(recipe, cls = '') {
    const d = difficultyMeta(recipe);
    if (!d) return '';
    let cells = '';
    for (let i = 0; i < 3; i++) cells += `<i class="${i < d.filled ? 'is-on' : ''}"></i>`;
    return `<span class="v3-meter v3-meter--${d.id} ${cls}" style="--d-bg:${d.bg};--d-fg:${d.fg}"><span class="v3-cells" aria-hidden="true">${cells}</span><b>${esc(tr(d.label))}</b></span>`;
  }

  function micButton(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const listening = mic === 'listening';
    const label = tr(listening ? 'Listening' : mic === 'unsupported' ? 'No mic' : mic === 'denied' || mic === 'error' ? 'Mic off' : 'Mic');
    return `<button class="btn v3-mic${listening ? ' is-listening' : ''}"${g('app:mic')}
      aria-label="${esc(tr('Microphone: {s}', { s: label }))}">${icon('mic')}<span>${esc(label)}</span></button>`;
  }

  function presets(state) {
    return `<div class="v3-presets" role="group" aria-label="${esc(tr('Text size presets'))}">${PRESETS.map((p) => {
      const on = state.fontLevel === p.level;
      return `<button class="btn v3-preset${on ? ' is-on' : ''}"${g('SET_FONT', { level: p.level })} aria-pressed="${on}" style="--p:${FONT_LEVELS[p.level]}">
        <span class="v3-preset-a" aria-hidden="true">A</span>${esc(tr(p.label))}</button>`;
    }).join('')}</div>`;
  }

  function timerChip(tm) {
    const action = tm.done ? 'TIMER_CANCEL' : tm.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const text = tm.done ? tr('Done!') : formatClock(tm.remainingMs);
    const verb = tr(tm.done ? 'Dismiss' : tm.paused ? 'Resume' : 'Pause');
    return `<button class="btn v3-tchip is-${tm.done ? 'done' : tm.paused ? 'paused' : 'running'}"${g(action, { id: tm.id }, { key: `timer:${tm.id}` })}
      aria-label="${esc(trLabel(tm.label))}: ${esc(text)}. ${esc(verb)}">${icon(tm.done ? 'bell' : tm.paused ? 'pause' : 'timer')}<span data-timer-clock="${esc(tm.id)}">${esc(text)}</span></button>`;
  }

  function timersTray(vm) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    return `<div class="v3-tray">${timerChip(ts[0])}${ts.length > 1 ? `<span class="v3-tray-more">+${ts.length - 1}</span>` : ''}</div>`;
  }

  // ---------------------------------------------------------------- persistent bottom safety strip

  function strip(vm, screen) {
    const undo = undoButton(vm, { cls: 'v3-undo' });
    if (vm.recovery) {
      return `<div class="v3-safe is-recovery" data-strip="recovery">${recoveryBox(vm, { cls: 'v3-rbox' })}${undo}</div>`;
    }
    let status;
    if (vm.feedback) {
      status = feedbackLine(vm, { cls: 'v3-safe-fb' });
    } else if (vm.canUndo) {
      status = `<p class="rx-fb rx-fb--ok v3-safe-fb">${icon('check')}<span>${tr('<b>Last command:</b> {label} · can be undone', { label: esc(trUndoLabel(vm.undoLabel)) })}</span></p>`;
    } else {
      status = `<p class="rx-fb rx-fb--info v3-safe-fb">${icon('info')}<span>${esc(tr('Ready — say a command or point and hold'))}</span></p>`;
    }
    const cmds = (COMMANDS_BY_SCREEN[screen] ?? []).filter((c) => c !== 'Undo');
    return `<div class="v3-safe${vm.feedback ? ` is-${esc(vm.feedback.kind)}` : ''}" data-strip="${vm.feedback ? 'feedback' : 'status'}">
      <div class="v3-safe-text">${status}
        <p class="v3-safe-say" data-say-fit><span class="v3-safe-lead">${icon('mic')}${esc(tr('Say'))}</span>${cmds.map((c) => `<span class="v3-safe-cmd">${sayCmd(c)}</span>`).join('')}</p></div>
      ${undo}
    </div>`;
  }

  // ---------------------------------------------------------------- Home

  function tab(p, state) {
    const on = state.filter === p.filter;
    const n = p.filter === 'all' ? RECIPES.length : p.filter === 'saved' ? state.saved.length : RECIPES.filter((r) => r.difficultyId === p.filter).length;
    return `<button class="btn v3-tab v3-tab--${p.filter}${on ? ' is-on' : ''}"${g('SET_FILTER', { filter: p.filter })} aria-pressed="${on}">
      ${p.filter === 'saved' ? icon('star') : ''}${p.dots ? dotsHtml(p.dots) : ''}<span>${esc(tr(p.label))}</span><small>${n}</small></button>`;
  }

  function home(state, vm) {
    const cards = vm.visibleRecipes.map((r) => {
      const saved = state.saved.includes(r.id);
      const min = tr('{m} min', { m: r.minutes });
      return `<button class="v3-card"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${esc(min)}, ${esc(r.difficulty)}${saved ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v3-card-img">${r.svg}<span class="v3-card-hint">${icon('hand')}${esc(tr('Grab'))}</span>${saved ? `<span class="v3-card-saved">${icon('star')}</span>` : ''}</span>
        <span class="v3-card-name">${esc(r.name)}</span>
        <span class="v3-card-foot"><span class="v3-card-time">${icon('timer')}${esc(min)}</span>${meter(r)}</span>
      </button>`;
    }).join('');
    const empty = `<div class="v3-empty">${icon('info')}<div><p><b>${state.query ? tr('No recipes match “{q}”.', { q: esc(state.query) })
      : esc(tr(state.filter === 'saved' ? 'No recipes saved yet.' : 'No recipes here.'))}</b></p>
      <p>${esc(tr('Select “All recipes” or say “Show all”.'))}</p></div></div>`;
    return `<section class="v3-home" aria-label="${esc(tr('Home'))}">
      <header class="v3-head">
        <h1>${esc(tr('Recipes'))}</h1>
        <form class="v3-search" role="search" data-search-form>
          ${icon('search')}<input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="${esc(tr('Search dishes…'))}" aria-label="${esc(tr('Search recipes'))}">
        </form>
        ${state.query ? `<button class="btn v3-clear"${g('SEARCH', { query: '' })} aria-label="${esc(tr('Clear search'))}">${icon('close')}</button>` : ''}
        ${micButton(vm)}
        ${presets(state)}
      </header>
      <div class="v3-tabs" role="group" aria-label="${esc(tr('Filter recipes'))}">${TABS.map((p) => tab(p, state)).join('')}</div>
      <div class="v3-grid${vm.visibleRecipes.length ? '' : ' is-empty'}" style="--font-scale:${vm.fontScale}">${vm.visibleRecipes.length ? cards : empty}</div>
      ${strip(vm, 'home')}
    </section>`;
  }

  // ---------------------------------------------------------------- Overview

  function overview(state, vm) {
    const r = vm.recipe;
    const done = checked.get(r.id) ?? new Set();
    const nDone = r.ingredients.filter((i) => done.has(i.name)).length;
    const checks = r.ingredients.map((i) => {
      const on = done.has(i.name);
      return `<li><button class="v3-check${on ? ' is-on' : ''}"${g('ui:check', { name: i.name }, { dwell: 600, key: `chk:${r.id}:${i.name}` })}
        aria-pressed="${on}" aria-label="${esc(i.name)}, ${esc(i.qty)}: ${esc(tr(on ? 'ready' : 'not ready'))}">
        <span class="v3-box" aria-hidden="true">${on ? icon('check') : ''}</span><span class="v3-check-name">${esc(i.name)}</span><span class="v3-check-qty">${esc(i.qty)}</span></button></li>`;
    }).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v3-n">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
    return `<section class="v3-overview" aria-label="${esc(tr('Recipe overview'))}">
      <header class="v3-head v3-ov-head">
        <button class="btn v3-back"${g('BACK')}>${icon('left')}${esc(tr('Back'))}</button>
        <span class="v3-thumb">${r.svg}</span>
        <h1 class="v3-ov-title">${esc(r.name)}</h1>
        ${timersTray(vm)}
        <button class="btn v3-save${vm.isSaved ? ' is-on' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">${icon(vm.isSaved ? 'check' : 'star')}${esc(tr(vm.isSaved ? 'Saved' : 'Save'))}</button>
      </header>
      <div class="v3-sum" aria-label="${esc(tr('Recipe overview'))}">
        <span>${icon('timer')}<b>${esc(tr('{m} min', { m: r.minutes }))}</b></span>
        <span>${meter(r)}</span>
        <span>${icon('list')}<b>${esc(tr('{n} steps', { n: r.steps.length }))}</b></span>
        <span><b>${esc(tr('{s} servings', { s: r.servings }))}</b></span>
      </div>
      <div class="v3-ov-body">
        <section class="v3-panel v3-panel-ing"><h2>${esc(tr('Ingredient check'))} <small class="${nDone === r.ingredients.length ? 'is-all' : ''}">${esc(tr('{a} / {b} ready', { a: nDone, b: r.ingredients.length }))}</small></h2>
          <ul class="v3-checks${r.ingredients.length > 5 ? ' is-2col' : ''}">${checks}</ul></section>
        <section class="v3-panel v3-panel-steps"><h2>${esc(tr('Steps'))} <small>${r.steps.length}</small></h2>
          <ol class="v3-steps" data-preview>${steps}</ol><p class="v3-more" data-preview-more hidden></p>
          <div class="v3-ov-actions">
            <button class="btn v3-read-all"${g('READ_INGREDIENTS')}>${icon('speaker')}<span>${esc(tr('Read all ingredients'))}</span></button>
            <button class="btn v3-go"${g('START_COOKING')}>${esc(tr('Start cooking'))}${icon('right')}</button>
          </div></section>
      </div>
      ${strip(vm, 'overview')}
    </section>`;
  }

  function fitPreview() {
    const ol = root.querySelector('[data-preview]');
    const more = root.querySelector('[data-preview-more]');
    if (!ol || !more) return;
    const lis = [...ol.children];
    lis.forEach((li) => { li.hidden = false; });
    more.hidden = true;
    let shown = lis.length;
    while (shown > 1 && ol.scrollHeight > ol.clientHeight + 1) {
      lis[--shown].hidden = true;
      more.hidden = false;
      more.textContent = tr('+ {n} more steps — shown one at a time when cooking', { n: lis.length - shown });
    }
  }

  function fitSay() {
    for (const p of root.querySelectorAll('[data-say-fit]')) {
      const items = [...p.querySelectorAll('.v3-safe-cmd')];
      items.forEach((i) => { i.hidden = false; });
      let n = items.length;
      while (n > 0 && p.scrollHeight > p.clientHeight + 1) items[--n].hidden = true;
    }
  }

  // ---------------------------------------------------------------- Focus: card 72 % + Dock 28 %

  function progress(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const st = vm.completed || i < vm.stepIndex ? 'done' : i === vm.stepIndex ? 'now' : 'todo';
      s += `<i class="is-${st}">${st === 'done' ? icon('check') : i + 1}</i>`;
    }
    return `<div class="v3-prog" aria-hidden="true">${s}</div>`;
  }

  function stepTimerLabel(vm) {
    return `${vm.recipe.nameEn ?? vm.recipe.name} · Step ${vm.stepNumber}`; // canonical English (matches voice timers)
  }

  function dockIngredients(state, vm, compact) {
    const open = state.ingredientsOpen;
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const done = checked.get(vm.recipe.id) ?? new Set();
    const list = open ? vm.recipe.ingredients : vm.stepIngredients;
    const items = list.map((i) => `<li class="${here.has(i.name) ? 'is-now' : ''}">${done.has(i.name) ? icon('check', 'v3-ok') : ''}<span class="v3-dk-name">${esc(i.name)}</span><b>${esc(i.qty)}</b></li>`).join('');
    const body = compact ? '' : list.length ? `<ul class="v3-dk-list${open ? ' is-all' : ''}">${items}</ul>`
      : `<p class="v3-dk-none">${esc(tr('No new ingredients for this step'))}</p>`;
    return `<section class="v3-dk v3-dk-ing${compact ? ' is-compact' : ''}" aria-label="${esc(tr('Ingredients'))}">
      <header class="v3-dk-head"><h2>${icon('list')}${esc(tr(open ? 'Ingredients' : 'This step'))}</h2>
        <button class="btn v3-dk-btn${open ? ' is-on' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="${open}">${esc(tr(open ? 'This step' : 'All'))}</button>
        <button class="btn v3-dk-btn v3-dk-read"${g('READ_INGREDIENTS')} aria-label="${esc(tr('Read ingredients'))}">${icon('speaker')}<span>${esc(tr('Read'))}</span></button>
      </header>
      ${body}
    </section>`;
  }

  function dockTimers(vm, mode) {
    const ts = vm.activeTimers;
    const live = ts.filter((tm) => !tm.done).length;
    const open = vm.timersOpen;
    const manage = `<button class="btn v3-dk-btn v3-dk-manage${open ? ' is-on' : ''}"${g('TOGGLE_TIMER_PANEL')} aria-expanded="${open}" aria-label="${esc(tr(open ? 'Close timers' : 'Manage timers'))}">${icon(open ? 'close' : 'timer')}<span>${esc(tr(open ? 'Close' : 'Manage'))}</span></button>`;
    const title = `<h2>${icon('timer')}${esc(tr('Timers'))}${ts.length ? ` <b class="v3-dk-n">${ts.length}</b>` : ''}</h2>`;
    const head = open
      ? `<header class="v3-dk-head">${timerQuickAdd({ cls: 'v3-dk-quick v3-dk-new', label: '' })}${manage}</header>`
      : `<header class="v3-dk-head">${title}${timerQuickAdd({ cls: 'v3-dk-quick v3-dk-five', minutes: [5], label: '' })}${manage}</header>`;
    let body = '';
    if (mode !== 'compact') {
      body = ts.length ? pager.list(ts, { per: open ? 3 : 2, cls: 'v3-dk-tlist', row: { minus: false } })
        : `<p class="v3-dk-none">${esc(tr('No active timers'))}</p>`;
    } else if (ts.length) {
      body = `<div class="v3-dk-mini">${ts.slice(0, 2).map(timerChip).join('')}${ts.length > 2 ? `<span class="v3-tray-more">+${ts.length - 2}</span>` : ''}</div>`;
    }
    const cancelAll = open && live >= 2 ? `<button class="btn v3-cancel-all"${g('TIMER_CANCEL_ALL')} aria-label="${esc(tr('Cancel all timers'))}">${icon('close')}<span>${esc(tr('Cancel all'))}</span></button>` : '';
    return `<section class="v3-dk v3-dk-tim${open ? ' is-open' : ''}" aria-label="${esc(tr('Timers'))}">
      ${head}${body}${mode !== 'compact' ? pager.nav({ cls: 'v3-dk-nav', extra: cancelAll }) : ''}
    </section>`;
  }

  function dock(state, vm) {
    if (dockCollapsed) {
      const n = vm.activeTimers.length;
      return `<aside class="v3-rail" aria-label="${esc(tr('Dock'))}">
        <button class="btn v3-rail-btn"${g('ui:dock', { open: true }, { key: 'dock:open' })} aria-label="${esc(tr('Show dock'))}">${icon('left')}<span>${esc(tr('Dock'))}</span></button>
        <button class="btn v3-rail-btn"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="false">${icon('list')}<span>${esc(tr('Ingredients'))}</span></button>
        <button class="btn v3-rail-btn"${g('TOGGLE_TIMER_PANEL')} aria-expanded="false">${icon('timer')}<span>${esc(tr('Timers'))}${n ? ` ${n}` : ''}</span></button>
      </aside>`;
    }
    const ingCompact = vm.timersOpen; // the timer area takes the Dock while it is expanded
    const timMode = state.ingredientsOpen && !vm.timersOpen ? 'compact' : 'full';
    return `<aside class="v3-dock" data-tight-host aria-label="${esc(tr('Dock'))}">
      ${dockIngredients(state, vm, ingCompact)}
      ${dockTimers(vm, timMode)}
    </aside>`;
  }

  function readBtn(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v3-ctl"${g('TTS_REPEAT')}>${icon('repeat')}${esc(tr('Repeat'))}</button>`;
    if (st === 'paused') return `<button class="btn v3-ctl"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`;
    if (st === 'muted') return `<button class="btn v3-ctl"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}${esc(tr('Unmute'))}</button>`;
    return `<button class="btn v3-ctl"${g('TTS_PLAY')}>${icon('speaker')}${esc(tr('Read step'))}</button>`;
  }

  function focusHead(state, vm, done) {
    return `<header class="v3-head v3-fhead">
      <button class="btn v3-exit"${g('EXIT_FOCUS')} aria-label="${esc(tr('Exit cooking mode to the overview'))}">${icon('close')}${esc(tr('Exit'))}</button>
      <div class="v3-stepno"><b>${esc(done ? tr('Done') : tr('Step {n}', { n: vm.stepNumber }))}</b><span>${esc(done ? tr('{n} of {total}', { n: vm.stepCount, total: vm.stepCount }) : tr('of {total}', { total: vm.stepCount }))}</span></div>
      ${progress(vm)}
      ${presets(state)}
      <button class="btn v3-dock-toggle${dockCollapsed ? '' : ' is-on'}"${g('ui:dock', { open: dockCollapsed }, { key: 'dock:toggle' })} aria-expanded="${!dockCollapsed}"
        aria-label="${esc(tr(dockCollapsed ? 'Show dock' : 'Hide dock'))}">${icon(dockCollapsed ? 'left' : 'right')}<span>${esc(tr('Dock'))}</span></button>
    </header>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const step = vm.step;
    let chip = '';
    if (step.timerSec) {
      const label = stepTimerLabel(vm);
      const running = vm.activeTimers.find((tm) => tm.label === label && !tm.done);
      chip = running
        ? `<span class="v3-step-timer is-running">${icon('timer')}${esc(tr('Step timer running'))}</span>`
        : `<button class="btn v3-step-timer"${g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })}>${icon('timer')}${esc(tr('Start {d} timer', { d: formatDuration(step.timerSec * 1000) }))}</button>`;
    }
    const tags = dockCollapsed ? vm.stepIngredients.map((i) => `<span class="v3-use">${esc(i.name)} <b>${esc(i.qty)}</b></span>`).join('') : '';
    return `<section class="v3-focus" aria-label="${esc(tr('Cooking focus mode'))}">
      ${focusHead(state, vm, false)}
      <div class="v3-work${dockCollapsed ? ' is-collapsed' : ''}">
        <article class="v3-card" style="--font-scale:${vm.fontScale}">
          <div class="v3-step-label">${esc(tr('STEP {n}', { n: vm.stepNumber }))}<span>${esc(vm.recipe.name)}</span></div>
          <div class="v3-step-body step-scroll" tabindex="0"><p class="v3-step-text">${esc(step.text)}</p></div>
          <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
          ${tags || chip ? `<footer class="v3-card-foot">${tags ? `<div class="v3-uses">${tags}</div>` : '<div></div>'}${chip}</footer>` : ''}
        </article>
        ${dock(state, vm)}
      </div>
      <nav class="v3-ctrls" aria-label="${esc(tr('Step controls'))}">
        <button class="btn v3-ctl v3-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'}>${icon('left')}${esc(tr('Prev'))}</button>
        ${readBtn(vm)}
        <button class="btn v3-ctl v3-go v3-next"${g('NEXT_STEP')}>${esc(tr(vm.isLastStep ? 'Finish' : 'Next'))}${icon(vm.isLastStep ? 'check' : 'right')}</button>
      </nav>
      ${strip(vm, 'focus')}
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v3-focus v3-closure-screen" aria-label="${esc(tr('Recipe complete'))}">
      ${focusHead(state, vm, true)}
      <article class="v3-closure">
        <span class="v3-closure-icon">${icon('check')}</span>
        <div><h1>${esc(tr('Recipe complete'))}</h1><p>${tr('Enjoy your {name}. All {n} steps are done.', { name: esc(vm.recipe.name), n: vm.stepCount })}</p>
          <div class="v3-closure-actions">
            <button class="btn v3-ctl"${g('PREV_STEP')}>${icon('left')}${esc(tr('Last step'))}</button>
            <button class="btn v3-ctl"${g('GO_HOME')}>${icon('home')}${esc(tr('All recipes'))}</button>
            <button class="btn v3-ctl v3-go"${g('EXIT_FOCUS')}>${esc(tr('Back to overview'))}${icon('right')}</button>
          </div></div>
      </article>
      ${strip(vm, 'focus')}
    </section>`;
  }

  // ---------------------------------------------------------------- render

  function structuralKey(state, vm) {
    return JSON.stringify([
      state.screen, state.recipeId, state.stepIndex, state.completed, state.ingredientsOpen, vm.timersOpen, state.fontLevel,
      state.saved, state.query, state.filter, state.tts.status, checkVersion, dockCollapsed,
      vm.activeTimers.map((tm) => [tm.id, tm.done, tm.paused, tm.label]),
      vm.app?.mic, recoveryKey(vm),
    ]);
  }

  function render(state, vm) {
    last = { state, vm };
    // opening ingredients / timers (voice, dwell, rail) unfolds the Dock
    const ing = Boolean(state.ingredientsOpen);
    const tim = Boolean(vm.timersOpen);
    if ((ing && !prevPanels.ing) || (tim && !prevPanels.tim)) dockCollapsed = false;
    prevPanels = { ing, tim };
    const key = structuralKey(state, vm);
    if (key === lastKey) { patchTimers(root, vm); return; }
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
    fitSay();
    if (vm.screen === 'focus') { pager.fit(); stepScroll.update(); }
    if (vm.screen === 'overview') fitPreview();
  }

  function onSubmit(e) {
    const form = e.target.closest('[data-search-form]');
    if (!form) return;
    e.preventDefault();
    dispatch({ type: 'SEARCH', query: form.q.value });
  }
  // view-local targets (mouse, dwell and grab all arrive as click): ingredient ticks, Dock fold
  function onClick(e) {
    const el = e.target.closest?.('[data-gesture^="ui:"]');
    if (!el || !last) return;
    let args = {};
    try { args = JSON.parse(el.dataset.args ?? '{}'); } catch { args = {}; }
    if (el.dataset.gesture === 'ui:check' && last.state.recipeId) {
      const id = last.state.recipeId;
      const set = checked.get(id) ?? new Set();
      if (set.has(args.name)) set.delete(args.name); else set.add(args.name);
      checked.set(id, set);
      checkVersion++;
    } else if (el.dataset.gesture === 'ui:dock') {
      dockCollapsed = !args.open;
    } else return;
    render(last.state, last.vm);
  }
  const onResize = () => { fitSay(); if (root.dataset.screen === 'overview') fitPreview(); };
  root.addEventListener('submit', onSubmit);
  root.addEventListener('click', onClick);
  window.addEventListener('resize', onResize);

  function destroy() {
    stepScroll.destroy();
    pager.destroy();
    root.removeEventListener('submit', onSubmit);
    root.removeEventListener('click', onClick);
    window.removeEventListener('resize', onResize);
    root.classList.remove('v3');
    root.innerHTML = '';
  }

  // ownsFeedback: feedback, Undo and recovery live in the persistent bottom safety strip.
  return { render, destroy, ownsFeedback: true };
}
