#!/usr/bin/env node
// Clobber helper for the Claude Code skill. Zero dependencies.
//
//   node clobber-helper.js --proxy http://localhost:3000   (any running dev server)
//   node clobber-helper.js --dir ./site                    (a folder of static files)
//   options: --port 7331 (the next free port is used if taken)
//
// It serves the site on its own port and adds Clobber to every HTML page on the
// way out, so no project file is ever edited. It also takes what Clobber sends:
//   POST /__clobber/image?name=…  saves a chosen image to ~/.clobber/images
//   POST /__clobber/summary       saves the copied summary to ~/.clobber/notes/latest.md

const http = require('http'), net = require('net'), fs = require('fs'), path = require('path'), os = require('os');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const target = opt('proxy') ? new URL(opt('proxy')) : null;
const dir = !target ? path.resolve(opt('dir') || '.') : null;
let port = +(opt('port') || 7331);

const HOME = path.join(os.homedir(), '.clobber');
const IMAGES = path.join(HOME, 'images'), NOTES = path.join(HOME, 'notes');
fs.mkdirSync(IMAGES, { recursive: true }); fs.mkdirSync(NOTES, { recursive: true });
const OVERLAY = path.join(__dirname, 'clobber.js');
const TAG = '<script src="/__clobber/clobber.js" data-clobber-helper></script>';

// In --dir mode the helper knows which file it served; Clobber puts it in the summary.
const inject = (html, file) => {
  const tag = file ? TAG.replace(' data-clobber-helper', ` data-clobber-helper data-clobber-file="${file.replace(/[&"<>]/g, c => '&#' + c.charCodeAt(0) + ';')}"`) : TAG;
  const i = html.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return i >= 0 ? html.slice(0, i) + tag + html.slice(i) : html + tag;
};
const readBody = (req, limit = 60 * 1024 * 1024) => new Promise((res, rej) => {
  const chunks = []; let n = 0;
  req.on('data', c => { n += c.length; if (n > limit) { rej(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => res(Buffer.concat(chunks))); req.on('error', rej);
});
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
function uniquePath(folder, name) {
  const safe = path.basename(name || 'image').replace(/[^\w.\- ]+/g, '-') || 'image';
  const ext = path.extname(safe), base = safe.slice(0, safe.length - ext.length);
  let p = path.join(folder, safe), i = 1;
  while (fs.existsSync(p)) p = path.join(folder, `${base}-${i++}${ext}`);
  return p;
}

async function clobberRoute(req, res, url) {
  if (url.pathname === '/__clobber/clobber.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-store' });
    return fs.createReadStream(OVERLAY).pipe(res);
  }
  if (req.method === 'POST' && url.pathname === '/__clobber/image') {
    const p = uniquePath(IMAGES, url.searchParams.get('name'));
    fs.writeFileSync(p, await readBody(req));
    return json(res, 200, { path: p });
  }
  if (req.method === 'POST' && url.pathname === '/__clobber/summary') {
    const md = (await readBody(req, 5 * 1024 * 1024)).toString('utf8');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(NOTES, `notes-${stamp}.md`), md);
    fs.writeFileSync(path.join(NOTES, 'latest.md'), md);
    // keep the last 3 batches, like the in-page log
    fs.readdirSync(NOTES).filter(f => /^notes-.*\.md$/.test(f)).sort().reverse().slice(3)
      .forEach(f => fs.unlinkSync(path.join(NOTES, f)));
    return json(res, 200, { path: path.join(NOTES, 'latest.md') });
  }
  json(res, 404, { error: 'unknown' });
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.otf': 'font/otf', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain' };

function serveStatic(req, res, url) {
  let p = path.join(dir, path.normalize(decodeURIComponent(url.pathname)));
  if (!p.startsWith(dir)) { res.writeHead(403); return res.end(); }
  try { if (fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); } catch {}
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    const type = TYPES[path.extname(p).toLowerCase()] || 'application/octet-stream';
    const body = type.startsWith('text/html') ? inject(data.toString('utf8'), p) : data;
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  });
}

// "localhost" can mean 127.0.0.1 or ::1, and dev servers often listen on only one.
let upHost = target && target.hostname;
async function findUpHost() {
  if (!target || !/^localhost$/i.test(target.hostname)) return;
  for (const h of ['127.0.0.1', '::1']) {
    const ok = await new Promise(r => { const c = net.connect(+target.port || 80, h, () => { c.destroy(); r(true); }); c.on('error', () => r(false)); });
    if (ok) { upHost = h; return; }
  }
}

function proxy(req, res) {
  const headers = { ...req.headers, host: target.host, 'accept-encoding': 'identity' };
  const up = http.request({ hostname: upHost, port: target.port || 80, path: req.url, method: req.method, headers }, upRes => {
    const h = { ...upRes.headers };
    if (h.location) h.location = h.location.replace(target.origin, '');
    if (String(h['content-type'] || '').includes('text/html')) {
      const chunks = [];
      upRes.on('data', c => chunks.push(c));
      upRes.on('end', () => {
        const body = inject(Buffer.concat(chunks).toString('utf8'));
        delete h['content-length']; delete h['transfer-encoding'];
        h['cache-control'] = 'no-store';
        res.writeHead(upRes.statusCode, h); res.end(body);
      });
    } else { res.writeHead(upRes.statusCode, h); upRes.pipe(res); }
  });
  up.on('error', e => { findUpHost(); res.writeHead(502, { 'Content-Type': 'text/plain' }); res.end('Clobber helper: cannot reach ' + target.origin + ' (' + e.code + ')'); });
  req.pipe(up);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/__clobber/')) return clobberRoute(req, res, url).catch(e => json(res, 500, { error: e.message }));
  return target ? proxy(req, res) : serveStatic(req, res, url);
});
// Dev servers' live reload uses websockets: pass them straight through.
server.on('upgrade', (req, sock, head) => {
  if (!target) return sock.destroy();
  const up = net.connect(+target.port || 80, upHost, () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` +
      Object.entries({ ...req.headers, host: target.host }).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n');
    if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && port < 7400) { port++; server.listen(port, '127.0.0.1'); }
  else { console.error('Clobber helper:', e.message); process.exit(1); }
});
findUpHost().then(() => server.listen(port, '127.0.0.1', () => {
  fs.writeFileSync(path.join(HOME, 'helper.json'), JSON.stringify({ pid: process.pid, port, target: target ? target.origin : dir }));
  console.log(`Clobber helper ready: http://localhost:${port}  →  ${target ? target.origin : dir}`);
  console.log(`Images: ${IMAGES}   Notes: ${path.join(NOTES, 'latest.md')}`);
}));
