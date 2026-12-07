/* EliteChel Media · Elite Live Hub · Carbon Arena.
 *
 * Default view: the real Carbon pregame scene for a Czechia World Juniors matchup. It is served
 * by this site at /czechia/arena/<game>/broadcast.html; a public viewer pass from
 * /czechia/arena/<game>/viewer-session opens it for one matchup (api/lg3s-carbon.js).
 * Carbon only takes camera and spotlight orders from its own lineup-card page
 * (czechia-obs.html), so this page sends them there as `ecm:live-hub-arena:1` messages and
 * hears back when the rink is ready. If Carbon cannot start, the public 3D rink and hockey cards
 * for the same matchup are shown instead.
 *
 * Any other World Juniors or LGCHL game tonight (from /api/live-lineups) opens Carbon's matchup
 * mode instead: /carbon/match/<wjhc|lgchl>-<LG game id>/broadcast.html, with arena-graphics.html
 * as its lineup layer. Same viewer pass, cameras and spotlight; sides are 'home' and 'away'.
 *
 * Demo mode (a local three.js rink with sample players) runs only when the viewer picks it.
 * The schedule and lineups arrive from elite-live-hub.js through `elh:arena-data`.
 */
const $ = id => document.getElementById(id);
const section = $('arena');
const view = $('elhArenaView');
const msg = $('elhArenaMsg');
const roster = $('elhArenaRoster');
const card = $('elhArenaCard');
const label = $('elhArenaLabel');
const when = $('elhArenaWhen');
const strip = $('elhArenaStrip');
const camSeg = $('elhCamSeg');
const hint = $('elhArenaHint');
const full = $('elhArenaFull');
const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'})[c]);

const PROTOCOL = 'ecm:live-hub-arena:1';
const READY_TIMEOUT = 25000;
const ORDER = ['LW', 'W', 'C', 'RW', 'LD', 'D', 'RD', 'G'];
const NATION_FLAGS = {canada: 'ca', czechia: 'cz', finland: 'fi', germany: 'de', slovakia: 'sk', sweden: 'se', switzerland: 'ch', usa: 'us'};
const flag = name => window.ECMNationFlag?.(name) || ((c => c ? `/assets/lg3s-world/flags/${c}.svg` : '')(NATION_FLAGS[String(name).toLowerCase()]));
const dayLabel = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric'});

// mode: loading | carbon | public (fallback rink + cards) | demo | empty
const A = {data: null, key: null, picked: false, demo: false, mode: 'loading', camera: 'ice', demoCam: 'wide',
  spotlight: null, frame: null, timer: 0, probe: 0, token: 0, near: false};
let demoApi = null;

const game = () => A.data?.games.find(g => g.key === A.key) || null;
// Matchup games: every World Juniors game without Czechia (those use the Czechia view) and every
// LGCHL game in tonight's lineup feed. Keys match Carbon's fixtures: wjhc-<id> / lgchl-<id>.
const MATCH_KEY = /^(?:wjhc|lgchl)-[1-9]\d{0,9}$/;
const isMatchKey = k => MATCH_KEY.test(k || '');
const matchKey = g => (g.league === 'LGCHL' ? 'lgchl-' : 'wjhc-') + g.id;
const hasCzechia = g => [g.home, g.away].some(t => String(t?.id) === '345' || /^czechia$/i.test(t?.name || ''));
const matchGames = () => L.games.filter(g => g.league === 'LGCHL' || (g.league === 'WJHC' && !hasCzechia(g)));
const matchGame = () => isMatchKey(A.key) ? matchGames().find(g => matchKey(g) === A.key) || null : null;
const asSidePlayer = p => ({position: p.position, name: p.gamertag, jersey: p.jersey});
const byPosition = list => [...(list || [])].sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position));

function showMsg(text) { msg.textContent = text; msg.hidden = !text; }
function setMode(mode) {
  A.mode = mode;
  section.dataset.arenaMode = mode;
  updateCams();
  renderHint();
}

/* ---------- Sidebar ---------- */
function teamBlock(side, name, players, home, mark) {
  const crest = mark ?? flag(name);
  const head = `<h3>${crest ? `<img src="${esc(crest)}" alt="" width="22" height="15">` : ''}${esc(name)}</h3>`;
  if (!players.length) return `<section class="elh-arena-team ${home ? 'is-home' : 'is-away'}">${head}<p class="elh-arena-pending">Lineup pending</p></section>`;
  const canSpot = A.mode === 'carbon' || A.mode === 'loading' || A.mode === 'demo';
  return `<section class="elh-arena-team ${home ? 'is-home' : 'is-away'}">${head}<ol>${players.map(p => {
    const on = A.spotlight && A.spotlight.side === side && A.spotlight.position === p.position && A.spotlight.name === p.name;
    return `<li><button type="button" class="${home ? 'is-home' : 'is-away'}${on ? ' is-on' : ''}" data-side="${side}" data-position="${esc(p.position)}" data-name="${esc(p.name)}"${canSpot ? '' : ' disabled'}><span class="elh-pos">${esc(p.position)}</span><b>${esc(p.name)}</b>${p.jersey ? `<small>#${esc(p.jersey)}</small>` : ''}</button></li>`;
  }).join('')}</ol></section>`;
}

function renderSide() {
  card.hidden = true;
  if (A.demo) {
    const d = A.data?.demo;
    const players = d?.players || [];
    const teams = [...new Set(players.map(p => p.team))];
    label.textContent = 'Demo · ' + (d?.label || 'sample matchup');
    when.textContent = 'Sample lineup. Not a real game.';
    roster.innerHTML = teams.map(t => teamBlock(t, t, byPosition(players.filter(p => p.team === t)), t === d?.home)).join('');
    full.hidden = !fullOK();
    renderCards();
    return;
  }
  const m = matchGame();
  full.hidden = !fullOK();
  if (m) {
    const lg = m.league === 'LGCHL';
    label.textContent = m.away.name + ' at ' + m.home.name;
    when.textContent = [lg ? (m.label || 'LGCHL playoffs') : 'World Juniors', L.date ? dayLabel.format(new Date(L.date + 'T12:00:00Z')) : '', clock(m.time)].filter(Boolean).join(' · ');
    const mark = t => lg ? (t.id ? `/assets/lgchl/s55/team${t.id}.png` : '') : undefined;
    roster.innerHTML = teamBlock('home', m.home.name, byPosition(m.home.players.map(asSidePlayer)), true, mark(m.home)) +
      teamBlock('away', m.away.name, byPosition(m.away.players.map(asSidePlayer)), false, mark(m.away));
    if (A.spotlight) showSpotCard();
    renderCards();
    spotlightCard();
    return;
  }
  const g = game();
  if (!g) {
    renderCards();
    label.textContent = 'Starting lineups';
    when.textContent = '';
    roster.innerHTML = '';
    return;
  }
  label.textContent = 'Czechia vs ' + g.opponent;
  when.textContent = dayLabel.format(new Date(g.date + 'T12:00:00Z')) + ' · ' + g.time;
  roster.innerHTML = teamBlock('czech', 'Czechia', byPosition(g.czech), true) + teamBlock('away', g.opponent, byPosition(g.away), false);
  if (A.spotlight) showSpotCard();
  renderCards();
  spotlightCard();
}

function showSpotCard() {
  const s = A.spotlight;
  if (!s) { card.hidden = true; return; }
  const m = matchGame();
  const team = m ? (s.side === 'home' ? m.home.name : m.away.name)
    : s.side === 'czech' ? 'Czechia' : s.side === 'away' ? game()?.opponent : s.side;
  const note = A.demo ? 'Spotlight on' : A.mode !== 'carbon' ? 'Applies when the 3D rink is ready'
    : s.side === 'czech' || m ? 'Follow cam on' : 'Highlighted on the ice';
  card.hidden = false;
  card.innerHTML = `<span class="elh-pos">${esc(s.position)}</span><b>${esc(s.name)}</b><small>${esc(team || '')} · ${esc(note)}</small>`;
}

function renderHint() {
  hint.textContent = A.demo ? 'Demo rink. Drag to orbit, scroll or pinch to zoom, pick a player to spotlight them.'
    : A.mode === 'carbon' && isMatchKey(A.key) ? 'Pick any player for the follow cam. Pick again to clear.'
    : A.mode === 'carbon' ? 'Pick a Czechia player for the follow cam, or an opponent to highlight them. Pick again to clear.'
    : A.mode === 'public' ? 'Showing the standard pregame rink. Camera and spotlight controls need the 3D Carbon view.'
    : A.mode === 'loading' ? 'Loading the 3D rink…' : '';
}

// Game strip: every Czechia World Juniors game, grouped by night. One click switches the
// rink, the sidebar lineups and the player cards together.
const ABBR = {canada: 'CAN', usa: 'USA', sweden: 'SWE', finland: 'FIN', germany: 'GER', slovakia: 'SVK', switzerland: 'SUI', czechia: 'CZE'};
const nightLabel = new Intl.DateTimeFormat('en-CA', {timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric'});
const etDay = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit'});
function gameState(g) {
  const now = Date.now();
  if (!Number.isFinite(g.start)) return 'upcoming';
  if (now >= g.start && now < g.start + 35 * 60e3) return 'live';
  if (now >= g.start + 35 * 60e3) return 'played';
  return etDay.format(new Date(g.start)) === etDay.format(new Date()) ? 'tonight' : 'upcoming';
}
const STATE_LABEL = {live: 'On now', played: 'Played', tonight: 'Tonight', upcoming: ''};
// Tonight's other games, after the Czechia nights: one group for World Juniors, one for LGCHL.
const shortName = name => ABBR[String(name).toLowerCase()] || String(name).split(/\s+/).pop();
function etStart(date, time) {
  const [y, mo, d] = String(date || '').split('-').map(Number), [h, mi] = String(time || '').split(':').map(Number);
  if (![y, mo, d, h].every(Number.isFinite)) return NaN;
  const guess = Date.UTC(y, mo - 1, d, h, mi || 0);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'America/Toronto', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'})
    .formatToParts(guess).map(p => [p.type, p.value]));
  return guess - (Date.UTC(+parts.year, parts.month - 1, +parts.day, +parts.hour, +parts.minute) - guess);
}
function matchGroups() {
  const all = matchGames();
  const day = L.date ? nightLabel.format(new Date(L.date + 'T12:00:00Z')) + ' · ' : '';
  return [['World Juniors', all.filter(g => g.league === 'WJHC')], ['LGCHL', all.filter(g => g.league === 'LGCHL')]]
    .filter(([, list]) => list.length).map(([name, list]) => `<div class="elh-strip-night"><span class="elh-strip-day">${esc(day + name)}</span><div class="elh-strip-games">${list.map(g => {
      const key = matchKey(g), state = gameState({start: etStart(L.date, g.time)}), on = !A.demo && key === A.key;
      const what = `${g.away.name} at ${g.home.name}${g.label && g.league === 'LGCHL' ? ', ' + g.label : ''}`;
      return `<button type="button" class="elh-strip-game is-${state}" data-game="${esc(key)}" aria-pressed="${on}" aria-label="${esc(what)}, ${esc(clock(g.time))}${STATE_LABEL[state] ? ', ' + STATE_LABEL[state] : ''}${g.posted ? '' : ', lineups pending'}">
        <b>${esc(shortName(g.away.name))} @ ${esc(shortName(g.home.name))}</b><small>${state === 'live' ? '<i class="elh-dot"></i>' : ''}${esc(STATE_LABEL[state] || clock(g.time).replace(/\s*ET$/, ''))}</small></button>`;
    }).join('')}</div></div>`).join('');
}
function renderPicker() {
  const games = A.data?.games || [];
  const extra = matchGroups();
  const demo = `<button type="button" class="elh-strip-demo" data-game="demo" aria-pressed="${A.demo}">Demo rink</button>`;
  if (!games.length) {
    strip.innerHTML = (extra ? '' : `<p class="elh-strip-load">${A.data?.feed === 'down' ? 'The World Juniors schedule is unavailable right now.' : A.data?.feed === 'loading' || !A.data ? 'Loading games…' : 'No game posted yet.'}</p>`) + extra + demo;
    return centerStrip();
  }
  const nights = new Map();
  for (const g of games) (nights.get(g.date) || nights.set(g.date, []).get(g.date)).push(g);
  strip.innerHTML = [...nights].map(([date, list]) => `<div class="elh-strip-night"><span class="elh-strip-day">${esc(nightLabel.format(new Date(date + 'T12:00:00Z')))}</span><div class="elh-strip-games">${list.map(g => {
    const state = gameState(g), f = flag(g.opponent), on = !A.demo && g.key === A.key;
    return `<button type="button" class="elh-strip-game is-${state}" data-game="${esc(g.key)}" aria-pressed="${on}" aria-label="Czechia vs ${esc(g.opponent)}, ${esc(nightLabel.format(new Date(g.date + 'T12:00:00Z')))} ${esc(g.time)}${STATE_LABEL[state] ? ', ' + STATE_LABEL[state] : ''}">
      ${f ? `<img src="${esc(f)}" width="24" height="16" alt="">` : ''}<b>vs ${esc(ABBR[String(g.opponent).toLowerCase()] || g.opponent)}</b><small>${state === 'live' ? '<i class="elh-dot"></i>' : ''}${esc(STATE_LABEL[state] || String(g.time).replace(/\s*ET$/, ''))}</small></button>`;
  }).join('')}</div></div>`).join('') + extra + demo;
  centerStrip();
}
function centerStrip() {
  const on = strip.querySelector('[aria-pressed="true"]');
  if (on) strip.scrollLeft = Math.max(0, on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2);
}
strip.addEventListener('click', e => {
  const b = e.target.closest('button[data-game]');
  if (b && b.getAttribute('aria-pressed') !== 'true') select(b.dataset.game, true);
});
// Shareable link: ?game=lg-923960 opens the hub on that game.
const linkedGame = new URLSearchParams(location.search).get('game');
function remember(key) {
  try {
    const u = new URL(location.href);
    if (key && key !== 'demo') u.searchParams.set('game', key); else u.searchParams.delete('game');
    history.replaceState(history.state, '', u);
  } catch { /* history unavailable */ }
}

/* ---------- Cameras ---------- */
function updateCams() {
  let shown = 0;
  camSeg.querySelectorAll('button').forEach(b => {
    const show = A.demo || (A.mode === 'carbon' && !!b.dataset.carbonCam);
    b.hidden = !show;
    if (show) shown++;
    b.setAttribute('aria-pressed', String(A.demo ? b.dataset.cam === A.demoCam : b.dataset.carbonCam === A.camera));
  });
  camSeg.hidden = !shown;
}

window.addEventListener('elh:camera', e => {
  const {demo, carbon} = e.detail || {};
  if (A.demo) { A.demoCam = demo; demoApi?.camera(demo); updateCams(); return; }
  if (A.mode !== 'carbon' || !carbon) return;
  A.camera = carbon;
  if (A.spotlight?.side === 'czech' && carbon !== 'orbit') { /* ring stays, follow cam off */ }
  updateCams(); sendView(); showSpotCard();
});

/* ---------- Carbon ---------- */
function graphicsWindow() {
  try { return A.frame?.contentDocument?.getElementById('graphics')?.contentWindow || null; } catch { return null; }
}
function sendView() {
  if (A.mode !== 'carbon' || !A.key) return;
  const s = A.spotlight;
  graphicsWindow()?.postMessage({protocol: PROTOCOL, type: 'view', game: A.key, camera: A.camera,
    spotlight: s ? {side: s.side, position: s.position} : null}, location.origin);
}

window.addEventListener('message', e => {
  const d = e.data;
  if (e.origin !== location.origin || d?.protocol !== PROTOCOL || d.type !== 'ready' || d.game !== A.key) return;
  if (!A.frame || e.source !== graphicsWindow()) return;
  if (A.mode === 'carbon') return;
  clearTimeout(A.timer); clearInterval(A.probe);
  showMsg('');
  setMode('carbon');
  renderSide();
  sendView();
});

function webglOK() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

function teardown() {
  clearTimeout(A.timer); clearInterval(A.probe);
  A.frame?.remove(); A.frame = null;
  demoApi?.dispose(); demoApi = null;
}

function frameFor(src, title, cls) {
  const f = document.createElement('iframe');
  f.className = cls; f.title = title; f.src = src;
  f.allow = 'fullscreen'; f.allowFullscreen = true;
  view.append(f);
  return f;
}

function mountPublic(g, token) {
  if (token !== A.token) return;
  teardown();
  showMsg('');
  A.frame = frameFor('/czechia-obs.html?' + new URLSearchParams({game: g.key, view: 'live-hub'}),
    'Czechia vs ' + g.opponent + ' pregame · rink and hockey cards', 'elh-arena-frame is-public');
  A.spotlight = null;
  setMode('public');
  renderSide();
}

// Matchup fallback: the lineup graphics on their own, without the 3D rink.
function mountMatchPublic(m, token) {
  if (token !== A.token) return;
  teardown();
  showMsg('');
  A.frame = frameFor('/arena-graphics.html?' + new URLSearchParams({game: matchKey(m)}),
    m.away.name + ' at ' + m.home.name + ' · starting lineups', 'elh-arena-frame is-public');
  A.spotlight = null;
  setMode('public');
  renderSide();
}

function mountCarbon(g) {
  return openCarbon({base: '/czechia/arena/' + encodeURIComponent(g.key) + '/', team: 'czechia', key: g.key,
    title: 'Carbon Arena pregame · Czechia vs ' + g.opponent, fallback: token => mountPublic(g, token)});
}
function mountMatch(m) {
  const key = matchKey(m);
  return openCarbon({base: '/carbon/match/' + key + '/', team: 'match', key,
    title: 'Carbon Arena pregame · ' + m.away.name + ' at ' + m.home.name, fallback: token => mountMatchPublic(m, token)});
}
async function openCarbon({base, team, key, title, fallback}) {
  const token = ++A.token;
  teardown();
  setMode('loading');
  renderSide();
  showMsg('Loading Carbon Arena…');
  if (!webglOK()) return fallback(token);
  try {
    const pass = await fetch(base + 'viewer-session', {method: 'POST', cache: 'no-store', credentials: 'same-origin'});
    if (!pass.ok) throw new Error('viewer pass ' + pass.status);
  } catch {
    return fallback(token);
  }
  if (token !== A.token) return;
  A.frame = frameFor(base + 'broadcast.html?' + new URLSearchParams({team, game: key}), title, 'elh-arena-frame');
  // Carbon shows its own error line if WebGL fails to start; switch to the fallback then.
  A.probe = setInterval(() => {
    try {
      const err = A.frame?.contentDocument?.getElementById('arenaError');
      if (err && !err.hidden) fallback(token);
    } catch { /* not loaded yet */ }
  }, 1000);
  A.timer = setTimeout(() => { if (A.mode !== 'carbon') fallback(token); }, READY_TIMEOUT);
}

/* ---------- Demo ---------- */
async function mountDemo() {
  const token = ++A.token;
  teardown();
  setMode('demo');
  renderSide();
  if (!webglOK()) { showMsg('Your device cannot show the 3D demo rink.'); return; }
  showMsg('Loading the demo rink…');
  let THREE, OrbitControls;
  try {
    THREE = await import('three');
    ({OrbitControls} = await import('three/addons/controls/OrbitControls.js'));
  } catch {
    if (token === A.token) showMsg('The 3D engine could not load. Check your connection and refresh.');
    return;
  }
  if (token !== A.token) return;
  showMsg('');
  demoApi = build(THREE, OrbitControls);
  demoApi.setPlayers(A.data?.demo);
  demoApi.camera(A.demoCam);
}

/* ---------- Rotating 3D player cards ----------
 * Drawn with the shared Player Card Studio renderer (player-card-renderer.js), one card per
 * team for the selected matchup. Cards flip to the next player every 8.5 s, tilt under the
 * pointer, and jump to whoever is spotlighted in the sidebar.
 */
const cardsBox = $('elhCards');
const JERSEYS = {czechia: '/assets/lg3s/jerseys/czechia-home.webp', canada: '/assets/lg3s/jerseys/341.webp', usa: '/assets/lg3s/jerseys/342.webp',
  sweden: '/assets/lg3s/jerseys/343.webp', switzerland: '/assets/lg3s/jerseys/404.webp', germany: '/assets/lg3s/jerseys/532.webp', slovakia: '/assets/lg3s/jerseys/1079.webp'};
const ROTATE_MS = 8500;
// LGCHL jerseys by team id; World Juniors by nation name above, then by LG team id.
const jerseyFor = (team, teamId, league) => league === 'LGCHL' ? (teamId ? `/assets/lgchl/jerseys/team${teamId}.webp` : null)
  : JERSEYS[String(team).toLowerCase()] || (teamId ? `/assets/lg3s/jerseys/${teamId}.webp` : null);
const dash = v => v == null || v === '' ? '—' : String(v);
function cardStats(p, league) {
  const s = p.stats || {};
  if (p.position === 'G') {
    const last = league === 'LGCHL' ? ['GA', dash(s.ga)] : ['GAA', dash(s.gaa)];
    return {labels: ['GP', 'SV', 'SV%', last[0]], values: [dash(s.gp), dash(s.sv), dash(s.svp), last[1]]};
  }
  return {labels: ['GP', 'G', 'A', 'PTS'], values: [dash(s.gp), dash(s.g), dash(s.a), dash(s.pts)]};
}
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const C = {sig: '', sides: {}, timer: 0, visible: false, hover: false};
const cardCache = new Map();

function cardImage(team, p, meta = {}) {
  const k = (meta.league || '') + '|' + team + '|' + p.position + '|' + p.name + '|' + JSON.stringify(p.stats || {});
  if (!cardCache.has(k)) cardCache.set(k, (async () => {
    const R = window.ECMCardRenderer;
    if (!R) return null;
    await Promise.allSettled([document.fonts.load('46px CardDisplay'), document.fonts.load('36px CardLabel')]);
    const c = document.createElement('canvas');
    const ok = await R.draw(c, {
      player: {team, pos: p.position, tag: p.name}, season: meta.league === 'LGCHL' ? (meta.season ? 'LGCHL S' + meta.season : 'LGCHL') : meta.league === 'LG3S' ? 'LG3s' : 'LG WORLD JUNIORS',
      ratingKind: 'pending', edition: 'season', finish: 'ice', background: 'arena',
      teamJersey: jerseyFor(team, meta.teamId, meta.league),
      ...cardStats(p, meta.league),
    });
    return ok ? c : null;
  })().catch(() => null));
  return cardCache.get(k);
}

function plainFace(team, p) {
  const jersey = JERSEYS[team.toLowerCase()];
  return `<div class="elh-pcard-plain">${jersey ? `<img src="${esc(jersey)}" alt="">` : ''}<small>${esc(team)}${p ? ' · ' + esc(p.position) : ''}</small><b>${esc(p ? p.name : 'Lineup pending')}</b></div>`;
}

async function dealFace(face, team, p, meta = {}) {
  const who = team + '|' + (p ? p.position + '|' + p.name : 'pending');
  face.dataset.who = who;
  face.innerHTML = plainFace(team, p);
  if (!p) return;
  const img = await Promise.race([cardImage(team, p, meta), new Promise(ok => setTimeout(() => ok(null), 2500))]);
  if (!img || face.dataset.who !== who) return;
  const v = document.createElement('canvas');
  v.width = 700; v.height = 1000;
  v.getContext('2d').drawImage(img, 0, 0, v.width, v.height);
  v.setAttribute('role', 'img');
  v.setAttribute('aria-label', `${p.name}, ${team} ${p.position} player card`);
  face.replaceChildren(v);
}

async function showCard(sideKey, index, flip = true) {
  const side = C.sides[sideKey];
  if (!side) return;
  const p = side.players.length ? side.players[(index + side.players.length) % side.players.length] : null;
  side.index = p ? side.players.indexOf(p) : 0;
  const target = flip && !reduceMotion ? side.faces[1 - side.front] : side.faces[side.front];
  await dealFace(target, side.team, p, {league: side.league, teamId: side.teamId, season: side.season});
  if (flip && !reduceMotion) {
    side.front = 1 - side.front;
    side.flip += 180;
    side.inner.style.setProperty('--flip', side.flip + 'deg');
  }
  side.slot.querySelector('figcaption').innerHTML = p ? `${esc(p.name)}<small>${esc(side.team)} · ${esc(p.position)}</small>` : `Lineup pending<small>${esc(side.team)}</small>`;
  side.slot.querySelectorAll('.elh-pcard-pips button').forEach((b, i) => b.setAttribute('aria-current', String(i === side.index)));
}

/* Tonight's posted lineups (LGCHL playoffs + World Juniors) with stats, from /api/live-lineups. */
const L = {games: [], choice: null, date: '', label: ''};
const cardsPick = $('elhCardsGame');
const cardsNote = $('elhCardsNote');
const asCardPlayer = p => ({position: p.position, name: p.gamertag, jersey: p.jersey, stats: p.stats, lgUserId: p.lgUserId});
const feedGame = id => L.games.find(g => String(g.id) === String(id)) || null;
// Find the stats line for a Czechia-feed player by LG id, else by gamertag.
function feedStats(p) {
  for (const g of L.games.filter(g => g.league === 'WJHC')) for (const t of [g.away, g.home]) {
    const hit = t.players.find(x => (p.lgUserId && x.lgUserId === p.lgUserId) || x.gamertag === p.name);
    if (hit?.stats) return hit.stats;
  }
  return null;
}
function clock(t) { const c = cardsTime(t); return c ? c + ' ET' : ''; }
function cardsTime(t) {
  const [h, m] = String(t || '').split(':').map(Number);
  return Number.isFinite(h) ? `${(h % 12) || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : '';
}
function renderCardsPicker() {
  if (!cardsPick) return;
  const arena = !A.demo && (matchGame() || game());
  const lg = L.games.filter(g => g.league === 'LGCHL'), wj = L.games.filter(g => g.league === 'WJHC'), threes = L.games.filter(g => g.league === 'LG3S');
  const opt = g => `<option value="${esc(g.id)}"${String(L.choice) === String(g.id) ? ' selected' : ''}>${esc([g.date || (g.league === 'LGCHL' ? L.date : ''), g.label || cardsTime(g.time)].filter(Boolean).join(' · '))} · ${esc(g.away.name)} at ${esc(g.home.name)}${g.posted ? '' : ' (lineups pending)'}</option>`;
  const arenaName = arena && (arena.opponent ? 'Czechia vs ' + arena.opponent : arena.away.name + ' at ' + arena.home.name);
  cardsPick.innerHTML = (arena ? `<option value=""${L.choice ? '' : ' selected'}>Follow the arena · ${esc(arenaName)}</option>` : '') +
    (lg.length ? `<optgroup label="LGCHL playoffs / games">${lg.map(opt).join('')}</optgroup>` : '') +
    (wj.length ? `<optgroup label="World Juniors">${wj.map(opt).join('')}</optgroup>` : '') +
    (threes.length ? `<optgroup label="LG3s International">${threes.map(opt).join('')}</optgroup>` : '');
  cardsPick.hidden = !L.games.length;
}
async function loadLineupFeed() {
  try {
    const r = await fetch('/api/live-lineups', {cache: 'no-store', headers: {accept: 'application/json'}});
    if (!r.ok) throw new Error('lineups ' + r.status);
    const d = await r.json();
    if (d?.schema !== 'ecm-live-lineups-v1' || !Array.isArray(d.games)) throw new Error('lineups');
    L.games = d.games;
    L.date = d.date || '';
    if (L.choice && !feedGame(L.choice)) L.choice = null;
    if (!L.choice && !isMatchKey(A.key) && !(A.data?.games || []).length) L.choice = (d.games.find(g => g.posted) || d.games[0])?.id ?? null;
    renderCardsPicker();
    renderPicker();
    if (isMatchKey(A.key) && !A.demo) {
      // A matchup picked (or linked) before the feed arrived opens now; later refreshes only redraw.
      if (A.mode === 'empty' && matchGame()) mount(); else renderSide();
    } else renderCards();
  } catch { /* keep the last lineups we had */ }
}
cardsPick?.addEventListener('change', () => { L.choice = cardsPick.value || null; C.sig = ''; renderCards(); });

function renderCards() {
  const picked = !A.demo && ((L.choice && feedGame(L.choice)) || matchGame());
  const g = !A.demo && !picked && game();
  if (!picked && !g) { cardsBox.hidden = true; if (L.games.length && !A.demo) { L.choice = L.games[0].id; renderCardsPicker(); return renderCards(); } C.sig = ''; return; }
  const withStats = list => byPosition(list).filter(p => p.name).map(p => p.stats ? p : {...p, stats: feedStats(p)});
  const sides = picked
    ? {czech: {team: picked.away.name, teamId: picked.away.id, league: picked.league, season: picked.season, players: byPosition(picked.away.players.map(asCardPlayer))},
       away: {team: picked.home.name, teamId: picked.home.id, league: picked.league, season: picked.season, players: byPosition(picked.home.players.map(asCardPlayer))}}
    : {czech: {team: 'Czechia', teamId: 345, league: 'WJHC', players: withStats(g.czech)}, away: {team: g.opponent, league: 'WJHC', players: withStats(g.away)}};
  if (cardsNote) cardsNote.textContent = picked ? [picked.date || (picked.league === 'LGCHL' ? L.date : ''), picked.posted ? '' : 'Lineups pending', picked.statsLabel ? 'Stats: ' + picked.statsLabel : ''].filter(Boolean).join(' · ') : (L.games[0] && L.games.find(x => x.league === 'WJHC')?.statsLabel ? 'Stats: ' + L.games.find(x => x.league === 'WJHC').statsLabel : '');
  const sig = (picked ? 'feed-' + picked.id : g.key) + JSON.stringify(sides);
  cardsBox.hidden = false;
  window.ECMLineupEnvironment?.render(cardsBox, sides.czech, sides.away, { label: picked?.label || '', date: picked?.date || (picked?.league === 'LGCHL' ? L.date : '') });
  if (sig === C.sig) return;
  C.sig = sig;
  for (const [key, side] of Object.entries(sides)) {
    const slot = cardsBox.querySelector(`.elh-pcard-slot[data-side="${key}"]`);
    const inner = slot.querySelector('.elh-pcard-in');
    inner.innerHTML = '<div class="elh-pcard-face"></div><div class="elh-pcard-face is-back"></div><div class="elh-pcard-shine"></div>';
    inner.style.setProperty('--flip', '0deg');
    slot.querySelector('.elh-pcard-pips').setAttribute('aria-label', side.team + ' player cards');
    slot.querySelector('.elh-pcard-pips').innerHTML = side.players.map((p, i) =>
      `<button type="button" data-card-pick="${i}" aria-label="Show ${esc(p.name)} (${esc(p.position)})"></button>`).join('');
    slot.querySelector('.elh-pcard').setAttribute('aria-label', side.players.length ? `${side.team} player cards. Press Enter for the next player.` : `${side.team} lineup pending`);
    C.sides[key] = {...side, slot, inner, faces: [...inner.querySelectorAll('.elh-pcard-face')], front: 0, flip: 0, index: 0};
    showCard(key, 0, false);
  }
}

function spotlightCard() {
  const s = A.spotlight;
  if (!s || A.demo || L.choice) return;
  // Matchup cards: the left slot holds the away team, the right slot the home team.
  const side = C.sides[isMatchKey(A.key) ? (s.side === 'home' ? 'away' : 'czech') : s.side];
  const i = side?.players.findIndex(p => p.position === s.position && p.name === s.name) ?? -1;
  if (i >= 0 && i !== side.index) showCard(isMatchKey(A.key) ? (s.side === 'home' ? 'away' : 'czech') : s.side, i);
}

function rotateCards() {
  if (!C.visible || C.hover || document.hidden || A.spotlight || cardsBox.hidden) return;
  for (const [key, side] of Object.entries(C.sides)) if (side.players.length > 1) showCard(key, side.index + 1);
}
C.timer = setInterval(rotateCards, ROTATE_MS);
loadLineupFeed();
setInterval(() => { if (!document.hidden) loadLineupFeed(); }, 120e3);
new IntersectionObserver(([e]) => { C.visible = e.isIntersecting; }).observe(cardsBox);

cardsBox.addEventListener('click', e => {
  const pip = e.target.closest('[data-card-pick]');
  if (pip) { showCard(pip.closest('.elh-pcard-slot').dataset.side, +pip.dataset.cardPick); return; }
  const card = e.target.closest('.elh-pcard');
  if (card) { const k = card.closest('.elh-pcard-slot').dataset.side; showCard(k, (C.sides[k]?.index ?? 0) + 1); }
});
cardsBox.addEventListener('keydown', e => {
  const card = e.target.closest('.elh-pcard'); if (!card) return;
  const k = card.closest('.elh-pcard-slot').dataset.side, side = C.sides[k]; if (!side) return;
  const step = e.key === 'ArrowLeft' ? -1 : ['ArrowRight', 'Enter', ' '].includes(e.key) ? 1 : 0;
  if (!step) return;
  e.preventDefault();
  showCard(k, side.index + step);
});
cardsBox.querySelectorAll('.elh-pcard').forEach(card => {
  card.addEventListener('pointerenter', () => { C.hover = true; });
  card.addEventListener('pointerleave', () => {
    C.hover = false;
    const inner = card.querySelector('.elh-pcard-in');
    inner.style.setProperty('--tx', '0deg'); inner.style.setProperty('--ty', '0deg');
  });
  if (reduceMotion) return;
  card.addEventListener('pointermove', e => {
    const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const inner = card.querySelector('.elh-pcard-in');
    inner.style.setProperty('--ty', ((x - .5) * 22).toFixed(1) + 'deg');
    inner.style.setProperty('--tx', ((.5 - y) * 16).toFixed(1) + 'deg');
    inner.style.setProperty('--gx', (x * 100).toFixed(0) + '%');
    inner.style.setProperty('--gy', (y * 100).toFixed(0) + '%');
  });
});

/* ---------- Selection ---------- */
function mount() {
  if (!A.near) return;
  if (A.demo) return mountDemo();
  if (isMatchKey(A.key)) {
    const m = matchGame();
    if (m) return mountMatch(m);
    teardown();
    setMode('empty');
    renderSide();
    return showMsg(L.games.length ? 'That game is not on tonight\'s schedule. Pick another game above.' : 'Loading tonight\'s lineups…');
  }
  const g = game();
  if (g) return mountCarbon(g);
  teardown();
  setMode('empty');
  showMsg(A.data?.feed === 'down' ? 'The World Juniors schedule is unavailable right now. Refresh to try again.'
    : A.data?.feed === 'loading' || !A.data ? 'Loading the World Juniors matchup…'
    : 'The next Czechia matchup appears here when the schedule is posted.');
}

function select(key, byViewer) {
  if (byViewer) A.picked = true;
  if (key === 'demo') { A.demo = true; A.key = null; }
  else { A.demo = false; A.key = key || null; }
  A.spotlight = null; A.camera = 'ice';
  if (byViewer) {
    remember(A.demo ? 'demo' : A.key);
    // The cards follow the game picked in the strip.
    if (L.choice) { L.choice = null; C.sig = ''; renderCardsPicker(); }
  }
  renderPicker(); renderSide(); updateCams(); renderHint();
  mount();
}

window.addEventListener('elh:arena-data', e => {
  const first = !A.data;
  A.data = e.detail;
  renderPicker();
  if (A.demo) { renderSide(); return; }
  if (!A.picked && linkedGame && (isMatchKey(linkedGame) || A.data.games.some(g => g.key === linkedGame))) { A.picked = true; A.key = null; return select(linkedGame, false); }
  const keep = A.picked && (isMatchKey(A.key) || A.data.games.some(g => g.key === A.key));
  const key = keep ? A.key : A.data.nextKey;
  if (key !== A.key || first || (!key && A.mode !== 'empty')) select(key, false);
  else renderSide();
});

window.addEventListener('elh:arena-select', e => {
  const d = e.detail || {};
  if (d.demo) select('demo', true);
  else if (d.key) select(d.key, true);
});

full.hidden = !view.requestFullscreen;
full.addEventListener('click', () => view.requestFullscreen?.().catch(() => {}));
const fullOK = () => !!view.requestFullscreen;

roster.addEventListener('click', e => {
  const b = e.target.closest('button[data-side]');
  if (!b || b.disabled) return;
  const s = {side: b.dataset.side, position: b.dataset.position, name: b.dataset.name};
  const same = A.spotlight && A.spotlight.side === s.side && A.spotlight.position === s.position && A.spotlight.name === s.name;
  A.spotlight = same ? null : s;
  if (A.demo) {
    const players = A.data?.demo?.players || [];
    const i = players.findIndex(p => p.team === s.side && p.position === s.position && p.name === s.name);
    if (!same && i >= 0) demoApi?.spotlight(i);
  } else if ((s.side === 'czech' || isMatchKey(A.key)) && !same) {
    A.camera = 'orbit'; // Carbon's follow cam: Czechia skaters, or either team in a matchup.
  } else if (A.camera === 'orbit') {
    A.camera = 'ice';
  }
  renderSide(); updateCams(); sendView();
});

function iceTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 1024;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(1024, 512, 80, 1024, 512, 1150);
  grd.addColorStop(0, '#f4f7fa'); grd.addColorStop(1, '#c9d2da');
  g.fillStyle = grd; g.fillRect(0, 0, 2048, 1024);
  // fine skate scratches
  g.globalAlpha = .06; g.strokeStyle = '#7a8794';
  for (let i = 0; i < 500; i++) { g.beginPath(); const x = Math.random() * 2048, y = Math.random() * 1024; g.moveTo(x, y); g.lineTo(x + (Math.random() - .5) * 160, y + (Math.random() - .5) * 40); g.stroke(); }
  g.globalAlpha = 1;
  const X = v => 1024 + v * (2048 / 48), Y = v => 512 + v * (1024 / 24);
  g.lineWidth = 10; g.strokeStyle = '#b3171d';
  g.beginPath(); g.moveTo(X(0), 0); g.lineTo(X(0), 1024); g.stroke();
  g.strokeStyle = '#1d3f8a'; g.lineWidth = 14;
  [-7.6, 7.6].forEach(v => { g.beginPath(); g.moveTo(X(v), 0); g.lineTo(X(v), 1024); g.stroke(); });
  g.strokeStyle = '#b3171d'; g.lineWidth = 4;
  [-21, 21].forEach(v => { g.beginPath(); g.moveTo(X(v), Y(-11.2)); g.lineTo(X(v), Y(11.2)); g.stroke(); });
  g.lineWidth = 5;
  const circle = (x, y, r, fill) => { g.beginPath(); g.arc(X(x), Y(y), r * (2048 / 48), 0, Math.PI * 2); if (fill) { g.fillStyle = fill; g.fill(); } else g.stroke(); };
  circle(0, 0, 3.6); circle(0, 0, .25, '#1d3f8a');
  [[-15, -5.5], [-15, 5.5], [15, -5.5], [15, 5.5]].forEach(([x, y]) => { g.strokeStyle = '#b3171d'; circle(x, y, 3.6); circle(x, y, .3, '#b3171d'); });
  [[-4.5, -5.5], [-4.5, 5.5], [4.5, -5.5], [4.5, 5.5]].forEach(([x, y]) => circle(x, y, .25, '#b3171d'));
  g.fillStyle = 'rgba(80,140,220,.35)';
  [-1, 1].forEach(s => { g.beginPath(); g.arc(X(21 * s), Y(0), 1.5 * (2048 / 48), s > 0 ? Math.PI / 2 : -Math.PI / 2, s > 0 ? Math.PI * 1.5 : Math.PI / 2); g.fill(); });
  // centre-ice mark in brand colours
  g.save(); g.translate(X(0), Y(0));
  g.globalAlpha = .9; g.font = 'italic 900 64px Kanit, Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#2b2b2e'; g.fillText('ELITECHEL', 2, -8);
  g.font = '700 34px Anton, Impact, sans-serif'; g.fillStyle = '#bfa14a'; g.fillText('M E D I A', 0, 40);
  g.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function nameSprite(THREE, text, sub, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 0, 160);
  grd.addColorStop(0, 'rgba(28,24,22,.92)'); grd.addColorStop(1, 'rgba(8,6,6,.92)');
  g.fillStyle = grd; g.beginPath(); g.roundRect(6, 20, 500, 120, 14); g.fill();
  g.strokeStyle = color; g.lineWidth = 5; g.stroke();
  g.fillStyle = color; g.fillRect(6, 20, 14, 120);
  g.font = '700 40px Anton, Impact, sans-serif'; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(sub, 36, 80);
  g.font = '600 46px "Barlow Semi Condensed", Arial, sans-serif'; g.fillStyle = '#f2f0ea';
  let t = text; while (g.measureText(t).width > 380 && t.length > 4) t = t.slice(0, -2);
  g.fillText(t === text ? t : t + '…', 116, 82);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, depthTest: false, transparent: true}));
  s.scale.set(3.2, 1, 1);
  s.renderOrder = 10;
  return s;
}

function build(THREE, OrbitControls) {
  let alive = true;
  const W = () => view.clientWidth, H = () => view.clientHeight;
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W(), H());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  view.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D hockey rink');
  renderer.domElement.setAttribute('role', 'img');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070505);
  scene.fog = new THREE.FogExp2(0x070505, .012);
  const camera = new THREE.PerspectiveCamera(40, W() / H(), .1, 300);
  camera.position.set(0, 23, 35);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = .08;
  controls.maxPolarAngle = Math.PI * .49; controls.minDistance = 8; controls.maxDistance = 70;
  controls.target.set(0, 0, 0);

  // Lighting: warm key, ember + flame rims from the ECM palette, cool fill off the ice.
  scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x140806, .7));
  const key = new THREE.DirectionalLight(0xfff3e2, 2.1);
  key.position.set(8, 30, 14); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -30, right: 30, top: 18, bottom: -18, near: 1, far: 80});
  scene.add(key);
  const flame = new THREE.SpotLight(0xf98a01, 260, 90, Math.PI / 5, .6, 1.6); flame.position.set(-30, 18, -16); scene.add(flame);
  const ember = new THREE.SpotLight(0xfe3402, 220, 90, Math.PI / 5, .6, 1.6); ember.position.set(30, 18, 16); scene.add(ember);

  // Floor + ice
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(160, 120), new THREE.MeshStandardMaterial({color: 0x0b0807, roughness: .35, metalness: .6}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -.4; floor.receiveShadow = true; scene.add(floor);
  const iceShape = new THREE.Shape();
  const L = 24, Wd = 12, R = 4.2;
  iceShape.moveTo(-L + R, -Wd); iceShape.lineTo(L - R, -Wd); iceShape.quadraticCurveTo(L, -Wd, L, -Wd + R);
  iceShape.lineTo(L, Wd - R); iceShape.quadraticCurveTo(L, Wd, L - R, Wd); iceShape.lineTo(-L + R, Wd);
  iceShape.quadraticCurveTo(-L, Wd, -L, Wd - R); iceShape.lineTo(-L, -Wd + R); iceShape.quadraticCurveTo(-L, -Wd, -L + R, -Wd);
  const iceGeo = new THREE.ShapeGeometry(iceShape, 24);
  const pos = iceGeo.attributes.position, uv = iceGeo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + L) / (2 * L), (pos.getY(i) + Wd) / (2 * Wd));
  const ice = new THREE.Mesh(iceGeo, new THREE.MeshPhysicalMaterial({map: iceTexture(THREE), roughness: .12, metalness: 0, clearcoat: 1, clearcoatRoughness: .08}));
  ice.rotation.x = -Math.PI / 2; ice.receiveShadow = true; scene.add(ice);

  // Boards: extruded ring with a gold kick plate and chrome cap.
  const ring = (inset, height, y, color, metal, rough) => {
    const outer = new THREE.Shape(iceShape.getPoints(48).map(p => new THREE.Vector2(p.x * (1 + inset / L), p.y * (1 + inset / Wd))));
    outer.holes.push(new THREE.Path(iceShape.getPoints(48).reverse()));
    const geo = new THREE.ExtrudeGeometry(outer, {depth: height, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 2, curveSegments: 24});
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({color, metalness: metal, roughness: rough}));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.castShadow = true; m.receiveShadow = true; scene.add(m);
    return m;
  };
  ring(.45, 1.2, 0, 0xe9e8e4, .05, .5);
  ring(.47, .22, 0, 0xbfa14a, .9, .3);
  ring(.5, .12, 1.2, 0xcfd2d6, 1, .18);
  // Glass
  const glassMat = new THREE.MeshPhysicalMaterial({color: 0xffffff, transmission: .92, roughness: .04, thickness: .1, transparent: true, opacity: .25, side: THREE.DoubleSide});
  const glassShape = iceShape.getPoints(64).map(p => new THREE.Vector3(p.x * (1 + .45 / L), 0, p.y * (1 + .45 / Wd)));
  const glassGeo = new THREE.BufferGeometry();
  const gv = [];
  for (let i = 0; i < glassShape.length - 1; i++) {
    const a = glassShape[i], b = glassShape[i + 1];
    gv.push(a.x, 1.35, a.z, b.x, 1.35, b.z, b.x, 3.1, b.z, a.x, 1.35, a.z, b.x, 3.1, b.z, a.x, 3.1, a.z);
  }
  glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(gv, 3)); glassGeo.computeVertexNormals();
  scene.add(new THREE.Mesh(glassGeo, glassMat));

  // Goals
  const postMat = new THREE.MeshStandardMaterial({color: 0xd11f1f, metalness: .4, roughness: .35});
  const netMat = new THREE.MeshStandardMaterial({color: 0xffffff, wireframe: true, transparent: true, opacity: .45});
  [-21, 21].forEach(x => {
    const g = new THREE.Group(); g.position.set(x, 0, 0);
    const s = Math.sign(x);
    [[-.9], [.9]].forEach(([z]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.2, 12), postMat); p.position.set(0, .6, z); p.castShadow = true; g.add(p); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 1.8, 12), postMat); bar.rotation.x = Math.PI / 2; bar.position.y = 1.2; g.add(bar);
    const net = new THREE.Mesh(new THREE.BoxGeometry(1, 1.15, 1.8, 5, 5, 8), netMat); net.position.set(s * .5, .58, 0); g.add(net);
    scene.add(g);
  });

  // Centre-hung scoreboard with the ECM crest
  const board = new THREE.Group(); board.position.y = 15;
  const core = new THREE.Mesh(new THREE.BoxGeometry(8, 3.4, 5), new THREE.MeshStandardMaterial({color: 0x0c0908, metalness: .85, roughness: .25}));
  board.add(core);
  const crestTex = new THREE.TextureLoader().load('/assets/brand/ecm-logo.webp'); crestTex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({map: crestTex, transparent: true});
  [[0, 0, 2.51, 0], [0, 0, -2.51, Math.PI]].forEach(([x, y, z, r]) => { const f = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), face); f.position.set(x, y, z); f.rotation.y = r; board.add(f); });
  [[1.8, 0xf98a01], [-1.8, 0xfe3402]].forEach(([y, c]) => { const r = new THREE.Mesh(new THREE.TorusGeometry(4.6, .08, 8, 64), new THREE.MeshBasicMaterial({color: c})); r.rotation.x = Math.PI / 2; r.position.y = y; board.add(r); });
  scene.add(board);

  // Ember particles
  const N = 500, ep = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { ep[i * 3] = (Math.random() - .5) * 90; ep[i * 3 + 1] = Math.random() * 30 + 2; ep[i * 3 + 2] = (Math.random() - .5) * 70; }
  const embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(ep, 3)), new THREE.PointsMaterial({color: 0xf98a01, size: .18, transparent: true, opacity: .75, blending: THREE.AdditiveBlending, depthWrite: false}));
  scene.add(embers);

  // Players
  const players = new THREE.Group(); scene.add(players);
  const ringGlow = new THREE.Mesh(new THREE.RingGeometry(.9, 1.25, 40), new THREE.MeshBasicMaterial({color: 0xf98a01, transparent: true, opacity: .9, side: THREE.DoubleSide}));
  ringGlow.rotation.x = -Math.PI / 2; ringGlow.visible = false; scene.add(ringGlow);
  let tokens = [];
  function setPlayers(lu) {
    players.clear(); tokens = []; ringGlow.visible = false;
    const list = lu?.players || [];
    const teams = [...new Set(list.map(p => p.team))];
    const home = lu?.home || teams[0];
    list.forEach(p => {
      const isHome = p.team === home;
      const spot = SPOTS[p.position] || [0, 0];
      const x = (isHome ? 1 : -1) * -spot[0], z = spot[1] * (isHome ? 1 : -1);
      const color = isHome ? 0xf98a01 : 0xdcdcde;
      const g = new THREE.Group(); g.position.set(x, 0, z);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(.7, .8, .25, 32), new THREE.MeshStandardMaterial({color: 0x111012, metalness: .8, roughness: .3}));
      base.position.y = .13; base.castShadow = true; g.add(base);
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(.55, .55, .9, 32), new THREE.MeshStandardMaterial({color, metalness: .55, roughness: .28, emissive: color, emissiveIntensity: .12}));
      puck.position.y = .7; puck.castShadow = true; g.add(puck);
      const sprite = nameSprite(THREE, p.name, p.position, isHome ? '#f98a01' : '#dcdcde');
      sprite.position.y = 2.4; g.add(sprite);
      players.add(g); tokens.push(g);
    });
  }
  function spotlight(i) {
    const t = tokens[i]; if (!t) return;
    ringGlow.visible = true; ringGlow.position.set(t.position.x, .03, t.position.z);
    goTo([t.position.x * .6, 11, t.position.z + 17], [t.position.x, 1, t.position.z]);
  }

  // Cameras
  const PRESETS = {wide: [[0, 23, 35], [0, 0, 0]], top: [[0, 46, .1], [0, 0, 0]], ice: [[-6, 1.6, 15], [4, 1, 0]], bench: [[0, 5, -17], [0, 1, 2]]};
  let flight = null;
  function goTo(pos, look) {
    flight = {from: camera.position.clone(), to: new THREE.Vector3(...pos), lf: controls.target.clone(), lt: new THREE.Vector3(...look), t: 0};
  }
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clock = new THREE.Clock();
  let visible = true;
  const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
  seen.observe(view);
  function frame() {
    if (!alive) return;
    requestAnimationFrame(frame);
    if (!visible || document.hidden) return;
    const dt = Math.min(clock.getDelta(), .05);
    if (flight) {
      flight.t = Math.min(1, flight.t + dt * (reduce ? 10 : 1.4));
      const k = flight.t < .5 ? 2 * flight.t * flight.t : 1 - Math.pow(-2 * flight.t + 2, 2) / 2;
      camera.position.lerpVectors(flight.from, flight.to, k);
      controls.target.lerpVectors(flight.lf, flight.lt, k);
      if (flight.t >= 1) flight = null;
    }
    if (!reduce) {
      board.rotation.y += dt * .15;
      const a = embers.geometry.attributes.position;
      for (let i = 0; i < N; i++) { let y = a.getY(i) + dt * (.6 + (i % 7) * .08); if (y > 32) y = 2; a.setY(i, y); }
      a.needsUpdate = true;
      tokens.forEach((t, i) => { t.children[1].position.y = .7 + Math.sin(clock.elapsedTime * 2 + i) * .05; });
      ringGlow.material.opacity = .6 + Math.sin(clock.elapsedTime * 4) * .3;
    }
    controls.update();
    renderer.render(scene, camera);
  }
  frame();
  const sized = new ResizeObserver(() => { renderer.setSize(W(), H()); camera.aspect = W() / H(); camera.updateProjectionMatrix(); });
  sized.observe(view);
  function dispose() {
    alive = false; seen.disconnect(); sized.disconnect(); controls.dispose();
    renderer.dispose(); renderer.domElement.remove();
  }
  return {setPlayers, spotlight, dispose, camera: name => PRESETS[name] && goTo(...PRESETS[name])};
}


// Load the 3D scene when the arena comes near the viewport, or straight away if linked to.
const io = new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting)) return;
  io.disconnect();
  A.near = true;
  mount();
}, {rootMargin: '600px'});
io.observe(view);
const initial = window.ELHArenaData?.();
if (initial) window.dispatchEvent(new CustomEvent('elh:arena-data', {detail: initial}));
