/* Clobber 2: point at a live page, say what should change, hand it to any AI.
 *
 * Hold Cmd (Ctrl on Windows) to see what you would select, Cmd-click to annotate.
 * Text is edited in place, images can be swapped for a file from your computer.
 * Plain clicks are never touched. Notes persist across pages; Copy summary puts a
 * Markdown brief on the clipboard and keeps the last 3 batches in a log.
 *
 * One file, three hosts:
 *   - Chrome extension: content script; storage, on/off and image saving go
 *     through chrome.* and the service worker.
 *   - Claude Code skill: served by skill/clobber-helper.js, which injects it into
 *     the pages it proxies; images and summaries are saved through the helper.
 *   - Standalone (any <script> tag): localStorage only, image paths unknown.
 */
(async () => {
  if (window.__clobber2) return;
  window.__clobber2 = true;

  // ---------- host ----------
  const EXT = typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id);
  const HELPER = !EXT && !!document.querySelector('script[data-clobber-helper]');

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const MODKEY = isMac ? 'Meta' : 'Control';
  const modOf = e => (isMac ? e.metaKey : e.ctrlKey);
  const MODLABEL = isMac ? '⌘' : 'Ctrl';
  // Phones and tablets: no Cmd key and no hover, so a Select switch in the tray turns taps into picks.
  const TOUCH = matchMedia('(hover: none) and (pointer: coarse)').matches;

  // ---------- storage: chrome.storage.local in the extension, localStorage elsewhere ----------
  const K = { notes: 'clobber2.notes', log: 'clobber2.log', on: 'clobber2.on', open: 'clobber2.trayOpen' };
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  async function load(k, d) {
    if (EXT) { const r = await chrome.storage.local.get(k); return r[k] ?? d; }
    return lsGet(k, d);
  }
  function save(k, v) {
    if (EXT) chrome.storage.local.set({ [k]: v });
    else localStorage.setItem(k, JSON.stringify(v));
  }
  let notes = await load(K.notes, []);
  let log = await load(K.log, []);
  let trayOpen = await load(K.open, false);
  // On/off: per tab in the extension (kept by the service worker), per site elsewhere.
  let on = EXT ? !!(await chrome.runtime.sendMessage({ type: 'clobber:hello' }).catch(() => null))?.on : TOUCH ? lsGet(K.on, true) : true;
  let view = 'notes'; // notes | log
  // Notes written in another tab show up here too.
  const external = (k, v) => {
    if (k === K.notes) { notes = v || []; renderPins(); renderTray(); }
    if (k === K.log) { log = v || []; renderTray(); }
  };
  if (EXT) chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local') for (const k in ch) external(k, ch[k].newValue); });
  else addEventListener('storage', e => { if (e.key) external(e.key, lsGet(e.key, null)); });

  // ---------- UI host in a shadow root so page CSS can't touch it ----------
  const host = document.createElement('clobber-ui');
  host.style.cssText = 'all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483647;';
  if (TOUCH) host.classList.add('touch');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
  <style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Inter", system-ui, sans-serif; }
    .box { position: fixed; pointer-events: none; border-radius: 3px; display: none; }
    .hover { outline: 1.5px dashed #3b82f6; outline-offset: 2px; background: rgba(59,130,246,.06); }
    .sel { outline: 2px solid #3b82f6; outline-offset: 2px; }
    .tag { position: absolute; left: -2px; top: -22px; font: 500 11px/1 ui-monospace, Menlo, monospace; color: #fff;
           background: #3b82f6; padding: 4px 6px; border-radius: 4px; white-space: nowrap; }
    .pin { position: fixed; pointer-events: auto; width: 22px; height: 22px; margin: -11px 0 0 -11px; border-radius: 50%;
           background: #3b82f6; color: #fff; font: 600 11px/22px system-ui; text-align: center; cursor: pointer;
           box-shadow: 0 0 0 2px #fff, 0 2px 6px rgba(0,0,0,.3); }
    .pin.flash { animation: flash .9s ease 2; }
    @keyframes flash { 50% { transform: scale(1.5); } }

    .pop { position: fixed; pointer-events: auto; width: 300px; background: #fff; color: #111; border-radius: 12px;
           box-shadow: 0 10px 40px rgba(0,0,0,.25), 0 0 0 1px rgba(0,0,0,.06); padding: 10px; display: none; }
    .pop .row { display: flex; align-items: center; gap: 6px; }
    .pop .el { flex: 1; font: 500 11px/1.3 ui-monospace, Menlo, monospace; color: #555; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn { border: 0; border-radius: 7px; padding: 6px 9px; font-size: 12px; font-weight: 500; cursor: pointer; background: #f1f1f3; color: #111; }
    .btn:hover { background: #e6e6ea; }
    .btn:disabled { opacity: .4; cursor: default; }
    .btn.primary { background: #111; color: #fff; }
    .btn.primary:hover { background: #333; }
    .btn.ghost { background: transparent; color: #666; padding: 4px 6px; }
    textarea { width: 100%; margin-top: 8px; border: 1px solid #ddd; border-radius: 8px; padding: 8px; font-size: 13px;
               line-height: 1.4; resize: none; height: 64px; outline: none; color: #111; background: #fff; }
    textarea:focus { border-color: #3b82f6; }
    .hint { font-size: 11px; color: #888; margin-top: 6px; }
    .change { display: none; margin-top: 8px; font-size: 13px; line-height: 1.45; background: #f6f7f9; border-radius: 8px;
              padding: 8px 9px; color: #111; max-height: 140px; overflow: auto; }
    .change .lbl, .imgrow .lbl { display: block; font-size: 10px; font-weight: 600; letter-spacing: .05em; text-transform: uppercase; color: #2563eb; margin-bottom: 4px; }
    .change del { color: #b91c1c; background: #fee2e2; text-decoration: line-through; border-radius: 3px; padding: 0 2px; }
    .change ins { color: #166534; background: #dcfce7; text-decoration: none; border-radius: 3px; padding: 0 2px; }
    .imgrow { display: none; gap: 10px; align-items: center; margin-top: 8px; background: #f6f7f9; border-radius: 8px; padding: 8px 9px; }
    .thumb { width: 64px; height: 48px; border-radius: 6px; background: #ddd center/cover no-repeat; flex: none; box-shadow: inset 0 0 0 1px rgba(0,0,0,.08); }
    .imeta { flex: 1; min-width: 0; }
    .iname { font-size: 11px; line-height: 1.4; color: #555; margin-top: 6px; overflow-wrap: anywhere; }
    .iname b { color: #111; font-weight: 600; }
    .iname code { font: 10.5px ui-monospace, Menlo, monospace; color: #2563eb; }
    .pop .foot { justify-content: space-between; margin-top: 8px; }

    .tray { position: fixed; right: 16px; bottom: 16px; pointer-events: auto; background: #111; color: #fff; border-radius: 14px;
            box-shadow: 0 10px 40px rgba(0,0,0,.35); width: 320px; overflow: hidden; }
    .tray.min { width: auto; }
    .thead { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; user-select: none; }
    .logo { font-weight: 700; font-size: 13px; letter-spacing: -.01em; }
    .count { font-size: 12px; color: #aaa; flex: 1; white-space: nowrap; display: flex; align-items: center; min-width: 0; }
    .count.hint { color: #fff; margin: 0; }
    .kbd { display: inline-block; min-width: 18px; height: 18px; padding: 0 4px; margin-right: 5px; border-radius: 4px;
           background: #2a2a2a; box-shadow: inset 0 0 0 1px #4a4a4a, 0 1px 0 #4a4a4a; color: #fff;
           font-size: 11px; font-weight: 600; line-height: 18px; text-align: center; vertical-align: 1px; }
    .switch { width: 30px; height: 18px; border-radius: 9px; background: #444; position: relative; cursor: pointer; flex: none; }
    .switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; transition: left .15s; }
    .switch.on { background: #3b82f6; }
    .switch.on::after { left: 14px; }
    .tbody { border-top: 1px solid #2a2a2a; max-height: 50vh; overflow: auto; }
    .tabs { display: flex; gap: 4px; padding: 8px 12px 0; }
    .tabs .btn { background: transparent; color: #888; }
    .tabs .btn.cur { background: #262626; color: #fff; }
    .list { padding: 6px 12px; }
    .page { font: 500 11px/1.2 ui-monospace, Menlo, monospace; color: #888; margin: 10px 0 4px; }
    .item { display: flex; gap: 8px; align-items: flex-start; padding: 6px 0; font-size: 13px; line-height: 1.35; }
    .item .n { flex: none; width: 18px; height: 18px; border-radius: 50%; background: #3b82f6; font-size: 10px; font-weight: 600; text-align: center; line-height: 18px; }
    .item .t { flex: 1; cursor: pointer; }
    .item .t small { display: block; color: #888; font-size: 11px; margin-top: 2px; }
    .item .x { background: none; border: 0; color: #666; cursor: pointer; font-size: 14px; padding: 0 2px; }
    .item .x:hover { color: #fff; }
    .empty { color: #999; font-size: 12px; line-height: 1.5; padding: 10px 0; }
    .empty b { color: #fff; }
    .actions { display: flex; gap: 6px; padding: 10px 12px 12px; }
    .actions .btn { background: #262626; color: #fff; }
    .actions .btn.primary { background: #3b82f6; flex: 1; }
    .actions { justify-content: flex-end; }
    .hcopy { background: #3b82f6; color: #fff; padding: 5px 11px; flex: none; }
    .hcopy:hover { background: #2563eb; }
    .count .notes { display: inline-flex; align-items: center; gap: 4px; color: #ddd; border-radius: 6px; padding: 3px 6px; margin: -3px -6px; }
    .thead:hover .count .notes { background: #262626; color: #fff; }
    .caret { width: 10px; height: 10px; transition: transform .15s; }
    .caret.open { transform: rotate(180deg); }
    .toast { position: fixed; left: 50%; bottom: 72px; transform: translateX(-50%); background: #111; color: #fff; font-size: 13px;
             padding: 9px 14px; border-radius: 10px; pointer-events: none; opacity: 0; transition: opacity .2s;
             box-shadow: 0 10px 40px rgba(0,0,0,.35); max-width: calc(100vw - 32px); text-align: center; }
    .toast .kbd { margin: 0 2px; }
    .toast.show { opacity: 1; }
    .thead .pickbtn { background: #262626; color: #fff; padding: 5px 10px; flex: none; }
    .thead .pickbtn.on { background: #fff; color: #111; }

    /* touch: fingers need bigger targets, and 16px text stops iOS zooming into the field */
    :host(.touch) .pin { width: 28px; height: 28px; margin: -14px 0 0 -14px; font-size: 13px; line-height: 28px; }
    :host(.touch) .pin::before { content: ""; position: absolute; inset: -8px; }
    :host(.touch) .btn { padding: 9px 12px; font-size: 14px; min-height: 38px; }
    :host(.touch) .pop { padding: 12px; }
    :host(.touch) textarea { font-size: 16px; height: 80px; }
    :host(.touch) .tray, :host(.touch) .tray.min { left: 10px; right: 10px; bottom: calc(10px + env(safe-area-inset-bottom)); width: auto; }
    :host(.touch) .thead { min-height: 52px; }
    :host(.touch) .count { white-space: normal; line-height: 1.25; }
    :host(.touch) .item { padding: 8px 0; font-size: 14px; }
    :host(.touch) .item .x { padding: 8px 10px; font-size: 16px; }
    :host(.touch) .toast { bottom: calc(76px + env(safe-area-inset-bottom)); }
  </style>
  <div class="box hover"><span class="tag"></span></div>
  <div class="box sel"></div>
  <div class="pins"></div>
  <div class="pop">
    <div class="row">
      <span class="el"></span>
      <button class="btn parent" title="Select parent (↑)">↑ Parent</button>
      <button class="btn child" title="Back to the child (↓)">↓ Child</button>
      <button class="btn ghost close" title="Cancel (Esc)">✕</button>
    </div>
    <div class="change"></div>
    <div class="imgrow">
      <div class="thumb"></div>
      <div class="imeta"><span class="lbl">Image</span><button class="btn pick">Choose image…</button><div class="iname"></div></div>
      <input type="file" accept="image/*" hidden>
    </div>
    <textarea placeholder="What should change?"></textarea>
    <div class="row foot">
      <span class="hint"></span>
      <button class="btn primary save">Add note</button>
    </div>
  </div>
  <div class="tray"></div>
  <div class="toast"></div>`;
  // Mounted only while edit mode is on, so pages where it's off are left untouched.
  const mount = () => { if (!host.isConnected) document.documentElement.appendChild(host); };
  const unmount = () => host.remove();

  const $ = s => root.querySelector(s);
  const hoverBox = $('.hover'), hoverTag = $('.hover .tag'), selBox = $('.sel'), pinsEl = $('.pins');
  const pop = $('.pop'), popEl = $('.pop .el'), popTa = $('.pop textarea'), popHint = $('.pop .hint'), popChange = $('.pop .change');
  const imgRow = $('.imgrow'), thumb = $('.thumb'), iname = $('.iname'), fileIn = $('.imgrow input');
  const tray = $('.tray'), toastEl = $('.toast');
  const isOurs = e => e.composedPath().includes(host);

  // ---------- element helpers ----------
  const INLINE = new Set(['A','B','STRONG','I','EM','SPAN','SMALL','SUP','SUB','BR','MARK','CODE','ABBR','U','S']);
  const isTextEl = el => el.innerText && el.innerText.trim() && el.children.length < 20 &&
    [...el.querySelectorAll('*')].every(c => INLINE.has(c.tagName)) && !['INPUT','TEXTAREA','SELECT','IMG','SVG','VIDEO','CANVAS'].includes(el.tagName);
  const bgUrl = el => { const m = getComputedStyle(el).backgroundImage.match(/url\(["']?(.*?)["']?\)/); return m ? m[1] : null; };
  const isImage = el => el.tagName === 'IMG' || !!bgUrl(el);
  const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
  const SAVE_DIR = EXT ? 'Downloads/Clobber' : HELPER ? '~/.clobber/images' : null;
  // Saves a chosen image somewhere an AI agent can read it, returns its absolute path.
  async function saveImage(file) {
    if (EXT) {
      const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
      const r = await chrome.runtime.sendMessage({ type: 'clobber:save-image', name: file.name, dataUrl }).catch(() => null);
      return r && r.path || null;
    }
    if (HELPER) {
      const r = await fetch('/__clobber/image?name=' + encodeURIComponent(file.name), { method: 'POST', body: file }).catch(() => null);
      return r && r.ok ? (await r.json()).path : null;
    }
    return null;
  }
  const words = s => s.trim().split(/\s+/).filter(Boolean);
  // Word-level diff, deletions before insertions, long text trimmed to the changed part plus context.
  function diffHTML(a, b) {
    const A = words(a), B = words(b), n = A.length, m = B.length;
    if (n * m > 250000) return `<del>${esc(a)}</del> <ins>${esc(b)}</ins>`;
    const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
      L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) { out.push(['=', A[i]]); i++; j++; }
      else if (i < n && (j >= m || L[i + 1][j] >= L[i][j + 1])) { out.push(['-', A[i]]); i++; }
      else { out.push(['+', B[j]]); j++; }
    }
    const ch = out.map((o, k) => (o[0] !== '=' ? k : -1)).filter(k => k >= 0);
    if (!ch.length) return '';
    let s0 = 0, e0 = out.length;
    if (out.length > 24) { s0 = Math.max(0, ch[0] - 6); e0 = Math.min(out.length, ch[ch.length - 1] + 7); }
    let html = s0 > 0 ? '… ' : '';
    for (let k = s0; k < e0;) {
      const t = out[k][0], run = [];
      while (k < e0 && out[k][0] === t) run.push(out[k++][1]);
      const txt = esc(run.join(' '));
      html += (t === '=' ? txt : t === '-' ? `<del>${txt}</del>` : `<ins>${txt}</ins>`) + ' ';
    }
    return html.trim() + (e0 < out.length ? ' …' : '');
  }
  const label = el => {
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    const cls = [...el.classList].slice(0, 2);
    if (cls.length) s += '.' + cls.join('.');
    return s;
  };
  const cssEsc = s => (window.CSS && CSS.escape ? CSS.escape(s) : s);
  function selectorFor(el) {
    if (el.id && document.querySelectorAll('#' + cssEsc(el.id)).length === 1) return '#' + cssEsc(el.id);
    const parts = [];
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      let p = n.tagName.toLowerCase();
      if (n.id) { parts.unshift('#' + cssEsc(n.id)); break; }
      const cls = [...n.classList].slice(0, 2).map(cssEsc);
      if (cls.length) p += '.' + cls.join('.');
      const sib = n.parentElement ? [...n.parentElement.children].filter(c => c.tagName === n.tagName) : [];
      if (sib.length > 1) p += `:nth-of-type(${sib.indexOf(n) + 1})`;
      parts.unshift(p);
      const sel = parts.join(' > ');
      try { if (document.querySelectorAll(sel).length === 1) return sel; } catch {}
      if (n === document.body) break;
    }
    return parts.join(' > ');
  }
  const STYLE_KEYS = ['font-size','font-weight','line-height','font-family','letter-spacing','text-align','color','background-color','background-image',
    'margin','padding','width','height','display','position','flex-direction','gap','grid-template-columns','align-items','justify-content','border-radius','opacity'];
  const stylesOf = el => { const cs = getComputedStyle(el); const o = {}; STYLE_KEYS.forEach(k => o[k] = cs.getPropertyValue(k)); return o; };
  const clip = (s, n) => (s = (s || '').replace(/\s+/g, ' ').trim()).length > n ? s.slice(0, n - 1) + '…' : s;

  // ---------- context: what the screen, the CSS and the page looked like when a note was made ----------
  const mq = q => matchMedia(q).matches;
  const envNow = () => ({
    w: innerWidth, h: innerHeight, dpr: Math.round(devicePixelRatio * 100) / 100,
    pointer: mq('(pointer: coarse)') ? 'touch' : mq('(pointer: fine)') ? 'mouse' : 'no pointer',
    hover: mq('(hover: hover)'), dark: mq('(prefers-color-scheme: dark)'), reduced: mq('(prefers-reduced-motion: reduce)'),
  });
  function browserName() {
    const ua = navigator.userAgent; let m;
    const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'macOS'
      : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
    const b = (m = ua.match(/CriOS\/(\d+)/)) ? `Chrome ${m[1]} (WebKit)`
      : (m = ua.match(/FxiOS\/(\d+)/)) ? `Firefox ${m[1]} (WebKit)`
      : (m = ua.match(/Edg\w*\/(\d+)/)) ? `Edge ${m[1]} (Blink)`
      : (m = ua.match(/OPR\/(\d+)/)) ? `Opera ${m[1]} (Blink)`
      : (m = ua.match(/Electron\/(\d+)/)) ? `Electron ${m[1]} (Blink, Chrome ${(ua.match(/Chrome\/(\d+)/) || [])[1] || '?'})`
      : (m = ua.match(/Firefox\/(\d+)/)) ? `Firefox ${m[1]} (Gecko)`
      : (m = ua.match(/Chrome\/(\d+)/)) ? `Chrome ${m[1]} (Blink)`
      : (m = ua.match(/Version\/(\d+(?:\.\d+)?).*Safari/)) ? `Safari ${m[1]} (WebKit)`
      : /AppleWebKit/.test(ua) ? 'WebKit browser' : 'unknown browser';
    return os ? `${b} on ${os}` : b;
  }
  // The @media blocks that matched when the note was made: the ones holding a rule for this
  // element, and, as a fallback, every query active on the page. Cross-origin sheets are skipped.
  function mediaFor(el) {
    const hit = new Set(), active = new Set();
    const walk = (rules, conds) => {
      for (const r of rules) {
        if (r.media && r.cssRules) {                       // @media
          const c = r.conditionText || r.media.mediaText;
          if (!mq(c)) continue;
          active.add(c); walk(r.cssRules, [...conds, c]);
        } else if (r.styleSheet) {                         // @import
          try { walk(r.styleSheet.cssRules, conds); } catch {}
        } else if (r.selectorText) {
          if (conds.length) try { if (el.matches(r.selectorText)) hit.add(conds.join(' and ')); } catch {}
          if (r.cssRules && r.cssRules.length) walk(r.cssRules, conds); // nested CSS
        } else if (r.cssRules) walk(r.cssRules, conds);    // @supports, @layer, @container
      }
    };
    for (const s of document.styleSheets) {
      let rules; try { rules = s.cssRules; } catch { continue; }
      const own = s.media && s.media.length ? s.media.mediaText : '';
      if (own && !mq(own)) continue;
      walk(rules, own ? [own] : []);
    }
    return { el: [...hit].slice(0, 8), all: [...active].slice(0, 10) };
  }
  // Where the element sat on screen, and whether it rides in something fixed or sticky.
  function scrollOf(el) {
    const r = el.getBoundingClientRect();
    let pinned = null;
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const p = getComputedStyle(n).position;
      if (p === 'fixed' || p === 'sticky') { pinned = n === el ? `${p} itself` : `inside a ${p} ${label(n)}`; break; }
    }
    return { y: Math.round(scrollY), max: Math.max(0, Math.round(document.documentElement.scrollHeight - innerHeight)),
             top: Math.round(r.top), left: Math.round(r.left), pinned };
  }
  // Transient state the note may depend on. Hover is left out: a Cmd-click always hovers.
  function stateOf(el) {
    const out = [];
    const a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement && a !== host)
      out.push('focus ' + (a === el ? 'on this element' : el.contains(a) ? 'inside it, on ' + label(a) : 'on ' + label(a)));
    const OPEN = 'details[open], dialog[open], [aria-expanded="true"], [aria-selected="true"], [data-state="open"], [data-state="active"]';
    let open; try { open = el.closest(OPEN + ', [popover]:popover-open'); } catch { open = el.closest(OPEN); } // :popover-open is recent
    if (open) out.push('open/selected: ' + (open === el ? 'this element' : label(open)));
    try { ['checked', 'disabled', 'invalid'].forEach(s => { if (el.matches(':' + s)) out.push(s); }); } catch {}
    const cls = n => clip(n.getAttribute('class') || '', 120);
    if (cls(document.documentElement)) out.push(`<html class="${cls(document.documentElement)}">`);
    if (document.body && cls(document.body)) out.push(`<body class="${cls(document.body)}">`);
    return out;
  }
  // Set by skill/clobber-helper.js in --dir mode: the file this page was served from.
  const sourceFile = () => document.querySelector('script[data-clobber-helper]')?.dataset.clobberFile || null;
  const place = (box, el) => {
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };

  // ---------- state ----------
  let modHeld = false, lastTarget = null, current = null, orig = null, origOuter = '', editing = false, imgInfo = null, imgPick = null, snap = null;
  let picking = TOUCH, trail = []; // trail: the children ↑ Parent walked up from, for ↓ Child

  // ---------- hover outline while Cmd is held ----------
  function showHover() {
    if (!on || !modHeld || !lastTarget || current) { hoverBox.style.display = 'none'; return; }
    place(hoverBox, lastTarget);
    hoverTag.textContent = label(lastTarget);
  }
  addEventListener('mousemove', e => {
    if (isOurs(e)) { lastTarget = null; hoverBox.style.display = 'none'; return; }
    lastTarget = e.target;
    if (modOf(e) !== modHeld) modHeld = modOf(e);
    showHover();
  }, true);
  addEventListener('keydown', e => { if (e.key === MODKEY) { modHeld = true; showHover(); } }, true);
  addEventListener('keyup', e => { if (e.key === MODKEY) { modHeld = false; showHover(); } }, true);
  addEventListener('blur', () => { modHeld = false; showHover(); });

  // ---------- touch: with Select on, a tap picks what it lands on ----------
  // Picked on pointerup, not click: iOS skips click on elements that look inert. A finger that
  // moved is a scroll, not a tap. Registered before `swallow`, which stops the event for the page.
  let down = null;
  if (TOUCH) {
    addEventListener('pointerdown', e => { down = on && picking && !isOurs(e) && e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.target } : null; }, true);
    addEventListener('pointercancel', () => { down = null; }, true);
    addEventListener('pointerup', e => {
      const d = down; down = null;
      if (!d || !on || !picking || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 10) return;
      if (current && editing && e.composedPath().includes(current)) return; // a tap in the text moves the caret
      select(d.t);
    }, true);
  }

  // ---------- Cmd-click (or a tap with Select on): swallow it entirely, select instead ----------
  const swallow = e => {
    if (!on || isOurs(e)) return;
    // While text is being edited in place, plain clicks inside it only move the caret:
    // no link navigation, no button action, no page handlers. Mousedown keeps its default
    // so caret placement and word selection still work.
    if (current && editing && (!modOf(e) || picking) && e.composedPath().includes(current)) {
      e.stopImmediatePropagation();
      if (e.type === 'click' || e.type === 'auxclick') e.preventDefault();
      return;
    }
    if (!modOf(e) && !picking) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click' && !picking) select(e.target);
  };
  ['pointerdown','mousedown','pointerup','mouseup','click','auxclick','dblclick'].forEach(t => addEventListener(t, swallow, true));

  // ---------- popover ----------
  function select(el, keepTrail) {
    if (current) endEdit(false);
    if (!keepTrail) trail = [];
    current = el;
    orig = el.innerHTML;
    origOuter = el.outerHTML;
    // Taken now, before Clobber makes the element editable or the user scrolls away.
    snap = { env: envNow(), browser: browserName(), media: mediaFor(el), scroll: scrollOf(el), state: stateOf(el),
             hash: location.hash, file: sourceFile() };
    hoverBox.style.display = 'none';
    place(selBox, el);
    popEl.textContent = label(el);
    $('.pop .parent').disabled = !el.parentElement || el === document.body;
    $('.pop .child').disabled = !trail.length;
    popTa.value = '';
    popChange.style.display = 'none'; popChange.innerHTML = '';
    imgRow.style.display = 'none'; iname.innerHTML = ''; imgPick = null; imgInfo = null;
    const image = isImage(el);
    editing = !image && isTextEl(el);
    if (image) {
      const r = el.getBoundingClientRect();
      const src = el.tagName === 'IMG' ? (el.currentSrc || el.src) : new URL(bgUrl(el), location.href).href;
      imgInfo = { src, shown: `${Math.round(r.width)} × ${Math.round(r.height)}`,
                  natural: el.tagName === 'IMG' && el.naturalWidth ? `${el.naturalWidth} × ${el.naturalHeight}` : null };
      thumb.style.backgroundImage = `url("${src}")`;
      iname.innerHTML = `Now: <b>${esc(decodeURIComponent(src.split('/').pop()))}</b> · ${imgInfo.shown}`;
      imgRow.style.display = 'flex';
      popHint.textContent = 'Choose a new image, or add a note';
    } else if (editing) {
      el.dataset.clobberPrevCe = el.getAttribute('contenteditable') ?? '';
      el.setAttribute('contenteditable', 'true');
      el.addEventListener('input', onTextInput);
      popHint.textContent = 'Edit text in place, or add a note';
      el.dataset.clobberPrevOutline = el.style.outline; el.style.outline = 'none';
      el.dataset.clobberPrevUs = el.style.userSelect; el.style.userSelect = 'text'; el.style.webkitUserSelect = 'text';
    } else {
      popHint.textContent = TOUCH ? '' : 'Enter to add · Esc to cancel';
    }
    pop.style.display = 'block';
    if (TOUCH) tray.style.display = 'none'; // the sheet takes the bar's place at the bottom
    positionPop();
    // On touch the sheet docks at the bottom: lift the element above it so it stays in sight.
    if (TOUCH) { const r = el.getBoundingClientRect(), room = innerHeight - pop.offsetHeight - 24;
      if (r.bottom > room && r.top > 60) scrollBy({ top: Math.min(r.bottom - room, r.top - 60), behavior: 'smooth' }); }
    const focus = () => {
      if (editing) { el.focus(); const s = getSelection(); s.selectAllChildren(el); s.collapseToEnd(); }
      else if (!(TOUCH && image)) popTa.focus(); // no keyboard over an image you are about to swap
    };
    // iOS only raises the keyboard for a focus made inside the tap itself.
    TOUCH ? focus() : setTimeout(focus, 0);
  }
  function onTextInput() {
    const tmp = document.createElement('div'); tmp.innerHTML = orig;
    const d = current && current.innerHTML !== orig ? diffHTML(tmp.textContent, current.innerText) : '';
    popChange.innerHTML = d ? '<span class="lbl">Change to send</span>' + d : '';
    popChange.style.display = d ? 'block' : 'none';
    positionPop();
  }
  $('.pick').onclick = () => fileIn.click();
  fileIn.onchange = () => {
    const f = fileIn.files[0]; fileIn.value = '';
    if (!f || !current) return;
    const url = URL.createObjectURL(f);
    if (!imgPick) imgPick = { origSrc: current.getAttribute('src'), origSrcset: current.getAttribute('srcset'), origBg: current.style.backgroundImage };
    imgPick.file = { name: f.name, size: f.size, type: f.type, path: null };
    imgPick.blob = f;
    if (current.tagName === 'IMG') { current.removeAttribute('srcset'); current.src = url; }
    else current.style.backgroundImage = `url("${url}")`;
    thumb.style.backgroundImage = `url("${url}")`;
    $('.pick').textContent = 'Choose another…';
    iname.innerHTML = `New: <b>${esc(f.name)}</b> · ${kb(f.size)}` +
      (SAVE_DIR ? `<br>Saved to <code>${esc(SAVE_DIR)}</code> when you add the note` : '');
    positionPop(); popTa.focus();
  };
  function positionPop() {
    if (!current) return;
    place(selBox, current);
    if (TOUCH) {
      // A sheet across the bottom of what is visible, so it rides above the on-screen keyboard.
      const vv = window.visualViewport, vw = vv ? vv.width : innerWidth, vh = vv ? vv.height : innerHeight;
      pop.style.width = (vw - 16) + 'px';
      pop.style.left = ((vv ? vv.offsetLeft : 0) + 8) + 'px';
      pop.style.top = Math.max(8, (vv ? vv.offsetTop : 0) + vh - (pop.offsetHeight || 150) - 8) + 'px';
      return;
    }
    const r = current.getBoundingClientRect(), w = 300, h = pop.offsetHeight || 150;
    let top = r.bottom + 10;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 10);
    let left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
  }
  function endEdit(keepText) {
    const el = current;
    if (!el) return;
    if (editing) {
      el.removeEventListener('input', onTextInput);
      const prev = el.dataset.clobberPrevCe;
      prev ? el.setAttribute('contenteditable', prev) : el.removeAttribute('contenteditable');
      delete el.dataset.clobberPrevCe;
      el.style.outline = el.dataset.clobberPrevOutline || ''; delete el.dataset.clobberPrevOutline;
      el.style.userSelect = el.style.webkitUserSelect = el.dataset.clobberPrevUs || ''; delete el.dataset.clobberPrevUs;
      if (!keepText) el.innerHTML = orig;
    }
    if (imgPick && !keepText) {
      if (el.tagName === 'IMG') { imgPick.origSrc != null ? el.setAttribute('src', imgPick.origSrc) : el.removeAttribute('src');
        if (imgPick.origSrcset != null) el.setAttribute('srcset', imgPick.origSrcset); }
      else el.style.backgroundImage = imgPick.origBg;
    }
    imgPick = null; $('.pick').textContent = 'Choose image…';
    current = null; editing = false;
    pop.style.display = 'none'; selBox.style.display = 'none'; tray.style.display = '';
  }
  let committing = false;
  async function commit() {
    const el = current;
    if (!el || committing) return;
    if (imgPick && imgPick.blob && !imgPick.file.path) {
      committing = true; $('.pop .save').textContent = 'Saving…';
      imgPick.file.path = await saveImage(imgPick.blob);
      committing = false; $('.pop .save').textContent = 'Add note';
      if (current !== el) return;
    }
    const text = popTa.value.trim();
    const changed = editing && el.innerHTML !== orig;
    const tmp = document.createElement('div'); tmp.innerHTML = orig;
    const before = tmp.innerText, after = el.innerText;
    const image = imgPick && imgPick.file ? { ...imgInfo, file: { ...imgPick.file } } : null;
    if (!text && !changed && !image) { endEdit(false); return; }
    const sel = selectorFor(el), url = location.href.split('#')[0];
    const prev = notes.find(n => n.url === url && n.selector === sel);
    if (prev) {
      if (changed) prev.change = { from: prev.change ? prev.change.from : before.trim(), to: after.trim() };
      if (text) prev.note = prev.note ? prev.note + '. ' + text : text;
      if (image) prev.image = image;
      prev.width = innerWidth;
      Object.assign(prev, snap, { styles: stylesOf(el) });
      save(K.notes, notes); endEdit(true); renderPins(); renderTray(); return;
    }
    notes.push({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      url: location.href.split('#')[0], path: location.pathname, title: document.title,
      width: innerWidth, selector: selectorFor(el), label: label(el),
      text: clip(changed ? before : el.innerText, 140),
      html: clip(origOuter, 400),
      styles: stylesOf(el),
      note: text,
      change: changed ? { from: before.trim(), to: after.trim() } : null,
      image, img: imgInfo,
      ...snap,
      at: new Date().toISOString(),
    });
    save(K.notes, notes);
    endEdit(true);
    renderPins(); renderTray();
  }
  $('.pop .save').onclick = commit;
  $('.pop .close').onclick = () => endEdit(false);
  $('.pop .parent').onclick = () => { const c = current, p = c && c.parentElement; if (p) { endEdit(false); trail.push(c); select(p, true); } };
  $('.pop .child').onclick = () => { const c = trail.pop(); if (c && c.isConnected) { endEdit(false); select(c, true); } };
  // keys while the popover is open (works from the textarea and from in-place text editing)
  addEventListener('keydown', e => {
    if (!current) return;
    const inTa = e.composedPath().includes(popTa);
    if (editing && modOf(e) && e.key.toLowerCase() === 'a' && !inTa) { e.preventDefault(); getSelection().selectAllChildren(current); return; }
    if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
    else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); }
    else if (e.key === 'ArrowUp' && (e.altKey || (!inTa && !editing))) { e.preventDefault(); $('.pop .parent').click(); }
    else if (e.key === 'ArrowDown' && (e.altKey || (!inTa && !editing)) && trail.length) { e.preventDefault(); $('.pop .child').click(); }
  }, true);

  // ---------- pins ----------
  function renderPins() {
    pinsEl.innerHTML = '';
    if (!on) return;
    const here = location.href.split('#')[0];
    notes.forEach((n, i) => {
      if (n.url !== here) return;
      let el; try { el = document.querySelector(n.selector); } catch {}
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const p = document.createElement('div');
      p.className = 'pin'; p.textContent = i + 1; p.title = n.note || 'Text change';
      p.style.left = r.left + 'px'; p.style.top = r.top + 'px';
      p.onclick = () => { trayOpen = true; save(K.open, true); view = 'notes'; renderTray(); };
      pinsEl.appendChild(p);
    });
  }
  let raf = 0;
  const reflow = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { renderPins(); positionPop(); if (!modHeld) hoverBox.style.display = 'none'; else showHover(); }); };
  addEventListener('scroll', reflow, true);
  addEventListener('resize', reflow);
  if (TOUCH && window.visualViewport) { visualViewport.addEventListener('resize', reflow); visualViewport.addEventListener('scroll', reflow); }

  // ---------- tray ----------
  const pagesIn = list => [...new Set(list.map(n => n.url))];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  function renderTray() {
    const np = pagesIn(notes).length;
    // Until the first note, the pill says how to make one.
    const hint = on && !notes.length;
    // With notes, the pill carries the count, a view/hide toggle for the list and Copy, always in reach.
    const count = !on ? 'Off' : hint ? (TOUCH ? (picking ? 'Tap to add a note' : 'Taps browse. Select to add notes') : `<span class="kbd">${MODLABEL}</span>click to add a note`)
      : `<span class="notes" title="${trayOpen ? 'Hide' : 'Show'} the list">${plural(notes.length, 'note')}` +
        // the list opens upward, so the caret points up while closed and down while open
        `<svg class="caret${trayOpen ? ' open' : ''}" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6.5 5 3.5 8 6.5"/></svg></span>`;
    const pickBtn = on && TOUCH ? `<button class="btn pickbtn${picking ? ' on' : ''}" data-act="pick" title="${picking ? 'Taps pick elements' : 'Taps browse the page'}">Select</button>` : '';
    const copyBtn = on && notes.length ? `<button class="btn hcopy" data-act="copy" title="Copy the summary for ${plural(np, 'page')}">Copy</button>` : '';
    tray.className = 'tray' + (trayOpen && on ? '' : ' min');
    let body = '';
    if (trayOpen && on) {
      body += `<div class="tbody"><div class="tabs">
        <button class="btn ${view === 'notes' ? 'cur' : ''}" data-view="notes">Notes</button>
        <button class="btn ${view === 'log' ? 'cur' : ''}" data-view="log">Log (${log.length})</button></div><div class="list">`;
      if (view === 'notes') {
        if (!notes.length) body += TOUCH
          ? `<div class="empty">With <b>Select</b> on, tap to leave a note.<br>Text gets edited in place.<br>Turn Select off to scroll menus and follow links.</div>`
          : `<div class="empty">Hold <b>${MODLABEL}</b> and click to leave a note.<br>Text gets edited in place.<br>Plain clicks work as usual, so browse freely.</div>`;
        pagesIn(notes).forEach(u => {
          body += `<div class="page">${esc(new URL(u).pathname)}</div>`;
          notes.forEach((n, i) => {
            if (n.url !== u) return;
            const main = n.change ? `“${esc(clip(n.change.from, 40))}” → “${esc(clip(n.change.to, 40))}”`
              : n.image ? `Replace image → ${esc(n.image.file.name)}` : esc(n.note);
            const sub = (n.change || n.image) && n.note ? esc(n.note) : esc(n.label) + ' · ' + n.width + 'px';
            body += `<div class="item"><span class="n">${i + 1}</span><span class="t" data-go="${n.id}">${main}<small>${sub}</small></span><button class="x" data-del="${n.id}" title="Delete">✕</button></div>`;
          });
        });
      } else {
        if (!log.length) body += `<div class="empty">Copied batches appear here. The last 3 are kept.</div>`;
        log.forEach((b, i) => {
          const d = new Date(b.at);
          body += `<div class="item"><span class="t">${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}<small>${plural(b.count, 'note')} · ${plural(b.pages, 'page')}</small></span><button class="btn" data-recopy="${i}">Copy again</button></div>`;
        });
      }
      body += `</div></div>`;
      if (view === 'notes' && notes.length) body += `<div class="actions"><button class="btn" data-act="clear">Clear all</button></div>`;
    }
    // The extension's toolbar button is its on/off switch, and on a desktop Clobber stays on:
    // plain clicks already pass through. Only phones, with no toolbar or Cmd key, get a switch here.
    const sw = EXT || !TOUCH ? '' : `<span class="switch ${on ? 'on' : ''}" title="${on ? 'Turn Clobber off' : 'Turn Clobber on'}"></span>`;
    tray.innerHTML = `<div class="thead">${sw}<span class="logo">Clobber</span><span class="count${hint ? ' hint' : ''}">${count}</span>${pickBtn}${copyBtn}</div>${body}`;
  }
  tray.addEventListener('click', e => {
    const t = e.target.closest('[data-view],[data-del],[data-go],[data-act],[data-recopy],.switch,.thead');
    if (!t) return;
    if (t.classList.contains('switch')) { setOn(!on, true); return; }
    if (t.dataset.view) { view = t.dataset.view; renderTray(); return; }
    if (t.dataset.del) { notes = notes.filter(n => n.id !== t.dataset.del); save(K.notes, notes); renderPins(); renderTray(); return; }
    if (t.dataset.go) {
      const n = notes.find(x => x.id === t.dataset.go);
      if (n.url !== location.href.split('#')[0]) { location.href = n.url; return; }
      const el = document.querySelector(n.selector);
      if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(() => { renderPins(); const idx = notes.indexOf(n) + 1; [...pinsEl.children].find(p => p.textContent == idx)?.classList.add('flash'); }, 500); }
      return;
    }
    if (t.dataset.recopy) { copy(log[+t.dataset.recopy].md).then(() => toast('Copied again')); return; }
    if (t.dataset.act === 'copy') { copySummary(); return; }
    if (t.dataset.act === 'pick') { picking = !picking; if (!picking) endEdit(false); renderTray(); toast(picking ? 'Select on: tap to add a note' : 'Select off: taps browse the page'); return; }
    if (t.dataset.act === 'clear') { if (confirm(`Clear ${plural(notes.length, 'note')}?`)) { notes = []; save(K.notes, notes); renderPins(); renderTray(); } return; }
    if (t.classList.contains('thead') && on) { trayOpen = !trayOpen; save(K.open, trayOpen); renderTray(); }
  });

  // ---------- summary ----------
  function buildSummary(list) {
    const pages = pagesIn(list);
    let md = `# Website changes: ${plural(list.length, 'note')} on ${plural(pages.length, 'page')}\n\n` +
      `Apply these changes to the site's source code. Each note gives the page, the element (CSS selector, its text and HTML as rendered) and what should change. ` +
      `Find the element in the source by its text and selector; it may come from a template or data, not literal HTML. ` +
      `Screen, Breakpoints, Position and State describe what the page looked like when the note was made: ` +
      `change the layout the note was made at (its @media block), and recreate the same state before checking your change.\n`;
    const browsers = [...new Set(list.map(n => n.browser).filter(Boolean))];
    if (browsers.length) md += `\nSeen in ${browsers.join(', ')}.\n`;
    pages.forEach(u => {
      const first = list.find(n => n.url === u);
      const q = new URL(u).search;
      md += `\n## ${new URL(u).pathname}  ·  ${first.title}\n${u}\n`;
      const file = list.find(n => n.url === u && n.file)?.file;
      if (file) md += `- Source file: \`${file}\`\n`;
      if (q) md += `- Query string: \`${q}\`. The site may serve a different file or variant for it; edit the one this URL shows.\n`;
      list.forEach((n, i) => {
        if (n.url !== u) return;
        md += `\n### ${i + 1}. ${n.change ? 'Change text' : n.image ? 'Replace image' : n.note}\n`;
        if (n.change) md += `- From: "${n.change.from}"\n- To: "${n.change.to}"\n`;
        if (n.image) md += `- Current image: ${n.image.src} (shown at ${n.image.shown}${n.image.natural ? ', file is ' + n.image.natural : ''})\n` +
          (n.image.file.path
            ? `- New image: \`${n.image.file.path}\` (${kb(n.image.file.size)}). Copy it into the project, optimise it to fit, and point the element at it.\n`
            : `- New image: a file named "${n.image.file.name}" (${kb(n.image.file.size)}) on the user's computer. Ask them where it is, then copy it into the project, optimise it to fit, and point the element at it.\n`);
        else if (n.img) md += `- Image: ${n.img.src} (shown at ${n.img.shown})\n`;
        if ((n.change || n.image) && n.note) md += `- Also: ${n.note}\n`;
        md += `- Element: \`${n.selector}\`\n`;
        if (!n.change && n.text) md += `- Its text: "${n.text}"\n`;
        if (n.hash) md += `- URL hash: \`${n.hash}\`\n`;
        const e = n.env;
        md += e ? `- Screen: ${e.w} × ${e.h} viewport @${e.dpr}x, ${e.pointer}${e.hover ? '' : ', no hover'}, ${e.dark ? 'dark' : 'light'} mode${e.reduced ? ', reduced motion' : ''}\n`
                : `- Viewport: ${n.width}px wide\n`;
        if (n.media) md += n.media.el.length ? `- Breakpoints: styled by ${n.media.el.map(c => `@media ${c}`).join('; ')}\n`
          : `- Breakpoints: no @media rule styles this element${n.media.all.length ? `; active on the page: ${n.media.all.join('; ')}` : ''}\n`;
        const sc = n.scroll;
        if (sc) md += `- Position: scrolled ${sc.y} of ${sc.max}px; element ${sc.top}px from the top of the viewport` +
          (e ? ` (${Math.round(sc.top / e.h * 100)}% down)` : '') + (sc.pinned ? `, ${sc.pinned}` : '') + `\n`;
        if (n.state && n.state.length) md += `- State: ${n.state.join('; ')}\n`;
        const s = n.styles;
        const fam = s['font-family'] ? ' ' + s['font-family'].split(',')[0].replace(/["']/g, '') : '';
        md += `- Styles: font ${s['font-size']}/${s['line-height']} weight ${s['font-weight']}${fam}` +
          (s['letter-spacing'] && s['letter-spacing'] !== 'normal' ? `, tracking ${s['letter-spacing']}` : '') +
          `, color ${s.color}` + (s['background-color'] && !/rgba\(0, 0, 0, 0\)|transparent/.test(s['background-color']) ? `, background ${s['background-color']}` : '') +
          (s['background-image'] && s['background-image'] !== 'none' ? `, background-image ${clip(s['background-image'], 80)}` : '') +
          `, margin ${s.margin}, padding ${s.padding}, size ${s.width} × ${s.height}` +
          (s['border-radius'] && s['border-radius'] !== '0px' ? `, radius ${s['border-radius']}` : '') +
          (s.opacity && s.opacity !== '1' ? `, opacity ${s.opacity}` : '') + `\n`;
        // Layout: only the properties that are not at their default.
        const DEF = { display: '', position: 'static', 'flex-direction': 'row', gap: 'normal', 'grid-template-columns': 'none',
          'align-items': 'normal', 'justify-content': 'normal', 'text-align': 'start' };
        const flex = /flex/.test(s.display || ''), grid = /grid/.test(s.display || '');
        const lay = Object.keys(DEF).filter(k => s[k] && s[k] !== DEF[k] && !(k === 'display' && /^(block|inline)$/.test(s[k])))
          .filter(k => !((k === 'flex-direction' && !flex) || (k === 'grid-template-columns' && !grid) || (k === 'gap' && !flex && !grid)))
          .map(k => `${k} ${clip(s[k], 80)}`);
        if (lay.length) md += `- Layout: ${lay.join(', ')}\n`;
        md += `- HTML: \`${n.html.replace(/`/g, "'")}\`\n`;
      });
    });
    return md;
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      // No async clipboard on plain http (a phone on the helper's Wi-Fi address): best effort.
      const ta = document.createElement('textarea'); ta.value = text; root.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch {} ta.remove();
    }
  }
  async function copySummary() {
    if (!notes.length) return;
    const md = buildSummary(notes);
    await copy(md);
    // Through the helper the brief also lands in ~/.clobber/notes/latest.md, which is how notes
    // made on a phone reach Claude Code on the computer.
    const sent = HELPER && await fetch('/__clobber/summary', { method: 'POST', body: md }).then(r => r.ok, () => false);
    log.unshift({ at: new Date().toISOString(), count: notes.length, pages: pagesIn(notes).length, md });
    log = log.slice(0, 3); save(K.log, log);
    notes = []; save(K.notes, notes);
    renderPins(); renderTray();
    toast(sent ? (TOUCH ? 'Sent to your computer. Ask Claude to apply the Clobber notes.' : 'Summary copied. Paste it, or ask Claude to apply the Clobber notes.')
      : HELPER ? 'The helper did not get it. The brief is in the Log: copy it from there.' : 'Summary copied. Paste it into any model.', 3200);
  }
  let tt;
  function toast(msg, ms = 2400, html = false) {
    toastEl[html ? 'innerHTML' : 'textContent'] = msg; toastEl.classList.add('show');
    clearTimeout(tt); tt = setTimeout(() => toastEl.classList.remove('show'), ms);
  }
  const k = `<span class="kbd">${MODLABEL}</span>`;
  const nw = t => `<span style="white-space:nowrap">${t}</span>`;
  const announce = () => TOUCH ? toast('Edit mode on · tap to add a note', 3200) : toast(`Edit mode on · ${nw(`hold ${k} to see`)}, ${nw(`${k}-click to add a note`)}`, 3200, true);

  // ---------- on / off ----------
  // `announce` is set when the user just switched it on (toolbar, shortcut or tray),
  // never on page loads, so browsing between pages stays quiet.
  function setOn(v, fromTray, shout) {
    const was = on;
    on = v;
    if (!on) endEdit(false);
    // Outside the extension there is no toolbar button, so the tray stays as an Off pill.
    if (on || !EXT) mount(); else unmount();
    if (fromTray && EXT) chrome.runtime.sendMessage({ type: 'clobber:set', on }).catch(() => {});
    else if (!EXT) save(K.on, on);
    renderPins(); renderTray();
    if (on && (shout || (fromTray && !was))) announce();
  }
  if (EXT) chrome.runtime.onMessage.addListener(m => { if (m && m.type === 'clobber:state') setOn(!!m.on, false, !!m.announce); });

  renderTray();
  if (on || !EXT) mount();
  addEventListener('load', renderPins);
  setTimeout(renderPins, 300);
})();
