#!/usr/bin/env node
// Clobber helper for the Claude Code skill. Zero dependencies.
//
//   node clobber-helper.js --proxy http://localhost:3000   (any running dev server)
//   node clobber-helper.js --dir ./site                    (a folder of static files)
//   options: --port 7331 (the next free port is used if taken)
//            --phone  also serve on this computer's Wi-Fi address, so a phone on the same
//                     network can leave notes. Open http://localhost:<port>/__clobber/phone
//                     on the computer and scan the code. Other devices need its one-time
//                     token (set as a cookie by the code's link); without it they get 403.
//
// It serves the site on its own port and adds Clobber to every HTML page on the
// way out, so no project file is ever edited. It also takes what Clobber sends:
//   POST /__clobber/image?name=…  saves a chosen image to ~/.clobber/images
//   POST /__clobber/summary       saves the copied summary to ~/.clobber/notes/latest.md

const http = require('http'), net = require('net'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const target = opt('proxy') ? new URL(opt('proxy')) : null;
const dir = !target ? path.resolve(opt('dir') || '.') : null;
let port = +(opt('port') || 7331);
const PHONE = args.includes('--phone');
const BIND = PHONE ? '0.0.0.0' : '127.0.0.1';
const TOKEN = crypto.randomBytes(12).toString('base64url');
// The computer's addresses on the local network, Wi-Fi or Ethernet first.
const lanIPs = () => Object.entries(os.networkInterfaces())
  .flatMap(([name, list]) => list.filter(i => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map(i => ({ name, address: i.address })))
  .sort((a, b) => /^en/.test(b.name) - /^en/.test(a.name)).map(i => i.address);
const phoneURL = ip => `http://${ip}:${port}/?clobber=${TOKEN}`;
const isLocal = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const cookieToken = req => (String(req.headers.cookie || '').match(/(?:^|;\s*)clobber_token=([\w-]+)/) || [])[1];
// Forward the site's own cookies, not ours.
const dropOurCookie = c => c && c.split(/;\s*/).filter(p => !p.startsWith('clobber_token=')).join('; ');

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

function phonePage(res) {
  const { svg } = require('./qr.js');
  const ips = lanIPs();
  const body = ips.length ? ips.map((ip, i) => `<figure>${svg(phoneURL(ip), 7)}<figcaption>${i ? 'Or ' : ''}<code>${ip}:${port}</code></figcaption></figure>`).join('')
    : '<p>This computer has no local network address. Join Wi-Fi and reload.</p>';
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Clobber on your phone</title>
<style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:560px;margin:48px auto;padding:0 24px;color:#111}
h1{font-size:22px;margin:0 0 8px}figure{margin:24px 0;display:inline-block;text-align:center}svg{display:block;border-radius:8px}
code{font:13px ui-monospace,Menlo,monospace}p{color:#555}</style>
<h1>Open this site on your phone</h1>
<p>Scan with the phone's camera. The phone must be on the same Wi-Fi as this computer.
Turn on <b>Select</b> in the Clobber bar and tap to leave a note. <b>Copy</b> sends the notes here,
then ask Claude to apply the Clobber notes.</p>${body}
<p>If the phone cannot connect, the computer's firewall may be blocking incoming connections for Node.</p>`);
}

async function clobberRoute(req, res, url) {
  if (url.pathname === '/__clobber/phone') {
    if (!PHONE) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Start the helper with --phone to use Clobber on a phone.'); }
    if (!isLocal(req)) { res.writeHead(403); return res.end(); }
    return phonePage(res);
  }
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
  if (headers.cookie) headers.cookie = dropOurCookie(headers.cookie) || undefined;
  if (!headers.cookie) delete headers.cookie;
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

// Anyone else on the network needs the token from the phone page's link. The link sets it as
// a cookie and redirects to the same page without it, so it stays out of the notes' URLs.
function allowed(req, res, url) {
  if (isLocal(req) || cookieToken(req) === TOKEN) return true;
  if (url.searchParams.get('clobber') === TOKEN) {
    url.searchParams.delete('clobber');
    res.writeHead(302, { Location: url.pathname + url.search,
      'Set-Cookie': `clobber_token=${TOKEN}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` });
  } else {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Clobber helper: scan the code on the computer (/__clobber/phone) to open this site here.');
  }
  res.end();
  return false;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (!allowed(req, res, url)) return;
  if (url.pathname.startsWith('/__clobber/')) return clobberRoute(req, res, url).catch(e => json(res, 500, { error: e.message }));
  return target ? proxy(req, res) : serveStatic(req, res, url);
});
// Dev servers' live reload uses websockets: pass them straight through.
server.on('upgrade', (req, sock, head) => {
  if (!target || !(isLocal(req) || cookieToken(req) === TOKEN)) return sock.destroy();
  const up = net.connect(+target.port || 80, upHost, () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n` +
      Object.entries({ ...req.headers, host: target.host, cookie: dropOurCookie(req.headers.cookie) }).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\r\n') + '\r\n\r\n');
    if (head && head.length) up.write(head);
    up.pipe(sock); sock.pipe(up);
  });
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE' && port < 7400) { port++; server.listen(port, BIND); }
  else { console.error('Clobber helper:', e.message); process.exit(1); }
});
// Listening on every address does not collide with a server bound only to 127.0.0.1
// (macOS lets both have the port), so in phone mode skip ports where something answers.
const busy = p => new Promise(r => { const c = net.connect(p, '127.0.0.1', () => { c.destroy(); r(true); }); c.on('error', () => r(false)); });
async function freePort() { if (PHONE) while (port < 7400 && await busy(port)) port++; }
findUpHost().then(freePort).then(() => server.listen(port, BIND, () => {
  const phone = PHONE ? `http://localhost:${port}/__clobber/phone` : null;
  fs.writeFileSync(path.join(HOME, 'helper.json'), JSON.stringify({ pid: process.pid, port, target: target ? target.origin : dir, phone }));
  console.log(`Clobber helper ready: http://localhost:${port}  →  ${target ? target.origin : dir}`);
  if (PHONE) console.log(`Phone: open ${phone} on this computer and scan the code (${lanIPs().join(', ') || 'no network address'})`);
  console.log(`Images: ${IMAGES}   Notes: ${path.join(NOTES, 'latest.md')}`);
}));
