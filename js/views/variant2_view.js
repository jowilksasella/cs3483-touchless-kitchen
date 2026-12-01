// Variant 2 — "Warm Difficulty Workbench" (Round 2, spec section 3 column 2).
//
// Same engines and view contract as Variant 1 (HANDOFF ADR 17/18/29); what differs
// is STRUCTURE (where things live and how they are grouped), not colour:
//   Home     recipes SECTIONED BY DIFFICULTY: one row per level (簡單 / 中等 / 困難),
//            each row starts with a level tile (dots + name + minute range + count,
//            selecting it focuses that level) followed by that level's cards.
//            Top pills (All / Easy / Medium / Hard / Saved) focus one section.
//   Overview 42 / 58 split: picture + title + Save / Start on the left; a checkable
//            Prep Checklist (view-local, carried into the cooking drawer) + method.
//   Focus    top segmented progress bar (each segment jumps to that step), tall
//            Prev / Next side rails, and a WORK BAND at the bottom of the step card:
//              left  = this step's ingredient capsule + Ingredients (0.6 s dwell,
//                      frosted drawer with the prep ticks) + Read ingredients;
//              right = INLINE timer card: the current timer with +1 min / pause /
//                      check / cancel right there (no popup), ‹ › through more timers,
//                      "All timers" expands the card upward into the timer sheet
//                      (new 1 / 3 / 5 min, every timer with ±1 min, cancel all).
//            One secondary panel at a time: while the timer sheet is open the
//            ingredients drawer waits (it comes back when the sheet closes).
//   Feedback TOP slide-in capsule ("✓ what happened" + [Undo] + 5 s countdown);
//            unrecognised / ambiguous / risky commands open a quick-pick /
//            confirm row from the top, so the bottom controls stay free.

import { createStepScroll } from './step_scroll.js';
import { groupByDifficulty } from '../recipes.js';
import {
  difficultyBadge, undoButton, feedbackLine, countdownBar, recoveryBox,
  timerQuickAdd, readIngredientsButton, patchTimers, recoveryKey,
} from './recovery_ui.js';
import { createTimerPager } from './timer_pager.js';

const PILLS = [
  { filter: 'all', label: 'All' },
  { filter: 'easy', label: 'Easy', dots: 1 },
  { filter: 'medium', label: 'Medium', dots: 2 },
  { filter: 'hard', label: 'Hard', dots: 3 },
  { filter: 'saved', label: 'Saved' },
];

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, formatDuration, COMMANDS_BY_SCREEN, RECIPES, FONT_LEVELS, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  let last = null; // {state, vm} for local re-renders
  const checked = new Map(); // recipeId -> Set(ingredient name)  (view-local prep checklist)
  let checkVersion = 0;
  const stepScroll = createStepScroll(root, { body: '.v2-step-body', host: '.v2-card' });
  const pager = createTimerPager(root);

  root.classList.add('v2');

  // ---------------------------------------------------------------- shared pieces

  const dotsHtml = (n) => {
    let s = '';
    for (let i = 0; i < 3; i++) s += `<i class="${i < n ? 'is-on' : ''}"></i>`;
    return `<span class="rx-dots" aria-hidden="true">${s}</span>`;
  };

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    return m ? tr('Step {n}', { n: m[1] }) : trLabel(label).replace(/ timer$/i, '').replace(/計時$/, '');
  }

  function timerPill(tm) {
    const st = tm.done ? 'done' : tm.paused ? 'paused' : 'running';
    const action = tm.done ? 'TIMER_CANCEL' : tm.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = tr(tm.done ? 'Dismiss' : tm.paused ? 'Resume' : 'Pause');
    const text = tm.done ? tr('Done') : formatClock(tm.remainingMs);
    const label = trLabel(tm.label);
    return `<button class="btn v2-timer is-${st}"${g(action, { id: tm.id }, { key: `timer:${tm.id}` })}
        title="${esc(label)} — ${esc(verb)}" aria-label="${esc(label)}: ${esc(text)}. ${esc(verb)}">
      ${icon(tm.done ? 'check' : tm.paused ? 'pause' : 'timer')}
      <span class="v2-timer-txt"><span class="v2-timer-name">${esc(shortLabel(tm.label))}</span>
      <span class="v2-timer-clock" data-timer-clock="${esc(tm.id)}">${esc(text)}</span></span>
    </button>`;
  }

  function timersTray(vm, max = 1) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    const more = ts.length > max ? `<span class="v2-timer-more">${esc(tr('+{n} more', { n: ts.length - max }))}</span>` : '';
    return `<div class="v2-timers">${ts.slice(0, max).map(timerPill).join('')}${more}</div>`;
  }

  /** One-line voice hint; fitSay() hides the phrases that would wrap. */
  function sayLine(screen) {
    const cmds = COMMANDS_BY_SCREEN[screen] ?? [];
    return `<p class="v2-say" data-say-fit><span class="v2-say-lead">${icon('mic')}${esc(tr('Say'))}</span>
      ${cmds.map((c) => `<span class="v2-say-cmd">${sayCmd(c)}</span>`).join('')}</p>`;
  }

  function micButton(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const listening = mic === 'listening';
    const label = tr(listening ? 'Listening' : mic === 'unsupported' ? 'No mic' : mic === 'denied' || mic === 'error' ? 'Mic off' : 'Mic');
    return `<button class="btn v2-mic${listening ? ' is-listening' : ''}"${g('app:mic')}
      aria-label="${esc(tr('Microphone: {s}', { s: label }))}">${icon('mic')}<span>${esc(label)}</span></button>`;
  }

  // ---------------------------------------------------------------- top capsule (feedback + Undo) / quick-pick row (recovery)

  function topLayer(vm) {
    if (vm.recovery) {
      return `<div class="v2-pick" data-top="recovery">${recoveryBox(vm, { cls: 'v2-pick-box' })}</div>`;
    }
    if (vm.feedback) {
      return `<div class="v2-cap v2-cap--${esc(vm.feedback.kind)}" data-top="capsule">
        ${feedbackLine(vm, { cls: 'v2-cap-fb' })}${vm.canUndo ? undoButton(vm, { cls: 'v2-cap-undo' }) : ''}${countdownBar(vm, { cls: 'v2-cap-count' })}</div>`;
    }
    return '';
  }

  // ---------------------------------------------------------------- Home: sectioned by difficulty

  function pill(p, state) {
    const on = state.filter === p.filter;
    const text = p.filter === 'saved' ? tr('Saved ({n})', { n: state.saved.length }) : tr(p.label);
    return `<button class="btn v2-pill v2-pill--${p.filter}${on ? ' is-on' : ''}"${g('SET_FILTER', { filter: p.filter })}
      aria-pressed="${on}">${p.filter === 'saved' ? icon('star') : ''}${p.dots ? dotsHtml(p.dots) : ''}<span>${esc(text)}</span></button>`;
  }

  function card(r, state) {
    const saved = state.saved.includes(r.id);
    const min = tr('{m} min', { m: r.minutes });
    return `<button class="v2-card-r"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${esc(min)}, ${esc(r.difficulty)}${saved ? `, ${esc(tr('Saved'))}` : ''}">
      <span class="v2-card-img">${r.svg}</span>
      <span class="v2-card-txt">
        <span class="v2-card-name">${esc(r.name)}</span>
        <span class="v2-card-meta">${icon('timer')}${esc(min)}${saved ? `${icon('star', 'v2-star')}` : ''}</span>
        ${difficultyBadge(r)}
      </span>
    </button>`;
  }

  function tier(group, state, single) {
    const d = group.difficulty;
    const focused = state.filter === d.id;
    const range = group.minMinutes === group.maxMinutes ? tr('{m} min', { m: group.minMinutes }) : tr('{a}–{b} min', { a: group.minMinutes, b: group.maxMinutes });
    const go = focused ? tr('Show all levels') : tr('Only this level');
    return `<div class="v2-tier v2-tier--${d.id}${single ? ' is-single' : ''}" style="--d-bg:${d.bg};--d-fg:${d.fg}">
      <button class="v2-level"${g('SET_FILTER', { filter: focused ? 'all' : d.id }, { key: `level:${d.id}` })} aria-pressed="${focused}"
        aria-label="${esc(tr(d.label))} · ${esc(range)} · ${esc(go)}">
        <span class="v2-level-dots">${dotsHtml(d.filled)}</span>
        <span class="v2-level-name">${esc(tr(d.label))}</span>
        <span class="v2-level-range">${esc(range)}</span>
        <span class="v2-level-n">${esc(tr('{n} dishes', { n: group.recipes.length }))}</span>
        <span class="v2-level-go">${esc(go)}${icon(focused ? 'left' : 'right')}</span>
      </button>
      ${group.recipes.map((r) => card(r, state)).join('')}
    </div>`;
  }

  function home(state, vm) {
    const groups = groupByDifficulty(vm.visibleRecipes).filter((gr) => gr.recipes.length);
    const what = state.query ? tr('matching “{q}”', { q: esc(state.query) }) : '';
    const empty = `<div class="v2-empty"><p class="v2-empty-title">${state.query ? tr('No recipes matching “{q}”.', { q: esc(state.query) })
      : esc(tr(state.filter === 'saved' ? 'No recipes saved yet.' : 'No recipes in this filter.'))}</p>
      <p>${esc(tr('Select “All” or say “Show all”. Saved recipes appear here after you say “Save” on a recipe.'))}</p></div>`;
    return `<section class="v2-home" aria-label="${esc(tr('Home'))}">
      ${topLayer(vm)}
      <header class="v2-head">
        <h1>${esc(tr('Cook by difficulty'))}</h1>
        <form class="v2-search" role="search" data-search-form>
          ${icon('search')}<input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="${esc(tr('Search dishes…'))}" aria-label="${esc(tr('Search recipes'))}">
        </form>
        ${micButton(vm)}
        ${timersTray(vm, 1)}
      </header>
      <div class="v2-pills" role="group" aria-label="${esc(tr('Filter recipes'))}">
        ${PILLS.map((p) => pill(p, state)).join('')}
        ${state.query ? `<button class="btn v2-pill v2-pill-q"${g('SEARCH', { query: '' })}>${icon('close')}“${esc(state.query)}”</button>` : ''}
        <span class="v2-count">${tr('{a} of {b}', { a: vm.visibleRecipes.length, b: RECIPES.length })}${what ? ` · ${what}` : ''}</span>
      </div>
      <div class="v2-ladder rows-${groups.length}">${groups.length ? groups.map((gr) => tier(gr, state, groups.length === 1)).join('') : empty}</div>
      ${sayLine('home')}
    </section>`;
  }

  // ---------------------------------------------------------------- Overview: 42 / 58 + prep checklist

  function overview(state, vm) {
    const r = vm.recipe;
    const done = checked.get(r.id) ?? new Set();
    const nDone = r.ingredients.filter((i) => done.has(i.name)).length;
    const items = r.ingredients.map((i) => {
      const on = done.has(i.name);
      return `<li><button class="v2-check${on ? ' is-on' : ''}"${g('ui:check', { name: i.name }, { dwell: 600, key: `chk:${r.id}:${i.name}` })}
        aria-pressed="${on}" aria-label="${esc(i.name)}, ${esc(i.qty)}: ${esc(tr(on ? 'ready' : 'not ready'))}">
        <span class="v2-box" aria-hidden="true">${on ? icon('check') : ''}</span>
        <span class="v2-check-name">${esc(i.name)}</span><span class="v2-check-qty">${esc(i.qty)}</span></button></li>`;
    }).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v2-num">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
    return `<section class="v2-overview" aria-label="${esc(tr('Recipe overview'))}">
      ${topLayer(vm)}
      <header class="v2-ov-bar">
        <button class="btn v2-back"${g('BACK')}>${icon('left')}${esc(tr('Recipes'))}</button>
        <span class="v2-crumb">${difficultyBadge(r)}<i>/</i>${esc(r.name)}</span>
        ${timersTray(vm, 1)}
      </header>
      <div class="v2-ov-body">
        <div class="v2-ov-left">
          <div class="v2-ov-img">${r.svg}</div>
          <p class="v2-ov-meta">${icon('timer')}${esc(tr('{m} min', { m: r.minutes }))}<i>·</i>${esc(tr('{s} servings', { s: r.servings }))}<i>·</i>${difficultyBadge(r)}</p>
          <h1 class="v2-ov-title">${esc(r.name)}</h1>
          <div class="v2-ov-actions">
            <button class="btn v2-save${vm.isSaved ? ' is-on' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">
              ${icon(vm.isSaved ? 'check' : 'star')}${esc(tr(vm.isSaved ? 'Saved' : 'Save'))}</button>
            <button class="btn v2-start"${g('START_COOKING')}>${esc(tr('Start cooking'))}${icon('right')}</button>
          </div>
        </div>
        <div class="v2-ov-right">
          <section class="v2-prep" aria-label="${esc(tr('Prep checklist'))}">
            <header class="v2-sec-h"><h2>${esc(tr('Prep checklist'))}</h2>
              <span class="v2-prep-count${nDone === r.ingredients.length ? ' is-all' : ''}">${esc(tr('{a} / {b} ready', { a: nDone, b: r.ingredients.length }))}</span>
              ${readIngredientsButton({ cls: 'v2-read-all', all: true })}</header>
            <ul class="v2-checks">${items}</ul>
            <p class="v2-prep-note">${icon('check')}${esc(tr('Ticks carry into the cooking drawer'))}</p>
          </section>
          <section class="v2-preview" aria-label="${esc(tr('Method preview'))}">
            <header class="v2-sec-h"><h2>${esc(tr('The method'))}</h2><span class="v2-prep-count">${esc(tr('{n} steps', { n: r.steps.length }))}</span></header>
            <ol class="v2-steps" data-preview>${steps}</ol>
            <p class="v2-more" data-preview-more hidden></p>
          </section>
        </div>
      </div>
      ${sayLine('overview')}
    </section>`;
  }

  /** Show as many whole method steps as fit; never cut a line. */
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
      more.textContent = tr('+ {n} more — one at a time in cooking mode', { n: lis.length - shown });
    }
  }

  /** Keep each voice hint line on one line: drop the phrases that wrap. */
  function fitSay() {
    for (const p of root.querySelectorAll('[data-say-fit]')) {
      const items = [...p.querySelectorAll('.v2-say-cmd')];
      items.forEach((i) => { i.hidden = false; });
      let n = items.length;
      while (n > 1 && p.scrollHeight > p.clientHeight + 1) items[--n].hidden = true;
    }
  }

  // ---------------------------------------------------------------- Focus

  function segments(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const st = vm.completed || i < vm.stepIndex ? 'done' : i === vm.stepIndex ? 'now' : 'todo';
      s += `<button class="v2-seg is-${st}"${g('app:step', { index: i }, { key: `seg:${i}` })}
        aria-label="${esc(tr('Go to step {n}', { n: i + 1 }))}"${st === 'now' ? ' aria-current="step"' : ''}>
        <span class="v2-seg-bar" aria-hidden="true"></span><span class="v2-seg-n">${st === 'done' ? icon('check') : ''}${i + 1}</span></button>`;
    }
    return `<nav class="v2-segs" aria-label="${esc(tr('Steps'))}">${s}</nav>`;
  }

  function drawer(state, vm) {
    if (!state.ingredientsOpen || vm.timersOpen) return '';
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const done = checked.get(vm.recipe.id) ?? new Set();
    const items = vm.recipe.ingredients.map((i) => `<li class="${here.has(i.name) ? 'is-now' : ''}${done.has(i.name) ? ' is-ready' : ''}">
        <span class="v2-dr-name">${done.has(i.name) ? icon('check', 'v2-dr-ok') : '<i class="v2-dr-box"></i>'}${esc(i.name)}</span><span class="v2-dr-qty">${esc(i.qty)}</span></li>`).join('');
    const nDone = vm.recipe.ingredients.filter((i) => done.has(i.name)).length;
    return `<aside class="drawer v2-drawer" aria-label="${esc(tr('Ingredients'))}">
      <header class="v2-dr-head"><h2>${esc(tr('Ingredients'))}</h2>
        <button class="btn v2-dr-close"${g('CLOSE_INGREDIENTS')} aria-label="${esc(tr('Close ingredients'))}">${icon('close')}</button></header>
      <ul>${items}</ul>
      <p class="v2-dr-note"><span>${here.size ? `<i></i>${esc(tr('Needed for this step'))}` : esc(tr('No new ingredients for this step'))}</span>
        <span>${icon('check')}${esc(tr('{a} / {b} ready', { a: nDone, b: vm.recipe.ingredients.length }))}</span></p>
    </aside>`;
  }

  function stepTimerLabel(vm) {
    return `${vm.recipe.nameEn ?? vm.recipe.name} · Step ${vm.stepNumber}`; // canonical English (matches voice timers)
  }

  /** Right half of the work band: the inline timer card (direct controls, no popup). */
  function timerCard(vm) {
    if (vm.timersOpen) return '';
    const ts = vm.activeTimers;
    const sec = vm.step.timerSec;
    const label = stepTimerLabel(vm);
    const stepRunning = sec && ts.some((tm) => tm.label === label && !tm.done);
    const manage = `<button class="btn v2-tc-all"${g('TOGGLE_TIMER_PANEL')} aria-expanded="false">${icon('timer')}<span>${esc(tr(ts.length > 1 ? 'All' : ts.length ? 'All timers' : 'New timer'))}</span></button>`;
    let body;
    if (ts.length) {
      body = pager.list(ts, { per: 1, cls: 'v2-tc-list', row: { minus: false } });
    } else if (sec && !stepRunning) {
      body = `<button class="btn v2-tc-start"${g('TIMER_ADD', { durationMs: sec * 1000, label })}>${icon('timer')}<span>${esc(tr('Start {d} timer', { d: formatDuration(sec * 1000) }))}</span></button>`;
    } else {
      body = `<p class="v2-tc-empty">${esc(tr('No timing on this step'))}</p>`;
    }
    return `<div class="v2-tcard${ts.length ? '' : ' is-empty'}">
      <div class="v2-tc-head"><span class="v2-band-h">${esc(tr('Timers'))}${ts.length ? ` <b>${ts.length}</b>` : ''}</span>${pager.nav({ cls: 'v2-tc-nav', extra: manage })}</div>
      ${body}
    </div>`;
  }

  /** The timer card expanded upward ("All timers"): new 1/3/5 min, every timer with all controls, cancel all. */
  function timerSheet(vm) {
    if (!vm.timersOpen) return '';
    const ts = vm.activeTimers;
    const live = ts.filter((tm) => !tm.done).length;
    const cancelAll = live >= 2 ? `<button class="btn v2-cancel-all"${g('TIMER_CANCEL_ALL')}>${icon('close')}<span>${esc(tr('Cancel all timers'))}</span></button>` : '';
    return `<aside class="v2-tsheet" aria-label="${esc(tr('Timers'))}">
      <div class="v2-ts-head">${timerQuickAdd({ cls: 'v2-quick', label: '' })}
        <button class="btn v2-ts-close"${g('CLOSE_TIMER_PANEL')} aria-label="${esc(tr('Close timers'))}">${icon('close')}</button></div>
      ${ts.length ? pager.list(ts, { per: 3, cls: 'v2-ts-list' }) : `<p class="v2-tc-empty">${icon('timer')}${esc(tr('No active timers'))}</p>`}
      ${pager.nav({ cls: 'v2-ts-nav', extra: cancelAll })}
    </aside>`;
  }

  function ttsBtn(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v2-util-btn"${g('TTS_REPEAT')}>${icon('repeat')}${esc(tr('Repeat'))}</button>`;
    if (st === 'paused') return `<button class="btn v2-util-btn"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`;
    if (st === 'muted') return `<button class="btn v2-util-btn"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}${esc(tr('Unmute'))}</button>`;
    return `<button class="btn v2-util-btn"${g('TTS_PLAY')}>${icon('speaker')}${esc(tr('Read step'))}</button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const pct = Math.round(vm.fontScale * 100);
    const open = state.ingredientsOpen;
    const tags = vm.stepIngredients.map((i) => `<span class="v2-tag">${esc(i.name)}${i.qty ? ` <b>${esc(i.qty)}</b>` : ''}</span>`).join('');
    const sheet = vm.timersOpen;
    const cls = `${open && !sheet ? ' has-drawer' : ''}${sheet ? ' has-sheet' : ''}`;
    return `<section class="v2-focus" aria-label="${esc(tr('Cooking focus mode'))}">
      ${topLayer(vm)}
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')} aria-label="${esc(tr('Exit cooking mode to the overview'))}">${icon('close')}${esc(tr('Exit'))}</button>
        ${segments(vm)}
        <span class="v2-top-count"><b>${vm.stepNumber}</b>/${vm.stepCount}</span>
      </header>
      <div class="v2-main">
        <button class="btn v2-rail v2-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'} aria-label="${esc(tr('Previous step'))}">
          ${icon('left')}<span>${esc(tr('Prev'))}</span></button>
        <article class="v2-card${cls}" style="--font-scale:${vm.fontScale}">
          <header class="v2-card-head"><span class="v2-numeral">${vm.stepNumber}</span>
            <span class="v2-card-kicker">${esc(tr('Step {n} of {total}', { n: vm.stepNumber, total: vm.stepCount }))}<br><b>${esc(vm.recipe.name)}</b></span>
            ${difficultyBadge(vm.recipe, { cls: 'v2-card-diff' })}</header>
          <div class="v2-mid">
            ${drawer(state, vm)}
            <div class="v2-step-body step-scroll" tabindex="0"><p class="v2-step-text">${esc(vm.step.text)}</p></div>
            <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
          </div>
          <footer class="v2-band">
            <div class="v2-band-ing">
              <div class="v2-band-tags"><span class="v2-band-h">${esc(tr('This step'))}</span>${tags || `<span class="v2-band-none">${esc(tr('No ingredients — technique only'))}</span>`}</div>
              <div class="v2-band-btns">
                <button class="btn v2-ing${open ? ' is-on' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="${open}">${icon(open ? 'close' : 'list')}<span>${esc(tr('Ingredients'))}</span></button>
                ${readIngredientsButton({ cls: 'v2-read-step' })}
              </div>
            </div>
            ${timerCard(vm)}
          </footer>
          ${timerSheet(vm)}
        </article>
        <button class="btn v2-rail v2-next"${g('NEXT_STEP')} aria-label="${esc(tr(vm.isLastStep ? 'Finish recipe' : 'Next step'))}">
          ${icon(vm.isLastStep ? 'check' : 'right')}<span>${esc(tr(vm.isLastStep ? 'Finish' : 'Next'))}</span></button>
      </div>
      <footer class="v2-util">
        ${ttsBtn(vm)}
        <div class="v2-size" role="group" aria-label="${esc(tr('Text size'))}">
          <button class="btn v2-size-btn"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Smaller text'))}">A−</button>
          <span class="v2-size-pct">${pct}%</span>
          <button class="btn v2-size-btn"${g('FONT_UP')}${state.fontLevel >= FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Bigger text'))}">A+</button>
        </div>
        ${sayLine('focus')}
      </footer>
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v2-focus v2-closure-screen" aria-label="${esc(tr('Recipe complete'))}">
      ${topLayer(vm)}
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')}>${icon('close')}${esc(tr('Exit'))}</button>
        ${segments(vm)}
        ${timersTray(vm, 1)}
      </header>
      <article class="v2-closure">
        <div class="v2-closure-img">${vm.recipe.svg}</div>
        <div class="v2-closure-txt">
          <span class="v2-kicker">${esc(tr('All {n} steps done', { n: vm.stepCount }))}</span>
          <h1>${tr('Bon appétit — your {name} is ready.', { name: esc(vm.recipe.name) })}</h1>
          <p>${esc(tr('Plate it while it is hot. Say “Exit” for the overview or “Go back” to see the last step again.'))}</p>
          <div class="v2-closure-actions">
            <button class="btn v2-start"${g('EXIT_FOCUS')}>${esc(tr('Back to overview'))}${icon('right')}</button>
            <button class="btn v2-util-btn"${g('PREV_STEP')}>${icon('left')}${esc(tr('Last step'))}</button>
            <button class="btn v2-util-btn"${g('GO_HOME')}>${icon('home')}${esc(tr('All recipes'))}</button>
          </div>
        </div>
      </article>
      ${sayLine('focus')}
    </section>`;
  }

  // ---------------------------------------------------------------- render

  function structuralKey(state, vm) {
    return JSON.stringify([
      state.screen, state.recipeId, state.stepIndex, state.completed, state.ingredientsOpen, vm.timersOpen, state.fontLevel,
      state.saved, state.query, state.filter, state.tts.status, checkVersion,
      vm.activeTimers.map((tm) => [tm.id, tm.done, tm.paused, tm.label]),
      vm.app?.mic, recoveryKey(vm),
    ]);
  }

  function render(state, vm) {
    last = { state, vm };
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

  // view-local interactions: typed search + prep checklist (mouse, dwell and grab all arrive as click)
  function onSubmit(e) {
    const form = e.target.closest('[data-search-form]');
    if (!form) return;
    e.preventDefault();
    dispatch({ type: 'SEARCH', query: form.q.value });
  }
  function onClick(e) {
    const el = e.target.closest?.('[data-gesture="ui:check"]');
    if (!el || !last?.state.recipeId) return;
    let name = '';
    try { name = JSON.parse(el.dataset.args).name; } catch { return; }
    const id = last.state.recipeId;
    const set = checked.get(id) ?? new Set();
    if (set.has(name)) set.delete(name); else set.add(name);
    checked.set(id, set);
    checkVersion++;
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
    root.classList.remove('v2');
    root.innerHTML = '';
  }

  // ownsFeedback: feedback, Undo and recovery live in the top capsule / quick-pick row,
  // so app.js keeps the shell badge (#toast) hidden (edge glow still flashes).
  return { render, destroy, ownsFeedback: true };
}
