import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const js = read('playoff-central.js');

// Runs the real Playoff Central script in a sandbox with a stand-in DOM and Supabase client.
async function boot(rows, defaults) {
  const elements = new Map(), events = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, {
      value: defaults[id] || '', innerHTML: '', textContent: '', disabled: false,
      addEventListener(type, handler) {
        const key = id + ':' + type;
        if (!events.has(key)) events.set(key, []);
        events.get(key).push(handler);
      },
    });
    return elements.get(id);
  };
  let submitted = null;
  const db = {
    from(name) {
      return {
        select() { return this; }, eq() { return this; }, order() { return this; },
        maybeSingle() { return Promise.resolve({ data: { handle: 'tester' }, error: null }); },
        then(resolve, reject) {
          return Promise.resolve({ data: name === 'ecm_playoff_series' ? rows : [], error: null }).then(resolve, reject);
        },
      };
    },
    rpc(name, args) {
      if (name === 'ecm_predictor_submit_ballot') submitted = args;
      return Promise.resolve({ data: [], error: null });
    },
  };
  const sandbox = {
    document: { getElementById: el, querySelectorAll: () => [], hidden: false },
    window: { VVHLBackend: { db, state: { user: { id: 'test-user' }, profile: { display_name: 'tester' } } }, addEventListener() {} },
    fetch: async () => { throw new Error('Network disabled in test'); },
    setInterval: () => null, URL, Date, Intl, console, Promise, Number, String,
  };
  vm.runInNewContext(js, sandbox);
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  return { el, events, submitted: () => submitted };
}

const past = '2020-11-23T02:00:00Z';
const future = '2099-11-30T02:00:00Z';
const series = (id, round_no, lock_at, extra = {}) => ({
  id, round_no, league: 'WHL', conference: 'Eastern', team_a: 377, team_b: 413,
  seed_a: 5, seed_b: 1, is_open: true, lock_at, original_lock_at: lock_at, ...extra,
});

test('ballot opens on the round taking picks, not the closed round the page defaults to', async () => {
  const rows = [
    series('s55-whl-eastern-r2-33', 2, past, { confirmed_winner_id: 413, actual_games: 4 }),
    series('s55-whl-eastern-r3', 3, future),
  ];
  const { el, events, submitted } = await boot(rows, { pcPickRound: '2', pcScoreRound: 'R2', pcLeaderRound: 'ALL', pcHandle: 'tester' });
  assert.equal(el('pcPickRound').value, '3');
  assert.equal(el('pcScoreRound').value, 'R3');
  assert.equal(el('pcSubmit').disabled, false);
  assert.match(el('pcBallot').innerHTML, /s55-whl-eastern-r3/);

  for (const handler of events.get('pcBallot:click') || []) {
    handler({ target: { closest: (q) => q === 'button[data-winner]' ? { dataset: { series: 's55-whl-eastern-r3', winner: '413' }, disabled: false } : null } });
  }
  await events.get('pcSubmit:click')[0]();
  assert.equal(submitted()?.p_round, 3);
  assert.equal(submitted()?.p_ballot?.[0]?.series_id, 's55-whl-eastern-r3');
});

test('with every round closed, the ballot shows the latest published round', async () => {
  const rows = [series('a', 1, past), series('b', 2, past), series('c', 3, past)];
  const { el } = await boot(rows, { pcPickRound: '2', pcScoreRound: 'R2', pcLeaderRound: 'ALL', pcHandle: 'tester' });
  assert.equal(el('pcPickRound').value, '3');
});

test('round dropdowns name Round 3 as the conference finals', () => {
  for (const page of ['index.html', 'playoff-central.html', 'playoff-hq.html']) {
    const html = read(page);
    assert.match(html, /Conference finals · Round 3/);
    assert.match(html, /League finals · Round 4/);
    assert.doesNotMatch(html, /Conference semifinals/);
  }
});
