// What the public launch candidate must never do, and what a visitor must be able to do.
//   node --test migration/lean-elite-public/public.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildPublic } from "./build.mjs";
import { host, publicPages } from "./pages.mjs";
import worker from "./worker.mjs";

const root = mkdtempSync(join(tmpdir(), "ecm-public-"));
const files = buildPublic(join(root, "out"));
test.after(() => rmSync(root, { recursive: true, force: true }));

const env = {
  STATS_SOURCE: "supabase",
  ASSETS: {
    async fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname).slice(1);
      return files.has(path)
        ? new Response(request.method === "HEAD" ? null : readFileSync(join(root, "out/public-assets", path)))
        : new Response(null, { status: 404 });
    },
  },
};
const call = (path, options, bindings = env) => worker.fetch(new Request(new URL(path, "https://" + host), options), bindings);
const text = [...files].filter(([path]) => /\.(html|js|css|json|txt|svg)$/.test(path)).map(([path, bytes]) => [path, bytes.toString()]);

test("a visitor gets the homepage, every listed page and the shared files without signing in", async () => {
  const home = await call("/");
  assert.equal(home.status, 200);
  assert.equal(await home.text(), files.get("index.html").toString());
  assert.equal(home.headers.get("Set-Cookie"), null);
  for (const page of publicPages) {
    for (const method of ["GET", "HEAD"]) assert.equal((await call("/" + page, { method })).status, 200, method + " " + page);
  }
  for (const path of ["public-navigation.js", "league-leaderboards.js", "navigation.css"]) assert.equal((await call("/" + path)).status, 200, path);
});

test("War Room, Management, Admin Console, staff OBS and private APIs are absent and denied", async () => {
  const routes = ["admin.html", "management.html", "gm.html", "hitmen-hq.html", "hitmen-management.html", "hitmen-gm-ai.html", "lg3s-gb-war-room.html",
    "practice-night.html", "operator-assistant.html", "obs-control.html", "vod-archive.html", "vod-lab.html", "scouting-lab.html", "tournament-control.html",
    "interest-admin.html", "card-artwork-admin.html", "player-cards.html", "rosters.html", "lgchl-team.html", "playoff-hq.html", "playoff-central.html",
    "admin", "management", "war-room", "sign-in", "backend.js", "admin-guard.js", "management-guard.js", "obs-control.js", "script.js", ".dev.vars",
    "wrangler.jsonc", "api/vod-archive", "api/broadcast-rehearsal", "api/lg3s-carbon", "api/chelscout-suggest", "api/hitmen-recap-writer",
    "api/mux-upload", "czechia/arena/lg-923990/broadcast.html", "supabase/config.toml", "migration/HANDOFF.md"];
  for (const route of routes) {
    assert.ok(!files.has(route), "shipped: " + route);
    for (const method of ["GET", "HEAD"]) assert.equal((await call("/" + route, { method })).status, 404, method + " " + route);
  }
  for (const path of ["/", "/sign-in", "/czechia/arena/lg-923990/viewer-session", "/api/league-leaderboard"]) {
    assert.equal((await call(path, { method: "POST" })).status, 405, path);
  }
  const guarded = /^(?:admin|management|practice-night|tournament-control|vod-|hitmen-hq|hitmen-workspace|obs-control|operator-|interest|backend)[^/]*$|-guard\.js$|war-room[^/]*\.(html|js|css)$/;
  assert.deepEqual([...files.keys()].filter(path => guarded.test(path)), []);
});

test("no secrets, sign-in, payment, upload, write or preview controls are shipped", () => {
  const banned = [
    [/sb_secret_[A-Za-z0-9_-]{8,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[\w-]{20,}\.eyJ[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|sk_live_/, "secret"],
    [/signInWith|auth\.signUp|type=["']password["']|type=["']file["']/, "sign-in or upload"],
    [/\.(?:insert|upsert)\(\{|\.from\(['"][\w]+['"]\)\.(?:insert|update|upsert|delete)|storage\.from\([^)]*\)\.upload|checkout\.stripe|buy\.stripe/, "write or payment"],
    [/ECM_PREVIEW|preview password|Private preview|Preview: |synthetic fixtures|wildmanhockey-[\w-]+\.(?:vercel\.)?app/, "preview leftover"],
  ];
  // The rink's bundled database library names every sign-in method; it has no form and no project address.
  const library = /^assets\/lg3s-world\/assets\/icevision-[\w-]+\.js$/;
  for (const [path, source] of text) {
    if (library.test(path)) assert.doesNotMatch(source, /https:\/\/[a-z0-9]{12,}\.supabase\.co|type=["']password["']/, path);
    for (const [pattern, label] of banned) {
      if (!(library.test(path) && label === "sign-in or upload")) assert.doesNotMatch(source, pattern, label + " in " + path);
    }
  }
  for (const path of files.keys()) assert.doesNotMatch(path, /\.(mp4|webm|mov|env|vars)$|preview-notes/, path);
});

test("launch navigation and the homepage link only to shipped pages", () => {
  const markup = JSON.parse(files.get("public-navigation.js").toString().match(/const markup=(".*");/)[1]);
  for (const source of [markup, files.get("index.html").toString()]) {
    for (const [, target] of source.matchAll(/href="([a-z0-9-]+\.html)/g)) assert.ok(publicPages.includes(target), target);
  }
  assert.doesNotMatch(markup, /Hitman Radio|Locker rooms|Multiview|Hitmen Live|Tournaments/);
  assert.match(files.get("index.html").toString(), /Dated coverage: the newest story here is from [A-Z][a-z]{2} \d{1,2}, \d{4}/);
});

test("the Live Hub does not ask for or advertise the 3D arena", () => {
  assert.match(files.get("elite-live-hub-arena.js").toString(), /setMode\('loading'\);[\s\S]{0,120}return mountPublic\(g, token\);/);
  for (const path of ["elite-live-hub.html", "elite-live-hub.js", "elite-live-hub-week.js"]) {
    assert.doesNotMatch(files.get(path).toString().replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, ""), /Carbon Arena|Carbon pregame|Carbon 3D|3D rink/, path);
  }
});

test("stats come only from the real read-only feed, never sample rows", async () => {
  const feed = "/api/league-leaderboard?feed=lg3s_public_goalie_leaders";
  for (const bindings of [{ ...env, STATS_SOURCE: "fixture" }, env]) {
    const result = await call(feed, undefined, bindings);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get("X-ECIN-Data"), null);
  }
  assert.equal((await call("/api/league-leaderboard?feed=profiles", undefined, env)).status, 400);
});

test("a repeat visit keeps the page's own security policy", async () => {
  // Stands in for the asset store, which answers "not modified" to a conditional request.
  const caching = { ...env, ASSETS: { fetch: request => request.headers.get("If-None-Match") ? new Response(null, { status: 304 }) : env.ASSETS.fetch(request) } };
  const first = await call("/elite-live-hub.html", undefined, caching);
  const again = await call("/elite-live-hub.html", { headers: { "If-None-Match": '"x"' } }, caching);
  assert.equal(again.status, 200);
  assert.equal(again.headers.get("Content-Security-Policy"), first.headers.get("Content-Security-Policy"));
  assert.match(again.headers.get("Content-Security-Policy"), /player\.twitch\.tv/);
  assert.equal((await call("/elite-live-hub.html", { method: "HEAD" })).headers.get("Content-Security-Policy"), first.headers.get("Content-Security-Policy"));
});


test("no page frames an unshipped page, links to a missing section or asks for video", () => {
  for (const page of publicPages) {
    const html = files.get(page).toString().replace(/<script\b[\s\S]*?<\/script>/g, "");
    for (const [, target] of html.matchAll(/<iframe\b[^>]*\bsrc="([a-z0-9-]+\.html)/g)) assert.ok(publicPages.includes(target), page + " frames " + target);
    for (const [, target, id] of html.matchAll(/<a\b[^>]*\bhref="([a-z0-9-]+\.html)?#([A-Za-z][\w-]*)"/g)) {
      const goal = target ?? page;
      if (publicPages.includes(goal) && !["top", "archive"].includes(id)) {
        assert.ok(files.get(goal).toString().includes('id="' + id + '"'), page + " links to missing " + goal + "#" + id);
      }
    }
  }
  for (const page of ["lgchl-media.html", "lgchl-regular-season.html"]) assert.doesNotMatch(files.get(page).toString(), /src="hitman-nightly\.js/, page);
});
