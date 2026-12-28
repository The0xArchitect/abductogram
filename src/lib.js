// Pure helpers: no DOM, no network. Loaded before content.js, and by the tests.
(() => {
  const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

  // Instagram shortcodes are the numeric media id in base 64. Private posts can
  // carry a long suffix after the first 11 characters, which isn't part of the id.
  function shortcodeToPk(code) {
    let n = 0n;
    for (const ch of code.slice(0, 11)) {
      const v = ALPHABET.indexOf(ch);
      if (v < 0) throw new Error(`Bad shortcode: ${code}`);
      n = n * 64n + BigInt(v);
    }
    return n.toString();
  }

  function shortcodeFromPath(path) {
    return path.match(/^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([\w-]{5,})(?:\/|$)/)?.[1] ?? null;
  }

  // /stories/<user>/<id>/ has the item id; /stories/highlights/<id>/ is the reel's id.
  function storyPkFromPath(path) {
    return path.match(/^\/stories\/(?!highlights\/)[^/]+\/(\d+)/)?.[1] ?? null;
  }

  // First one wins a tie: Instagram lists its preferred rendition first.
  function largest(list) {
    let best = null;
    for (const c of list ?? []) {
      if (c?.url && (!best || c.width * c.height > best.width * best.height)) best = c;
    }
    return best;
  }

  function extensionFor(url, isVideo) {
    if (isVideo) return 'mp4';
    const u = new URL(url);
    // "stp=dst-jpg_..." is the format actually served, whatever the path says.
    const served = u.searchParams.get('stp')?.match(/dst-(jpe?g|png|webp)/)?.[1];
    const ext = served ?? u.pathname.match(/\.(jpe?g|png|webp|heic|avif)$/i)?.[1]?.toLowerCase();
    return !ext || ext === 'jpeg' ? 'jpg' : ext;
  }

  function localDate(seconds) {
    const d = new Date(seconds * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  const clean = (s) => String(s).replace(/[^\w.-]/g, '_').replace(/^\.+/, '_');

  // API item -> [{ url, filename }], one per photo/video, in slide order.
  function filesFor(item) {
    const slides = item.carousel_media?.length ? item.carousel_media : [item];
    const stem = [
      item.user?.username ?? 'instagram',
      item.taken_at ? localDate(item.taken_at) : null,
      item.code ?? item.pk,
    ].filter(Boolean).map(clean).join('_');

    return slides.map((slide, i) => {
      const video = largest(slide.video_versions);
      const media = video ?? largest(slide.image_versions2?.candidates);
      if (!media) return null;
      const n = slides.length > 1 ? `_${String(i + 1).padStart(2, '0')}` : '';
      return {
        url: media.url,
        filename: `Abductogram/${stem}${n}.${extensionFor(media.url, !!video)}`,
      };
    });
  }

  const api = { shortcodeToPk, shortcodeFromPath, storyPkFromPath, largest, extensionFor, filesFor };
  if (typeof module !== 'undefined') module.exports = api;
  else globalThis.AbductoLib = api;
})();
