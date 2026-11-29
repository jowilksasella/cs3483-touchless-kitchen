// Shared step-card behaviour for every variant: HONOUR the chosen text size.
//
// The step text is never shrunk to fit (V1 used to auto-shrink to 0.56x at
// 160 % with the drawer open, which defeated the zoom feature). Instead the
// step body scrolls and the host gets:
//   .has-overflow  - content is taller than the body (scrollbar is styled visible)
//   .has-more      - there is unread text below (variants show a "More below" cue)
// Scrolling itself is plain mouse/touch/keyboard; scroll-by-gesture is not required.

export function createStepScroll(root, { body, host }) {
  let raf = 0;

  function update() {
    const b = root.querySelector(body);
    const h = root.querySelector(host);
    if (!b || !h) return;
    const overflow = b.scrollHeight > b.clientHeight + 1;
    const atEnd = b.scrollTop + b.clientHeight >= b.scrollHeight - 2;
    h.classList.toggle('has-overflow', overflow);
    h.classList.toggle('has-more', overflow && !atEnd);
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; update(); }); };
  const onScroll = (e) => { if (e.target?.matches?.(body)) update(); };

  root.addEventListener('scroll', onScroll, true); // scroll does not bubble: capture
  window.addEventListener('resize', schedule);

  return {
    update,
    schedule,
    destroy() {
      root.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', schedule);
      if (raf) cancelAnimationFrame(raf);
    },
  };
}
