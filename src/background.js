// Saves files. Only accepts Instagram's media hosts and the Abductogram folder.
const HOSTS = /(^|\.)(cdninstagram\.com|fbcdn\.net)$/;
const FILENAME = /^Abductogram\/[\w-][\w.-]*\.(jpg|png|webp|heic|avif|mp4)$/;
const PARALLEL = 3;

function allowed({ url, filename }) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && HOSTS.test(u.hostname) && FILENAME.test(filename);
  } catch {
    return false;
  }
}

// Resolves once the file is on disk, so the tick on the button means "saved".
function finished(id) {
  return new Promise((resolve, reject) => {
    const settle = (state, error) => {
      if (state !== 'complete' && state !== 'interrupted') return;
      chrome.downloads.onChanged.removeListener(onChanged);
      if (state === 'complete') resolve();
      else reject(new Error(error || 'interrupted'));
    };
    const onChanged = (d) => {
      if (d.id === id && d.state) settle(d.state.current, d.error?.current);
    };
    chrome.downloads.onChanged.addListener(onChanged);
    // It may have finished before the listener was added.
    chrome.downloads.search({ id }).then(([d]) => d && settle(d.state, d.error));
  });
}

async function save(file) {
  if (!allowed(file)) throw new Error('unexpected file address');
  await finished(await chrome.downloads.download({
    url: file.url,
    filename: file.filename,
    conflictAction: 'uniquify',
  }));
}

async function saveAll(files) {
  const queue = [...files];
  const errors = [];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      try { await save(f); } catch (e) { errors.push(e.message); }
    }
  }));
  return { saved: files.length - errors.length, errors };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || msg?.type !== 'save' || !Array.isArray(msg.files)) return;
  saveAll(msg.files).then(sendResponse);
  return true; // answering asynchronously
});
