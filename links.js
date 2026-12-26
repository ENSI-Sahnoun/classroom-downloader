// Turns Classroom links into Drive files and download URLs. No DOM or chrome.* here,
// so it is shared by the page scanner, the worker, the popup and the tests.
globalThis.CDLinks = (() => {
  const EXPORT = {
    document: (id) => `https://docs.google.com/document/d/${id}/export?format=pdf`,
    presentation: (id) => `https://docs.google.com/presentation/d/${id}/export/pdf`,
    spreadsheets: (id) => `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`,
    drawings: (id) => `https://docs.google.com/drawings/d/${id}/export/pdf`,
  };

  // Returns {kind, id, resourceKey} for a file, {skip: reason} for a link that is not a file,
  // or null for links to Classroom itself.
  function parse(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    if (!/^https?:$/.test(url.protocol)) return null;
    if (/^www\.google\.[a-z.]+$/.test(url.hostname) && url.pathname === '/url') {
      return parse(url.searchParams.get('q') || url.searchParams.get('url') || '');
    }
    const resourceKey = url.searchParams.get('resourcekey') || '';

    if (url.hostname === 'docs.google.com') {
      if (/\/forms\//.test(url.pathname)) return { skip: 'Google Form' };
      const m = url.pathname.match(
        /\/(document|presentation|spreadsheets|drawings|file)\/(?:u\/\d+\/)?d\/(?!e\/)([\w-]{10,})/);
      if (m) return { kind: m[1], id: m[2], resourceKey };
      return { skip: 'link' };
    }
    if (url.hostname === 'drive.google.com') {
      if (/\/folders\//.test(url.pathname)) return { skip: 'Drive folder' };
      const m = url.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]{10,})/);
      if (m) return { kind: 'file', id: m[1], resourceKey };
      const id = url.searchParams.get('id');
      // open?id= does not say what type the file is; the worker finds out.
      if (id) return { kind: /\/open$/.test(url.pathname) ? 'unknown' : 'file', id, resourceKey };
      return { skip: 'link' };
    }
    if (/(^|\.)youtube\.com$|^youtu\.be$/.test(url.hostname)) return { skip: 'YouTube video' };
    if (/(^|\.)google\.com$/.test(url.hostname)) return null;
    return { skip: 'link' };
  }

  function downloadUrl({ kind, id, resourceKey }, authuser = '0') {
    const url = new URL(EXPORT[kind]?.(id)
      ?? `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`);
    url.searchParams.set('authuser', authuser);
    if (resourceKey) url.searchParams.set('resourcekey', resourceKey);
    return url.href;
  }

  function openUrl({ id, resourceKey }, authuser = '0') {
    const url = new URL(`https://drive.google.com/open?id=${id}`);
    url.searchParams.set('authuser', authuser);
    if (resourceKey) url.searchParams.set('resourcekey', resourceKey);
    return url.href;
  }

  function folderName(text, fallback) {
    const clean = (text || '')
      .replace(/[\\/:*?"<>|~%\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ')
      .replace(/\s+/g, ' ')
      .slice(0, 80)
      .replace(/^[.\s]+|[.\s]+$/g, '');
    return clean || fallback;
  }

  // Which class a Classroom URL belongs to, and which signed-in account it uses.
  function page(href) {
    let url;
    try { url = new URL(href); } catch { return null; }
    if (url.hostname !== 'classroom.google.com') return null;
    const m = url.pathname.match(/^(?:\/u\/(\d+))?\/(c|w)\/([\w-]+)(\/.*)?$/);
    if (!m) return null;
    const [, account, section, classId, rest = ''] = m;
    const prefix = account ? `/u/${account}` : '';
    return {
      classId,
      authuser: account || url.searchParams.get('authuser') || '0',
      isStream: section === 'c' && !rest.replace('/', ''),
      classworkUrl: `https://classroom.google.com${prefix}/w/${classId}/t/all`,
    };
  }

  return { parse, downloadUrl, openUrl, folderName, page };
})();
