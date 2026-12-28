// Runs in the page's own world, the only place React's internal data is visible.
// content.js fires "abducto:identify" on an element; this answers synchronously by
// setting data-abducto-pk on it. It reads ids only and never calls the network.
(() => {
  const MAX_DEPTH = 80;

  function findPk(el, isStory) {
    const key = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
    let fiber = key && el[key];
    for (let depth = 0; fiber && depth < MAX_DEPTH; depth++, fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (!props || typeof props !== 'object') continue;
      if (isStory) {
        if (props.media?.pk) return props.media.pk;
        continue;
      }
      // Slides have ids of their own; only the whole post has both a pk and a code.
      for (const value of Object.values(props)) {
        if (value && typeof value === 'object' && value.pk && value.code) return value.pk;
      }
    }
    return null;
  }

  document.addEventListener('abducto:identify', (event) => {
    const el = event.target;
    if (!(el instanceof Element)) return;
    let pk = null;
    try {
      pk = findPk(el, location.pathname.startsWith('/stories/'));
    } catch { /* React internals changed: content.js reports that it found no id */ }
    if (/^\d+$/.test(String(pk))) el.setAttribute('data-abducto-pk', String(pk));
  }, true);
})();
