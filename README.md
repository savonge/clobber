# Clobber

Point at a page, say what should change, hand the list to any AI.

Telling an AI model which part of a page you mean takes paragraphs: "the second
card's subtitle, on mobile, a bit lower". Clobber lets you show it instead. Browse
your site, Cmd-click anything, type what should change. Edit text right on the page.
Swap an image for a file on your computer. Collect as many notes as you like across
as many pages as you like, then copy one summary and paste it into Claude, ChatGPT,
Cursor or any other model or agent.

![License: MIT](https://img.shields.io/badge/license-MIT-green)

## Two ways to use it

| | Chrome extension | Claude Code skill (`/clobber`) |
|---|---|---|
| Works on | Any page in your Chrome | Your local site, in Claude's Browser pane or any browser |
| Turn on | Toolbar button or Option-Shift-C, per tab | `/clobber` (stop with `/clobber off`) |
| Chosen images saved to | `~/Downloads/Clobber/` | `~/.clobber/images/` |
| Hand-off | Copy summary, paste anywhere | Copy summary, or tell Claude "apply the Clobber notes" |

Both run the same overlay (`src/content/clobber.js`), so they look and behave the same.

## Using it

- **Hold ⌘** (Ctrl on Windows) to see what you would select.
- **⌘-click any element** to leave a note. A numbered pin marks it.
- **⌘-click text** to edit it in place. The popover shows the change as it will be
  sent: "We design calm software for ~~busy~~ **angry** teams."
- **⌘-click an image**, then **Choose image…** to swap it for a file from your
  computer. The page shows the new image right away.
- **↑ Parent** (or Option-↑) widens the selection when you hit a word but meant the block.
- **Plain clicks are never touched.** Links, menus and buttons work, so you can click
  through the site and keep annotating. While you edit text in place, clicks inside it
  only move the cursor.
- **The tray** (bottom right) lists notes by page. Click one to jump to it.
- **Copy summary** puts a Markdown brief on the clipboard, empties the list and keeps
  the batch in a **Log** of the last three, so you can copy it again.

Each note in the summary carries the page URL, a CSS selector, the element's text and
HTML, its key styles and layout, which is what an agent needs to find the element in
your source code. It also records the context the note was made in, so the agent changes
the right layout and can see what you saw:

- **Screen**: viewport size and pixel density, touch or mouse, light or dark mode,
  reduced motion. The summary opens with the browser and engine.
- **Breakpoints**: the `@media` blocks that were styling the element.
- **Position**: how far the page was scrolled, where the element sat on screen, and
  whether it rides in something fixed or sticky.
- **State**: what had focus, which menu, tab or `<details>` was open, and the classes on
  `<html>` and `<body>`.
- The URL's query string and hash, and, with the skill serving a folder, the source file.

## Install the extension

1. `git clone git@github.com:savonge/clobber.git`
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and
   pick the `src/` folder. Pin Clobber to the toolbar.
3. For `file://` pages, open Clobber's details in `chrome://extensions` and turn on
   **Allow access to file URLs**.

Clobber needs access to all sites so it can follow you from page to page, but it does
nothing on a page until you turn it on in that tab. See [PRIVACY.md](PRIVACY.md).

## Install the skill

Link (or copy) the `skill/` folder into your Claude Code skills folder:

```bash
ln -s ~/path/to/clobber/skill ~/.claude/skills/clobber
```

Then type `/clobber` in a project. Claude finds your dev server (or serves the folder
of HTML), starts `skill/clobber-helper.js` and opens the site. The helper is a small
proxy that adds Clobber to each page as it passes through: no project file is edited,
so there is nothing to clean up afterwards. Requires Node 18 or later.

## On your phone

Mobile layouts are best reviewed on the phone itself. Start the helper with `--phone`
(or type `/clobber phone`), open `http://localhost:7331/__clobber/phone` on the computer
and scan the code with the phone's camera, on the same Wi-Fi.

- With **Select** on in the Clobber bar, tap anything to leave a note or edit its text.
  Turn Select off to scroll menus and follow links.
- **↑ Parent** widens a tap that landed on something too small, **↓ Child** steps back.
- **Copy** sends the notes to the computer (`~/.clobber/notes/latest.md`), so Claude
  Code can apply them. Each note records the phone's viewport, pixel density and browser.

The helper then listens on your local network, but other devices only get in with the
one-time token in the code's link. Stop it when you are done.

## Try it

`demo/` is a two-page sample site:

```bash
node skill/clobber-helper.js --dir demo
```

and open http://localhost:7331.

## Layout

```
src/                      Chrome extension (load this folder unpacked)
  content/clobber.js      the overlay: notes, in-place text, image swap, tray, summary
  background/             per-tab on/off, toolbar badge, saving images to Downloads
skill/                    Claude Code skill
  SKILL.md                what Claude does for /clobber and when applying notes
  clobber-helper.js       proxy/static server that injects the overlay (--phone for a phone)
  qr.js                   tiny QR encoder for the phone link
  clobber.js              link to src/content/clobber.js
demo/                     sample site for trying it out
docs/v1/                  Clobber 1 (save-to-file editor), kept for reference
```

Clobber 1, which wrote edits straight back to local HTML files, is tagged `v1.0.0`.

## License

MIT
