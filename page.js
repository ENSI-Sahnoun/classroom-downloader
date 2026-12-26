// Reads the Classroom page. Shared by the scanner (scan.js) and the buttons (buttons.js).
globalThis.CDPage = (() => {
  const visible = (el) => el.getClientRects().length > 0;
  const root = () => [...document.querySelectorAll('main, [role="main"]')].find(visible) || document.body;

  const OUTSIDE = 'nav, header, form, [role="dialog"], [role="navigation"], [role="banner"]';
  const EXPANDER = '[aria-expanded]:not([role="combobox"], [role="listbox"], [role="tab"], [role="menuitem"], input, select, textarea)';
  const isExpander = (el) => (el.getAttribute('aria-haspopup') || 'false') === 'false' && !el.closest(OUTSIDE);

  // Visible text pieces, without icon ligatures such as "more_vert".
  function pieces(el) {
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.nodeValue.replace(/\s+/g, ' ').trim();
      const parent = walker.currentNode.parentElement;
      if (text && !parent.closest('i, svg, style, script, [class*="material-icons"], [class*="material-symbols"]')) out.push(text);
    }
    return out;
  }
  const title = (el) => pieces(el).find((t) => t.length > 1) || '';

  function className(here) {
    const links = [...document.querySelectorAll(`a[href*="/c/${here.classId}"]`)]
      .filter((a) => new URL(a.href).pathname.endsWith(`/c/${here.classId}`));
    const best = links.find((a) => a.closest('header, [role="banner"]') && title(a)) || links.find(title);
    return (best && title(best)) || title(document.querySelector('h1') || document.createElement('i')) || document.title;
  }

  // The nearest container of the link that also has its own heading or expander names the post.
  function postTitle(link) {
    const top = root();
    for (let el = link.parentElement; el && el !== document.body; el = el.parentElement) {
      const named = [...el.querySelectorAll(`h1, h2, h3, [role="heading"], ${EXPANDER}`)]
        .find((h) => !h.contains(link) && !link.contains(h) && (!h.hasAttribute('aria-expanded') || isExpander(h)) && title(h));
      if (named) return title(named);
      if (el === top) break;
    }
    return title(document.querySelector('h1') || document.createElement('i'));
  }

  const linkLabel = (link) => title(link) || link.getAttribute('aria-label') || link.title || '';

  return { visible, root, pieces, title, className, postTitle, linkLabel, isExpander, OUTSIDE, EXPANDER };
})();
