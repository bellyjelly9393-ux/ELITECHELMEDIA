/* EliteChel Media · Carbon Arena matchup graphics (arena-graphics.html).
 *
 * Carbon's matchup mode (/carbon/match/<game>/broadcast.html?team=match&game=<game>) loads this
 * page as its graphics layer. It reads tonight's lineups (/api/live-lineups) and team uniform
 * colors (/data/live/team-kits.json), draws both lineups, and sends Carbon the board: player
 * markers, both team names and kits, and the box on screen where the 3D rink goes.
 *
 * Game keys: wjhc-<LG game id> or lgchl-<LG game id>. Home skates in its dark kit on the left
 * half, away in its white kit on the right. Inside the Elite Live Hub, the hub page can pick a
 * camera and spotlight one player (protocol ecm:live-hub-arena:1).
 */
(() => {
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const key = params.get('game') || '';
  const match = /^(wjhc|lgchl)-([1-9]\d{0,9})$/.exec(key);
  const stage = $('stage');
  const CARBON = 'icevision:pregame:1';
  const HUB = 'ecm:live-hub-arena:1';
  const LIVE_HUB_PAGES = ['/elite-live-hub.html', '/elite-live-hub', '/esports-hub.html', '/esports-hub'];
  const SLOTS = {LW: [9, -9], C: [4, 0], RW: [9, 9], LD: [17, -5], RD: [17, 5], G: [26, 0]};
  const ORDER = ['LW', 'C', 'RW', 'LD', 'RD', 'G'];
  const WARMUP = ['LW', 'C', 'RW', 'LD', 'RD'];
  const LEAGUES = {
    wjhc: {feed: 'WJHC', label: 'LG WORLD JUNIORS', kicker: 'LG WORLD JUNIOR CHAMPIONSHIPS', title: 'WORLD JUNIORS'},
    lgchl: {feed: 'LGCHL', label: 'LGCHL PLAYOFFS', kicker: 'LGCHL', title: 'LGCHL PLAYOFFS'},
  };
  // Used when a team has no entry in team-kits.json.
  const DEFAULT_KITS = {
    home: {primary: '#334155', secondary: '#1e293b', stripe: '#e2e8f0', number: '#ffffff', helmet: '#334155', pants: '#172030'},
    away: {primary: '#f8fafc', secondary: '#dce2eb', stripe: '#334155', number: '#334155', helmet: '#e8e9ef', pants: '#172030'},
  };
  const FLAGS = {canada: 'ca', czechia: 'cz', finland: 'fi', germany: 'de', switzerland: 'ch', sweden: 'se', usa: 'us'};
  const WJ_JERSEYS = {345: '/assets/lg3s/jerseys/czechia-home.webp'};
  const WJ_JERSEY_IDS = new Set(['341', '342', '343', '404', '532', '1079']);

  // Inside Carbon's matchup page (as its graphics layer), not just any frame.
  const embedded = (() => {
    try { return parent !== window && parent.location.origin === location.origin && parent.location.pathname.startsWith('/carbon/match/'); }
    catch { return false; }
  })();
  const view = {camera: 'ice', highlighted: []};
  let board = null;

  function fit() {
    const scale = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `translate(${(innerWidth - 1920 * scale) / 2}px,${(innerHeight - 1080 * scale) / 2}px) scale(${scale})`;
  }

  // Feed positions can be W/D; give each skater a distinct slot.
  function lineup(players) {
    const out = {};
    const rest = [];
    for (const p of players || []) {
      if (!p?.gamertag) continue;
      if (SLOTS[p.position] && !out[p.position]) out[p.position] = p;
      else rest.push(p);
    }
    for (const p of rest) {
      const options = p.position === 'D' ? ['LD', 'RD'] : p.position === 'G' ? ['G'] : ['LW', 'RW', 'C'];
      const slot = options.find(s => !out[s]);
      if (slot) out[slot] = p;
    }
    return ORDER.filter(s => out[s]).map(s => ({...out[s], slot: s}));
  }

  const hex = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
  const distance = (a, b) => Math.hypot(...hex(a).map((v, i) => v - hex(b)[i]));

  function kits(table, home, away) {
    const h = table?.[home.id];
    const a = table?.[away.id];
    const homeKit = h?.home || DEFAULT_KITS.home;
    let awayKit = a?.away || DEFAULT_KITS.away;
    // Two kits too close to tell apart on the ice: the away side wears its other set.
    if (distance(homeKit.primary, awayKit.primary) < 110 && a?.home && distance(homeKit.primary, a.home.primary) >= 110) awayKit = a.home;
    // The team colour used for panels: each team's dark (home) primary.
    return {homeKit, awayKit, homeColor: homeKit.primary, awayColor: (a?.home || awayKit).primary};
  }

  function statLine(p) {
    const s = p.stats || {};
    if (p.slot === 'G') {
      const svp = Number(s.svp);
      return s.svp != null && s.svp !== '' && Number.isFinite(svp) ? 'SV% ' + (svp < 1 ? svp.toFixed(3).replace(/^0/, '') : svp.toFixed(1)) : s.gp != null ? s.gp + ' GP' : '';
    }
    return s.pts != null && s.pts !== '' ? `${s.g ?? 0}G ${s.a ?? 0}A ${s.pts}P` : '';
  }

  function drawList(target, players, featured) {
    target.replaceChildren();
    if (!players.length) {
      const li = document.createElement('li');
      li.className = 'waiting';
      li.textContent = 'Lineup pending';
      target.append(li);
      return;
    }
    for (const p of players) {
      const li = document.createElement('li');
      li.className = 'row' + (featured === p.id ? ' featured' : '');
      const pos = document.createElement('span'); pos.className = 'pos'; pos.textContent = p.slot;
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = p.gamertag;
      const num = document.createElement('span'); num.className = 'num'; num.textContent = statLine(p);
      li.append(pos, tag, num);
      target.append(li);
    }
  }

  function teamMark(league, team) {
    if (league === 'lgchl') return team.id ? `/assets/lgchl/s55/team${team.id}.png` : '';
    const code = FLAGS[String(team.name).toLowerCase()];
    return code ? `/assets/lg3s-world/flags/${code}.svg` : '';
  }
  function jersey(league, team) {
    if (!team.id) return '';
    if (league === 'lgchl') return `/assets/lgchl/jerseys/team${team.id}.webp`;
    return WJ_JERSEYS[team.id] || (WJ_JERSEY_IDS.has(String(team.id)) ? `/assets/lg3s/jerseys/${team.id}.webp` : '');
  }
  function setName(target, league, team) {
    target.replaceChildren();
    const src = teamMark(league, team);
    if (src) {
      const img = document.createElement('img');
      img.src = src; img.alt = '';
      img.addEventListener('error', () => img.remove(), {once: true});
      target.append(img);
    }
    const name = document.createElement('span');
    name.textContent = team.name;

    target.append(name);
  }
  // Long club names (Sault Ste. Marie Greyhounds) step down until the bar fits them.
  function fitNames() {
    for (const h1 of [$('homeName'), $('awayName')]) {
      let size = 62;
      h1.style.fontSize = size + 'px';
      const name = h1.querySelector('span');
      while (name && name.scrollWidth > name.clientWidth && size > 30) h1.style.fontSize = (size -= 2) + 'px';
    }
  }
  function setJersey(img, src) {
    img.hidden = !src;
    if (!src) return;
    img.addEventListener('error', () => { img.hidden = true; }, {once: true});
    img.src = src;
  }
  function airTime(time) {
    const [h, m] = String(time || '').split(':').map(Number);
    return Number.isFinite(h) ? `${(h % 12) || 12}:${String(m || 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'} ET` : '';
  }

  function render(game, kitTable) {
    const meta = LEAGUES[match[1]];
    const home = game?.home || {name: 'Home', players: []};
    const away = game?.away || {name: 'Away', players: []};
    const k = kits(kitTable, home, away);
    stage.style.setProperty('--home', k.homeColor);
    stage.style.setProperty('--away', k.awayColor);
    $('kicker').textContent = match[1] === 'lgchl' && game?.season ? 'LGCHL · SEASON ' + game.season : meta.kicker;
    const label = String(game?.label || '');
    const [series, gameNo] = label.split('·').map(s => s.trim());
    $('title').textContent = (match[1] === 'lgchl' && series ? series : meta.title).toUpperCase();
    $('sub').textContent = (gameNo || (match[1] === 'wjhc' ? 'CHAMPIONSHIPS' : '')).toUpperCase();
    $('footerEvent').textContent = meta.kicker;
    $('when').textContent = airTime(game?.time);
    setName($('homeName'), match[1], home);
    setName($('awayName'), match[1], away);
    $('homeTitle').textContent = home.name;
    $('awayTitle').textContent = away.name;
    setJersey($('homeJersey'), jersey(match[1], home));
    setJersey($('awayJersey'), jersey(match[1], away));

    const sides = [lineup(home.players), lineup(away.players)];
    const markers = sides.flatMap((list, side) => list.map((p, index) => {
      const slot = SLOTS[p.slot];
      const direction = side === 0 ? -1 : 1;
      p.id = side * 6 + index + 1;
      return {
        id: p.id, goalie: p.slot === 'G', britain: side === 0, x: slot[0] * direction, z: slot[1] * direction,
        ...(p.slot !== 'G' ? {warmup: {
          centerX: 13 * direction, radiusX: 8, radiusZ: 8.7,
          phase: Math.PI * (side + WARMUP.indexOf(p.slot) * 2 / WARMUP.length), rate: 0.48,
        }} : {}),
      };
    }));
    board = {
      sides, markers,
      teams: {home: {name: home.name, colors: k.homeKit}, away: {name: away.name, colors: k.awayKit}},
    };
    drawLists();
  }

  function drawLists() {
    const featured = view.highlighted[0];
    drawList($('homeList'), board.sides[0], featured);
    drawList($('awayList'), board.sides[1], featured);
  }

  function sendBoard() {
    if (!board || !embedded) return;
    const box = $('rink').getBoundingClientRect();
    const height = Math.min(box.height, innerHeight - box.top);
    if (height <= 0 || box.width <= 0) return;
    parent.postMessage({
      protocol: CARBON, type: 'board', camera: view.camera,
      teams: board.teams, league: LEAGUES[match[1]].label,
      board: {markers: board.markers, highlighted: view.highlighted, skating: true},
      viewport: {x: box.x, y: box.y, width: box.width, height},
    }, location.origin);
  }

  function liveHub() {
    if (!embedded) return null;
    try {
      return window.top.location.origin === location.origin && LIVE_HUB_PAGES.includes(window.top.location.pathname) ? window.top : null;
    } catch {
      return null;
    }
  }

  async function load(path) {
    const r = await fetch(path, {cache: 'no-store', headers: {accept: 'application/json'}});
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return r.json();
  }

  async function start() {
    addEventListener('resize', () => { fit(); requestAnimationFrame(sendBoard); });
    fit();
    if (!match) {
      stage.hidden = false;
      $('title').textContent = 'NO GAME PICKED';
      return;
    }
    const [feed, kitFile] = await Promise.allSettled([load('/api/live-lineups'), load('/data/live/team-kits.json')]);
    const games = feed.status === 'fulfilled' && Array.isArray(feed.value?.games) ? feed.value.games : [];
    const game = games.find(g => g.league === LEAGUES[match[1]].feed && String(g.id) === match[2]) || null;
    const kitTable = kitFile.status === 'fulfilled' ? kitFile.value?.[match[1]] : null;
    render(game, kitTable);
    stage.hidden = false;
    fitNames();
    document.fonts?.ready.then(fitNames);
    $('rinkNote').hidden = embedded;
    if (!embedded) return;

    const hub = liveHub();
    if (hub) addEventListener('message', event => {
      const data = event.data;
      if (event.origin !== location.origin || event.source !== hub ||
          data?.protocol !== HUB || data.type !== 'view' || data.game !== key) return;
      if (['ice', 'overhead', 'orbit', 'goalie'].includes(data.camera)) view.camera = data.camera;
      const side = data.spotlight?.side === 'home' ? 0 : data.spotlight?.side === 'away' ? 1 : -1;
      const player = side < 0 ? null : board.sides[side].find(p => p.slot === data.spotlight.position);
      view.highlighted = player ? [player.id] : [];
      drawLists();
      requestAnimationFrame(sendBoard);
    });
    requestAnimationFrame(sendBoard);
    // Carbon may still be starting its renderer when the first board arrives.
    const retry = setInterval(sendBoard, 500);
    setTimeout(() => clearInterval(retry), 15000);
    addEventListener('message', event => {
      if (event.origin !== location.origin || event.source !== parent ||
          event.data?.protocol !== CARBON || event.data.type !== 'ready') return;
      clearInterval(retry);
      hub?.postMessage({protocol: HUB, type: 'ready', game: key}, location.origin);
    });
  }

  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
