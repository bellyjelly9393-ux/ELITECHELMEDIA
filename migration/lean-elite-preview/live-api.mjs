// The Live Hub's own server handlers, run through the existing req/res adapter.
import { adaptHandler } from "../lean-elite-accepted/night-shift-source/adapter.mjs";
import scores from "../../api/lgchl-scores.js";
import ticker from "../../api/live-ticker.js";
import czechia from "../../api/czechia-pregame.js";
import lineups from "../../api/live-lineups.js";
import teamLogo from "../../api/lg-team-logo.js";
import { refusingRedirects } from "./workers-fetch.mjs";
import bracket from "../../assets/lgchl/playoffs/s55.json" with { type: "json" };

const nativeFetch = globalThis.fetch.bind(globalThis);
globalThis.fetch = refusingRedirects(nativeFetch);

// api/lgchl-playoffs.js cannot run on Workers (it starts curl and reads the file system), so the
// committed snapshot is served, with its own capture time and marked as not live.
function playoffs() {
  const { matchups, bracket: tree, ...board } = bracket;
  return Response.json({ ...board, stale: true, stale_reason: "local_snapshot" });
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
