// Variant 2 — "Culinary Editorial Flow".
//
// Same engines and view contract as Variant 1 (HANDOFF ADR 17/18); what differs
// is STRUCTURE, not colour:
//   Home     : filter pills on top (All / Quick / Saved) + editorial layout
//              (one large featured card + a 2-column list) + a right-hand VOICE
//              column (mic state, live listening bars, last heard, "try saying").
//   Overview : asymmetric 42 / 58 split — picture, meta, Save / Start on the left;
//              a checkable Prep Checklist + method preview on the right.
//   Focus    : continuous segmented progress bar on top (each segment = a
//              target that jumps to that step), Prev / Next as tall page-turn
//              rails flanking the card, a bottom "this step" band with the time
//              capsule, frosted Ingredients drawer sliding in from the LEFT over
//              the card (the card pads instead of shrinking the text).
//   Feedback : soft perimeter glow + slide-in capsule at the TOP (css).

import { createStepScroll } from './step_scroll.js';

const SERIF_KICKERS = ['Tonight', 'Featured'];

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, formatDuration, COMMANDS_BY_SCREEN, RECIPES, FONT_LEVELS, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  let last = null; // {state, vm} for local re-renders
  const checked = new Map(); // recipeId -> Set(ingredient name)  (view-local prep checklist)
  let checkVersion = 0;
  const stepScroll = createStepScroll(root, { body: '.v2-step-body', host: '.v2-card' });

  root.classList.add('v2');

  // ---------------------------------------------------------------- shared pieces

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    return m ? tr('Step {n}', { n: m[1] }) : trLabel(label).replace(/ timer$/i, '').replace(/計時$/, '');
  }

  /** "5 min · Step 3" — the duration tells two timers of the same step apart. */
  function timerName(t) {
    const where = shortLabel(t.label);
    const dur = formatDuration(t.durationMs);
    return where.includes(dur) ? where : `${dur} · ${where}`;
  }

  function timerPill(t) {
    const st = t.done ? 'done' : t.paused ? 'paused' : 'running';
    const action = t.done ? 'TIMER_CANCEL' : t.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = tr(t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause');
    const text = t.done ? tr('Done') : formatClock(t.remainingMs);
    const label = trLabel(t.label);
    return `<button class="btn v2-timer is-${st}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        title="${esc(label)} — ${verb}" aria-label="${esc(label)}: ${esc(text)}. ${verb}">
      ${icon(t.done ? 'check' : t.paused ? 'pause' : 'timer')}
      <span class="v2-timer-txt"><span class="v2-timer-name">${esc(timerName(t))}</span>
      <span class="v2-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span></span>
    </button>`;
  }

  function timers(vm, max = 2) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    const more = ts.length > max ? `<span class="v2-timer-more">${esc(tr('+{n} more', { n: ts.length - max }))}</span>` : '';
    return `<div class="v2-timers">${ts.slice(0, max).map(timerPill).join('')}${more}</div>`;
  }

  function sayLine(screen, lead) {
    const cmds = COMMANDS_BY_SCREEN[screen] ?? [];
    return `<p class="v2-say"><span class="v2-say-lead">${icon('mic')}${esc(tr(lead))}</span>
      ${cmds.map((c) => `<span class="v2-say-cmd">${sayCmd(c)}</span>`).join('<span class="v2-say-dot" aria-hidden="true">·</span>')}</p>`;
  }

  function micState(vm) {
    const mic = vm.app?.mic ?? 'idle';
    const s = (cls, label, sub) => ({ cls, label: tr(label), sub: tr(sub) });
    if (mic === 'listening') return s('is-listening', 'Listening', 'Speak any command below');
    if (mic === 'unsupported') return s('is-off', 'Voice needs Chrome', 'Use gestures or the mouse');
    if (mic === 'denied') return s('is-off', 'Mic blocked', 'Allow the microphone in Chrome');
    if (mic === 'error') return s('is-off', 'Mic unavailable', 'Select to try again');
    return s('is-idle', 'Mic off', 'Select to start listening');
  }

  function heardText(vm) {
    return vm.app?.heard ? `“${vm.app.heard}”` : tr('Nothing yet');
  }

  // ---------------------------------------------------------------- Home

  function home(state, vm) {
    const counts = {
      all: RECIPES.length,
      quick: RECIPES.filter((r) => r.tags.includes('quick')).length,
      saved: state.saved.length,
    };
    const pill = (filter, label, ico) => {
      const on = state.filter === filter;
      return `<button class="btn v2-pill${on ? ' is-on' : ''}"${g('SET_FILTER', { filter })} aria-pressed="${on}">
        ${ico ? icon(ico) : ''}${esc(tr(label))}<span class="v2-pill-n">${counts[filter]}</span></button>`;
    };
    const list = vm.visibleRecipes;
    const [feat, ...rest] = list;
    const min = (m) => esc(tr('{m} min', { m }));
    const featured = feat ? `<button class="v2-feature"${g('OPEN_RECIPE', { id: feat.id })}
        aria-label="${esc(feat.name)}, ${min(feat.minutes)}${state.saved.includes(feat.id) ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v2-feature-img">${feat.svg}</span>
        <span class="v2-feature-txt">
          <span class="v2-kicker">${esc(tr(SERIF_KICKERS[state.filter === 'all' && !state.query ? 0 : 1]))} · ${min(feat.minutes)}${state.saved.includes(feat.id) ? ` · ${esc(tr('Saved'))}` : ''}</span>
          <span class="v2-feature-name">${esc(feat.name)}</span>
          <span class="v2-feature-dek">${esc(tr('{n} ingredients', { n: feat.ingredients.length }))} · ${esc(tr('{n} steps', { n: feat.steps.length }))} · ${esc(feat.difficulty)}</span>
        </span>
      </button>` : '';
    const rows = rest.map((r) => `<button class="v2-row"${g('OPEN_RECIPE', { id: r.id })}
        aria-label="${esc(r.name)}, ${min(r.minutes)}${state.saved.includes(r.id) ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v2-row-img">${r.svg}</span>
        <span class="v2-row-txt"><span class="v2-row-name">${esc(r.name)}</span>
        <span class="v2-row-meta">${min(r.minutes)} · ${esc(r.difficulty)}${state.saved.includes(r.id) ? ` · ${icon('star', 'v2-star')}${esc(tr('Saved'))}` : ''}</span></span>
      </button>`).join('');
    const emptyTitle = state.query ? tr('No recipes matching “{q}”.', { q: esc(state.query) })
      : esc(tr(state.filter === 'saved' ? 'No recipes saved yet.' : 'No recipes in this filter.'));
    const empty = `<div class="v2-empty"><p class="v2-empty-title">${emptyTitle}</p>
      <p>${esc(tr('Select “All” or say “Show all”. Saved recipes appear here after you say “Save” on a recipe.'))}</p></div>`;
    const ms = micState(vm);
    // zh: each phrase gets a gloss line, so the column fits one phrase fewer ("Bigger" is the A+ button anyway)
    const cmds = (COMMANDS_BY_SCREEN.home ?? []).filter((c) => !(helpers.isZh() && c === 'Bigger'));
    return `<section class="v2-home" aria-label="${esc(tr('Home'))}">
      <header class="v2-mast">
        <div class="v2-mast-txt"><span class="v2-kicker">${esc(tr('Touchless Kitchen · Recipe journal'))}</span>
          <h1>${esc(tr('What shall we cook today?'))}</h1></div>
        ${timers(vm, 2)}
      </header>
      <div class="v2-pills" role="toolbar" aria-label="${esc(tr('Filter recipes'))}">
        ${pill('all', 'All')}${pill('quick', 'Quick ≤ 15 min', 'timer')}${pill('saved', 'Saved', 'star')}
        ${state.query ? `<button class="btn v2-pill v2-pill-q"${g('SEARCH', { query: '' })}>${icon('close')}“${esc(state.query)}”</button>` : ''}
        <form class="v2-search" role="search" data-search-form>
          ${icon('search')}<input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="${esc(tr('Search dishes…'))}" aria-label="${esc(tr('Search recipes'))}">
        </form>
      </div>
      <div class="v2-home-body${list.length ? '' : ' is-empty'}${rest.length ? '' : ' no-rest'}">
        ${list.length ? `${featured}<div class="v2-list">${rows}</div>` : empty}
        <aside class="v2-voice ${ms.cls}" aria-label="${esc(tr('Voice'))}">
          <button class="btn v2-mic"${g('app:mic')} aria-label="${esc(tr('Microphone: {s}', { s: ms.label }))}">
            ${icon('mic')}<span>${esc(ms.label)}</span></button>
          <div class="v2-wave" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
          <p class="v2-voice-sub">${esc(ms.sub)}</p>
          <div class="v2-heard"><span class="v2-voice-h">${esc(tr('Last heard'))}</span>
            <q class="v2-heard-txt${vm.app?.heardInterim ? ' is-interim' : ''}" data-heard>${esc(heardText(vm))}</q></div>
          <div class="v2-try"><span class="v2-voice-h">${esc(tr('Try saying'))}</span>
            <ul>${cmds.map((c) => `<li>${sayCmd(c)}</li>`).join('')}</ul></div>
        </aside>
      </div>
    </section>`;
  }

  // ---------------------------------------------------------------- Overview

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
      <header class="v2-ov-bar">
        <button class="btn v2-back"${g('BACK')}>${icon('left')}${esc(tr('Recipes'))}</button>
        <span class="v2-crumb">${esc(tr('Recipe journal'))} <i>/</i> ${esc(r.name)}</span>
        ${timers(vm, 1)}
      </header>
      <div class="v2-ov-body">
        <div class="v2-ov-left">
          <div class="v2-ov-img">${r.svg}</div>
          <span class="v2-kicker">${esc(tr('{m} min', { m: r.minutes }))} · ${esc(tr('{s} servings', { s: r.servings }))} · ${esc(r.difficulty)}</span>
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
              <span class="v2-prep-count${nDone === r.ingredients.length ? ' is-all' : ''}">${esc(tr('{a} / {b} ready', { a: nDone, b: r.ingredients.length }))}</span></header>
            <ul class="v2-checks">${items}</ul>
          </section>
          <section class="v2-preview" aria-label="${esc(tr('Method preview'))}">
            <header class="v2-sec-h"><h2>${esc(tr('The method'))}</h2><span class="v2-prep-count">${esc(tr('{n} steps', { n: r.steps.length }))}</span></header>
            <ol class="v2-steps" data-preview>${steps}</ol>
            <p class="v2-more" data-preview-more hidden></p>
          </section>
        </div>
      </div>
      ${sayLine('overview', 'Say')}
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

  // ---------------------------------------------------------------- Focus

  function segments(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const st = vm.completed || i < vm.stepIndex ? 'done' : i === vm.stepIndex ? 'now' : 'todo';
      s += `<button class="v2-seg is-${st}"${g('app:step', { index: i }, { key: `seg:${i}` })}
        aria-label="${esc(tr('Go to step {n}', { n: i + 1 }))}"${st === 'now' ? ' aria-current="step"' : ''}>
        <span class="v2-seg-bar" aria-hidden="true"></span><span class="v2-seg-n">${st === 'done' ? icon('check') : ''}${i + 1}</span></button>`;
    }
    return `<nav class="v2-segs" aria-label="Steps">${s}</nav>`;
  }

  function drawer(state, vm) {
    if (!state.ingredientsOpen) return '';
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const done = checked.get(vm.recipe.id) ?? new Set();
    const items = vm.recipe.ingredients.map((i) => `<li class="${here.has(i.name) ? 'is-now' : ''}">
        <span class="v2-dr-name">${done.has(i.name) ? icon('check', 'v2-dr-ok') : ''}${esc(i.name)}</span><span class="v2-dr-qty">${esc(i.qty)}</span></li>`).join('');
    return `<aside class="drawer v2-drawer" aria-label="${esc(tr('Ingredients'))}">
      <header class="v2-dr-head"><h2>${esc(tr('Ingredients'))}</h2>
        <button class="btn v2-dr-close"${g('CLOSE_INGREDIENTS')} aria-label="${esc(tr('Close ingredients'))}">${icon('close')}${esc(tr('Close'))}</button></header>
      <ul>${items}</ul>
      <p class="v2-dr-note">${here.size ? `<i></i>${esc(tr('Needed for this step'))}` : ''}</p>
    </aside>`;
  }

  function ttsBtn(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v2-util-btn"${g('TTS_PAUSE')}>${icon('pause')}${esc(tr('Pause reading'))}</button>`;
    if (st === 'paused') return `<button class="btn v2-util-btn"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`;
    if (st === 'muted') return `<button class="btn v2-util-btn"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}${esc(tr('Unmute'))}</button>`;
    return `<button class="btn v2-util-btn"${g('TTS_PLAY')}>${icon('speaker')}${esc(tr('Read aloud'))}</button>`;
  }

  function capsule(vm) {
    const step = vm.step;
    if (!step.timerSec) return `<div class="v2-capsule is-none">${icon('timer')}<span>${esc(tr('No timing on this step'))}</span></div>`;
    const label = `${vm.recipe.nameEn ?? vm.recipe.name} · Step ${vm.stepNumber}`; // canonical English (matches voice timers)
    const running = vm.activeTimers.find((t) => t.label === label && t.durationMs === step.timerSec * 1000 && !t.done);
    const dur = esc(formatDuration(step.timerSec * 1000));
    if (running) {
      return `<div class="v2-capsule is-running">${icon('timer')}<span>${esc(tr('{d} timer', { d: formatDuration(step.timerSec * 1000) }))}</span>
        <b data-timer-clock="${esc(running.id)}">${esc(formatClock(running.remainingMs))}</b></div>`;
    }
    return `<button class="btn v2-capsule is-ready"${g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })}>
      ${icon('timer')}<span>${dur}</span><b>${esc(tr('Start timer'))}</b></button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const pct = Math.round(vm.fontScale * 100);
    const open = state.ingredientsOpen;
    const tags = vm.stepIngredients.map((i) => `<span class="v2-tag">${esc(i.name)}${i.qty ? ` <b>${esc(i.qty)}</b>` : ''}</span>`).join('');
    return `<section class="v2-focus" aria-label="${esc(tr('Cooking focus mode'))}">
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')} aria-label="${esc(tr('Exit cooking mode to the overview'))}">${icon('close')}${esc(tr('Exit'))}</button>
        ${segments(vm)}
        ${timers(vm, 1)}
      </header>
      <div class="v2-main">
        <button class="btn v2-rail v2-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'} aria-label="${esc(tr('Previous step'))}">
          ${icon('left')}<span>${esc(tr('Prev'))}</span></button>
        <div class="v2-stage${open ? ' has-drawer' : ''}">
          <article class="v2-card" style="--font-scale:${vm.fontScale}">
            <header class="v2-card-head"><span class="v2-numeral">${vm.stepNumber}</span>
              <span class="v2-card-kicker">${esc(tr('Step {n} of {total}', { n: vm.stepNumber, total: vm.stepCount }))}<br><b>${esc(vm.recipe.name)}</b></span></header>
            <div class="v2-step-body step-scroll" tabindex="0"><p class="v2-step-text">${esc(vm.step.text)}</p></div>
            <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
            <footer class="v2-band">
              <div class="v2-band-ings"><span class="v2-band-h">${esc(tr('This step'))}</span>${tags || `<span class="v2-band-none">${esc(tr('No ingredients — technique only'))}</span>`}</div>
              ${capsule(vm)}
            </footer>
          </article>
          ${drawer(state, vm)}
        </div>
        <button class="btn v2-rail v2-next"${g('NEXT_STEP')} aria-label="${esc(tr(vm.isLastStep ? 'Finish recipe' : 'Next step'))}">
          ${icon(vm.isLastStep ? 'check' : 'right')}<span>${esc(tr(vm.isLastStep ? 'Finish' : 'Next'))}</span></button>
      </div>
      <footer class="v2-util">
        <button class="btn v2-util-btn v2-ing${open ? ' is-on' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="${open}">
          ${icon(open ? 'close' : 'list')}${esc(tr('Ingredients'))}</button>
        ${ttsBtn(vm)}
        ${vm.tts.status === 'speaking' || vm.tts.status === 'paused' ? `<button class="btn v2-util-btn"${g('TTS_REPEAT')}>${icon('repeat')}${esc(tr('Repeat'))}</button>` : ''}
        <div class="v2-size" role="group" aria-label="${esc(tr('Text size'))}">
          <button class="btn v2-size-btn"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Smaller text'))}">A−</button>
          <span class="v2-size-pct">${pct}%</span>
          <button class="btn v2-size-btn"${g('FONT_UP')}${state.fontLevel >= FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Bigger text'))}">A+</button>
        </div>
        ${sayLine('focus', 'Say')}
      </footer>
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v2-focus v2-closure-screen" aria-label="${esc(tr('Recipe complete'))}">
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')}>${icon('close')}${esc(tr('Exit'))}</button>
        ${segments(vm)}
        ${timers(vm, 2)}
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
      ${sayLine('focus', 'Say')}
    </section>`;
  }

  // ---------------------------------------------------------------- render

  function structuralKey(state, vm) {
    return JSON.stringify([
      state.screen, state.recipeId, state.stepIndex, state.completed, state.ingredientsOpen, state.fontLevel,
      state.saved, state.query, state.filter, state.tts.status, checkVersion,
      vm.activeTimers.map((t) => [t.id, t.done, t.paused, t.label]),
      vm.app?.mic,
    ]);
  }

  function patch(vm) {
    for (const t of vm.activeTimers) {
      const text = t.done ? tr('Done') : formatClock(t.remainingMs);
      for (const el of root.querySelectorAll(`[data-timer-clock="${t.id}"]`)) if (el.textContent !== text) el.textContent = text;
    }
    const h = root.querySelector('[data-heard]');
    if (h) {
      const text = heardText(vm);
      if (h.textContent !== text) h.textContent = text;
      h.classList.toggle('is-interim', Boolean(vm.app?.heardInterim));
    }
  }

  function render(state, vm) {
    last = { state, vm };
    const key = structuralKey(state, vm);
    if (key === lastKey) { patch(vm); return; }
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
  const onResize = () => { if (root.dataset.screen === 'overview') fitPreview(); };
  root.addEventListener('submit', onSubmit);
  root.addEventListener('click', onClick);
  window.addEventListener('resize', onResize);

  function destroy() {
    stepScroll.destroy();
    root.removeEventListener('submit', onSubmit);
    root.removeEventListener('click', onClick);
    window.removeEventListener('resize', onResize);
    root.classList.remove('v2');
    root.innerHTML = '';
  }

  return { render, destroy };
}
