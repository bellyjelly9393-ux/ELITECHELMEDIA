// The public Worker scores and advances the saved draw from league game records (made-up rows here).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boardFromRecords } from '../migration/lean-elite-preview/live-api.mjs';

const snapshot = JSON.parse(readFileSync(new URL('../assets/lgchl/playoffs/s55.json', import.meta.url), 'utf8'));
const slots = board => board.leagues.flatMap(l => (l.conferences || []).flatMap(c => c.rounds.flatMap(r => r.slots)));

test('without records the saved snapshot is served and marked as not live', async () => {
  for (const readRows of [async () => [], async () => { throw new Error('down'); }]) {
    const board = await boardFromRecords(readRows);
    assert.equal(board.stale_reason, 'local_snapshot');
    assert.equal(board.fetched_at, snapshot.fetched_at);
    assert.ok(!board.records_only && !board.matchups && !board.bracket);
  }
});

test('with records the response says where its scores came from', async () => {
  // Unrelated made-up game: nothing in the draw may change winner because of it.
  const board = await boardFromRecords(async () => [{ lg_game_id: 1, away_lg_team_id: 11, home_lg_team_id: 12, away_score: 1, home_score: 2, status: 'final', game_at: '2026-11-22T00:00:00Z' }]);
  assert.equal(board.records_only, true);
  assert.match(board.source, /not checked against LeagueGaming/);
  const before = slots(snapshot).filter(s => s.winner_id).map(s => s.winner_id);
  const after = slots(board).filter(s => s.winner_id).map(s => s.winner_id);
  for (const winner of before) assert.ok(after.includes(winner));
});

test('a bracket missing finished games says so, and unfinished or detected scores decide nothing', async () => {
  const rows = [{ lg_game_id: 1, away_lg_team_id: 11, home_lg_team_id: 12, away_score: 1, home_score: 2, status: 'final', game_at: '2026-11-22T00:00:00Z' }];
  const partial = await boardFromRecords(async () => rows);
  assert.deepEqual([partial.records_only, partial.stale, partial.stale_reason], [true, true, 'postseason_index_incomplete']);
  // Give every undecided pairing four "wins" that are not confirmed finals.
  const open = slots(partial).filter(s => !s.winner_id && s.sides?.every(t => t.team_id));
  const unconfirmed = open.flatMap((s, i) => ['in_progress', 'scheduled', 'detected', 'live'].map((status, n) => ({ lg_game_id: 900000 + i * 10 + n,
    away_lg_team_id: s.sides[0].team_id, home_lg_team_id: s.sides[1].team_id, away_score: 9, home_score: 0, status, game_at: '2026-12-03T00:00:00Z' })));
  const after = await boardFromRecords(async () => [...rows, ...unconfirmed]);
  assert.deepEqual(slots(after).map(s => s.winner_id), slots(partial).map(s => s.winner_id));
});
