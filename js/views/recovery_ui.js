// Shared recovery / undo / timer / difficulty UI primitives (Round 2, #R2-2).
//
// Pure string builders, no DOM state, no listeners. Every actionable piece is
// a [data-gesture] target, so mouse, touch, dwell and grab all work through
// app.js's ONE delegated click handler (HANDOFF ADR 17/18). Each variant view
// decides WHERE to place them (V1: bottom bar + side panels; V2/V3 in #R2-3:
// top capsule / persistent band / dock) and restyles the `rx-*` classes.
//
// vm fields used (state.js derive() + app.js vmFor()):
//   vm.recovery      null | {kind:'unrecognised'|'confirm', transcript, reason, message, options:[{label, action}]}
//   vm.canUndo, vm.undoLabel
//   vm.feedback      null | {kind:'ok'|'info'|'error'|'timer', message (canonical English), text (UI language), source, at, ageMs, windowMs}
//   vm.activeTimers  [{id, label, durationMs, remainingMs, paused, done}]
//
// See HANDOFF ADR 29.

import { esc, icon, gestureAttrs as g, formatClock, sayCmd } from '../ui_helpers.js';
import { t, trMsg, trOption, trUndoLabel, trLabel, trDuration, RECOVERY_REASON_TEXT } from '../i18n.js';
import { difficultyMeta } from '../recipes.js';
import { formatDuration } from '../state.js';

const FB_ICON = { ok: 'check', error: 'alert', info: 'info', timer: 'bell' };

// ------------------------------------------------------------------ difficulty badge
/** "●○○ 簡單" pill: dots (shape) + text + colour (three redundant cues, colour-blind safe). */
export function difficultyBadge(recipe, { cls = '' } = {}) {
  const d = difficultyMeta(recipe);
  if (!d) return '';
  let dots = '';
  for (let i = 0; i < 3; i++) dots += `<i class="${i < d.filled ? 'is-on' : ''}"></i>`;
  return `<span class="rx-diff rx-diff--${d.id} ${cls}" style="--d-bg:${d.bg};--d-fg:${d.fg}">`
    + `<span class="rx-dots" aria-hidden="true">${dots}</span><span class="rx-diff-txt">${esc(t(d.label))}</span></span>`;
}

// ------------------------------------------------------------------ undo
/**
 * The Undo target. Disabled-not-hidden when nothing can be undone (still
 * selectable: the reducer answers "Nothing to undo").
 */
export function undoButton(vm, { cls = '', short = false } = {}) {
  const label = vm.undoLabel ? trUndoLabel(vm.undoLabel) : '';
  const text = short || !label ? t('Undo') : t('Undo: {label}', { label });
  return `<button class="btn rx-undo ${cls}"${g('UNDO')}${vm.canUndo ? '' : ' aria-disabled="true"'}
    aria-label="${esc(label ? t('Undo: {label}', { label }) : t('Undo'))}">${icon('undo')}<span>${esc(text)}</span></button>`;
}

/** One-line feedback (✓ / ! / i / bell + translated message). Empty string when nothing fresh. */
export function feedbackLine(vm, { cls = '' } = {}) {
  const fb = vm.feedback;
  if (!fb) return '';
  return `<p class="rx-fb rx-fb--${esc(fb.kind)} ${cls}" role="status">${icon(FB_ICON[fb.kind] ?? 'info')}<span>${esc(fb.text)}</span></p>`;
}

/** Shrinking 5 s bar that shows how long the Undo stays offered (CSS animation, synced by negative delay). */
export function countdownBar(vm, { cls = '' } = {}) {
  const fb = vm.feedback;
  if (!fb) return '';
  return `<span class="rx-countdown ${cls}" aria-hidden="true"><i style="animation-duration:${fb.windowMs}ms;animation-delay:-${Math.max(0, fb.ageMs)}ms"></i></span>`;
}

// ------------------------------------------------------------------ recovery box
/**
 * Recovery box for vm.recovery: what was heard + why it failed + 2–3 options
 * (each CONFIRM_RECOVERY{index}) + a cancel target.
 *   unrecognised → "Heard “x” · Not understood", "Did you mean…?", options = spoken commands (English + gloss)
 *   confirm      → translated question, options = dish names / Confirm cancel / Keep timers / Cancel
 */
export function recoveryBox(vm, { cls = '' } = {}) {
  const r = vm.recovery;
  if (!r) return '';
  const unrec = r.kind === 'unrecognised';
  const reason = RECOVERY_REASON_TEXT[r.reason] ? t(RECOVERY_REASON_TEXT[r.reason]) : '';
  const heard = r.transcript ? t('Heard “{h}”', { h: esc(r.transcript) }) : '';
  const head = unrec
    ? `<p class="rx-heard">${heard}${reason ? ` <span class="rx-reason">· ${esc(reason)}</span>` : ''}</p>
       <p class="rx-ask">${esc(t('Did you mean…?'))}</p>`
    : `<p class="rx-heard">${esc(trMsg(r.message))}</p>
       <p class="rx-ask">${heard ? `${heard} · ` : ''}${esc(t('Say an option, “first”, “second”…, or “No”'))}</p>`;
  let hasCancel = false;
  const opts = r.options.map((o, i) => {
    const dismiss = o.action?.type === 'DISMISS_RECOVERY';
    if (dismiss) hasCancel = true;
    const destructive = o.action?.type === 'TIMER_CANCEL_ALL';
    const text = unrec ? sayCmd(o.label, { quote: true }) : esc(trOption(o.label));
    const kind = dismiss ? ' rx-opt--cancel' : destructive ? ' rx-opt--danger' : '';
    return `<button class="btn rx-opt${kind}"${g('CONFIRM_RECOVERY', { index: i })}>`
      + `${dismiss ? icon('close') : `<span class="rx-opt-n" aria-hidden="true">${i + 1}</span>`}<span class="rx-opt-txt">${text}</span></button>`;
  }).join('');
  const cancel = hasCancel ? ''
    : `<button class="btn rx-opt rx-opt--cancel"${g('DISMISS_RECOVERY')}>${icon('close')}<span class="rx-opt-txt">${esc(t('Cancel'))}</span></button>`;
  return `<div class="rx-box rx-box--${unrec ? 'unrecognised' : 'confirm'} ${cls}" role="alert">
    <div class="rx-head">${icon(unrec ? 'alert' : 'info')}<div class="rx-text">${head}</div></div>
    <div class="rx-options">${opts}${cancel}</div>
  </div>`;
}

// ------------------------------------------------------------------ timers
const timerState = (tm) => (tm.done ? 'done' : tm.paused ? 'paused' : 'running');
const pct = (tm) => (tm.done ? 0 : Math.max(0, Math.min(100, (tm.remainingMs / Math.max(1, tm.durationMs)) * 100)));

/**
 * One timer with full controls: name + clock + progress bar, then
 * +1 min / −1 min / pause|resume / check / cancel (done → Dismiss).
 */
export function timerRow(tm, { cls = '', minus = true } = {}) {
  // minus:false → 4 controls (+1 min / pause / check / cancel), needs ≥ 236 px (V2 band, V3 dock)
  const st = timerState(tm);
  const label = trLabel(tm.label);
  const clock = tm.done ? t('Done!') : formatClock(tm.remainingMs);
  const id = { id: tm.id };
  const ctl = (type, args, ico, text, extra = '') =>
    `<button class="btn rx-tbtn"${g(type, args, { key: `${type}:${tm.id}:${args?.deltaMs ?? ''}` })} title="${esc(text)}" aria-label="${esc(`${text} — ${label}`)}"${extra}>`
    + `${ico}<span class="rx-tbtn-txt">${esc(text)}</span></button>`;
  const controls = tm.done
    ? ctl('TIMER_CANCEL', id, icon('check'), t('Dismiss'), ' data-wide="1"')
    : ctl('TIMER_ADJUST', { id: tm.id, deltaMs: 60000 }, '', t('+1 min'))
      + (minus ? ctl('TIMER_ADJUST', { id: tm.id, deltaMs: -60000 }, '', t('−1 min')) : '')
      + (tm.paused ? ctl('TIMER_RESUME', id, icon('play'), t('Resume')) : ctl('TIMER_PAUSE', id, icon('pause'), t('Pause')))
      + ctl('TIMER_CHECK', { timerId: tm.id }, icon('speaker'), t('Check')) // this row's timer only
      + ctl('TIMER_CANCEL', id, icon('close'), t('Cancel'));
  return `<div class="rx-timer is-${st}${minus ? '' : ' rx-timer--4'} ${cls}" data-timer-row="${esc(tm.id)}">
    <div class="rx-timer-top"><span class="rx-timer-name">${icon(tm.done ? 'bell' : tm.paused ? 'pause' : 'timer')}${esc(label)}</span>
      ${tm.paused ? `<span class="rx-timer-state">${esc(t('Paused'))}</span>` : ''}
      <span class="rx-timer-clock" data-timer-clock="${esc(tm.id)}">${esc(clock)}</span></div>
    <span class="rx-timer-bar" aria-hidden="true"><i data-timer-bar="${esc(tm.id)}" style="width:${pct(tm).toFixed(1)}%"></i></span>
    <div class="rx-timer-ctrls">${controls}</div>
  </div>`;
}

/** "New timer: [1 min] [3 min] [5 min]" — TIMER_ADD with a canonical English label ("3 min timer"). */
export function timerQuickAdd({ cls = '', minutes = [1, 3, 5], label = esc(t('New timer')) } = {}) {
  const btns = minutes.map((m) => {
    const ms = m * 60000;
    const d = trDuration(formatDuration(ms));
    return `<button class="btn rx-tadd"${g('TIMER_ADD', { durationMs: ms, label: `${formatDuration(ms)} timer` })} aria-label="${esc(`${t('New timer')}: ${d}`)}">${icon('plus')}${esc(d)}</button>`;
  }).join('');
  return `<div class="rx-quick ${cls}">${label ? `<span class="rx-quick-label">${label}</span>` : ''}${btns}</div>`;
}

/** READ_INGREDIENTS target ("Read ingredients" = this step in Focus; `all` = whole recipe on the Overview). */
export function readIngredientsButton({ cls = '', all = false } = {}) {
  return `<button class="btn rx-read-ing ${cls}"${g('READ_INGREDIENTS')}>${icon('speaker')}<span>${esc(t(all ? 'Read all ingredients' : 'Read ingredients'))}</span></button>`;
}

/**
 * Patch every timer clock + progress bar in place (call on renders that keep
 * the structure, i.e. every tick) so hover / dwell is never disturbed.
 */
export function patchTimers(root, vm) {
  for (const tm of vm.activeTimers) {
    const text = tm.done ? t('Done!') : formatClock(tm.remainingMs);
    for (const el of root.querySelectorAll(`[data-timer-clock="${tm.id}"]`)) if (el.textContent !== text) el.textContent = text;
    const w = `${pct(tm).toFixed(1)}%`;
    for (const el of root.querySelectorAll(`[data-timer-bar="${tm.id}"]`)) if (el.style.width !== w) el.style.width = w;
  }
}

/** Parts of vm that change the recovery / undo markup — add to a view's structural key. */
export function recoveryKey(vm) {
  return [
    vm.recovery ? [vm.recovery.kind, vm.recovery.transcript, vm.recovery.message, vm.recovery.options.map((o) => o.label)] : null,
    vm.canUndo, vm.undoLabel,
    vm.feedback ? [vm.feedback.at, vm.feedback.kind, vm.feedback.message] : null,
  ];
}
