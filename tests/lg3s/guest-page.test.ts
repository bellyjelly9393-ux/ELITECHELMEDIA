// LG3S: LG serves signed-out requests a game page with no box score (seen from 2026-12-03).
// Fixture-free: builds the pages it needs, so it runs without the raw LG audit captures.
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { parseGame, ParseError, isBoxScoreMissing } from "../../supabase/functions/lg3s-sync/parse.ts";
import { run, STOP_AFTER_MISSING, type Store } from "../../supabase/functions/lg3s-sync/core.ts";
import { urls } from "../../supabase/functions/lg3s-sync/fetcher.ts";

// Shaped like what the cloud importer logged for every game since Dec 3:
// title "Leaguegaming - Your Virtual Career", ~78 KB, no header row, no tables.
const shell = (id: number) => `<!DOCTYPE html><html><head><title>Leaguegaming - Your Virtual Career</title></head><body>
<div class="p-body-main"><a href="index.php?leaguegaming/league&action=league&page=game&gameid=${id}">game</a>
${"<div class=\"block\"><p>forum navigation and news</p></div>".repeat(1800)}</div></body></html>`;

// A page that still has tables but lost the header row: a real layout change, must stay "header".
const changedLayout = (id: number) => `<html><head><title>Game</title></head><body>${"x".repeat(3000)}
<a href="?page=game&gameid=${id}&leagueid=154">g</a><table><tr><td>Player Stats</td></tr></table></body></html>`;

const standingsHtml = () => {
  let h = "<html><head><title>Standings</title></head><body>" + "y".repeat(2500);
  for (const grp of ["A", "B"]) {
    h += `<table><tr><td>Group ${grp}</td></tr><tr><td>Team</td><td>GP</td><td>W</td><td>L</td><td>OTW</td><td>OTL</td><td>PTS</td><td>STK</td><td>F</td><td>A</td><td>GD</td></tr>`;
    for (let i = 0; i < 6; i++) h += `<tr><td>${i + 1}) <a href="?teamid=${grp === "A" ? 100 + i : 200 + i}">T</a></td><td>1</td><td>1</td><td>0</td><td>0</td><td>0</td><td>2</td><td>W1</td><td>3</td><td>1</td><td>2</td></tr>`;
    h += "</table>";
  }
  return h + "</body></html>";
};

function memStore(pending: number[]) {
  const snaps: any[] = []; const rpcs: any[] = [];
  const store: Store = {
    async snapshot(s) { snaps.push(s); return snaps.length; },
    async rpc(fn, args) { rpcs.push([fn, args]); return { action: "provisional" }; },
    async standings() {},
    async pendingGameIds() { return pending; },
    async recentVerifiedIds() { return []; },
    async teamIds() { return []; },
  };
  return { store, snaps, rpcs };
}
function fakeLG(pages: Map<string, string>) {
  const hits: string[] = [];
  return { hits, get: async (url: string) => { hits.push(url); const b = pages.get(url); if (b == null) throw new Error("unmapped " + url); return { status: 200, body: b, fromCache: false }; } };
}

Deno.test("signed-out shell page is recognised as a missing box score, not a layout change", () => {
  const html = shell(921893);
  assert(html.length > 70000);
  assert(isBoxScoreMissing(html));
  try { parseGame(html, 921893); throw new Error("should throw"); }
  catch (e) { assert(e instanceof ParseError); assertEquals((e as ParseError).code, "no_box_score"); }
});

Deno.test("a page that still has tables but no header row stays a 'header' layout error", () => {
  assert(!isBoxScoreMissing(changedLayout(921893)));
  try { parseGame(changedLayout(921893), 921893); throw new Error("should throw"); }
  catch (e) { assertEquals((e as ParseError).code, "header"); }
});

Deno.test("gamenight run stops after 2 signed-out pages, skips the rest, writes nothing, still reads standings", async () => {
  const ids = [921893, 921894, 921895, 921896, 921897];
  const pages = new Map(ids.map((id) => [urls.game(id), shell(id)] as [string, string]));
  pages.set(urls.standings(), standingsHtml());
  const { store, snaps, rpcs } = memStore(ids);
  const lg = fakeLG(pages);
  const out = await run(store, lg, "gamenight", { now: "2026-12-12T04:00:00Z" });
  assertEquals(STOP_AFTER_MISSING, 2);
  assertEquals(lg.hits.filter((u) => u.includes("page=game")).length, 2, "only 2 game pages fetched");
  assert(lg.hits.includes(urls.standings()), "standings still refreshed");
  assertEquals(rpcs.length, 0, "no game data written");
  assertEquals(snaps.length, 2);
  assertMatch(snaps[0].parse_error, /^no_box_score: .*title="Leaguegaming - Your Virtual Career".*tables=0/);
  assertEquals(out.counts, { checked: 2, accepted: 0, rejected: 2, failed_checks: 0, skipped: 3 });
  assertEquals(out.status, "failed");
  assert(out.errors.some((e: any) => e.action_needed === "browser_sync" && e.skipped === 3));
  assert(out.errors.some((e: any) => e.source_layout === "no_box_score" && e.games === 2));
});

Deno.test("one odd page does not stop the run: the counter resets on any other result", async () => {
  const ids = [921893, 921894, 921895];
  const pages = new Map<string, string>([[urls.game(921893), shell(921893)], [urls.game(921894), changedLayout(921894)], [urls.game(921895), shell(921895)], [urls.standings(), standingsHtml()]]);
  const { store } = memStore(ids);
  const lg = fakeLG(pages);
  const out = await run(store, lg, "gamenight", { now: "2026-12-12T04:00:00Z" });
  assertEquals(lg.hits.filter((u) => u.includes("page=game")).length, 3);
  assertEquals(out.counts.skipped, 0);
});
