// Adds the buttons and handles clicks. Nothing is requested until a click.
(() => {
  const Lib = globalThis.AbductoLib;

  // ---- Everything that depends on Instagram's current site lives here ----
  const APP_ID = '936619743392459'; // the web app's own public id
  const SAVE_ICON = 'svg[aria-label="Save"], svg[aria-label="Remove"]';
  const STORY_ICON = 'svg[aria-label="Pause"], svg[aria-label="Play"]';
  const MENU_ICON = 'svg[aria-label="More options"]';
  const MIN_MEDIA = 200; // px; smaller images are avatars and thumbnails

  const svg = (body) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const TRAY = '<path d="M3 15v3.5A2.5 2.5 0 0 0 5.5 21h13a2.5 2.5 0 0 0 2.5-2.5V15"/>';
  const ICONS = {
    one: svg(`${TRAY}<path d="M12 3v12M7 10.5l5 5 5-5"/>`),
    all: svg(`${TRAY}<path d="M10 3v12M5 10.5l5 5 5-5"/><rect x="15.5" y="2.5" width="4" height="4" rx=".6" fill="currentColor"/><path d="M22 6v4h-4"/>`),
    busy: svg('<path d="M12 3a9 9 0 1 0 9 9"/>'),
    done: svg('<path d="M4.5 12.5l5 5 10-11"/>'),
  };

  class UserError extends Error {}

  // ---- Working out which post, slide or story ----

  function askPage(el) {
    el.removeAttribute('data-abducto-pk');
    el.dispatchEvent(new CustomEvent('abducto:identify', { bubbles: true }));
    const pk = el.getAttribute('data-abducto-pk');
    el.removeAttribute('data-abducto-pk');
    return pk;
  }

  const bigMedia = (root) => [...root.querySelectorAll('img, video')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= MIN_MEDIA && r.height >= MIN_MEDIA;
  });

  // The smallest block holding both this bookmark icon and the post's photo/video.
  // While a post page loads, "More posts" thumbnails can appear first, below the icon.
  function postRoot(icon) {
    const { top } = icon.getBoundingClientRect();
    for (let el = icon.parentElement; el && el !== document.body; el = el.parentElement) {
      if (el.querySelectorAll(SAVE_ICON).length > 1) return null;
      if (bigMedia(el).some((m) => m.getBoundingClientRect().top < top)) return el;
    }
    return null;
  }

  function postPk(root) {
    const article = root.closest('article') ?? root.querySelector('article');
    const inFeed = article && !article.closest('[role="dialog"]');
    let code = null;
    if (inFeed) {
      const link = [...article.querySelectorAll('a[href*="/p/"], a[href*="/reel/"]')]
        .find((a) => a.querySelector('time'));
      code = link && Lib.shortcodeFromPath(new URL(link.href).pathname);
    } else {
      code = Lib.shortcodeFromPath(location.pathname);
    }
    if (code) return Lib.shortcodeToPk(code);
    // Ads have no link. The bookmark icon knows its post; a <video> often doesn't.
    const pk = askPage(root.querySelector(SAVE_ICON));
    if (pk) return pk;
    throw new UserError("Couldn't tell which post this is. Open the post and try again.");
  }

  // Slides are <li>s placed with translateX(index * width); a 1px <li> is a spacer.
  const slidesIn = (root) => [...root.querySelectorAll('ul > li')].filter(
    (li) => li.style.transform.startsWith('translateX') && li.getBoundingClientRect().width >= MIN_MEDIA);

  // The fixed window that slides move behind. The list itself is 1px wide and moves.
  function slideFrame(slide) {
    const { width } = slide.getBoundingClientRect();
    let el = slide.parentElement;
    while (el.parentElement && el.getBoundingClientRect().width < width - 2) el = el.parentElement;
    return el;
  }

  function currentSlide(root) {
    const slides = slidesIn(root);
    if (slides.length) {
      const frame = slideFrame(slides[0]).getBoundingClientRect();
      const offset = (li) => Math.abs(li.getBoundingClientRect().left - frame.left);
      const li = slides.reduce((a, b) => (offset(b) < offset(a) ? b : a));
      const x = Math.abs(parseFloat(li.style.transform.slice('translateX('.length)));
      const index = Math.round(x / li.getBoundingClientRect().width);
      if (Number.isInteger(index)) return index;
    }
    const fromUrl = Number(new URLSearchParams(location.search).get('img_index'));
    return fromUrl >= 1 ? fromUrl - 1 : null;
  }

  function storyPk() {
    const mid = innerWidth / 2;
    const media = bigMedia(document)
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.left < mid && r.right > mid)
      .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
    for (const { el } of media) {
      const pk = askPage(el);
      if (pk) return pk;
    }
    const pk = media.length ? Lib.storyPkFromPath(location.pathname) : null;
    if (!pk) throw new UserError('No story is showing yet. Start the story, then try again.');
    return pk;
  }

  // ---- Fetching and saving ----

  async function fetchItem(pk) {
    let res;
    try {
      res = await fetch(`https://www.instagram.com/api/v1/media/${pk}/info/`, {
        headers: { 'X-IG-App-ID': APP_ID },
        credentials: 'include',
      });
    } catch {
      throw new UserError("Couldn't reach Instagram. Check your connection.");
    }
    if (res.status === 429) throw new UserError('Instagram is limiting requests. Wait a few minutes.');
    if (res.status === 401 || res.status === 403) throw new UserError('Instagram refused. Check that you are logged in.');
    const item = res.ok ? (await res.json().catch(() => null))?.items?.[0] : null;
    if (!item) throw new UserError(`Instagram didn't return this post (status ${res.status}).`);
    return item;
  }

  async function save(files) {
    if (!files.length || files.some((f) => !f)) throw new UserError('No photo or video found in this post.');
    if (!chrome.runtime?.id) throw new UserError('Abductogram was updated. Reload this page.');
    const result = await chrome.runtime.sendMessage({ type: 'save', files });
    if (result.errors.length) {
      throw new UserError(`Saved ${result.saved} of ${files.length}. Download failed: ${result.errors[0]}`);
    }
  }

  async function saveSlide(root) {
    const index = currentSlide(root); // before the request, in case the user swipes
    const files = Lib.filesFor(await fetchItem(postPk(root)));
    if (files.length === 1) return save(files);
    if (index === null || !files[index]) {
      throw new UserError("Couldn't tell which slide is showing. Use the button by the bookmark to save them all.");
    }
    return save([files[index]]);
  }

  const savePost = async (root) => save(Lib.filesFor(await fetchItem(postPk(root))));
  const saveStory = async () => save(Lib.filesFor(await fetchItem(storyPk())));

  // ---- Buttons ----

  let toastTimer;
  function toast(text) {
    document.querySelector('.abducto-toast')?.remove();
    const el = document.createElement('div');
    el.className = 'abducto-toast';
    el.setAttribute('role', 'alert');
    el.textContent = text;
    document.body.append(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.remove(), 5000);
  }

  function makeButton(kind, icon, label, action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `abducto-btn abducto-${kind}`;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.innerHTML = ICONS[icon];

    const show = (state) => {
      btn.dataset.state = state;
      btn.innerHTML = ICONS[state] ?? ICONS[icon];
    };
    // Keep Instagram from also opening the post, liking it or skipping the story.
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'dblclick']) {
      btn.addEventListener(type, (e) => e.stopPropagation());
    }
    // Only the keys that press the button: arrows must still move between stories.
    for (const type of ['keydown', 'keyup']) {
      btn.addEventListener(type, (e) => {
        if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
      });
    }
    btn.addEventListener('click', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.dataset.state === 'busy') return;
      show('busy');
      try {
        await action();
        show('done');
        setTimeout(() => btn.dataset.state === 'done' && show('idle'), 1800);
      } catch (err) {
        show('idle');
        if (!(err instanceof UserError)) console.error('[Abductogram]', err);
        toast(err instanceof UserError ? err.message : 'Something went wrong. Reload the page and try again.');
      }
    });
    return btn;
  }

  // The outermost box that is still the size of the photo, so the button sits
  // above Instagram's own click layers and stays put while slides move.
  function overlayHost(root) {
    const slide = slidesIn(root)[0];
    let host = slide ? slideFrame(slide) : bigMedia(root)[0].parentElement;
    const { width, height } = host.getBoundingClientRect();
    for (let el = host.parentElement; el && root.contains(el); el = el.parentElement) {
      const r = el.getBoundingClientRect();
      if (Math.abs(r.width - width) > 2 || Math.abs(r.height - height) > 2) break;
      host = el;
    }
    return host;
  }

  function addPostButtons(icon) {
    const root = postRoot(icon);
    if (!root) return;

    // Instagram reuses these blocks when moving between posts, so check what's there.
    const many = slidesIn(root).length > 0;
    const label = many ? 'Download all' : 'Download';
    const make = () => makeButton('post', many ? 'all' : 'one', label, () => savePost(root));
    const existing = root.querySelector('.abducto-post');
    if (!existing) {
      let slot = icon.parentElement;
      while (slot.parentElement.childElementCount === 1) slot = slot.parentElement;
      if (slot.parentElement.tagName === 'SECTION') {
        slot.classList.add('abducto-row'); // a grid row: share the bookmark's cell
        slot.prepend(make());
      } else {
        slot.parentElement.classList.add('abducto-column'); // the reels page's column of icons
        slot.before(make());
      }
    } else if (existing.title !== label && !['busy', 'done'].includes(existing.dataset.state)) {
      existing.replaceWith(make());
    }

    const host = overlayHost(root);
    const overlay = root.querySelector('.abducto-overlay')
      ?? makeButton('overlay', 'one', 'Download this one', () => saveSlide(root));
    // Feed videos have the username and "..." menu on top of the video: sit below them.
    overlay.classList.toggle('abducto-lower', !!host.querySelector(MENU_ICON));
    if (overlay.parentElement === host) return;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.append(overlay);
  }

  function addStoryButton() {
    if (document.querySelector('.abducto-story')) return;
    const control = document.querySelector(STORY_ICON)?.closest('[role="button"]')?.parentElement;
    control?.before(makeButton('story', 'one', 'Download story', saveStory));
  }

  function scan() {
    if (location.pathname.startsWith('/stories/')) addStoryButton();
    else document.querySelectorAll(SAVE_ICON).forEach(addPostButtons);
  }

  let queued = false;
  function queueScan() {
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      try { scan(); } catch (err) { console.error('[Abductogram]', err); }
    }, 150);
  }

  new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true });
  // Posts off screen have no size yet, and images gain theirs on load.
  addEventListener('scroll', queueScan, { capture: true, passive: true });
  document.addEventListener('load', queueScan, true);
  queueScan();
})();
