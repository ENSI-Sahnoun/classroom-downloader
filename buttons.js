// Puts a download button on every attachment shown in Classroom.
(() => {
  const { parse, page, folderName } = globalThis.CDLinks;
  const { root, title, className, postTitle, linkLabel, isExpander, EXPANDER } = globalThis.CDPage;

  const ICONS = {
    ready: 'M12 4v11m0 0 5-5m-5 5-5-5M5 20h14',
    busy: 'M12 4a8 8 0 1 0 8 8',
    done: 'm5 13 5 5 9-11',
    error: 'M12 5v9m0 4v.5',
  };
  const status = new Map(); // file id -> {state, text}, for this page view

  function paint(button) {
    const { state = 'ready', text = '' } = status.get(button.dataset.id) || {};
    const label = text || `Download ${button.dataset.label}`;
    if (button.dataset.state === state && button.title === label) return;
    button.dataset.state = state;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.querySelector('path').setAttribute('d', ICONS[state]);
  }
  function setStatus(id, state, text) {
    status.set(id, { state, text });
    for (const b of document.querySelectorAll('.cd-button')) if (b.dataset.id === id) paint(b);
  }

  async function download(target, link) {
    if (status.get(target.id)?.state === 'busy') return;
    setStatus(target.id, 'busy', 'Downloading');
    try {
      const here = page(location.href);
      const dir = `Classroom/${folderName(className(here), 'Class')}/${folderName(postTitle(link), 'Other')}`;
      const reply = await chrome.runtime.sendMessage({
        type: 'start',
        items: [{ ...target, label: linkLabel(link), dir, authuser: here.authuser, fromButton: true }],
      });
      if (!reply?.ok) throw new Error(reply?.error || 'No answer from the extension');
    } catch (err) {
      // After the extension is updated, pages that were already open lose their connection to it.
      setStatus(target.id, 'error', chrome.runtime?.id ? `Failed: ${err.message}` : 'Reload this page to download');
    }
  }

  function makeButton(target, link) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cd-button';
    button.dataset.id = target.id;
    button.dataset.label = linkLabel(link) || 'file';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
    button.append(svg);
    // The button can sit inside the attachment's link, so keep Classroom from opening the file.
    for (const type of ['pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup']) {
      button.addEventListener(type, (e) => e.stopPropagation());
    }
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      download(target, link);
    });
    paint(button);
    return button;
  }

  const isTextLink = (link) => getComputedStyle(link).display === 'inline' && !link.querySelector('div, img, svg, i');

  // One attachment often has two links (thumbnail and title). Find the box around both.
  function cardOf(links) {
    if (links.length === 1) return links[0];
    let box = links[0].parentElement;
    while (box && !links.every((l) => box.contains(l))) box = box.parentElement;
    const isPost = !box || box === root() || box.querySelector('h1, h2, h3, [role="heading"]')
      || [...box.querySelectorAll(EXPANDER)].some(isExpander);
    return isPost ? null : box;
  }

  function decorate() {
    const keep = new Set();
    if (page(location.href)) {
      const groups = [];
      for (const link of root().querySelectorAll('a[href]')) {
        const target = parse(link.href);
        if (!target?.id) continue;
        const last = groups.at(-1);
        if (last?.target.id === target.id && cardOf([...last.links, link])) last.links.push(link);
        else groups.push({ target, links: [link] });
      }
      for (const { target, links } of groups) {
        const link = links.find(title) || links[0]; // the visible name beats a thumbnail's hidden label
        const inline = links.length === 1 && isTextLink(link);
        const card = inline ? null : cardOf(links);
        const spot = inline ? link.nextElementSibling : card.lastElementChild;
        let button = spot?.matches('.cd-button') && spot.dataset.id === target.id ? spot : null;
        if (!button) {
          button = makeButton(target, link);
          if (inline) {
            button.classList.add('cd-inline');
            link.after(button);
          } else {
            if (getComputedStyle(card).position === 'static') card.classList.add('cd-card');
            card.append(button);
          }
        }
        keep.add(button);
      }
    }
    for (const button of document.querySelectorAll('.cd-button')) if (!keep.has(button)) button.remove();
  }

  // Classroom redraws often: wait for a short pause, then add whatever is missing.
  let timer;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(decorate, 150);
  };

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type !== 'file-status') return;
    if (message.status === 'done') setStatus(message.id, 'done', 'Saved. Click to download again');
    else setStatus(message.id, 'error', message.status === 'blocked' ? message.error : `Failed: ${message.error}`);
  });

  (async () => {
    const { saved = {} } = await chrome.storage.local.get('saved');
    for (const id of Object.keys(saved)) status.set(id, { state: 'done', text: 'Saved. Click to download again' });
    new MutationObserver(schedule).observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['href'],
    });
    decorate();
  })();
})();
