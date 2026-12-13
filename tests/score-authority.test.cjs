'use strict';
// Made-up records and IDs throughout.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const S = require('../score-authority.js');

const link = (table, extra = {}) => ({ table, id: '7', swapped: false, ...extra });
const final = { lg_game_id: 7, id: 7, status: 'final', home_score: 4, away_score: 2 };
const typed = { home: 3, away: 2 };

test('only a confirmed record replaces the desk score', () => {
  assert.deepEqual([S.resolve(link('lgchl_games'), final, typed).home, S.resolve(link('lgchl_games'), final, typed).status], [4, 'confirmed']);
  for (const [table, record, confirms] of [
    ['lgchl_games', { ...final, status: 'live' }], ['lgchl_games', { ...final, status: 'detected' }],
    ['lgchl_games', { ...final, lg_game_id: 8 }], ['lgchl_games', { ...final, home_score: null }], ['lgchl_games', null],
    ['lg3s_public_games', { ...final, is_verified: false }], ['esports_games', final, false], ['made_up_table', final],
  ]) assert.deepEqual([S.resolve(link(table), record, typed, confirms).home, S.resolve(link(table), record, typed, confirms).status], [3, 'provisional']);
  assert.equal(S.resolve(link('lg3s_public_games'), { ...final, is_verified: true }, typed).status, 'confirmed');
  assert.equal(S.resolve(link('esports_games'), final, typed, true).authority, 'ECM operator');
  const swapped = S.resolve(link('lgchl_games', { swapped: true }), final, typed);
  assert.deepEqual([swapped.home, swapped.away], [2, 4]);
});

test('the history keeps every change and ignores repeats', () => {
  const line = (home, status = 'provisional', game = 'g1') => ({ game, home, away: 0, typedHome: home, typedAway: 0, status });
  let log = S.logScore([], line(1));
  log = S.logScore(log, line(1));
  log = S.logScore(log, line(2));
  log = S.logScore(log, line(0, 'provisional', 'g2'));
  log = S.logScore(log, line(1, 'confirmed'));
  assert.deepEqual(log.map(l => [l.game, l.home, l.status]), [['g1', 1, 'provisional'], ['g1', 2, 'provisional'], ['g2', 0, 'provisional'], ['g1', 1, 'confirmed']]);
});

test('studio: publishing applies the official result, logs the typed one, and never writes the record', async () => {
  const source = fs.readFileSync(path.resolve(__dirname, '..', 'obs-control.js'), 'utf8').replace(/\r\n/g, '\n');
  const settle = source.match(/\n  async function settleScore\(link,payload\)\{[\s\S]*?\n  \}/)[0];
  const used = [];
  const db = (data, error) => ({ from: table => { used.push(table); return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error }) }) }) }; } });
  const run = async (backend, chosen) => {
    const payload = { homeScore: 3, awayScore: 2, homeName: 'EXAMPLE', awayName: 'OTHER' };
    const context = { window: { EcmScore: S, VVHLBackend: { db: backend } }, scoreLog: [], payload, chosen, Date };
    const out = await vm.runInNewContext(settle + ';settleScore(chosen,payload)', context);
    return { payload, note: out.note };
  };
  const official = await run(db(final), link('lgchl_games'));
  assert.deepEqual([official.payload.homeScore, official.payload.scoreStatus], [4, 'confirmed']);
  assert.deepEqual([official.payload.scoreLog[0].typedHome, official.payload.scoreLog[0].home], [3, 4]);
  assert.match(official.note, /replaced the typed 3-2/);
  const down = await run(db(null, new Error('offline')), link('lgchl_games'));
  assert.deepEqual([down.payload.homeScore, down.payload.scoreStatus], [3, 'provisional']);
  assert.match(down.note, /not read/);
  const none = await run(db(final), null);
  assert.deepEqual([none.payload.homeScore, none.payload.scoreStatus, none.payload.gameRecord], [3, 'provisional', null]);
  assert.deepEqual(used, ['lgchl_games', 'lgchl_games']);
  assert.ok(!/(lgchl_games|lg3s_public_games|esports_games)['"]\)\.(update|upsert|insert|delete)/.test(source));
});
