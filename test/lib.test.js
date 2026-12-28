const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../src/lib.js');

const img = (w, h, url = `https://x.cdninstagram.com/${w}.jpg`) => ({ width: w, height: h, url });
const photo = (...c) => ({ media_type: 1, image_versions2: { candidates: c } });
const video = (w, h) => ({
  media_type: 2,
  image_versions2: { candidates: [img(1080, 1920)] },
  video_versions: [{ type: 101, ...img(w, h, 'https://x.fbcdn.net/v.mp4?a=1') }],
});
const taken_at = new Date(2026, 11, 28, 12).getTime() / 1000;
const post = { user: { username: 'mclarenf1' }, taken_at, code: 'ABC' };

test('shortcode to pk', () => {
  assert.equal(lib.shortcodeToPk('B'), '1');
  assert.equal(lib.shortcodeToPk('BA'), '64');
  assert.equal(lib.shortcodeToPk('__________'), (64n ** 10n - 1n).toString());
  // The suffix on private posts' links is ignored.
  assert.equal(lib.shortcodeToPk('DhcxR8lj8z1abcdefghijk'), lib.shortcodeToPk('DhcxR8lj8z1'));
  assert.throws(() => lib.shortcodeToPk('a!b'));
});

test('ids from paths', () => {
  assert.equal(lib.shortcodeFromPath('/p/DhcxR8lj8z1/'), 'DhcxR8lj8z1');
  assert.equal(lib.shortcodeFromPath('/mclarenf1/reel/Dg8lS0DPNQL/'), 'Dg8lS0DPNQL');
  assert.equal(lib.shortcodeFromPath('/reels/DhfWLv7xDPH'), 'DhfWLv7xDPH');
  assert.equal(lib.shortcodeFromPath('/mclarenf1/'), null);
  assert.equal(lib.shortcodeFromPath('/'), null);
  assert.equal(lib.storyPkFromPath('/stories/someone/123456/'), '123456');
  assert.equal(lib.storyPkFromPath('/stories/someone/'), null);
  assert.equal(lib.storyPkFromPath('/stories/highlights/18091559438461047/'), null);
});

test('picks the largest version, first on a tie', () => {
  assert.equal(lib.largest([img(640, 800), img(1440, 1800), img(1080, 1350)]).width, 1440);
  assert.equal(lib.largest([img(1, 1, 'first'), img(1, 1, 'second')]).url, 'first');
  assert.equal(lib.largest(undefined), null);
});

test('extension follows the format served', () => {
  assert.equal(lib.extensionFor('https://x/a.heic?stp=dst-jpg_e35', false), 'jpg');
  assert.equal(lib.extensionFor('https://x/a.webp', false), 'webp');
  assert.equal(lib.extensionFor('https://x/a', false), 'jpg');
  assert.equal(lib.extensionFor('https://x/a', true), 'mp4');
});

test('single photo has no number', () => {
  assert.deepEqual(lib.filesFor({ ...post, ...photo(img(640, 800), img(1080, 1350)) }), [
    { url: 'https://x.cdninstagram.com/1080.jpg', filename: 'Abductogram/mclarenf1_2026-12-28_ABC.jpg' },
  ]);
});

test('mixed carousel keeps slide order', () => {
  const files = lib.filesFor({ ...post, carousel_media: [photo(img(1080, 1350)), video(720, 1280), photo(img(900, 900))] });
  assert.deepEqual(files.map((f) => f.filename.split('_').pop()), ['01.jpg', '02.mp4', '03.jpg']);
  assert.match(files[1].url, /v\.mp4/);
});

test('odd names are safe, a slide without media is null', () => {
  assert.equal(
    lib.filesFor({ ...photo(img(1, 1)), user: { username: '../.x' }, pk: '9' })[0].filename,
    'Abductogram/__.x_9.jpg');
  assert.deepEqual(lib.filesFor({ ...post, media_type: 1 }), [null]);
});
