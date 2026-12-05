// Clobber 2 service worker: per-tab edit mode, the toolbar badge, and saving
// chosen images to Downloads/Clobber so the summary can name a real path.

const key = tabId => 'tab:' + tabId;
const isOn = async tabId => !!(await chrome.storage.session.get(key(tabId)))[key(tabId)];

async function paint(tabId, on) {
  await chrome.action.setBadgeText({ tabId, text: on ? 'ON' : '' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#3b82f6' }).catch(() => {});
  await chrome.action.setTitle({ tabId, title: on ? 'Clobber: turn edit mode off' : 'Clobber: turn edit mode on' }).catch(() => {});
}

async function setOn(tabId, on) {
  if (on) await chrome.storage.session.set({ [key(tabId)]: true });
  else await chrome.storage.session.remove(key(tabId));
  await paint(tabId, on);
  // Pages opened before the extension was installed or reloaded have no content script yet.
  const msg = { type: 'clobber:state', on, announce: on };
  try { await chrome.tabs.sendMessage(tabId, msg); }
  catch {
    if (!on) return;
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content/clobber.js'] });
      // The fresh script mounts itself; tell it once it's listening so it shows the hint.
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setTimeout(r, 100));
        try { await chrome.tabs.sendMessage(tabId, msg); break; } catch {}
      }
    } catch { /* chrome:// pages, the Web Store and the like refuse content scripts */ }
  }
}

chrome.action.onClicked.addListener(async tab => setOn(tab.id, !(await isOn(tab.id))));
chrome.tabs.onRemoved.addListener(tabId => chrome.storage.session.remove(key(tabId)));

async function saveImage(name, dataUrl) {
  const safe = (name || 'image').replace(/[\\/:*?"<>|]+/g, '-').replace(/^\.+/, '') || 'image';
  const id = await chrome.downloads.download({ url: dataUrl, filename: 'Clobber/' + safe, conflictAction: 'uniquify', saveAs: false });
  for (let i = 0; i < 200; i++) {
    const [d] = await chrome.downloads.search({ id });
    if (d && d.state === 'complete') return d.filename;
    if (!d || d.state === 'interrupted') return null;
    await new Promise(r => setTimeout(r, 100));
  }
  return null;
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const tabId = sender.tab && sender.tab.id;
  if (msg.type === 'clobber:hello') {
    isOn(tabId).then(on => { paint(tabId, on); reply({ on }); });
    return true;
  }
  if (msg.type === 'clobber:set') { setOn(tabId, !!msg.on).then(() => reply({ ok: true })); return true; }
  if (msg.type === 'clobber:save-image') { saveImage(msg.name, msg.dataUrl).then(path => reply({ path })); return true; }
});
