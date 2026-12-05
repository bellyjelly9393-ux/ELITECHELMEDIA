import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildHome, renderHome, selectStories } from "./build.mjs";

const boardPages = new Set(["index.html", "league-leaderboards.html", "league-leaderboard.html", "elite-live-hub.html",
  "lgchl-media.html", "lgchl-regular-season.html", "lgchl-team.html", "player-cards.html", "lg3s-media.html", "lg3s-team.html", "hitmen-media.html", "playoff-hq.html", "game-center.html", "multiview.html"]);
const root = mkdtempSync(join(tmpdir(), "ecm-home-"));
const files = buildHome(join(root, "out"));
const html = files.get("index.html").toString();
test.after(() => rmSync(root, { recursive: true, force: true }));

test("every local reference resolves to a built file, a leaderboard page or a section", () => {
  const references = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map(m => m[1]);
  assert.ok(references.length > 15);
  for (const reference of references) {
    if (reference.startsWith("#")) {
      assert.ok(html.includes(`id="${reference.slice(1)}"`), reference);
      continue;
    }
    const path = reference.split(/[?#]/)[0];
    assert.ok(files.has(path) || boardPages.has(path), "Unresolved: " + reference);
  }
  for (const [name, bytes] of files) {
    if (!name.endsWith(".css")) continue;
    for (const [, url] of bytes.toString().matchAll(/url\(["']?(assets\/[^"')]+)/g)) {
      // wildman-home.css also styles the old homepage; only fonts matter to this shell.
      if (url.startsWith("assets/fonts/")) assert.ok(existsSync(join(root, "out", url)), url);
    }
  }
});

test("no external host, paused host, private tool or tournament link", () => {
  const shipped = html + files.get("public-navigation.js") + files.get("navigation.css") + files.get("home-shell.css");
  assert.doesNotMatch(shipped, /https?:\/\/|vercel|supabase|sb_(publishable|secret)_/i);
  assert.doesNotMatch(html, /war[- ]?room|vod|elite labs|management|tournament|interest\.html/i);
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/);
});

test("stories are the newest in the feed and are escaped", () => {
  const episode = (id, date, headline) => ({ id, date, type: "preview", title: id, headline, description: "d", poster: `assets/hitman-radio/nightly/${id}.jpg` });
  const feed = { featured: ["new-season55-round3"], episodes: [episode("old-season55-round1", "2026-11-20", "Old"), episode("new-season55-round3", "2026-11-29", "<script>x</script>")] };
  assert.equal(selectStories(feed).lead.id, "new-season55-round3");
  const page = renderHome(readFileSync(new URL("./index.template.html", import.meta.url), "utf8"), feed);
  assert.ok(page.includes("&lt;script&gt;x&lt;/script&gt;"));
  assert.ok(!page.includes("<script>x"));
});

test("older stories show headlines only, so dated calls to action do not resurface", () => {
  assert.doesNotMatch(html, /pick'?em|tonight/i);
});

test("posters outside the reviewed folder are refused", () => {
  const feed = { episodes: [{ id: "a", date: "2026-11-29", type: "recap", title: "a", headline: "a", description: "a", poster: "../secrets.jpg" }] };
  assert.throws(() => renderHome("<!--LATEST--><!--PLAYOFFS-->", feed), /Unexpected poster path/);
});

test("each file fits the Cloudflare static asset limit", () => {
  for (const [name, bytes] of files) assert.ok(bytes.length < 25 * 1024 * 1024, name);
});
