'use strict';
// A slow reply must never put an older game back on screen, and a new matchup carries nothing over.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');

// A pretend element that accepts any property or method the page scripts touch.
function element() {
  const kept = { textContent: '', innerHTML: '', src: '', value: '', style: {}, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false } };
  return new Proxy(kept, { get: (t, k) => (k in t ? t[k] : () => null), set: (t, k, v) => { t[k] = v; return true; } });
}

function page(script, search) {
  const nodes = {}, waiting = [];
  let live;
  const query = { select: () => query, eq: () => query, maybeSingle: () => new Promise(resolve => waiting.push(resolve)) };
  const channel = { on: (_, __, handler) => { live = handler; return channel; }, subscribe: () => channel };
  const body = element();
  vm.runInNewContext(read(script), {
    window: { addEventListener() {}, removeEventListener() {}, supabase: { createClient: () => ({ from: () => query, channel: () => channel, removeChannel() {} }) } },
    document: { body, getElementById: id => (nodes[id] ||= element()), querySelector: () => element(), querySelectorAll: () => [], createElement: element, addEventListener() {} },
    location: { search, hostname: 'localhost', origin: 'http://localhost' }, URLSearchParams, URL, console,
    setTimeout() {}, clearTimeout() {}, setInterval() {}, clearInterval() {},
    fetch: async () => ({ ok: true, json: async () => ({ teams: {} }) }),
  });
  return { nodes, body, reply: data => waiting.shift()({ data }), push: row => live({ new: row }) };
}
const tick = () => new Promise(resolve => setImmediate(resolve));
const row = (at, away, home) => ({ channel: 'wildman-main', brand: 'wildman', scene: 'final', updated_at: at,
  payload: { homeName: 'EXAMPLE NORTH', awayName: away, homeScore: home, awayScore: 0 } });

test('overlay: the first request still draws when nothing overtook it', async () => {
  const p = page('obs-overlay.js', '?channel=wildman-main');
  p.reply(row('2026-01-01T00:00:00Z', 'GAME ONE', 4));
  await tick();
  assert.equal(p.nodes.fullHomeScore.textContent, '4');
});

test('overlay: a reply overtaken by a newer game is dropped', async () => {
  const p = page('obs-overlay.js', '?channel=wildman-main');
  p.push(row('2026-01-01T00:00:10Z', 'GAME TWO', 0));
  p.reply(row('2026-01-01T00:00:00Z', 'GAME ONE', 4));
  await tick();
  assert.equal(p.nodes.fullHomeScore.textContent, '0');
  assert.equal(p.nodes.fullAwayName.textContent, 'GAME TWO');
});

test('stage: a reply overtaken by a newer scene is dropped', async () => {
  const p = page('obs-stage.js', '?channel=wildman-main');
  p.push({ ...row('2026-01-01T00:00:10Z', 'GAME TWO', 0), scene: 'intermission' });
  p.reply(row('2026-01-01T00:00:00Z', 'GAME ONE', 4));
  await tick();
  assert.match(p.nodes.stageStatus.textContent, /^INTERMISSION/);
});

test('studio: a new matchup clears the previous matchup\'s break art with the score', () => {
  const source = read('obs-control.js');
  const reset = source.match(/\n  function resetForNewGame\(\)\{[\s\S]*?\n  \}/)[0];
  const values = { obsHomeScore: 4, czechIntermissionImage: 'https://example.invalid/last-game.png' };
  vm.runInNewContext(reset + ';resetForNewGame()', {
    setValue: (id, v) => { values[id] = v; }, setClockFromPayload() {}, updateScoreDisplay() {}, setStatus() {},
    clockState: { rate: 5 }, editCount: 0, gbrGoalTrigger: '', gbrStarsUntil: '',
  });
  assert.equal(values.czechIntermissionImage, '');
  assert.equal(values.obsHomeScore, 0);
});
