// Variant 3 — "High-Contrast Accessibility Studio".
//
// Same engines and view contract (HANDOFF ADR 17/18). Structural choices:
//   - A persistent LEFT RAIL on every screen (Home/Exit, Mic, Voice, A+, A−)
//     — the same five slots in the same place, so nothing has to be searched for.
//   - Every screen ends in a giant BOTTOM TRIGGER BAND (76 px tall, full width
//     segments: Fitts's law — big, at the edge, always in the same place).
//   - A persistent QUICK-REFERENCE STRIP of gestures + voice phrases above the
//     band (recognition over recall).
//   - Home: big 4 x 2 cards with a printed "Grab or hold" hint and text-size
//     presets Standard / Large / Senior XL on top.
//   - Focus: step text 1.25x the base size (on top of the chosen level), time
//     and quantity phrases marked with cyan + bold + DOUBLE underline (not
//     colour alone), ingredients panel on the RIGHT.
//   - Feedback: thick double flash + large icon badge (css).

import { createStepScroll } from './step_scroll.js';

const PRESETS = [
  { level: 1, label: 'Standard' },
  { level: 3, label: 'Large' },
  { level: 4, label: 'Senior XL' },
];

// time / temperature / quantity phrases inside a step (applied to ESCAPED text)
// (English + Traditional Chinese units: 分鐘/秒/小時, 湯匙/茶匙/克/毫升/厘米/碗/條/球, 少許/一勺)
const HL = /(\d+(?:\.\d+)?\s?°\s?[CF])|(\b\d+(?:\.\d+)?\s*(?:more\s+)?(?:seconds?|minutes?|mins?|hours?)\b|\d+(?:\.\d+)?\s*(?:分鐘|秒|小時))|(\b\d+(?:\/\d+)?\s*(?:tbsp|tsp|cups?|ml|g|kg|cm|bowls?|cloves?|stalks?|balls?)\b|\ba pinch\b|\ba ladle\b|\d+(?:\/\d+)?\s*(?:湯匙|茶匙|毫升|克|厘米|碗|條|球)|少許|一勺)/gi;

export function highlightStep(escaped) {
  return escaped.replace(HL, (m, temp, time) => {
    const kind = time ? 'time' : 'qty';
    return `<mark class="v3-hl v3-hl--${kind}">${m}</mark>`;
  });
}

export function createView({ root, dispatch, helpers }) {
  const { esc, icon, gestureAttrs: g, formatClock, formatDuration, COMMANDS_BY_SCREEN, RECIPES, FONT_LEVELS, t: tr, sayCmd, trLabel } = helpers;
  let lastKey = null;
  const stepScroll = createStepScroll(root, { body: '.v3-step-body', host: '.v3-card' });

  root.classList.add('v3');

  // ---------------------------------------------------------------- shared pieces

  function timerName(t) {
    const m = /Step (\d+)/.exec(t.label);
    const dur = formatDuration(t.durationMs);
    return m ? tr('{d} step {n}', { d: dur, n: m[1] }) : dur;
  }

  function timerPill(t) {
    const st = t.done ? 'done' : t.paused ? 'paused' : 'running';
    const action = t.done ? 'TIMER_CANCEL' : t.paused ? 'TIMER_RESUME' : 'TIMER_PAUSE';
    const verb = tr(t.done ? 'Dismiss' : t.paused ? 'Resume' : 'Pause');
    const text = t.done ? tr('DONE') : formatClock(t.remainingMs);
    return `<button class="btn v3-timer is-${st}"${g(action, { id: t.id }, { key: `timer:${t.id}` })}
        aria-label="${esc(trLabel(t.label))}: ${esc(text)}. ${verb}">
      ${icon(t.done ? 'bell' : t.paused ? 'pause' : 'timer')}
      <span class="v3-timer-txt"><span class="v3-timer-clock" data-timer-clock="${esc(t.id)}">${esc(text)}</span>
      <span class="v3-timer-name">${esc(timerName(t))} · ${verb}</span></span>
    </button>`;
  }

  function timers(vm, max = 2) {
    const ts = vm.activeTimers;
    if (!ts.length) return '';
    const more = ts.length > max ? `<span class="v3-timer-more">+${ts.length - max}</span>` : '';
    return `<div class="v3-timers">${ts.slice(0, max).map(timerPill).join('')}${more}</div>`;
  }

  function rail(state, vm) {
    const scr = vm.screen;
    const mic = vm.app?.mic ?? 'idle';
    const micLabel = tr(mic === 'listening' ? 'Listening' : mic === 'unsupported' ? 'No mic' : 'Mic off');
    const muted = vm.tts.status === 'muted';
    const pct = Math.round(vm.fontScale * 100);
    const first = scr === 'focus'
      ? `<button class="btn v3-rail-btn"${g('EXIT_FOCUS')} aria-label="${esc(tr('Exit cooking mode to the overview'))}">${icon('close')}<span>${esc(tr('Exit'))}</span></button>`
      : `<button class="btn v3-rail-btn${scr === 'home' ? ' is-here' : ''}"${g('GO_HOME')}${scr === 'home' ? ' aria-current="page"' : ''}>${icon('home')}<span>${esc(tr('Home'))}</span></button>`;
    return `<nav class="v3-rail" aria-label="Navigation and accessibility">
      ${first}
      <button class="btn v3-rail-btn v3-mic is-${mic}"${g('app:mic')} aria-label="${esc(tr('Microphone: {s}', { s: micLabel }))}">${icon('mic')}<span>${esc(micLabel)}</span></button>
      <button class="btn v3-rail-btn${muted ? ' is-off' : ''}"${g('TTS_MUTE_TOGGLE')} aria-pressed="${!muted}">${icon('speaker')}<span>${esc(tr(muted ? 'Voice muted' : 'Voice on'))}</span></button>
      <div class="v3-rail-size" role="group" aria-label="${esc(tr('Text size'))}">
        <button class="btn v3-rail-btn v3-a"${g('FONT_UP')}${state.fontLevel >= FONT_LEVELS.length - 1 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Bigger text'))}"><b>A+</b></button>
        <span class="v3-rail-pct">${pct}%</span>
        <button class="btn v3-rail-btn v3-a"${g('FONT_DOWN')}${state.fontLevel <= 0 ? ' aria-disabled="true"' : ''} aria-label="${esc(tr('Smaller text'))}"><b>A−</b></button>
      </div>
    </nav>`;
  }

  /** Persistent quick-reference strip: gestures + phrases that work on THIS screen. */
  function quickRef(screen) {
    const G = {
      home: [['hand', 'Point + hold 0.9 s', 'select'], ['hand', 'Close hand', 'select now']],
      overview: [['right', 'Swipe right', 'back'], ['hand', 'Close hand', 'select now']],
      focus: [['left', 'Swipe left', 'next'], ['right', 'Swipe right', 'back'], ['hand', 'Pinch + move', 'text size']],
    }[screen] ?? [];
    // phrases with a permanent on-screen twin (rail A+, band Read/Resume) are left out to keep one line
    let say = (COMMANDS_BY_SCREEN[screen] ?? []).filter((c) => !['Bigger', 'Pause', 'Resume'].includes(c));
    // Chinese glosses make each phrase wider: keep the strip on one line by also dropping phrases with a band twin
    if (helpers.isZh()) say = say.filter((c) => !['Ingredients', 'Save', 'Back', 'Saved recipes'].includes(c));
    return `<div class="v3-ref" aria-label="Gesture and voice quick reference">
      ${G.map(([ic, what, does]) => `<span class="v3-ref-g">${icon(ic)}<b>${esc(tr(what))}</b>= ${esc(tr(does))}</span>`).join('')}
      <span class="v3-ref-say">${icon('mic')}<b>${esc(tr('Say'))}</b>${say.map((c) => `<span class="v3-ref-cmd">${sayCmd(c)}</span>`).join('')}</span>
    </div>`;
  }

  function band(items) {
    return `<nav class="v3-band" aria-label="Main controls">${items.join('')}</nav>`;
  }

  function shell(state, vm, cls, inner) {
    return `<div class="v3-shell">${rail(state, vm)}<section class="v3-main ${cls}">${inner}</section></div>`;
  }

  // ---------------------------------------------------------------- Home

  function home(state, vm) {
    const presets = PRESETS.map((p) => {
      const on = state.fontLevel === p.level;
      return `<button class="btn v3-preset${on ? ' is-on' : ''}"${g('SET_FONT', { level: p.level })} aria-pressed="${on}">
        ${on ? icon('check') : ''}${esc(tr(p.label))}<small>${Math.round(FONT_LEVELS[p.level] * 100)}%</small></button>`;
    }).join('');
    const filters = [['all', tr('All recipes')], ['quick', tr('Quick ≤ 15 min')], ['saved', tr('Saved ({n})', { n: state.saved.length })]].map(([f, label]) => {
      const on = state.filter === f;
      return `<button class="btn v3-filter${on ? ' is-on' : ''}"${g('SET_FILTER', { filter: f })} aria-pressed="${on}">${on ? icon('check') : ''}${esc(label)}</button>`;
    }).join('');
    const cards = vm.visibleRecipes.map((r) => {
      const saved = state.saved.includes(r.id);
      const min = esc(tr('{m} min', { m: r.minutes }));
      return `<button class="v3-card"${g('OPEN_RECIPE', { id: r.id })} aria-label="${esc(r.name)}, ${min}${saved ? `, ${esc(tr('Saved'))}` : ''}">
        <span class="v3-card-img">${r.svg}</span>
        <span class="v3-card-name">${esc(r.name)}</span>
        <span class="v3-card-foot"><span class="v3-card-meta">${icon('timer')}${min}${saved ? ` ${icon('star')}${esc(tr('Saved'))}` : ''}</span>
        <span class="v3-card-hint">${icon('hand')}${esc(tr('Grab'))}</span></span>
      </button>`;
    }).join('');
    const emptyTitle = state.query ? tr('No recipes match “{q}”.', { q: esc(state.query) })
      : esc(tr(state.filter === 'saved' ? 'No recipes saved yet.' : 'No recipes here.'));
    const empty = `<div class="v3-empty">${icon('info')}<div><p><b>${emptyTitle}</b></p>
      <p>${esc(tr('Select “All recipes” or say “Show all”.'))}</p></div></div>`;
    return shell(state, vm, 'v3-home', `
      <header class="v3-head">
        <h1>${esc(tr('Recipes'))}</h1>
        <div class="v3-presets" role="group" aria-label="${esc(tr('Text size presets'))}"><span class="v3-lbl">${esc(tr('Text'))}</span>${presets}</div>
      </header>
      <div class="v3-filters" role="group" aria-label="Filter">${filters}
        ${state.query ? `<button class="btn v3-filter is-q"${g('SEARCH', { query: '' })}>${icon('close')}${tr('Clear “{q}”', { q: esc(state.query) })}</button>` : ''}
        ${timers(vm, 1)}
      </div>
      <div class="v3-grid${vm.visibleRecipes.length ? '' : ' is-empty'}" style="--font-scale:${vm.fontScale}">${vm.visibleRecipes.length ? cards : empty}</div>
      ${quickRef('home')}`);
  }

  // ---------------------------------------------------------------- Overview

  function overview(state, vm) {
    const r = vm.recipe;
    const ings = r.ingredients.map((i) => `<li><span class="v3-qty">${esc(i.qty)}</span><span>${esc(i.name)}</span></li>`).join('');
    const steps = r.steps.map((s, i) => `<li><span class="v3-n">${i + 1}</span><span>${highlightStep(esc(s.text))}</span></li>`).join('');
    return shell(state, vm, 'v3-overview', `
      <header class="v3-head v3-ov-head">
        <span class="v3-thumb">${r.svg}</span>
        <div class="v3-ov-title"><h1>${esc(r.name)}</h1>
          <p class="v3-meta"><span>${icon('timer')}${esc(tr('{m} min', { m: r.minutes }))}</span><span>${esc(tr('{s} servings', { s: r.servings }))}</span><span>${esc(r.difficulty)}</span>
          ${vm.isSaved ? `<span class="is-saved">${icon('star')}${esc(tr('Saved'))}</span>` : ''}</p></div>
        ${timers(vm, 1)}
      </header>
      <div class="v3-ov-body">
        <section class="v3-panel"><h2>${esc(tr('Ingredients'))} <small>${r.ingredients.length}</small></h2><ul class="v3-ings">${ings}</ul></section>
        <section class="v3-panel v3-panel-steps"><h2>${esc(tr('Steps'))} <small>${r.steps.length}</small></h2>
          <ol class="v3-steps" data-preview>${steps}</ol><p class="v3-more" data-preview-more hidden></p></section>
      </div>
      ${quickRef('overview')}
      ${band([
        `<button class="btn v3-band-btn"${g('BACK')}>${icon('left')}${esc(tr('Back'))}</button>`,
        `<button class="btn v3-band-btn${vm.isSaved ? ' is-on' : ''}"${g('TOGGLE_SAVE')} aria-pressed="${vm.isSaved}">${icon(vm.isSaved ? 'check' : 'star')}${esc(tr(vm.isSaved ? 'Saved' : 'Save'))}</button>`,
        `<button class="btn v3-band-btn v3-go"${g('START_COOKING')}>${esc(tr('Start cooking'))}${icon('right')}</button>`,
      ])}`);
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

  // ---------------------------------------------------------------- Focus

  function progress(vm) {
    let s = '';
    for (let i = 0; i < vm.stepCount; i++) {
      const st = vm.completed || i < vm.stepIndex ? 'done' : i === vm.stepIndex ? 'now' : 'todo';
      s += `<i class="is-${st}">${st === 'done' ? icon('check') : i + 1}</i>`;
    }
    return `<div class="v3-prog" aria-hidden="true">${s}</div>`;
  }

  function drawer(state, vm) {
    if (!state.ingredientsOpen) return '';
    const here = new Set(vm.stepIngredients.map((i) => i.name));
    const items = vm.recipe.ingredients.map((i) => `<li class="${here.has(i.name) ? 'is-now' : ''}">
      ${here.has(i.name) ? `<span class="v3-now">${icon('right')}${esc(tr('Now'))}</span>` : ''}<span class="v3-qty">${esc(i.qty)}</span><span>${esc(i.name)}</span></li>`).join('');
    return `<aside class="drawer v3-drawer" aria-label="${esc(tr('Ingredients'))}">
      <header><h2>${esc(tr('Ingredients'))}</h2><button class="btn v3-dr-close"${g('CLOSE_INGREDIENTS')}>${icon('close')}${esc(tr('Close'))}</button></header>
      <ul>${items}</ul>
    </aside>`;
  }

  function readBtn(vm) {
    const st = vm.tts.status;
    if (st === 'speaking') return `<button class="btn v3-band-btn"${g('TTS_REPEAT')}>${icon('repeat')}${esc(tr('Repeat'))}</button>`;
    if (st === 'paused') return `<button class="btn v3-band-btn"${g('TTS_RESUME')}>${icon('play')}${esc(tr('Resume'))}</button>`;
    if (st === 'muted') return `<button class="btn v3-band-btn"${g('TTS_MUTE_TOGGLE')}>${icon('speaker')}${esc(tr('Unmute'))}</button>`;
    return `<button class="btn v3-band-btn"${g('TTS_PLAY')}>${icon('speaker')}${esc(tr('Read'))}</button>`;
  }

  function stepTimerBtn(vm) {
    const sec = vm.step.timerSec;
    if (!sec) return `<span class="v3-band-slot">${icon('timer')}${esc(tr('No timer'))}<br>${esc(tr('this step'))}</span>`;
    const label = `${vm.recipe.nameEn ?? vm.recipe.name} · Step ${vm.stepNumber}`; // canonical English (matches voice timers)
    const running = vm.activeTimers.find((t) => t.label === label && t.durationMs === sec * 1000 && !t.done);
    if (running) {
      return `<button class="btn v3-band-btn is-running"${g('TIMER_PAUSE', { id: running.id }, { key: `band:${running.id}` })}>
        ${icon('timer')}<span data-timer-clock="${esc(running.id)}">${esc(formatClock(running.remainingMs))}</span></button>`;
    }
    return `<button class="btn v3-band-btn"${g('TIMER_ADD', { durationMs: sec * 1000, label })}>${icon('timer')}${esc(tr('Start {d}', { d: formatDuration(sec * 1000) }))}</button>`;
  }

  function focus(state, vm) {
    if (vm.completed) return closure(state, vm);
    const open = state.ingredientsOpen;
    const uses = vm.stepIngredients.map((i) => `<span class="v3-use"><span class="v3-qty">${esc(i.qty)}</span> ${esc(i.name)}</span>`).join('');
    return shell(state, vm, 'v3-focus', `
      <header class="v3-head v3-focus-head">
        <div class="v3-stepno"><b>${esc(tr('Step {n}', { n: vm.stepNumber }))}</b><span>${esc(tr('of {total}', { total: vm.stepCount }))}</span></div>
        ${progress(vm)}
        ${timers(vm, 2)}
      </header>
      <div class="v3-stage${open ? ' has-drawer' : ''}">
        <article class="v3-card" style="--font-scale:${vm.fontScale}">
          <div class="v3-step-body step-scroll" tabindex="0"><p class="v3-step-text">${highlightStep(esc(vm.step.text))}</p></div>
          <span class="step-more">${esc(tr('More below'))} ${icon('right')}</span>
          ${uses ? `<footer class="v3-uses"><span class="v3-lbl">${esc(tr('Uses'))}</span>${uses}</footer>` : ''}
        </article>
        ${drawer(state, vm)}
      </div>
      ${quickRef('focus')}
      ${band([
        `<button class="btn v3-band-btn v3-prev"${g('PREV_STEP')}${vm.canPrev ? '' : ' aria-disabled="true"'}>${icon('left')}${esc(tr('Prev'))}</button>`,
        `<button class="btn v3-band-btn${open ? ' is-on' : ''}"${g('TOGGLE_INGREDIENTS', null, { dwell: 600 })} aria-expanded="${open}">${icon(open ? 'close' : 'list')}${esc(tr('Ingredients'))}</button>`,
        readBtn(vm),
        stepTimerBtn(vm),
        `<button class="btn v3-band-btn v3-go"${g('NEXT_STEP')}>${esc(tr(vm.isLastStep ? 'Finish' : 'Next'))}${icon(vm.isLastStep ? 'check' : 'right')}</button>`,
      ])}`);
  }

  function closure(state, vm) {
    return shell(state, vm, 'v3-focus v3-closure-screen', `
      <header class="v3-head v3-focus-head">
        <div class="v3-stepno"><b>${esc(tr('Done'))}</b><span>${esc(tr('{n} of {total}', { n: vm.stepCount, total: vm.stepCount }))}</span></div>
        ${progress(vm)}
        ${timers(vm, 2)}
      </header>
      <article class="v3-closure">
        <span class="v3-closure-icon">${icon('check')}</span>
        <div><h1>${esc(tr('Recipe complete'))}</h1><p>${tr('Enjoy your {name}. All {n} steps are done.', { name: esc(vm.recipe.name), n: vm.stepCount })}</p></div>
      </article>
      ${quickRef('focus')}
      ${band([
        `<button class="btn v3-band-btn"${g('PREV_STEP')}>${icon('left')}${esc(tr('Last step'))}</button>`,
        `<button class="btn v3-band-btn"${g('GO_HOME')}>${icon('home')}${esc(tr('All recipes'))}</button>`,
        `<button class="btn v3-band-btn v3-go"${g('EXIT_FOCUS')}>${esc(tr('Back to overview'))}${icon('right')}</button>`,
      ])}`);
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

  function render(state, vm) {
    const key = structuralKey(state, vm);
    if (key === lastKey) {
      for (const t of vm.activeTimers) {
        const text = t.done ? tr('DONE') : formatClock(t.remainingMs);
        for (const el of root.querySelectorAll(`[data-timer-clock="${t.id}"]`)) if (el.textContent !== text) el.textContent = text;
      }
      return;
    }
    lastKey = key;
    let html;
    if (vm.screen === 'focus' && vm.recipe) html = focus(state, vm);
    else if (vm.screen === 'overview' && vm.recipe) html = overview(state, vm);
    else html = home(state, vm);
    root.innerHTML = html;
    root.dataset.screen = vm.screen;
    if (vm.screen === 'focus') stepScroll.update();
    if (vm.screen === 'overview') fitPreview();
  }

  const onResize = () => { if (root.dataset.screen === 'overview') fitPreview(); };
  window.addEventListener('resize', onResize);

  function destroy() {
    stepScroll.destroy();
    window.removeEventListener('resize', onResize);
    root.classList.remove('v3');
    root.innerHTML = '';
  }

  void dispatch; // typed search is not offered in this variant (voice "Search …" works on every variant)
  return { render, destroy };
}
