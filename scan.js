// Runs inside the Classroom tab. Loads the whole page, opens each collapsed post,
// and returns every attachment. It only clicks "expand" and "show more" controls.
(async () => {
  const { parse, page } = globalThis.CDLinks;
  const here = page(location.href);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { visible, root, pieces, title, className, postTitle, linkLabel, isExpander, OUTSIDE, EXPANDER } = globalThis.CDPage;
  const MORE = /^(view|load|show|see) more$|^(afficher|voir|charger) plus$|^(عرض المزيد|تحميل المزيد)$/i;

  const files = new Map();
  const skipped = new Map();
  function collect() {
    for (const link of root().querySelectorAll('a[href]')) {
      const target = parse(link.href);
      if (!target) continue;
      const label = linkLabel(link);
      if (target.skip) {
        if (!skipped.has(link.href)) skipped.set(link.href, { label: label || link.href, reason: target.skip });
        continue;
      }
      const known = files.get(target.id);
      if (!known) files.set(target.id, { ...target, label, post: postTitle(link) });
      else if (!known.label || (label !== known.label && title(link) && known.label.endsWith(title(link)))) known.label = label;
    }
    chrome.runtime.sendMessage({ type: 'scan-progress', found: files.size }).catch(() => {});
  }

  async function loadAll() {
    let quiet = 0;
    for (let i = 0; i < 200 && quiet < 3; i++) {
      const before = root().querySelectorAll('*').length;
      const more = [...root().querySelectorAll('button, [role="button"]')]
        .filter((b) => visible(b) && MORE.test(pieces(b).join(' ')) && !b.closest(OUTSIDE));
      for (const b of more) b.click();
      const last = [...root().querySelectorAll('li, a[href], [aria-expanded]')].filter(visible).pop();
      last?.scrollIntoView({ block: 'end' });
      document.scrollingElement.scrollTop = document.scrollingElement.scrollHeight;
      await sleep(400);
      collect();
      quiet = root().querySelectorAll('*').length === before ? quiet + 1 : 0;
    }
  }

  async function expandAll() {
    const tried = new WeakSet();
    for (let i = 0; i < 1000; i++) {
      const next = [...root().querySelectorAll('[aria-expanded="false"]')]
        .find((el) => !tried.has(el) && el.matches(EXPANDER) && isExpander(el) && visible(el));
      if (!next) break;
      tried.add(next);
      const before = root().querySelectorAll('*').length;
      next.click();
      // Attachments arrive a moment after the post opens: wait until the page stops growing.
      let last = before;
      for (let t = 0, still = 0; t < 20 && still < 3; t++) {
        await sleep(100);
        const now = root().querySelectorAll('*').length;
        still = now === last && (now !== before || t > 7) ? still + 1 : 0;
        last = now;
      }
      collect(); // now, because opening the next post may close this one
    }
  }

  const start = document.scrollingElement.scrollTop;
  collect();
  await loadAll();
  await expandAll();
  document.scrollingElement.scrollTop = start;
  return { className: className(here), files: [...files.values()], skipped: [...skipped.values()] };
})();
