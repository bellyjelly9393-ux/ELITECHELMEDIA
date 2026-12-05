/* Hides links to pages that are not part of this site, and labels dated coverage. */
(() => {
  'use strict';
  const included = new Set(['', ...window.ECM_PUBLIC_PAGES]);
  const hold = link => {
    const url = new URL(link.getAttribute('href'), location.href);
    const path = url.pathname.slice(1);
    if (url.origin !== location.origin || included.has(path) || /\.(?!html$)[a-z0-9]+$/i.test(path)) return;
    link.dataset.unavailable = path;
    link.removeAttribute('href');
    // Menus, buttons and calls to action that lead nowhere are removed from view; names and results stay as plain text.
    const hide = element => element.style.setProperty('display', 'none', 'important');
    const action = /→\s*$|^\s*(team room|view|open|explore|learn|check|all playoff)\b/i;
    if (link.closest('nav, footer') || /(^|[\s_-])(btn|button|cta|link|tile|foot|art)([\s_-]|$)/i.test(link.className) || action.test(link.textContent)) return hide(link);
    link.querySelectorAll('*').forEach(child => { if (!child.children.length && /→\s*$/.test(child.textContent)) hide(child); });
    link.style.cursor = 'default';
  };
  const sweep = () => document.querySelectorAll('a[href]').forEach(hold);
  sweep();
  new MutationObserver(sweep).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });

  const note = (before, text) => {
    if (!before) return;
    const p = document.createElement('p');
    p.className = 'ecm-note';
    p.setAttribute('role', 'note');
    p.textContent = text;
    before.before(p);
  };
  const page = location.pathname.slice(1);
  const top = () => document.querySelector('main') || document.body.firstElementChild;
  const long = date => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const story = page.match(/^s55-.*-(\d{4}-\d{2}-\d{2})\.html$/);
  if (story) note(top(), 'Dated coverage: this story is from ' + long(story[1]) + '. It is not a live report.');
  else if (window.ECM_DATED_PAGES.includes(page)) note(top(), 'Dated coverage: stories and results here are as of their own dates. This is not a live report.');
  if (page === 'elite-live-hub.html') {
    note(document.querySelector('#arena .elh-strip-note') || document.getElementById('arena')?.firstElementChild,
      'The 3D Carbon Arena is not available. The standard pregame rink and hockey cards are shown instead.');
    document.getElementById('elhTicker')?.addEventListener('focusin', event => {
      if (event.target.matches(':focus-visible')) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  note(document.getElementById('lgRadioSec')?.firstElementChild, 'Hitman Radio video episodes are not available on this site.');
  const bracket = page === 'elite-live-hub.html' ? document.getElementById('elhWeek') : page === 'lgchl-media.html' ? top() : null;
  if (bracket) fetch('/api/lgchl-playoffs', { cache: 'no-store' }).then(r => r.json()).then(board => {
    if (board.stale) note(bracket, 'The playoff bracket is a saved snapshot from ' + long(board.fetched_at) + '. It is not live.');
  }).catch(() => {});
})();
