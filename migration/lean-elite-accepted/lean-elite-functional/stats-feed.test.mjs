import assert from "node:assert/strict";
import test from "node:test";
import { readStats } from "./stats-feed.mjs";

const candidate = "https://stats.example";
const api = "/api/league-leaderboard";
const feed = "lg3s_public_goalie_leaders";
const query = api + "?feed=" + feed;
const env = { STATS_SOURCE: "supabase", STATS_PUBLISHABLE_KEY: "sb_publishable_test_only" };
const request = (path, options) => new Request(candidate + path, options);
const fixture = { lg_user_id: 1, gamertag: "Test goalie", nations_played_for: [], gp: 8, sv_pct: 0.8, gaa_per_game: 1, sv: 32 };

test("reads only its fixed upstream and returns approved columns and a page cursor", async () => {
  const result = await readStats(request(query + "&offset=500"), env, async (url, opts) => {
    assert.equal(url.hostname, "lrgllzvwgvqagcpiyvfd.supabase.co");
    assert.equal(url.pathname, "/rest/v1/" + feed);
    assert.equal(url.searchParams.get("offset"), "500");
    assert.equal(url.searchParams.get("limit"), "500");
    assert.equal(url.searchParams.get("order"), "lg_user_id.asc");
    assert.equal(opts.method, "GET");
    assert.deepEqual(Object.keys(opts.headers), ["apikey", "Accept"]);
    assert.equal(opts.redirect, "manual");
    return Response.json([{ ...fixture, unexpected_field: "must not pass" }]);
  });
  assert.equal(result.headers.get("X-ECIN-Next-Offset"), "501");
  assert.equal(result.headers.get("X-ECIN-Data"), "public-supabase");
  assert.deepEqual(await result.json(), [fixture]);
  const end = await readStats(request(query + "&offset=501"), env, async () => Response.json([]));
  assert.equal(end.headers.get("X-ECIN-Next-Offset"), null);
});

test("rejects caller-selected queries, writes, privileged keys, and missing opt-in before network I/O", async () => {
  const noFetch = () => assert.fail("upstream reached");
  for (const variant of ["&offset=-1", "&offset=10001", "&offset=0&offset=1", "&select=*", "&feed=other"]) {
    assert.equal((await readStats(request(query + variant), env, noFetch)).status, 400);
  }
  assert.equal((await readStats(request(api + "?feed=other"), env, noFetch)).status, 400);
  assert.equal((await readStats(request(query, { method: "POST" }), env, noFetch)).status, 405);
  assert.equal((await readStats(request(query), { ...env, STATS_PUBLISHABLE_KEY: "sb_secret_test_only" }, noFetch)).status, 503);
  assert.equal((await readStats(request(query), {}, noFetch)).status, 503);
});

test("returns a generic error for upstream failure, invalid data, or a truncated read", async () => {
  for (const fetcher of [
    async () => { throw new DOMException("upstream timeout details", "TimeoutError"); },
    async () => new Response("upstream credentials or diagnostics", { status: 403 }),
    async () => Response.redirect("https://redirect.example/"),
    async () => Response.json({ unexpected: true }),
    async () => Response.json([{ ...fixture, sv: undefined }]),
  ]) {
    const result = await readStats(request(query), env, fetcher);
    assert.equal(result.status, 502);
    assert.doesNotMatch(await result.text(), /credentials|timeout details/);
  }
  assert.equal((await readStats(request(query + "&offset=10000"), env, async () => Response.json([fixture]))).status, 502);
});
