# Abductogram

A Chrome extension that saves Instagram photos, videos, carousels and stories in one click.

## Install
1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and choose this folder.
3. Reload any Instagram tabs that were already open.

After changing the code, press the reload arrow on the extension's card, then reload Instagram.

## Use
| Button | Saves |
|---|---|
| Dark circle on the photo or video | The one showing now |
| Icon next to the bookmark | Everything in the post |
| Icon next to pause in a story or highlight | That story |

Files go to `Downloads/Abductogram/`, named `username_date_postcode_slide`. If Chrome's
"Ask where to save each file before downloading" setting is on, it asks for every file.

## Limits
- Videos save as the best MP4 Instagram offers with sound included, often 720p.
- Photos with music save as the photo only.
- Instagram must be set to English: buttons are placed by finding its icon labels.

## How it works
- `src/content.js` adds the buttons. On a click it asks Instagram's own media endpoint for
  that post, using your existing login. Nothing is sent anywhere else.
- `src/page-bridge.js` reads the current story's id from the page.
- `src/background.js` saves the files, and only from Instagram's media servers.
- `src/lib.js` holds the pure helpers. Test them with `node --test`.

If Instagram changes its site and buttons vanish, start with the block at the top of
`src/content.js`: the selectors and app id are all there.
