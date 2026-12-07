# Chrome Web Store listing: Clobber 2.0.0

Paste into the existing item (ephopofpbppnohcfmaddpcodbecndnnb) in the Developer
Dashboard. Package: `clobber-v2.0.0.zip` from the GitHub v2.0.0 release.

## Short description (132 char max)

Point at any page, say what should change, hand the list to any AI model. Cmd-click to annotate, edit text in place, swap images.

## Detailed description

Clobber is the world's tiniest CMS: the page is the editor, your AI does the editing.

Telling an AI which part of a page you mean takes paragraphs: "the second card's subtitle, on mobile, a bit lower". The browser already knows all of that. Clobber lets you point instead of describe.

HOW IT WORKS

Turn Clobber on in a tab with the toolbar button or Alt+Shift+C. Hold Cmd (Ctrl on Windows) and click any element to leave a note. Click text to edit it right where it sits, and the note shows a word-level diff of the change. Swap any image for a file on your computer. Collect notes across as many pages as you like, then press Copy and paste one brief into Claude, ChatGPT, Cursor or any agent.

EVERY NOTE REMEMBERS WHAT YOU SAW

Each note carries the context it was made in: window size and pixel density, touch or mouse, light or dark mode, the @media rules styling the element, the scroll position, and what was open or focused. "Make it smaller" at 390 px on a phone means the phone layout, and now the agent knows that too.

PRIVATE BY DESIGN

Clobber runs entirely on your computer. No accounts, no servers, no analytics. Your notes leave your computer only when you paste them somewhere yourself.

ALSO A CLAUDE CODE SKILL

Prefer working on your local site? The /clobber skill for Claude Code opens it with the same notes, then applies them when you say "apply the Clobber notes".

Under 800 lines of plain JavaScript, MIT licence: https://github.com/savonge/clobber

## Category

Developer Tools

## Language

English

## Privacy tab

Single purpose: Leave notes, text edits and image swaps on web pages and copy them as one brief for an AI model.

Permission justifications:

- **Host permission (all sites):** Clobber annotates whatever page the user is working on, including logged-in apps and local dev servers, and follows them from page to page. It stays inactive on a page until the user turns it on in that tab.
- **scripting:** injects the note overlay into tabs that were already open when the user turns Clobber on.
- **storage:** keeps the current notes, the last three copied briefs and UI preferences on the user's computer.
- **downloads:** saves a replacement image the user picks into Downloads/Clobber/ so the brief can name a real file path.

Remote code: No.

Data usage: Clobber does not collect or transmit any user data. Tick none of the data types; certify all three disclosures.

Privacy policy URL: https://github.com/savonge/clobber/blob/main/PRIVACY.md

## Screenshots and promo

Screenshots (1280x800): pull stills from `brag-output/brag-linkedin.mp4` or take new ones of the overlay. The v1 screenshots show the old save banner and should be replaced.
