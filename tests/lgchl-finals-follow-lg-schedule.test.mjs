// League finals and the Memorial Cup follow the games LeagueGaming actually scheduled.
// Rows: the Dec 4 postseason fixture plus the S55 league finals (Dec 6-8) and the first
// Memorial Cup games, as stored in public.lgchl_games on 2026-12-13.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardFromRecords } from '../migration/lean-elite-preview/live-api.mjs';

const fx = JSON.parse(readFileSync(new URL('./fixtures/lgchl-s55-postseason-2026-12-04.json', import.meta.url), 'utf8'));
const base = fx.games.map(g => Array.isArray(g) ? Object.fromEntries(fx.fields.map((f, i) => [f, g[i]])) : g);
const F = (id, a, h, as, hs, at) => ({ lg_game_id: id, away_lg_team_id: a, home_lg_team_id: h, away_score: as, home_score: hs,
  status: as == null ? 'scheduled' : 'final', game_at: at, decided_in: null });
const finals = [
  F(10117, 422, 413, 1, 2, '2026-12-07T02:00:00Z'), F(13408, 408, 306, 3, 1, '2026-12-07T02:00:00Z'), F(10124, 422, 413, 2, 5, '2026-12-07T02:35:00Z'),
  F(13409, 408, 306, 9, 2, '2026-12-07T02:35:00Z'), F(13436, 459, 364, 2, 5, '2026-12-07T02:35:00Z'), F(13431, 459, 364, 3, 1, '2026-12-08T02:00:00Z'),
  F(11556, 413, 422, 4, 0, '2026-12-08T02:35:00Z'), F(13414, 306, 408, 0, 2, '2026-12-08T02:35:00Z'), F(13437, 364, 459, 3, 2, '2026-12-08T02:35:00Z'),
  F(11557, 413, 422, 1, 2, '2026-12-08T03:10:00Z'), F(13415, 306, 408, 2, 1, '2026-12-08T03:10:00Z'), F(13438, 364, 459, 1, 4, '2026-12-08T03:10:00Z'),
  F(11558, 422, 413, 1, 3, '2026-12-09T02:00:00Z'), F(13416, 408, 306, 4, 3, '2026-12-09T02:00:00Z'), F(13443, 459, 364, 2, 6, '2026-12-09T02:00:00Z'),
  F(13401, 413, 422, null, null, '2026-12-09T02:35:00Z'), F(13429, 306, 408, null, null, '2026-12-09T02:35:00Z'), F(13444, 364, 459, 1, 7, '2026-12-09T02:35:00Z'),
  F(13402, 422, 413, null, null, '2026-12-09T03:10:00Z'), F(13430, 408, 306, null, null, '2026-12-09T03:10:00Z'), F(13445, 459, 364, 4, 5, '2026-12-09T03:10:00Z'),
  F(20472, 408, 364, null, null, '2026-12-14T02:00:00Z'), F(20473, 408, 364, null, null, '2026-12-14T02:35:00Z'), F(20474, 364, 408, null, null, '2026-12-15T02:35:00Z'),
];
const ids = new Set(finals.map(r => r.lg_game_id));
const rows = base.filter(r => !ids.has(r.lg_game_id)).concat(finals).sort((a, b) => a.game_at.localeCompare(b.game_at) || a.lg_game_id - b.lg_game_id);
const pair = s => s.sides.map(x => x.team_id);

test('league finals use the pair LG scheduled, even where the index names another conference winner', async () => {
  const board = await boardFromRecords(async () => rows, Date.parse('2026-12-13T08:30:00Z'));
  assert.ok(!board.stale, board.stale_reason);
  const final = name => board.leagues.find(l => l.name === name).final;
  assert.deepEqual([pair(final('WHL')), final('WHL').score, final('WHL').winner_id], [[413, 422], [4, 1], 413]);
  // The index has Barrie (449) over Brantford (306) in the OHL East final; LG played Brantford v Saginaw.
  assert.deepEqual([pair(final('OHL')), final('OHL').score, final('OHL').winner_id], [[306, 408], [1, 4], 408]);
  assert.deepEqual([pair(final('QMJHL')), final('QMJHL').score, final('QMJHL').winner_id], [[364, 459], [4, 3], 364]);
});

test('the Memorial Cup semifinal is the champions who play each other; the third waits in the final', async () => {
  const { championship: cup } = await boardFromRecords(async () => rows, Date.parse('2026-12-13T08:30:00Z'));
  assert.deepEqual(new Set(pair(cup.semi)), new Set([408, 364]));
  assert.equal(cup.semi.games.length, 3);
  assert.equal(cup.final.sides.find(x => x.team_id)?.team_id ?? cup.final.sides[1].team_id, 413);
});
