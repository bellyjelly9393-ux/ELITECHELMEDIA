window.ECM_PUBLIC_PAGES=["index.html","league-leaderboard.html","league-leaderboards.html","elite-live-hub.html","czechia-obs.html","public-broadcast-stage.html","obs-overlay.html","obs-stage.html","lgchl-media.html","lgchl-regular-season.html","lgchl-leaders.html","lgchl-power.html","lgchl-game.html","lgchl-player.html","lg3s-media.html","lg3s-team.html","playoff-stats.html","wildman-media.html","hitmen-media.html","hitmen-recap.html","hitmen-postgame.html","s55-night-in-review-2026-11-15.html","s55-night-in-review-2026-11-16.html","s55-opening-night-2026-11-15.html","s55-pressure-cooker-2026-11-15.html","s55-pressure-cooker-2026-11-16.html","s55-rivalry-report-2026-11-15.html","s55-rivalry-report-2026-11-16.html","s55-road-to-cup-2026-11-15.html","s55-road-to-cup-2026-11-16.html","s55-series-roundup-2026-11-16.html"];
window.ECM_DATED_PAGES=["lgchl-media.html","lgchl-regular-season.html","lg3s-media.html","playoff-stats.html","wildman-media.html","hitmen-media.html","hitmen-recap.html","hitmen-postgame.html","lgchl-power.html"];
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
    const arena = document.getElementById('arena');
    const anchor = document.querySelector('#arena .elh-strip-note') || arena?.firstElementChild;
    if (arena && anchor) {
      const warning = document.createElement('p');
      warning.className = 'ecm-note';
      warning.setAttribute('role', 'note');
      warning.textContent = 'The 3D Carbon Arena is not available. The standard pregame rink and hockey cards are shown instead.';
      anchor.before(warning);
      const syncWarning = () => { warning.hidden = arena.dataset.arenaMode !== 'public'; };
      syncWarning();
      new MutationObserver(syncWarning).observe(arena, {attributes:true, attributeFilter:['data-arena-mode']});
    }
    document.getElementById('elhTicker')?.addEventListener('focusin', event => {
      if (event.target.matches(':focus-visible')) event.target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  const bracket = page === 'elite-live-hub.html' ? document.getElementById('elhWeek') : page === 'lgchl-media.html' ? top() : null;
  if (bracket) fetch('/api/lgchl-playoffs', { cache: 'no-store' }).then(r => r.json()).then(board => {
    if (board.stale) note(bracket, 'The playoff bracket is a saved snapshot from ' + long(board.fetched_at) + '. It is not live.');
  }).catch(() => {});
})();
