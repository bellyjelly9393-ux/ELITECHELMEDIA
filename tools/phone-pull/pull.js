/*
 * ECM Phone Pull: the tools/lgchl-pull/browser.js pull, packaged as a bookmarklet so it runs in
 * any browser (phone included) without Claude in Chrome. Tap it on any leaguegaming.com page.
 *
 * - Pages are fetched same-origin in the user's own tab, one every 20-25 s, and the run stops at
 *   the first Cloudflare check or non-200 (no solving, no bypassing). Nothing secret leaves the tab.
 * - Result is one JSON file the user saves or shares (attach it to the Claude chat); then
 *   tools/phone-pull/to_drops.py turns it into lgchl-drops / wjhc-drops files with convert.py.
 */
(async () => {
  const CFG = {
    tag: 'wj-playoffs+memcup-semi',
    leagues: [{ key: 'wjhc', league: 77, season: 33 }],   // standings, playoffs, playoff box scores, member stats
    extraGames: [20472, 20473, 20474, 20475, 20476, 20477, 20478],  // LGCHL S55 Memorial Cup semifinal
    playoffMaxId: 100000,   // LG playoff game ids are short (e.g. 20401); round-robin ids are 9xxxxx
    statTypes: [['playoffs', 3], ['regular', 1]],
  };
  const PAUSE = window.__ecmPullPause || [20000, 25000];
  if (window.__ecmPullRunning) { alert('ECM Pull is already running in this tab.'); return; }
  if (!/(^|\.)leaguegaming\.com$/i.test(location.hostname)) { alert('Open leaguegaming.com first, then tap the ECM Pull bookmark again.'); return; }
  window.__ecmPullRunning = true;

  const BASE = location.origin + '/forums/index.php?leaguegaming/league';
  const W = s => (s || '').replace(/\s+/g, ' ').trim();
  const isCF = s => /Just a moment|cf-chl|challenge-platform|Attention Required/i.test(s.slice(0, 20000));
  const out = { schema: 'ecm-phone-pull-v1', tag: CFG.tag, started_at: new Date().toISOString(), user_agent: navigator.userAgent,
    source: "Public LG pages fetched same-origin in the user's own browser, one every 20-25 s", config: CFG,
    pages: [], boxes: [], memberstats: [], log: [], stopped: null, finished_at: null };

  // ---- overlay ----
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;z-index:2147483647;left:8px;right:8px;bottom:8px;max-height:70vh;overflow:auto;background:#0b0b0b;color:#f3f3f3;border:2px solid #d4a017;border-radius:4px;padding:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 4px 24px #000';
  box.innerHTML = '<b style="color:#d4a017">ECM PULL</b> <span id="ecmS"></span><div id="ecmBar" style="height:6px;background:#333;margin:8px 0"><div style="height:6px;width:0;background:#d4a017"></div></div><div id="ecmB"></div><pre id="ecmL" style="white-space:pre-wrap;font:12px monospace;color:#aaa;margin:8px 0 0"></pre>';
  document.body.appendChild(box);
  const $ = id => box.querySelector('#' + id);
  let done = 0, total = 1, stopFlag = false;
  const status = s => { $('ecmS').textContent = s; $('ecmBar').firstChild.style.width = Math.min(100, Math.round(done / total * 100)) + '%'; };
  const log = s => { out.log.push(new Date().toISOString().slice(11, 19) + ' ' + s); $('ecmL').textContent = out.log.slice(-8).join('\n'); };
  const btn = (label, fn) => { const b = document.createElement('button'); b.textContent = label;
    b.style.cssText = 'margin:4px 6px 0 0;padding:10px 14px;font:600 15px system-ui;background:#d4a017;color:#000;border:0;border-radius:4px'; b.onclick = fn; $('ecmB').appendChild(b); return b; };
  const stopBtn = btn('Stop', () => { stopFlag = true; stopBtn.textContent = 'Stopping…'; });
  let lock = null; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ }

  // ---- paced fetch (same rules as browser.js __pace) ----
  let first = true;
  class Stop extends Error {}
  const get = async (key, url, init) => {
    if (stopFlag) throw new Stop('stopped by user');
    if (!first) {
      const ms = PAUSE[0] + Math.random() * (PAUSE[1] - PAUSE[0]);
      status('waiting ' + Math.round(ms / 1000) + 's (keep this tab open) · ' + done + '/' + total);
      await new Promise(r => setTimeout(r, ms));
      if (stopFlag) throw new Stop('stopped by user');
    }
    first = false;
    status('reading ' + key + ' · ' + done + '/' + total);
    const r = await fetch(url, Object.assign({ credentials: 'include', cache: 'no-store' }, init || {}));
    const h = await r.text();
    done++;
    if (r.status !== 200 || isCF(h)) { const why = 'blocked HTTP ' + r.status + ' at ' + key; out.stopped = why; log(why); throw new Stop(why); }
    log('ok ' + key);
    return h;
  };
  const parse = h => new DOMParser().parseFromString(h, 'text/html');
  const idOf = (href, k) => { const m = String(href || '').match(new RegExp('[?&]' + k + '=(\\d+)')); return m ? +m[1] : null; };
  const pageTables = doc => [...doc.querySelectorAll('table')].slice(0, 80).map(t => [...t.rows].slice(0, 400).map(r => ({
    c: [...r.cells].map(x => W(x.textContent)),
    a: [...r.querySelectorAll('a[href]')].map(a => ({ t: W(a.textContent), team: idOf(a.getAttribute('href'), 'teamid'),
      game: idOf(a.getAttribute('href'), 'gameid'), user: idOf(a.getAttribute('href'), 'userid') }))
      .filter(x => x.team || x.game || x.user) })));
  const linkIds = (doc, k) => [...new Set([...doc.querySelectorAll('a[href*="' + k + '="]')].map(a => idOf(a.getAttribute('href'), k)).filter(Boolean))];

  // ---- box score parser: verbatim from tools/lgchl-pull/browser.js (__boxx) ----
  const boxx = (doc, gid) => {
    const cells = r => [...r.cells].map(c => W(c.textContent));
    const T = [...doc.querySelectorAll('table')];
    const find = re => T.find(t => t.rows[0] && re.test(W(t.rows[0].textContent)));
    const txt = W(doc.body.textContent);
    const tids = []; doc.querySelectorAll('a[href*="teamid="]').forEach(a => { const m = a.getAttribute('href').match(/teamid=(\d+)/); if (m && !tids.includes(m[1])) tids.push(m[1]); });
    const per = find(/^Period Stats/), ps = find(/^Player Stats/), gs = find(/^Goalie Stats/), ea = find(/^EA Sports API Results/);
    const ts = T.find(t => [...t.rows].some(r => /Total Shots/.test(r.textContent)));
    if (!per || !ps) return { gid, error: 'no box score (not final?)' };
    const sc = [...doc.querySelectorAll('span.lg_game_header')].map(e => W(e.textContent));
    const st = (txt.match(/\b(FINAL|F\/OT|F\/SO)\b/) || [])[1];
    const dt = (txt.match(/\w+day \w+ \d+\w\w \d{4}, \d\d:\d\d [AP]M/) || [])[0];
    const pa = cells(per.rows[2]), ph = cells(per.rows[3]);
    const header = [['align-middle', pa[0].replace(/ \(.*$/, '')], ['lg_game_header', sc[0]], ['', st], ['', dt], ['lg_game_header', sc[1]], ['', ph[0].replace(/ \(.*$/, '')]];
    const uidOf = r => { const a = r.querySelector('a[href*="userid="]'); return a ? (a.getAttribute('href').match(/userid=(\d+)/) || [])[1] : null; };
    const rowsOf = t => [...t.rows].map(r => { const c = cells(r), u = uidOf(r); return { uid: u, rat: u ? (c[0] + ' ' + c[1]).split(' ').filter(Boolean) : [], c }; });
    const players = rowsOf(ps), goalies = gs ? rowsOf(gs) : [];
    const em = txt.match(/This game has been Edited \d+ time\(s\) The Last edit was by .*? on \w+ \w+ \d+\w\w \d{4}, \d\d:\d\d [AP]M/);
    const team = {}, tn = []; let cur = null;
    players.forEach(p => { if (p.c.length === 1) { cur = p.c[0]; if (cur !== 'Player Stats') tn.push(cur); } else if (p.uid) team[p.c[2].replace(/ \((LW|C|RW|LD|RD|G)\).*$/, '')] = cur; });
    const pbt = {};
    T.filter(t => t.rows[0] && cells(t.rows[0]).join(' ') === 'Position Time Player').forEach(t => {
      const rows = [...t.rows].slice(1).map(cells); const n = rows.map(r => team[r[2]]).find(Boolean);
      pbt[n === tn[0] ? tids[0] : n === tn[1] ? tids[1] : 'unk' + Object.keys(pbt).length] = rows; });
    return { gid, captured_at: new Date().toISOString(), header, tids: tids.slice(0, 2), period: [...per.rows].map(cells),
      teamstats: ts ? [...ts.rows].map(cells) : [], players, goalies, edit: em ? em[0] : null, ea: ea ? [...ea.rows].map(cells) : [], poss_by_team: pbt };
  };

  // ---- member stats: same form the LG Stats Client / lg-stats-sync posts ----
  const formDefaults = doc => { const f = doc.getElementById('member_stats_page'); const o = {}; if (!f) return o;
    f.querySelectorAll('input[name]').forEach(i => { const t = (i.type || 'text').toLowerCase(); if ((t === 'checkbox' || t === 'radio') && !i.checked) return; if (t === 'submit' || t === 'button') return; o[i.name] = i.value || ''; });
    f.querySelectorAll('select[name]').forEach(s => { const op = s.querySelector('option[selected]') || s.options[0]; o[s.name] = op ? op.value : ''; }); return o; };
  const cellNorm = c => { if (typeof c !== 'string' || !/</.test(c)) return c; const d = parse('<div>' + c + '</div>').body;
    const ua = d.querySelector('a[href*="userid"]'), ta = d.querySelector('a[href*="teamid"]'), img = d.querySelector('img[title],img[alt]');
    return ua || ta ? { uid: ua ? idOf(ua.getAttribute('href'), 'userid') : null, tid: ta ? idOf(ta.getAttribute('href'), 'teamid') : null,
      name: ua ? W(ua.textContent) : null, team: img ? (img.getAttribute('title') || img.getAttribute('alt')) : null, extra: W(d.textContent) } : W(d.textContent); };
  const memberStats = async (L) => {
    const pageUrl = BASE + '&action=league&page=player_stats_advanced&leagueid=' + L.league + '&seasonid=' + L.season;
    const doc = parse(await get(L.key + ' stats page', pageUrl));
    const csrf = (doc.documentElement.outerHTML.match(/data-csrf="([^"]+)"/) || [])[1] || (doc.querySelector('input[name="_xfToken"]') || {}).value || '';
    const defs = formDefaults(doc);
    const headersOf = goalie => { const t = [...doc.querySelectorAll('table[id^="lgtable_memberstats"]')].find(x => goalie === /_goalie$/.test(x.id)); return t ? [...t.querySelectorAll('thead th')].map(th => W(th.textContent)) : []; };
    for (const [stype, stid] of CFG.statTypes) for (const [kind, typeid] of [['skater', 1], ['goalie', 3]]) {
      const heads = headersOf(kind === 'goalie');
      const f = new URLSearchParams(); f.set('draw', '1'); f.set('start', '0'); f.set('length', '1000');
      for (let i = 0; i < Math.max(heads.length, 24); i++) { f.set(`columns[${i}][data]`, String(i)); f.set(`columns[${i}][name]`, ''); f.set(`columns[${i}][searchable]`, 'true'); f.set(`columns[${i}][orderable]`, 'true'); f.set(`columns[${i}][search][value]`, ''); f.set(`columns[${i}][search][regex]`, 'false'); }
      f.set('order[0][column]', '3'); f.set('order[0][dir]', 'desc'); f.set('search[value]', ''); f.set('search[regex]', 'false');
      for (const [k, v] of Object.entries(defs)) if (k !== 'adv') f.set(k, v);
      f.set('seasonid', String(L.season)); f.set('seasontypeid', String(stid)); f.set('min_gp', '0'); if (csrf) f.set('_xfToken', csrf);
      const q = BASE + '&action=league&page=team_memberstats_query&leagueid=' + L.league + '&seasonid=' + L.season + '&typeid=' + typeid + (kind === 'goalie' ? '&type_user=goalie' : '');
      const raw = await get(L.key + ' ' + stype + ' ' + kind + ' stats', q, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json, text/javascript, */*; q=0.01' }, body: f.toString() });
      let d = null; try { d = JSON.parse(raw); } catch (e) { log('stats not JSON for ' + stype + ' ' + kind); }
      const rows = d ? (Array.isArray(d.data) ? d.data : Array.isArray(d.aaData) ? d.aaData : []) : [];
      out.memberstats.push({ key: L.key, league: L.league, season: L.season, season_type: stype, kind, typeid, headers: heads, cols: d && d.cols || null,
        total: d ? (d.recordsFiltered ?? d.recordsTotal ?? rows.length) : null, rows: rows.map(r => (Array.isArray(r) ? r : Object.values(r)).map(cellNorm)) });
    }
  };

  // ---- the run ----
  const fileName = 'ecm-pull-' + new Date().toISOString().slice(0, 10) + '.json';
  try {
    const games = [];
    total = 3 + CFG.extraGames.length + 1 + CFG.statTypes.length * 2;
    for (const L of CFG.leagues) {
      const q = '&leagueid=' + L.league + '&seasonid=' + L.season;
      const sDoc = parse(await get(L.key + ' standings', BASE + '&action=league&page=standing' + q));
      out.pages.push({ key: L.key, kind: 'standings', league: L.league, season: L.season, tables: pageTables(sDoc) });
      const teamIds = linkIds(sDoc, 'teamid');
      const pDoc = parse(await get(L.key + ' playoffs', BASE + '&action=league&page=playoffs' + q));
      out.pages.push({ key: L.key, kind: 'playoffs', league: L.league, season: L.season, tables: pageTables(pDoc), text: W(pDoc.body.textContent).slice(0, 20000) });
      let ids = linkIds(pDoc, 'gameid').filter(g => g < CFG.playoffMaxId);
      if (!ids.length) {   // playoffs page lists series only: read each team's schedule for the playoff game ids
        total += teamIds.length;
        for (const tid of teamIds) {
          const d = parse(await get(L.key + ' schedule team ' + tid, BASE + '&action=league_page&page=team_page_schedule&teamid=' + tid + q));
          out.pages.push({ key: L.key, kind: 'schedule', team: tid, league: L.league, season: L.season, tables: pageTables(d) });
          ids.push(...linkIds(d, 'gameid').filter(g => g < CFG.playoffMaxId));
        }
      }
      ids = [...new Set(ids)].sort((a, b) => a - b);
      log(L.key + ': ' + ids.length + ' playoff games found');
      games.push(...ids.map(g => ({ key: L.key, gid: g })));
    }
    games.push(...CFG.extraGames.filter(g => !games.some(x => x.gid === g)).map(g => ({ key: 'lgchl', gid: g })));
    total = done + games.length + 1 + CFG.statTypes.length * 2 * CFG.leagues.length;
    for (const g of games) {
      const h = await get('game ' + g.gid, BASE + '&action=league&page=game&gameid=' + g.gid);
      const b = boxx(parse(h), g.gid); b.key = g.key; out.boxes.push(b);
      if (b.error) log('game ' + g.gid + ': ' + b.error);
    }
    for (const L of CFG.leagues) await memberStats(L);
    log('all pages read');
  } catch (e) {
    if (!(e instanceof Stop)) { out.stopped = 'error: ' + (e && e.message || e); log(out.stopped); } else if (!out.stopped) out.stopped = e.message;
  }
  out.finished_at = new Date().toISOString();
  window.__ecmPullRunning = false; window.__ecmPullResult = out;
  try { lock && lock.release(); } catch (e) { /* ignore */ }
  stopBtn.remove();
  const good = out.boxes.filter(b => !b.error).length;
  status((out.stopped ? 'STOPPED (' + out.stopped + '). Saved what was read: ' : 'DONE: ') + good + ' box scores, ' + out.memberstats.length + ' stat tables');
  $('ecmBar').firstChild.style.width = '100%';
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const file = new File([blob], fileName, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) btn('Share file', async () => { try { await navigator.share({ files: [file], title: fileName }); } catch (e) { log('share: ' + e.message); } });
  btn('Download file', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000); });
  btn('Close', () => box.remove());
})();
