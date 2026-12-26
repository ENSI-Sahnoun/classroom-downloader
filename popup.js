const $ = (id) => document.getElementById(id);
const { page, folderName } = CDLinks;
const say = (text) => { $('status').textContent = text; };
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const running = (job) => !!job?.items.some((i) => i.status === 'queued' || i.status === 'active');

let tab;
let here;
let found = [];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function updateSelection() {
  const boxes = [...$('list').querySelectorAll('input')];
  const chosen = boxes.filter((b) => b.checked).length;
  $('all').checked = boxes.length > 0 && chosen === boxes.length;
  $('all').indeterminate = chosen > 0 && chosen < boxes.length;
  $('go').disabled = chosen === 0;
  $('go').textContent = chosen ? `Download ${count(chosen, 'file')}` : 'Select files to download';
}

async function showFiles({ className, files, skipped }) {
  const { saved = {} } = await chrome.storage.local.get('saved');
  found = files;
  $('folder').value = folderName(className, 'Class');

  const posts = Map.groupBy(files.map((file, index) => ({ file, index })), ({ file }) => file.post);
  $('list').replaceChildren(...[...posts].flatMap(([post, entries]) => [
    el('li', 'post', post || 'Untitled post'),
    ...entries.map(({ file, index }) => {
      const row = el('label', 'row');
      const box = Object.assign(el('input'), { type: 'checkbox', value: index, checked: !saved[file.id] });
      row.append(box, el('span', '', file.label || 'Unnamed file'));
      if (saved[file.id]) row.append(el('span', 'note', 'already saved'));
      const item = el('li');
      item.append(row);
      return item;
    }),
  ]));

  $('skipped').hidden = skipped.length === 0;
  $('skipped').querySelector('summary').textContent = `${count(skipped.length, 'link')} that can't be downloaded`;
  $('skipped').querySelector('ul').replaceChildren(
    ...skipped.map((s) => el('li', '', `${s.label} (${s.reason})`)));

  $('classwork').hidden = !here.isStream;
  $('form').hidden = files.length === 0;
  $('again').hidden = files.length > 0;
  say(files.length ? `Found ${count(files.length, 'file')}.`
    : here.isStream ? 'No files on the Stream. Most are usually under Classwork.'
      : 'No files found on this page.');
  updateSelection();
}

async function scan() {
  for (const id of ['form', 'progress', 'again', 'classwork']) $(id).hidden = true;
  here = page(tab?.url || '');
  if (!here) {
    say('Open a class on classroom.google.com, then click this icon again.');
    return;
  }
  say('Looking for files. Keep this window open.');
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['links.js', 'page.js', 'scan.js'],
    });
    if (!result) throw new Error('The page scan returned nothing.');
    await showFiles(result);
  } catch (err) {
    say(`Couldn't read this page: ${err.message} Reload it and try again.`);
    $('again').hidden = false;
  }
}

const NOTES = { queued: 'waiting', active: 'downloading', done: 'saved', blocked: 'not allowed', failed: 'failed' };

function showJob(job) {
  for (const id of ['form', 'classwork']) $(id).hidden = true;
  const total = (status) => job.items.filter((i) => i.status === status).length;
  const problems = total('blocked') + total('failed');
  if (running(job)) {
    say(`Saved ${total('done')} of ${job.items.length}. You can close this; downloads continue.`);
  } else {
    say(`Saved ${count(total('done'), 'file')} to Downloads/Classroom.`
      + (problems ? ` ${count(problems, 'file')} couldn't be downloaded.` : ''));
  }
  const rank = { failed: 0, blocked: 0, active: 1, queued: 2, done: 3 };
  $('progress').replaceChildren(...job.items
    .toSorted((a, b) => rank[a.status] - rank[b.status])
    .map((item) => {
      const row = el('li', 'row');
      const bad = item.status === 'blocked' || item.status === 'failed';
      const note = el('span', bad ? 'note bad' : 'note', NOTES[item.status]);
      if (item.error) note.title = item.error;
      row.append(el('span', '', item.label || 'Unnamed file'), note);
      return row;
    }));
  $('progress').hidden = false;
  $('again').hidden = running(job);
  if (!running(job)) chrome.storage.session.set({ seenJob: job.id });
}

$('list').addEventListener('change', updateSelection);
$('all').addEventListener('change', () => {
  for (const box of $('list').querySelectorAll('input')) box.checked = $('all').checked;
  updateSelection();
});
$('again').addEventListener('click', scan);
$('classwork').addEventListener('click', async () => {
  await chrome.tabs.update(tab.id, { url: here.classworkUrl });
  window.close();
});

$('form').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('go').disabled = true;
  const classDir = folderName($('folder').value, 'Class');
  const items = [...$('list').querySelectorAll('input:checked')].map((box) => {
    const file = found[box.value];
    return { ...file, tabId: tab.id, authuser: here.authuser, dir: `Classroom/${classDir}/${folderName(file.post, 'Other')}` };
  });
  const reply = await chrome.runtime.sendMessage({ type: 'start', items });
  if (!reply?.ok) {
    say(`Couldn't start the downloads: ${reply?.error || 'no answer from the extension'}`);
    $('go').disabled = false;
  }
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === 'scan-progress' && sender.tab?.id === tab?.id && $('form').hidden && $('progress').hidden) {
    say(`Looking for files. ${message.found} so far. Keep this window open.`);
  }
});
chrome.storage.session.onChanged.addListener((changes) => {
  if (changes.job?.newValue?.items.length) showJob(changes.job.newValue);
});

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { job, seenJob } = await chrome.storage.session.get(['job', 'seenJob']);
  // Also show a job that finished while this window was closed, once. Files saved with the
  // buttons on the page already showed their result there.
  const unseen = job && job.id !== seenJob && job.items.some((i) => !i.fromButton);
  if (running(job) || unseen) showJob(job);
  else await scan();
})();
