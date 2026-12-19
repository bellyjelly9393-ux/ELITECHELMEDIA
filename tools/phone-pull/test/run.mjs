// Runs the BUILT bookmarklet (bookmarklet.txt) in jsdom against a mock LeagueGaming site.
//   node test/run.mjs normal  -> full run, writes test/out/pull.json
//   node test/run.mjs block   -> Cloudflare page on the 4th game: must stop and keep what it read
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';

const mode = process.argv[2] || 'normal';
const T = new URL('.', import.meta.url).pathname;
const fixture = (json, gid) => execFileSync('python3', [T + 'make_fixture.py', json, String(gid)], { encoding: 'utf8' });
const R = T + '../../../';
const GAMES = {
  20401: fixture(R + 'wjhc-drops/2026-11-29/games/game_923957.json', 20401),
  20402: fixture(R + 'wjhc-drops/2026-11-29/games/game_923962.json', 20402),
  20472: fixture(R + 'lgchl-drops/games/s55/2026-11-29/game_9946.json', 20472),
};
const WJ = [[344, 'Finland'], [365, 'Sweden'], [345, 'Czechia'], [404, 'Switzerland'], [532, 'Germany'], [1079, 'Slovakia'], [342, 'USA'], [341, 'Canada']];
const U = 'index.php?leaguegaming/league&action=league';
const standings = '<html><body><table><tr><th>Team</th><th>GP</th><th>PTS</th></tr>' +
  WJ.map(([id, n], i) => `<tr><td><a href="${U}&page=team_page&teamid=${id}">${n}</a></td><td>14</td><td>${30 - i * 3}</td></tr>`).join('') + '</table></body></html>';
const playoffs = '<html><body><table><tr><th>Semifinal</th></tr><tr><td>Finland vs Czechia</td></tr></table></body></html>';
const schedule = id => `<html><body><table><tr><td><a href="${U}&page=game&gameid=924006">RR</a></td></tr>` +
  (id === 344 || id === 345 ? `<tr><td><a href="${U}&page=game&gameid=20401">G1</a></td></tr><tr><td><a href="${U}&page=game&gameid=20402">G2</a></td></tr>` : '') + '</table></body></html>';
const statsPage = '<html data-csrf="CSRF123"><body><form id="member_stats_page"><input type="hidden" name="leagueid" value="77"><input type="hidden" name="adv" value="1"><select name="pos"><option value="all" selected>All</option></select></form>' +
  '<table id="lgtable_memberstats77"><thead><tr><th>#</th><th>Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead></table>' +
  '<table id="lgtable_memberstats77_goalie"><thead><tr><th>#</th><th>Player</th><th>GP</th><th>SV%</th></tr></thead></table></body></html>';
const notFinal = '<html><body><p>Game scheduled</p></body></html>';
const cf = '<html><head><title>Just a moment...</title></head><body>cf-chl</body></html>';

const posts = []; const requests = []; let gameCount = 0;
const dom = new JSDOM('<html><body><p>LG home</p></body></html>', { url: 'https://www.leaguegaming.com/forums/index.php', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.__ecmPullPause = [0, 0];
w.alert = m => { throw new Error('alert: ' + m); };
w.fetch = async (url, init = {}) => {
  const u = new URL(url); const q = u.search; const p = u.searchParams; requests.push(q);
  assert.equal(u.origin, 'https://www.leaguegaming.com'); assert.equal(init.credentials, 'include');
  const page = p.get('page'); let body = '', status = 200;
  if (page === 'standing') body = standings;
  else if (page === 'playoffs') body = playoffs;
  else if (page === 'team_page_schedule') body = schedule(+p.get('teamid'));
  else if (page === 'game') { gameCount++; body = mode === 'block' && gameCount === 4 ? cf : (GAMES[p.get('gameid')] || notFinal); if (body === cf) status = 403; }
  else if (page === 'player_stats_advanced') body = statsPage;
  else if (page === 'team_memberstats_query') {
    const f = new URLSearchParams(init.body); posts.push({ q, f });
    assert.equal(init.method, 'POST'); assert.equal(f.get('_xfToken'), 'CSRF123'); assert.equal(f.get('leagueid'), '77'); assert.equal(f.get('adv'), null);
    const goalie = p.get('type_user') === 'goalie';
    body = JSON.stringify({ recordsTotal: 1, recordsFiltered: 1, data: [[1, `<a href="${U}&page=member&userid=73707">l Setty l</a> <a href="${U}&page=team_page&teamid=345"><img title="Czechia"></a>`, 5, ...(goalie ? ['.900'] : [3, 4, 7])]] });
  } else throw new Error('unexpected ' + q);
  return { status, text: async () => body };
};

const code = decodeURIComponent(readFileSync(T + '../bookmarklet.txt', 'utf8').trim().replace(/^javascript:/, ''));
w.eval(code);
for (let i = 0; i < 400 && !w.__ecmPullResult; i++) await new Promise(r => setTimeout(r, 25));
const out = JSON.parse(JSON.stringify(w.__ecmPullResult || null)); assert.ok(out, "no result");
const buttons = [...w.document.querySelectorAll('button')].map(b => b.textContent);

if (mode === 'normal') {
  assert.equal(out.stopped, null, out.stopped);
  assert.deepEqual(out.boxes.map(b => b.gid), [20401, 20402, 20472, 20473, 20474, 20475, 20476, 20477, 20478]);
  assert.equal(out.boxes.filter(b => !b.error).length, 3);
  assert.ok(!requests.some(q => /gameid=924006/.test(q)), 'round-robin game should be skipped');
  assert.equal(requests.filter(q => /team_page_schedule/.test(q)).length, 8);
  assert.equal(posts.length, 4);
  assert.deepEqual(posts.map(x => x.f.get('seasontypeid')), ['3', '3', '1', '1']);
  assert.deepEqual(out.memberstats[0].rows[0][1], { uid: 73707, tid: 345, name: 'l Setty l', team: 'Czechia', extra: 'l Setty l' });
  assert.ok(buttons.includes('Download file') && !buttons.includes('Stop'));
  mkdirSync(T + 'out', { recursive: true }); writeFileSync(T + 'out/pull.json', JSON.stringify(out));
} else {
  assert.match(out.stopped, /blocked HTTP 403 at game 20473/);
  assert.equal(out.boxes.length, 3);   // 20401, 20402, 20472 read; blocked on 20473
  assert.equal(out.memberstats.length, 0);
  assert.ok(!requests.some(q => /player_stats_advanced/.test(q)), 'must not keep going after a block');
  assert.ok(buttons.includes('Download file'));
}
console.log('PASS', mode, '| requests', requests.length, '| boxes', out.boxes.length, '| stats tables', out.memberstats.length, '| stopped:', out.stopped);
