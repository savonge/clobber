# Privacy Policy for Clobber

**Last updated:** December 2026

## Overview

Clobber is a Chrome extension (and a Claude Code skill) for leaving notes on web
pages and handing them to an AI model. It runs entirely on your computer. It does not
collect, transmit or sell any data, and it has no servers.

## What Clobber accesses

- **Pages where you turn it on.** Clobber can run on any site so it can follow you
  from page to page, but it stays inactive until you turn it on in a tab with the
  toolbar button or shortcut. On a page where it is on, it reads the elements you
  Cmd-click (their text, HTML, a CSS selector and a few computed styles) to write
  your notes. With each note it also records the context you made it in: the window
  size and pixel density, whether the device is touch or mouse, light or dark mode and
  reduced motion, the browser name and version, which of the page's `@media` rules
  apply, the scroll position, and which element had focus or was open (by tag, id and
  class, never what you typed into it). All of it stays in the note until you copy it.
- **Extension storage.** Your current notes, the last three copied summaries and a
  few UI preferences are kept in `chrome.storage.local` on your computer. Which tabs
  have edit mode on is kept in session storage and cleared when Chrome closes.
- **Images you choose.** When you pick a replacement image, Clobber saves a copy to
  `Downloads/Clobber/` using Chrome's downloads API, so the summary can name a real
  file path. It does not read any other file.
- **Clipboard.** Copy summary writes the summary to your clipboard when you press it.
  Clobber never reads the clipboard.

## What Clobber does not do

- No analytics, telemetry or tracking of any kind.
- No network requests to anyone. Your notes leave your computer only when you paste
  them somewhere yourself.
- No access to browsing history, cookies, passwords or form data.

## The Claude Code skill

The skill's helper (`clobber-helper.js`) runs on your computer, listens on localhost
only, and saves chosen images and copied summaries under `~/.clobber/`. It makes no
requests beyond the local dev server it serves.

## Data retention

Everything stays on your computer. Clear removes your notes; uninstalling the
extension removes all of its storage. Images in `Downloads/Clobber/` and `~/.clobber/`
are yours to delete.
