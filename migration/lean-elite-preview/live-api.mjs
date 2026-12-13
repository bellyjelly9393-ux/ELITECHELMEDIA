// The Live Hub's own server handlers, run through the existing req/res adapter.
import { adaptHandler } from "../lean-elite-accepted/night-shift-source/adapter.mjs";
import scores from "../../api/lgchl-scores.js";
import ticker from "../../api/live-ticker.js";
import czechia from "../../api/czechia-pregame.js";
import lineups from "../../api/live-lineups.js";
import teamLogo from "../../api/lg-team-logo.js";
import { refusingRedirects } from "./workers-fetch.mjs";
import bracket from "../../assets/lgchl/playoffs/s55.json" with { type: "json" };
import { refreshFromSources, mergeRoundTwoGames, advanceRounds, coversFinals, toPublic } from "../../lib/lgchl-playoff.mjs";
import { rest } from "../../api/_lgchl.js";

const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = refusingRedirects(nativeFetch);

// api/lgchl-playoffs.js cannot run on Workers (it starts curl and reads the file system). Here the
// saved draw is scored and advanced from the league's game records with the same functions; the
// LeagueGaming bracket pages are not read, and the response says so. Without records, the saved
// snapshot is served with its own capture time and marked as not live.
const RECORDS = "lgchl_games?select=lg_game_id,away_lg_team_id,home_lg_team_id,away_score,home_score,status,game_at,decided_in" +
  "&lg_league_id=eq.39&season=eq.55&game_at=gte.2026-11-15T00:00:00Z&order=game_at.asc,lg_game_id.asc";

export async function boardFromRecords(readRows, now = Date.now()) {
  try {
    const rows = await readRows(RECORDS);
    if (!rows?.length) throw new Error("no records");
    const byId = new Map(rows.map(row => [row.lg_game_id, row]));
    const scored = await refreshFromSources({ snapshot: bracket, now,
      loadScores: async ids => new Map(ids.filter(id => byId.has(id)).map(id => [id, byId.get(id)])) });
    if (scored.stale) throw new Error("not scored");
    const board = advanceRounds(mergeRoundTwoGames(scored, rows), rows);
    // The same rule as api/lgchl-playoffs.js: never call a bracket current while a finished game is missing from it.
    const gap = coversFinals(board, rows) ? null : { stale: true, stale_reason: "postseason_index_incomplete" };
    return { ...toPublic(board), ...gap, records_only: true,
      source: "Saved official draw; series scores and advancement from league game records, not checked against LeagueGaming's bracket pages" };
  } catch {
    return { ...toPublic(bracket), stale: true, stale_reason: "local_snapshot" };
  }
}

let held = null, heldUntil = 0;
async function playoffs() {
  if (!held || Date.now() >= heldUntil) {
    held = await boardFromRecords(rest);
    heldUntil = Date.now() + (held.stale ? 30000 : 120000);
  }
  return Response.json(held);
}

const handlers = {
  "/api/lgchl-scores": adaptHandler(scores),
  "/api/live-ticker": adaptHandler(ticker),
  "/api/czechia-pregame": adaptHandler(czechia),
  "/api/live-lineups": adaptHandler(lineups),
  "/api/lg-team-logo": adaptHandler(teamLogo),
  "/api/lgchl-playoffs": async () => playoffs(),
};

export const liveApi = pathname => Object.hasOwn(handlers, pathname) ? handlers[pathname] : null;
