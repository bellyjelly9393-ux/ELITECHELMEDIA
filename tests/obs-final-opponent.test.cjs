'use strict';
// A Final with no confirmed opponent must not go out, and must never borrow the previous game.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');

const previous = { record: { label: '1-0-0' }, recent: [{ gf: 6, ga: 4, opponent: { name: 'Previous Opponent' } }], upcoming: [] };

// Runs the real overlay script against a pretend page and returns what it wrote.
async function overlay(brand, scene, payload) {
  const nodes = {};
  const node = () => ({ textContent: '', src: '', style: {}, dataset: {} });
  const body = { dataset: {}, classList: { add() {} } };
  const row = { channel: 'hitmen-main', brand, scene, payload, updated_at: 'now' };
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: row }) };
  const live = { on: () => live, subscribe: () => live };
  vm.runInNewContext(read('obs-overlay.js'), {
    window: { addEventListener() {}, supabase: { createClient: () => ({ from: () => query, channel: () => live }) } },
    document: { body, getElementById: id => (nodes[id] ||= node()) },
    location: { search: '?channel=hitmen-main' }, URLSearchParams, console,
    setTimeout() {}, clearTimeout() {}, setInterval() {},
    fetch: async url => ({ ok: true, json: async () => (url.includes('ticker') ? previous : { teams: {} }) }),
  });
  await new Promise(resolve => setImmediate(resolve));
  return { held: body.dataset.held, nodes };
}

for (const brand of ['hitmen', 'wildman']) {
  for (const awayName of ['', 'Opponent', 'TBD', undefined]) {
    test(`${brand}: a Final with away name ${JSON.stringify(awayName)} is held`, async () => {
      const result = await overlay(brand, 'final', { awayName, homeScore: 0, awayScore: 0 });
      assert.equal(result.held, 'final');
      // Every place a Final names the opponent or shows the score.
      const matchup = ['awayName', 'fullAwayName', 'obbAwayName', 'obbAwayCity', 'obbPrevOpponent', 'obbHomeScore', 'obbAwayScore']
        .map(id => result.nodes[id]?.textContent ?? '');
      assert.ok(!matchup.some(text => /previous|^6$|^4$/i.test(text)), 'borrowed the previous game: ' + matchup.join('|'));
    });
  }
  test(`${brand}: a real 0-0 Final with an opponent is shown as 0-0`, async () => {
    const result = await overlay(brand, 'final', { awayName: 'Example West', homeScore: 0, awayScore: 0 });
    assert.equal(result.held, '');
    const ids = brand === 'hitmen' ? ['obbHomeScore', 'obbAwayScore'] : ['fullHomeScore', 'fullAwayScore'];
    for (const id of ids) assert.equal(result.nodes[id].textContent, '0');
  });
}

test('the held rule hides the whole overlay', () => {
  assert.match(read('obs-overlay.css'), /body\[data-held="final"\] \.obs-root\{display:none!important\}/);
});

test('the studio refuses the Final before anything is written', () => {
  const source = read('obs-control.js');
  const rule = source.match(/\n  function confirmedOpponent\(\)\{[\s\S]*?\n  \}/)[0];
  const ask = (czechia, fixtures, selected, typed) => vm.runInNewContext(rule + ';confirmedOpponent()', {
    isCzechia: () => czechia, czechiaFixtures: fixtures, czechiaGame: () => selected, val: () => typed,
  });
  const fixtures = [{ key: 'a', opponent: 'Switzerland' }, { key: 'b', opponent: 'TBD' }];
  assert.equal(ask(true, fixtures, 'a', ''), 'Switzerland');
  for (const selected of ['b', '', 'gone']) assert.equal(ask(true, fixtures, selected, 'Typed Name'), '');
  assert.equal(ask(true, [], 'a', ''), '');
  assert.equal(ask(false, [], '', 'Example West'), 'Example West');
  for (const typed of ['', 'Opponent', 'tba', '?']) assert.equal(ask(false, [], '', typed), '');

  const publish = source.slice(source.indexOf('async function publish('));
  const gate = publish.indexOf("currentScene==='final'&&!confirmedOpponent()");
  assert.ok(gate > 0 && gate < publish.indexOf('.upsert('), 'gate must come before the write');
  assert.equal(source.split('.upsert(').length, 2, 'a second write path would skip the gate');
});
