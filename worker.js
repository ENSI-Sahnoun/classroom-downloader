importScripts('links.js');

const MAX_ACTIVE = 4;
const NOT_ALLOWED = 'Google did not allow this download';
// Downloads cancelled below because Google sent a web page. Only needed for the moment
// between the cancel and Chrome's "interrupted" event, so memory is enough.
const refused = new Set();
const isRefusal = (reason) => /^SERVER_(FORBIDDEN|UNAUTHORIZED|BAD_CONTENT)$/.test(reason);

// The job lives in storage because Chrome stops this worker between events.
// Every change goes through this chain so two events cannot overwrite each other.
let chain = Promise.resolve();
function withJob(change) {
  const run = chain.then(async () => {
    const { job = { items: [] } } = await chrome.storage.session.get('job');
    const save = () => chrome.storage.session.set({ job });
    await change(job, save);
    await save();
  });
  chain = run.catch((err) => console.error(err));
  return run;
}

// Lets the button next to the file show what happened. The tab may be gone; that is fine.
function tell({ tabId, id, status, error }) {
  if (tabId) chrome.tabs.sendMessage(tabId, { type: 'file-status', id, status, error }).catch(() => {});
}

async function resolveKind(item) {
  if (item.kind !== 'unknown') return;
  item.kind = 'file';
  try {
    const res = await fetch(CDLinks.openUrl(item, item.authuser), { credentials: 'include' });
    const real = CDLinks.parse(res.url);
    if (real?.id === item.id && real.kind !== 'unknown') item.kind = real.kind;
  } catch { /* keep treating it as an ordinary file */ }
}

function pump() {
  return withJob(async (job, save) => {
    // Active without an id means the worker was stopped mid-start: try it again.
    for (const item of job.items) {
      if (item.status === 'active' && item.downloadId === undefined) item.status = 'queued';
    }
    for (const item of job.items) {
      if (job.items.filter((i) => i.status === 'active').length >= MAX_ACTIVE) break;
      if (item.status !== 'queued') continue;
      await resolveKind(item);
      item.url = CDLinks.downloadUrl(item, item.authuser);
      item.status = 'active';
      await save(); // onDeterminingFilename looks the item up by URL
      try {
        item.downloadId = await chrome.downloads.download({ url: item.url, saveAs: false });
      } catch (err) {
        const denied = isRefusal(err.message);
        item.status = denied ? 'blocked' : 'failed';
        item.error = denied ? NOT_ALLOWED : err.message;
        tell(item);
      }
      await save();
    }
  });
}

async function finish(downloadId, status, error) {
  await withJob(async (job) => {
    const item = job.items.find((i) => i.downloadId === downloadId);
    if (!item || item.status !== 'active') return;
    item.status = status;
    item.error = error;
    if (status === 'done') {
      const { saved = {} } = await chrome.storage.local.get('saved');
      saved[item.id] = Date.now();
      await chrome.storage.local.set({ saved });
    }
    tell(item);
  });
  await pump();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type !== 'start') return;
  (async () => {
    try {
      await withJob(async (job) => {
        if (!job.items.some((i) => i.status === 'queued' || i.status === 'active')) {
          job.items = [];
          job.id = Date.now();
        }
        for (const item of message.items) {
          const old = job.items.findIndex((i) => i.id === item.id);
          if (old >= 0 && ['queued', 'active'].includes(job.items[old].status)) continue;
          if (old >= 0) job.items.splice(old, 1);
          job.items.push({ ...item, tabId: item.tabId ?? sender.tab?.id, status: 'queued' });
        }
      });
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
    await pump();
  })();
  return true;
});

// Keep the file's real name from Google and only choose the folder.
chrome.downloads.onDeterminingFilename.addListener((download, suggest) => {
  if (download.byExtensionId !== chrome.runtime.id) return;
  (async () => {
    const { job = { items: [] } } = await chrome.storage.session.get('job');
    const item = job.items.find((i) => i.url === download.url);
    if (!item) return suggest();
    // Google answers with a web page instead of the file when downloading is not allowed.
    if (/^text\/html/.test(download.mime) && !/\.html?$/i.test(item.label)) {
      refused.add(download.id);
      await chrome.downloads.cancel(download.id).catch(() => {});
      suggest();
      await finish(download.id, 'blocked', NOT_ALLOWED);
      await chrome.downloads.erase({ id: download.id });
      return;
    }
    suggest({ filename: `${item.dir}/${download.filename}`, conflictAction: 'uniquify' });
  })();
  return true;
});

chrome.downloads.onChanged.addListener((delta) => {
  if (delta.state?.current === 'complete') finish(delta.id, 'done');
  if (delta.state?.current === 'interrupted') {
    const reason = delta.error?.current || 'interrupted';
    if (isRefusal(reason) || refused.has(delta.id)) finish(delta.id, 'blocked', NOT_ALLOWED);
    else finish(delta.id, 'failed', reason);
  }
});
