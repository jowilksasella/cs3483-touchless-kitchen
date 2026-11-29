// Placeholder for variants that are not built yet (Variants 2 and 3 arrive in V2).
// Same interface as a real view: createView({root, dispatch, helpers}) -> {render, destroy}.

export function createView({ root, helpers, variant = {} }) {
  const { esc, gestureAttrs: g } = helpers;
  root.innerHTML = `<section class="vp">
    <div>
      <h1>${esc(variant.name ?? 'Variant')} — coming in V2</h1>
      <p>This design variant is built by the next milestone.</p>
      <p style="margin-top:18px"><button class="btn"${g('app:variant', { n: 1 })}>Open Variant 1</button></p>
    </div>
  </section>`;
  return {
    render() { /* static */ },
    destroy() { root.innerHTML = ''; },
  };
}
