// Timer list with paging instead of scrolling (Round 2, #R2-3).
//
// A hand cursor cannot scroll, so a timer list never scrolls: it shows as many
// whole timer rows as fit (at most `per`), and when there are more timers a
// pager row appears with two ≥ 56 px targets (‹ previous page / next page ›)
// and "1 / 2". Every control of every timer is therefore reachable by dwell or
// grab. Paging is view-local DOM state (no reducer action, no Undo entry):
//   - pager buttons are [data-gesture="ui:tpage"] (app.js ignores `ui:`; the
//     click — mouse, dwell and grab all arrive as click — is handled here);
//   - after each structural render the view calls fit(): it hides rows outside
//     the current page and shrinks `per` until the list fits its box;
//   - the page resets to 0 whenever the set of timers changes (a new timer is
//     sorted by time left, so the newest short timer is on page 1).
//
// Markup: list(...) = <div class="rx-tlist" data-tlist data-per="n"> rows </div>,
//         nav(...)  = <div class="rx-pager" data-tpager> ‹ 1 / 2 › </div> (hidden while 1 page).

import { esc, icon, gestureAttrs as g } from '../ui_helpers.js';
import { t } from '../i18n.js';
import { timerRow } from './recovery_ui.js';

export function createTimerPager(root) {
  let page = 0;
  let idsKey = '';
  let pages = 1;

  /** Rows for every timer (rows outside the page are hidden by fit()). */
  function list(timers, { per = 2, cls = '', row = {} } = {}) {
    const key = timers.map((tm) => tm.id).join(',');
    if (key !== idsKey) { idsKey = key; page = 0; }
    return `<div class="rx-tlist ${cls}" data-tlist data-per="${Math.max(1, per)}">${timers.map((tm) => timerRow(tm, row)).join('')}</div>`;
  }

  /** The pager row (hidden until fit() finds more than one page). `extra` = html appended inside the row. */
  function nav({ cls = '', extra = '' } = {}) {
    const btn = (d, ico, label) => `<button class="btn rx-pg"${g('ui:tpage', { d }, { key: `tpage:${d}` })} aria-label="${esc(t(label))}">${icon(ico)}</button>`;
    return `<div class="rx-pager ${cls}" data-tpager>
      <span class="rx-pg-group" data-tpage-nav hidden>${btn(-1, 'left', 'Previous timers')}<span class="rx-pg-label" data-tpage-label>1 / 1</span>${btn(1, 'right', 'More timers')}</span>${extra}</div>`;
  }

  function apply(el, rows, per) {
    pages = Math.max(1, Math.ceil(rows.length / per));
    page = ((page % pages) + pages) % pages;
    rows.forEach((r, i) => { r.hidden = Math.floor(i / per) !== page; });
    const navEl = root.querySelector('[data-tpage-nav]');
    if (navEl) {
      navEl.hidden = pages <= 1;
      const label = navEl.querySelector('[data-tpage-label]');
      if (label) label.textContent = `${page + 1} / ${pages}`;
      const pager = navEl.closest('[data-tpager]');
      if (pager) pager.classList.toggle('is-paged', pages > 1);
    }
  }

  /** Call after every structural render: page + shrink until the visible rows fit without scrolling. */
  function fit() {
    const el = root.querySelector('[data-tlist]');
    if (!el) return;
    const rows = [...el.querySelectorAll(':scope > [data-timer-row]')];
    let per = Math.max(1, Number(el.dataset.per) || 2);
    const host = el.closest('[data-tight-host]');
    host?.classList.remove('is-tight');
    apply(el, rows, per);
    const over = () => el.scrollHeight > el.clientHeight + 1;
    while (per > 1 && over()) { per -= 1; apply(el, rows, per); }
    // last resort: not even one row fits → the host (e.g. V3 Dock) gives the list more room
    if (over() && host) host.classList.add('is-tight');
    el.dataset.fit = String(per);
  }

  function onClick(e) {
    const b = e.target.closest?.('[data-gesture="ui:tpage"]');
    if (!b || !root.contains(b)) return;
    let d = 1;
    try { d = JSON.parse(b.dataset.args).d; } catch { d = 1; }
    const el = root.querySelector('[data-tlist]');
    if (!el) return;
    page += d;
    apply(el, [...el.querySelectorAll(':scope > [data-timer-row]')], Number(el.dataset.fit) || Number(el.dataset.per) || 1);
  }
  root.addEventListener('click', onClick);
  // re-fit when the view area changes size (window resize, clean / dev mode toggling the switcher row)
  let lastSize = '';
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    const size = `${root.clientWidth}x${root.clientHeight}`;
    if (size !== lastSize) { lastSize = size; fit(); }
  }) : null;
  ro?.observe(root);

  return {
    list, nav, fit,
    get page() { return page; },
    get pages() { return pages; },
    destroy() { root.removeEventListener('click', onClick); ro?.disconnect(); },
  };
}
