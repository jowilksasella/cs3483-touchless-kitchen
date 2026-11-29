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
  const { esc, icon, gestureAttrs: g, formatClock, formatDuration, COMMANDS_BY_SCREEN, RECIPES, FONT_LEVELS } = helpers;
  let lastKey = null;
  let last = null; // {state, vm} for local re-renders
  const checked = new Map(); // recipeId -> Set(ingredient name)  (view-local prep checklist)
  let checkVersion = 0;
  const stepScroll = createStepScroll(root, { body: '.v2-step-body', host: '.v2-card' });

  root.classList.add('v2');

  // ---------------------------------------------------------------- shared pieces

  function shortLabel(label) {
    const m = /Step (\d+)/.exec(label);
    return m ? `Step ${m[1]}` : label.replace(/ timer$/i, '');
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
    const verb = t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause';
    const text = t.done ? 'Done' : formatClock(t.remainingMs);
    return `<button class="btn v2-timer is-${st}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        title="${esc(t.label)} — ${verb}" aria-label="${esc(t.label)}: ${esc(text)}. ${verb}">
      ${icon(t.done ? 'check' : t.paused ? 'pause' : 'timer')}
      <span class="v2-timer-txt"><span class="v2-timer-name">${esc(timerName(t))}</span>
      <span class="v2-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span></span>
    </button>`;
  }

  function timers(vm, max = 2) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    const more = ts.length > max ? `<span class="v2-timer-more">+${ts.length - max} more</span>` : '';
    return `<div class="v2-timers">${ts.slice(0, max).map(timerPill).join('')}${more}</div>`;
  }

  function sayLine(screen, lead) {
    const cmds = COMMANDS_BY_SCREEN[screen] ?? [];
    return `<p class="v2-say"><span class="v2-say-lead">${icon('mic')}${esc(lead)}</span>
      ${cmds.map((c) => `<span class="v2-say-cmd">${esc(c)}</span>`).join('<span class="v2-say-dot" aria-hidden="true">·</span>')}</p>`;
  }

  function micState(vm) {
    const mic = vm.app?.mic ?? 'idle';
    if (mic === 'listening') return { cls: 'is-listening', label: 'Listening', sub: 'Speak any command below' };
    if (mic === 'unsupported') return { cls: 'is-off', label: 'Voice needs Chrome', sub: 'Use gestures or the mouse' };
    if (mic === 'denied') return { cls: 'is-off', label: 'Mic blocked', sub: 'Allow the microphone in Chrome' };
    if (mic === 'error') return { cls: 'is-off', label: 'Mic unavailable', sub: 'Select to try again' };
    return { cls: 'is-idle', label: 'Mic off', sub: 'Select to start listening' };
  }

  function heardText(vm) {
    return vm.app?.heard ? `“${vm.app.heard}”` : 'Nothing yet';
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
        ${ico ? icon(ico) : ''}${esc(label)}<span class="v2-pill-n">${counts[filter]}</span></button>`;
    };
    const list = vm.visibleRecipes;
    const [feat, ...rest] = list;
    const featured = feat ? `<button class="v2-feature"${g('OPEN_RECIPE', { id: feat.id })}
        aria-label="${esc(feat.name)}, ${feat.minutes} minutes${state.saved.includes(feat.id) ? ', saved' : ''}">
        <span class="v2-feature-img">${feat.svg}</span>
        <span class="v2-feature-txt">
          <span class="v2-kicker">${esc(SERIF_KICKERS[state.filter === 'all' && !state.query ? 0 : 1])} · ${feat.minutes} min${state.saved.includes(feat.id) ? ' · Saved' : ''}</span>
          <span class="v2-feature-name">${esc(feat.name)}</span>
          <span class="v2-feature-dek">${feat.ingredients.length} ingredients · ${feat.steps.length} steps · ${esc(feat.difficulty)}</span>
        </span>
      </button>` : '';
    const rows = rest.map((r) => `<button class="v2-row"${g('OPEN_RECIPE', { id: r.id })}
        aria-label="${esc(r.name)}, ${r.minutes} minutes${state.saved.includes(r.id) ? ', saved' : ''}">
        <span class="v2-row-img">${r.svg}</span>
        <span class="v2-row-txt"><span class="v2-row-name">${esc(r.name)}</span>
        <span class="v2-row-meta">${r.minutes} min · ${esc(r.difficulty)}${state.saved.includes(r.id) ? ` · ${icon('star', 'v2-star')}Saved` : ''}</span></span>
      </button>`).join('');
    const emptyWhat = state.query ? `matching “${esc(state.query)}”` : state.filter === 'saved' ? 'saved yet' : 'in this filter';
    const empty = `<div class="v2-empty"><p class="v2-empty-title">No recipes ${emptyWhat}.</p>
      <p>Select “All” or say “Show all”. Saved recipes appear here after you say “Save” on a recipe.</p></div>`;
    const ms = micState(vm);
    const cmds = COMMANDS_BY_SCREEN.home ?? [];
    return `<section class="v2-home" aria-label="Home">
      <header class="v2-mast">
        <div class="v2-mast-txt"><span class="v2-kicker">Touchless Kitchen · Recipe journal</span>
          <h1>What shall we cook today?</h1></div>
        ${timers(vm, 2)}
      </header>
      <div class="v2-pills" role="toolbar" aria-label="Filter recipes">
        ${pill('all', 'All')}${pill('quick', 'Quick ≤ 15 min', 'timer')}${pill('saved', 'Saved', 'star')}
        ${state.query ? `<button class="btn v2-pill v2-pill-q"${g('SEARCH', { query: '' })}>${icon('close')}“${esc(state.query)}”</button>` : ''}
        <form class="v2-search" role="search" data-search-form>
          ${icon('search')}<input type="search" name="q" value="${esc(state.query)}" autocomplete="off"
            placeholder="Search dishes…" aria-label="Search recipes">
        </form>
      </div>
      <div class="v2-home-body${list.length ? '' : ' is-empty'}${rest.length ? '' : ' no-rest'}">
        ${list.length ? `${featured}<div class="v2-list">${rows}</div>` : empty}
        <aside class="v2-voice ${ms.cls}" aria-label="Voice">
          <button class="btn v2-mic"${g('app:mic')} aria-label="Microphone: ${esc(ms.label)}">
            ${icon('mic')}<span>${esc(ms.label)}</span></button>
          <div class="v2-wave" aria-hidden="true">${'<i></i>'.repeat(9)}</div>
          <p class="v2-voice-sub">${esc(ms.sub)}</p>
          <div class="v2-heard"><span class="v2-voice-h">Last heard</span>
            <q class="v2-heard-txt${vm.app?.heardInterim ? ' is-interim' : ''}" data-heard>${esc(heardText(vm))}</q></div>
          <div class="v2-try"><span class="v2-voice-h">Try saying</span>
            <ul>${cmds.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>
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
        aria-pressed="${on}" aria-label="${esc(i.name)}, ${esc(i.qty)}: ${on ? 'ready' : 'not ready'}">
        <span class="v2-box" aria-hidden="true">${on ? icon('check') : ''}</span>
        <span class="v2-check-name">${esc(i.name)}</span><span class="v2-check-qty">${esc(i.qty)}</span></button></li>`;
    }).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v2-num">${i + 1}</span><span>${esc(s.text)}</span></li>`).join('');
    return `<section class="v2-overview" aria-label="Recipe overview">
      <header class="v2-ov-bar">
        <button class="btn v2-back"${g('BACK')}>${icon('left')}Recipes</button>
        <span class="v2-crumb">Recipe journal <i>/</i> ${esc(r.name)}</span>
        ${timers(vm, 1)}
      </header>
      <div class="v2-ov-body">
        <div class="v2-ov-left">
          <div class="v2-ov-img">${r.svg}</div>
          <span class="v2-kicker">${r.minutes} min · ${r.servings} servings · ${esc(r.difficulty)}</span>
          <h1 class="v2-ov-title">${esc(r.name)}</h1>
          <div class="v2-ov-actions">
            <button class="btn v2-save${vm.isSaved ? ' is-on' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">
              ${icon(vm.isSaved ? 'check' : 'star')}${vm.isSaved ? 'Saved' : 'Save'}</button>
            <button class="btn v2-start"${g('START_COOKING')}>Start cooking${icon('right')}</button>
          </div>
        </div>
        <div class="v2-ov-right">
          <section class="v2-prep" aria-label="Prep checklist">
            <header class="v2-sec-h"><h2>Prep checklist</h2>
              <span class="v2-prep-count${nDone === r.ingredients.length ? ' is-all' : ''}">${nDone} / ${r.ingredients.length} ready</span></header>
            <ul class="v2-checks">${items}</ul>
          </section>
          <section class="v2-preview" aria-label="Method preview">
            <header class="v2-sec-h"><h2>The method</h2><span class="v2-prep-count">${r.steps.length} steps</span></header>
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
      more.textContent = `+ ${lis.length - shown} more — one at a time in cooking mode`;
    }
  }

  // ---------------------------------------------------------------- Focus

  function segments(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const st = vm.completed || i < vm.stepIndex ? 'done' : i === vm.stepIndex ? 'now' : 'todo';
      s += `<button class="v2-seg is-${st}"${g('app:step', { index: i }, { key: `seg:${i}` })}
        aria-label="Go to step ${i + 1}${st === 'now' ? ' (current)' : ''}"${st === 'now' ? ' aria-current="step"' : ''}>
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
    return `<aside class="drawer v2-drawer" aria-label="Ingredients">
      <header class="v2-dr-head"><h2>Ingredients</h2>
        <button class="btn v2-dr-close"${g('CLOSE_INGREDIENTS')} aria-label="Close ingredients">${icon('close')}Close</button></header>
      <ul>${items}</ul>
      <p class="v2-dr-note">${here.size ? '<i></i>Needed for this step' : ''}</p>
    </aside>`;
  }

  function ttsBtn(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v2-util-btn"${g('TTS_PAUSE')}>${icon('pause')}Pause reading</button>`;
    if (st === 'paused') return `<button class="btn v2-util-btn"${g('TTS_RESUME')}>${icon('play')}Resume</button>`;
    if (st === 'muted') return `<button class="btn v2-util-btn"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}Unmute</button>`;
    return `<button class="btn v2-util-btn"${g('TTS_PLAY')}>${icon('speaker')}Read aloud</button>`;
  }

  function capsule(vm) {
    const step = vm.step;
    if (!step.timerSec) return `<div class="v2-capsule is-none">${icon('timer')}<span>No timing on this step</span></div>`;
    const label = `${vm.recipe.name} · Step ${vm.stepNumber}`;
    const running = vm.activeTimers.find((t) => t.label === label && t.durationMs === step.timerSec * 1000 && !t.done);
    const dur = esc(formatDuration(step.timerSec * 1000));
    if (running) {
      return `<div class="v2-capsule is-running">${icon('timer')}<span>${dur} timer</span>
        <b data-timer-clock="${esc(running.id)}">${esc(formatClock(running.remainingMs))}</b></div>`;
    }
    return `<button class="btn v2-capsule is-ready"${g('TIMER_ADD', { durationMs: step.timerSec * 1000, label })}>
      ${icon('timer')}<span>${dur}</span><b>Start timer</b></button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const pct = Math.round(vm.fontScale * 100);
    const open = state.ingredientsOpen;
    const tags = vm.stepIngredients.map((i) => `<span class="v2-tag">${esc(i.name)}${i.qty ? ` <b>${esc(i.qty)}</b>` : ''}</span>`).join('');
    return `<section class="v2-focus" aria-label="Cooking focus mode">
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')} aria-label="Exit cooking mode to the overview">${icon('close')}Exit</button>
        ${segments(vm)}
        ${timers(vm, 1)}
      </header>
      <div class="v2-main">
        <button class="btn v2-rail v2-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'} aria-label="Previous step">
          ${icon('left')}<span>Prev</span></button>
        <div class="v2-stage${open ? ' has-drawer' : ''}">
          <article class="v2-card" style="--font-scale:${vm.fontScale}">
            <header class="v2-card-head"><span class="v2-numeral">${vm.stepNumber}</span>
              <span class="v2-card-kicker">Step ${vm.stepNumber} of ${vm.stepCount}<br><b>${esc(vm.recipe.name)}</b></span></header>
            <div class="v2-step-body step-scroll" tabindex="0"><p class="v2-step-text">${esc(vm.step.text)}</p></div>
            <span class="step-more">More below ${icon('right')}</span>
            <footer class="v2-band">
              <div class="v2-band-ings"><span class="v2-band-h">This step</span>${tags || '<span class="v2-band-none">No ingredients — technique only</span>'}</div>
              ${capsule(vm)}
            </footer>
          </article>
          ${drawer(state, vm)}
        </div>
        <button class="btn v2-rail v2-next"${g('NEXT_STEP')} aria-label="${vm.isLastStep ? 'Finish recipe' : 'Next step'}">
          ${icon(vm.isLastStep ? 'check' : 'right')}<span>${vm.isLastStep ? 'Finish' : 'Next'}</span></button>
      </div>
      <footer class="v2-util">
        <button class="btn v2-util-btn v2-ing${open ? ' is-on' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="${open}">
          ${icon(open ? 'close' : 'list')}Ingredients</button>
        ${ttsBtn(vm)}
        ${vm.tts.status === 'speaking' || vm.tts.status === 'paused' ? `<button class="btn v2-util-btn"${g('TTS_REPEAT')}>${icon('repeat')}Repeat</button>` : ''}
        <div class="v2-size" role="group" aria-label="Text size">
          <button class="btn v2-size-btn"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="Smaller text">A−</button>
          <span class="v2-size-pct">${pct}%</span>
          <button class="btn v2-size-btn"${g('FONT_UP')}${state.fontLevel >= FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="Bigger text">A+</button>
        </div>
        ${sayLine('focus', 'Say')}
      </footer>
    </section>`;
  }

  function closure(state, vm) {
    return `<section class="v2-focus v2-closure-screen" aria-label="Recipe complete">
      <header class="v2-top">
        <button class="btn v2-exit"${g('EXIT_FOCUS')}>${icon('close')}Exit</button>
        ${segments(vm)}
        ${timers(vm, 2)}
      </header>
      <article class="v2-closure">
        <div class="v2-closure-img">${vm.recipe.svg}</div>
        <div class="v2-closure-txt">
          <span class="v2-kicker">All ${vm.stepCount} steps done</span>
          <h1>Bon appétit — your ${esc(vm.recipe.name)} is ready.</h1>
          <p>Plate it while it is hot. Say “Exit” for the overview or “Go back” to see the last step again.</p>
          <div class="v2-closure-actions">
            <button class="btn v2-start"${g('EXIT_FOCUS')}>Back to overview${icon('right')}</button>
            <button class="btn v2-util-btn"${g('PREV_STEP')}>${icon('left')}Last step</button>
            <button class="btn v2-util-btn"${g('GO_HOME')}>${icon('home')}All recipes</button>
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
      const text = t.done ? 'Done' : formatClock(t.remainingMs);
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
