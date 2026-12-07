---
name: clobber
description: Point at a live page, say what should change, then apply it. Opens the user's site (a running dev server or a folder of HTML) through the Clobber helper so they can Cmd-click any element to leave a note, edit text in place, or swap an image, across several pages, on the computer or on their phone, then hand Claude the whole list at once. Use when the user types /clobber, asks to "review the page visually", "annotate the site", "leave notes on the page", "review it on my phone", or says "apply the Clobber notes".
---

# /clobber

Clobber lets the user show you what to change instead of describing it. They browse
their own site, Cmd-click things, and type what should change. Text can be edited in
place and images swapped for a file from their computer. When they are done, the
notes come to you as one Markdown brief. Every note carries the page, a CSS selector,
the element's text, HTML, styles and layout, and the context it was made in: viewport
size and pixel density, touch or mouse, light or dark mode, the @media blocks that were
styling the element, the scroll position, and any open, focused or toggled state.

Nothing in the project is edited to make this work. The helper serves the site on
its own port and adds Clobber to each HTML page as it passes through.

Files in this skill's folder:
- `clobber-helper.js`: the helper (Node, no dependencies)
- `qr.js`: the QR code for the phone link
- `clobber.js`: the overlay it injects (same file as the Chrome extension's)

## `/clobber` or `/clobber <url | folder>`: start a session

1. **Pick the target.**
   - The user gave a URL (a dev server such as `http://localhost:3000`): proxy it.
   - The user gave a folder, or the project is plain HTML with no dev server: serve the folder.
   - Otherwise look for a running dev server: `.claude/launch.json`, the project's
     `package.json` scripts, or a quick check of the usual ports (3000, 5173, 8000, 8080).
     If one is running, proxy it. If several are, ask which.
   - If the project needs a dev server that is not running, start it the way the
     project normally does, then proxy it.

2. **Start the helper** in the background (it runs until stopped):
   ```bash
   node <this skill's folder>/clobber-helper.js --proxy http://localhost:3000
   node <this skill's folder>/clobber-helper.js --dir /absolute/path/to/site
   ```
   It prints `Clobber helper ready: http://localhost:<port>`. The port starts at 7331
   and moves up if taken. Its state is in `~/.clobber/helper.json`.

3. **Open the page.**
   - In the Claude desktop app, open `http://localhost:<port>` in the Browser pane
     and show the pane.
   - Anywhere else, give the user the URL to open in their browser.

4. **Tell the user how it works**, in a few lines:
   - Hold ⌘ (Ctrl on Windows) to see what would be selected, ⌘-click to leave a note.
   - ⌘-click text to edit it in place; the popover shows the exact change.
   - ⌘-click an image, then Choose image… to swap it for a file from their computer.
   - ↑ Parent widens the selection. Plain clicks work as usual, so they can browse.
   - When done, press **Copy summary** in the tray, then paste it here or just say
     "apply the Clobber notes".

## `/clobber phone`: leave notes on a real phone

For mobile layouts, review on the device itself. Start (or restart) the helper with
`--phone` added:
```bash
node <this skill's folder>/clobber-helper.js --proxy http://localhost:3000 --phone
```
It then also listens on the computer's Wi-Fi address. Other devices need a one-time
token, which the QR code's link sets as a cookie; without it they get 403.

1. Open `http://localhost:<port>/__clobber/phone` (also in `~/.clobber/helper.json` as
   `phone`) in the Browser pane, or give the user the link. It shows the QR code.
2. Tell the user, in a few lines:
   - Scan the code with the phone's camera. The phone must be on the same Wi-Fi.
   - With **Select** on in the Clobber bar, a tap picks what it lands on instead of
     following it. Turn Select off to scroll menus and follow links.
   - ↑ Parent widens a tap that landed too deep, ↓ Child steps back.
   - **Copy** sends the notes to this computer. Then say "apply the Clobber notes".
3. If the phone cannot connect, the computer's firewall is probably blocking incoming
   connections for Node, or the phone is on another network (a guest Wi-Fi, mobile data).

Notes from the phone carry its own screen: viewport, pixel density, touch, browser.

## Applying the notes

When the user pastes a Clobber summary, or says "apply the Clobber notes" (read
`~/.clobber/notes/latest.md`; the helper writes it on every Copy summary):

1. Work through every note. Find each element in the source by its text, selector
   and HTML; the selector describes the rendered page, so the element may come from a
   template, a component or a data file rather than literal HTML.
2. "Change text" notes: replace the text exactly as given, From → To.
3. "Replace image" notes: the new file is at the given path (`~/.clobber/images/…`
   or `~/Downloads/Clobber/…` from the extension). Copy it into the project's image
   folder, convert and size it the way the project handles images, and point the
   element at it. Never reference the file in `~/.clobber` directly.
4. Plain notes are design requests. Change the layout the note was made at:
   **Breakpoints** names the @media blocks that styled the element, so edit inside that
   block (a note made at 390 × 844 under `@media (max-width: 719px)` is about the phone
   layout only) unless the note says otherwise. **Screen** says whether it was a touch
   device, dark mode or reduced motion; a note about tap size or an animation depends on it.
5. **Source file** (pages served with `--dir`) is the file to edit. A **Query string**
   such as `?test` may mean the site serves a staging copy for that URL: edit the file the
   URL actually shows, which the project's own rules usually name.
6. **Position** and **State** say what was on screen: the scroll offset, whether the
   element sits in something fixed or sticky, what was open or focused, and the classes on
   `<html>` and `<body>`. Notes on sticky bars, menus and scroll effects only make sense
   in that state.
7. Follow the project's own rules (CLAUDE.md, staging copies, deploy steps).
8. Reload the page in the Browser pane and check each change in the same context:
   resize to the noted viewport, match dark mode or touch emulation when the note was
   made with them, scroll to the noted offset and open the same menu or tab. Report what
   you changed, note by note, and anything you could not match.
9. Rename `~/.clobber/notes/latest.md` to `applied-<timestamp>.md` so the same batch is
   not applied twice.

## `/clobber off`

Stop the helper: read the pid from `~/.clobber/helper.json` and kill it (or kill
whatever listens on its port). There is nothing to undo in the project.

## Limits

- Links written as absolute URLs to the original server (`http://localhost:3000/…`)
  leave the helper's port, and Clobber disappears on that page. Go back to the
  helper's URL to continue.
- Notes are kept per browser origin, so they belong to the helper's port. Starting
  the helper on a different port starts with an empty list.
- With `--phone`, the site is reachable from the local network for as long as the
  helper runs (token-gated). Stop it with `/clobber off` when the review is done.
- Absolute links to `localhost` in the site's own code point the phone at itself.
- The Chrome extension does the same on any website without the helper. Its notes
  arrive the same way: the user pastes the summary.
