// End-to-end test against a mock Classroom. No Google account or network needed.
// PLAYWRIGHT=/path/to/playwright-core node test/e2e.mjs
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = (await import(join(process.env.PLAYWRIGHT || 'playwright-core', process.env.PLAYWRIGHT ? 'index.js' : ''))).default;
const ext = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'classroom-dl-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=mock',
  '-keyout', join(work, 'key.pem'), '-out', join(work, 'cert.pem')], { stdio: 'ignore' });

const id = (name) => name.padEnd(28, '0');
const card = (href, name, type) => `<div class="card"><a class="text" href="${href}" aria-label="Attachment: ${name}"><i class="google-material-icons">description</i><div>${name}</div><div>${type}</div></a></div>`;
// Classroom cards often link the thumbnail and the title separately.
const twoLinks = (href, name) => `<div class="card"><a href="${href}" aria-label="Attachment: ${name}"><svg width="40" height="40"></svg></a><div class="text"><a href="${href}"><div>${name}</div></a><div>PDF</div></div></div>`;
const POSTS = [
  ['Chapitre 1: Intégrales', [
    `<p>See <a href="https://drive.google.com/file/d/${id('fix')}/view">the solution</a> before Monday.</p>`,
    twoLinks(`https://drive.google.com/file/d/${id('pdf')}/view?usp=classroom_web&authuser=1`, 'Cours.pdf'),
    card(`https://docs.google.com/document/d/${id('gdoc')}/edit?usp=classroom_web`, 'Notes', 'Google Docs'),
    card('https://www.youtube.com/watch?v=abc', 'Lecture video', 'YouTube'),
  ]],
  ['TD 2', [
    card(`https://drive.google.com/open?id=${id('sheet')}`, 'Grades', 'Google Sheets'),
    card(`https://drive.google.com/file/d/${id('locked')}/view`, 'Locked.pdf', 'PDF'),
    card(`https://drive.google.com/file/d/${id('denied')}/view`, 'Denied.pdf', 'PDF'),
    card(`https://docs.google.com/forms/d/e/${id('form')}/viewform`, 'Quiz', 'Google Forms'),
  ]],
  ['Loaded on scroll', [
    card(`https://drive.google.com/file/d/${id('big')}/view?resourcekey=0-abc`, 'Big.zip', 'Archive'),
    card(`https://drive.google.com/file/d/${id('html')}/view`, 'page.html', 'HTML'),
  ]],
];
const CLASSROOM = `<!DOCTYPE html><title>Classwork for Analyse</title>
<style>
  body { font: 14px system-ui; margin: 0; color: #1f1f1f; } header { padding: 16px 24px; border-bottom: 1px solid #ddd; font-size: 18px; }
  header a, header div { color: inherit; text-decoration: none; display: inline; margin-right: 6px; }
  main { max-width: 720px; margin: 24px auto; } ol { list-style: none; padding: 0; } .x { display: flex; gap: 12px; padding: 16px; font-weight: 600; }
  .x i { display: none; } .x span:last-of-type { margin-left: auto; font-weight: 400; color: #666; } li { position: relative; } .x { padding-right: 56px !important; } li > button { position: absolute; right: 16px; top: 12px; border: 0; background: none; font-size: 18px; } .t { margin: 8px 0; }
  .body { padding: 0 16px; } .card { display: flex; border: 1px solid #ddd; border-radius: 8px; margin: 10px 0; max-width: 420px; }
  .card > a { display: block; } .text { padding: 12px; } .card .text, .card .text a { color: inherit; text-decoration: none; display: block; flex: 1; } .card i { display: none; } .card svg:not(.cd-button svg) { background: #eee; margin: 10px 0 0 10px; }
</style>
<header><a href="/u/1/c/CLASS123"><div>A</div><div>Analyse: 2A</div><div>Section 1</div></a></header>
<main><ol id="posts"></ol></main>
<script>
window.danger = [];
const posts = ${JSON.stringify(POSTS)};
const ol = document.getElementById('posts');
function add([title, cards]) {
  const li = document.createElement('li');
  li.style.minHeight = '700px';
  li.innerHTML = '<div role="button" tabindex="0" aria-expanded="false" class="x"><i class="google-material-icons">assignment</i><span></span><span>Posted Nov 3</span></div>'
    + '<button aria-haspopup="true" aria-expanded="false">⋮</button><div class="body"></div>';
  li.querySelector('span').textContent = title;
  li.querySelector('button').onclick = () => danger.push('menu');
  li.querySelector('.x').onclick = () => {
    // Only one post stays open at a time.
    for (const other of ol.children) { other.querySelector('.x').setAttribute('aria-expanded', 'false'); other.querySelector('.body').innerHTML = ''; }
    li.querySelector('.x').setAttribute('aria-expanded', 'true');
    setTimeout(() => {
      li.querySelector('.body').innerHTML = cards.join('') + '<button class="t">Turn in</button>';
      li.querySelector('.t').onclick = () => danger.push('turn in');
    }, 300);
  };
  ol.append(li);
}
add(posts[0]); add(posts[1]);
let more = false;
addEventListener('scroll', () => { if (!more) { more = true; setTimeout(() => add(posts[2]), 300); } });
</script>`;

async function run(part, test) {
  const home = join(work, part);
  mkdirSync(join(home, 'Downloads'), { recursive: true });
  const seen = [];
  const server = createServer({ key: readFileSync(join(work, 'key.pem')), cert: readFileSync(join(work, 'cert.pem')) }, (req, res) => {
    const url = new URL(req.url, `https://${req.headers.host}`);
    seen.push(url.href);
    const send = (status, headers, body) => { res.writeHead(status, headers); res.end(body); };
    const file = (name, type = 'application/octet-stream') => send(200, {
      'content-type': type, 'content-disposition': `attachment; filename="x"; filename*=UTF-8''${encodeURIComponent(name)}` }, `data of ${name}`);
    const html = (body) => send(200, { 'content-type': 'text/html; charset=utf-8' }, body);
    const want = url.searchParams.get('id');
    if (url.hostname === 'classroom.google.com') return html(CLASSROOM);
    if (url.pathname === '/open') return send(302, { location: `https://docs.google.com/spreadsheets/d/${want}/edit` });
    if (url.pathname.endsWith('/edit')) return html('editor');
    if (url.pathname.startsWith('/document/')) return file('Notes.pdf', 'application/pdf');
    if (url.pathname.startsWith('/spreadsheets/')) return file('Grades.xlsx');
    if (want === id('pdf')) return file('Cours intégrales.pdf', 'application/pdf');
    if (want === id('fix')) return file('Corrigé.pdf', 'application/pdf');
    if (want === id('big')) return file('Big.zip');
    if (want === id('html')) return file('page.html', 'text/html');
    if (want === id('locked')) return html('You need access');
    return send(403, { 'content-type': 'text/html' }, 'Forbidden');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  const context = await chromium.launchPersistentContext(join(home, 'profile'), {
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    headless: true,
    deviceScaleFactor: 2,
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config') }, // keeps downloads out of the real home
    ignoreDefaultArgs: ['--disable-extensions'],
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--ignore-certificate-errors',
      `--host-resolver-rules=MAP *.google.com 127.0.0.1:${server.address().port}`],
  });
  context.setDefaultTimeout(10000);
  try {
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15000 });
    worker.on('console', (m) => console.log(`${part} worker:`, m.text()));
    const extensionId = new URL(worker.url()).host;
    const cdp = await context.browser()?.newBrowserCDPSession?.() ?? await context.newCDPSession(context.pages()[0]);
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'default' }).catch(() => {});

    const classroom = await context.newPage();
    await classroom.goto('https://classroom.google.com/u/1/w/CLASS123/t/all');
    const openPopup = async () => {
      const popup = await context.newPage();
      popup.on('pageerror', (e) => console.log('popup error:', e.message));
      // The popup runs in a tab here, so point it at the Classroom tab.
      await popup.addInitScript(() => {
        const query = chrome.tabs.query.bind(chrome.tabs);
        chrome.tabs.query = async () => (await query({})).filter((t) => t.url?.startsWith('https://classroom.google.com'));
      });
      await popup.setViewportSize({ width: 380, height: 600 });
      await popup.goto(`chrome-extension://${extensionId}/popup.html`);
      await classroom.bringToFront();
      return popup;
    };

    const started = Date.now();
    await test({ classroom, worker, openPopup, seen });
    console.log(`PASS ${part} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } finally {
    await context.close();
    server.close();
  }
}

async function buttonsTest({ classroom, openPopup }) {
  // Buttons on the page itself.
  const openPost = (name) => classroom.locator('.x', { hasText: name }).click();
  const button = (label) => classroom.locator(`.cd-button[data-label="${label}"]`);
  await openPost('Chapitre 1');
  await button('Cours.pdf').waitFor();
  assert.equal(await classroom.locator('.cd-button').count(), 3, 'one button per attachment');
  const overlap = await classroom.evaluate(() => {
    const card = document.querySelector('.card').getBoundingClientRect();
    const b = document.querySelector('.card .cd-button').getBoundingClientRect();
    return b.left > card.left && b.right <= card.right && b.top >= card.top && b.bottom <= card.bottom;
  });
  assert.ok(overlap, 'button sits inside its card');
  await button('Cours.pdf').click();
  await classroom.waitForSelector('.cd-button[data-label="Cours.pdf"][data-state="done"]', { timeout: 15000 });
  await button('the solution').click();
  await classroom.waitForSelector('.cd-button[data-label="the solution"][data-state="done"]', { timeout: 15000 });
  if (process.env.SHOTS) await classroom.screenshot({ path: join(process.env.SHOTS, 'buttons.png'), clip: { x: 264, y: 60, width: 752, height: 330 } });
  await openPost('TD 2');
  await button('Locked.pdf').click();
  await classroom.waitForSelector('.cd-button[data-label="Locked.pdf"][data-state="error"]', { timeout: 15000 });
  assert.match(await button('Locked.pdf').getAttribute('title'), /did not allow/);
  assert.match(classroom.url(), /classroom\.google\.com/, 'the button must not open the attachment');
  await classroom.reload();
  await openPost('Chapitre 1');
  await classroom.waitForSelector('.cd-button[data-label="Cours.pdf"][data-state="done"]', { timeout: 15000 });
  const buttonCount = await classroom.locator('.cd-button').count();
  await classroom.waitForTimeout(600);
  assert.equal(await classroom.locator('.cd-button').count(), buttonCount, 'buttons must not pile up');
  await classroom.reload();
  const popup = await openPopup();
  await popup.waitForSelector('#form:not([hidden])', { timeout: 30000 });
  assert.equal(await popup.locator('#go').textContent(), 'Download 6 files', 'files saved with a button start unticked');
}

async function popupTest({ classroom, worker, openPopup, seen }) {
  let popup = await openPopup();
  await popup.waitForSelector('#form:not([hidden])', { timeout: 30000 });
  if (process.env.SHOTS) await popup.screenshot({ path: join(process.env.SHOTS, 'list.png') });
  assert.equal(await popup.inputValue('#folder'), 'Analyse 2A');
  assert.deepEqual(await popup.locator('.post').allTextContents(), ['Chapitre 1: Intégrales', 'TD 2', 'Loaded on scroll']);
  assert.equal(await popup.locator('#go').textContent(), 'Download 8 files');
  assert.match(await popup.locator('#skipped summary').textContent(), /^2 links/);
  assert.deepEqual(await classroom.evaluate(() => window.danger), [], 'clicked something it must not');

  await popup.click('#go');
  await popup.waitForFunction(() => /couldn't be downloaded/.test(document.getElementById('status').textContent), null, { timeout: 30000 });
  if (process.env.SHOTS) await popup.screenshot({ path: join(process.env.SHOTS, 'done.png') });
  assert.equal(await popup.locator('#status').textContent(), "Saved 6 files to Downloads/Classroom. 2 files couldn't be downloaded.");
  assert.deepEqual(await popup.locator('#progress .bad').allTextContents(), ['not allowed', 'not allowed']);

  const records = await worker.evaluate(async () => (await chrome.downloads.search({})).map((d) => [d.state, d.filename]));
  const paths = records.filter(([s]) => s === 'complete').map(([, f]) => f.split('/Classroom/')[1]).sort();
  assert.deepEqual(paths, [
    'Analyse 2A/Chapitre 1 Intégrales/Corrigé.pdf',
    'Analyse 2A/Chapitre 1 Intégrales/Cours intégrales.pdf',
    'Analyse 2A/Chapitre 1 Intégrales/Notes.pdf',
    'Analyse 2A/Loaded on scroll/Big.zip',
    'Analyse 2A/Loaded on scroll/page.html',
    'Analyse 2A/TD 2/Grades.xlsx',
  ]);
  const big = seen.find((u) => u.includes(id('big')) && u.includes('usercontent'));
  assert.match(big, /confirm=t/); assert.match(big, /authuser=1/); assert.match(big, /resourcekey=0-abc/);

  await popup.close();
  popup = await openPopup();
  await popup.waitForSelector('#form:not([hidden])', { timeout: 30000 });
  assert.equal(await popup.locator('#go').textContent(), 'Download 2 files', 'saved files should start unticked');
  if (process.env.SHOTS) await popup.screenshot({ path: join(process.env.SHOTS, 'again.png') });
}

// The parts share nothing, so they run at the same time.
const results = await Promise.allSettled([run('buttons', buttonsTest), run('popup', popupTest)]);
rmSync(work, { recursive: true, force: true });
for (const r of results) if (r.status === 'rejected') { console.error(r.reason); process.exitCode = 1; }
