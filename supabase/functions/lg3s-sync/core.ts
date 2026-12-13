import { parseGame, parseSchedule, parseStandings, ParseError, pageMarkers } from "./parse.ts";
import { verifyGame, sha256, PLACEHOLDER_USER_IDS } from "./verify.ts";
import { urls, SourceOutage } from "./fetcher.ts";

export interface Store {
  snapshot(s: { kind: string; source_id: string; url: string; http_status: number; sha256: string; payload_hash?: string | null; bytes: number; parse_error?: string | null }): Promise<number>;
  rpc(fn: "lg3s_ingest_game" | "lg3s_upsert_schedule", args: Record<string, unknown>): Promise<any>;
  standings(rows: Record<string, unknown>[]): Promise<void>;
  pendingGameIds(nowIso: string, lookaheadMin: number, maxAgeDays: number): Promise<number[]>; // scheduled_at <= now+lookahead, not verified/corrected
  recentVerifiedIds(days: number): Promise<number[]>;
  teamIds(): Promise<number[]>;
  rosterUserIds?(): Promise<Set<number>>;
}
type Fetcher = { get(url: string): Promise<{ status: number; body: string; fromCache: boolean }> };

export async function buildPayload(html: string, id: number, roster?: Set<number>) {
  const g = parseGame(html, id);
  const v = await verifyGame(g, { rosterUserIds: roster });
  const lines = [
    ...g.skaters.map((s) => ({ ...s, is_placeholder: s.lg_user_id != null && PLACEHOLDER_USER_IDS.has(s.lg_user_id) })),
    ...g.goalies.map((x) => ({ ...x, is_placeholder: x.lg_user_id != null && PLACEHOLDER_USER_IDS.has(x.lg_user_id) })),
  ];
  return { parsed: g, verification: v, payload: {
    lg_game_id: id, scheduled_at: g.scheduled_at, away_lg_team_id: g.away_lg_team_id, home_lg_team_id: g.home_lg_team_id, is_final: g.is_final,
    away_score: g.away_score, home_score: g.home_score, decided_in: v.decided_in,
    period_stats: g.periods.every((p) => p.goals.every((x) => x === 0)) && (g.away_score ?? 0) + (g.home_score ?? 0) > 0 ? null : g.periods,
    team_stats: g.team_stats, checks: v.checks, flags: v.flags, passed: v.passed, payload_hash: v.payload_hash, source_url: urls.game(id), lines } };
}

export async function syncGame(store: Store, f: Fetcher, id: number, roster?: Set<number>, now?: string, reparse = false) {
  const url = urls.game(id);
  const r = await f.get(url);
  const raw = await sha256(r.body);
  try {
    const { payload, verification } = await buildPayload(r.body, id, roster);
    const snap = await store.snapshot({ kind: "game", source_id: String(id), url, http_status: r.status, sha256: raw, payload_hash: verification.payload_hash, bytes: r.body.length });
    const res = await store.rpc("lg3s_ingest_game", { p: { ...payload, snapshot_id: snap, ...(now ? { now } : {}), ...(reparse ? { reparse: true } : {}) } });
    return { id, ...res, passed: verification.passed, flags: verification.flags };
  } catch (e) {
    if (!(e instanceof ParseError)) throw e;
    await store.snapshot({ kind: "game", source_id: String(id), url, http_status: r.status, sha256: raw, bytes: r.body.length, parse_error: `${e.code}: ${e.message} [${pageMarkers(r.body)}]` });
    return { id, action: "parse_error", error: e.code }; // no write to lg3s_games: invalid pages never touch stored data
  }
}

export async function syncSchedule(store: Store, f: Fetcher) {
  const all = new Map<number, ReturnType<typeof parseSchedule>[number]>();
  const conflicts: string[] = [];
  for (const t of await store.teamIds()) {
    const r = await f.get(urls.schedule(t));
    for (const g of parseSchedule(r.body)) {
      const prev = all.get(g.lg_game_id);
      if (prev && (prev.away_lg_team_id !== g.away_lg_team_id || prev.home_lg_team_id !== g.home_lg_team_id || prev.scheduled_at !== g.scheduled_at)) conflicts.push(String(g.lg_game_id));
      all.set(g.lg_game_id, g);
    }
  }
  const games = [...all.values()].filter((g) => !conflicts.includes(String(g.lg_game_id))).map((g) => ({ ...g, source_url: urls.game(g.lg_game_id) }));
  const changes = await store.rpc("lg3s_upsert_schedule", { p_games: games });
  return { games: games.length, conflicts, changes };
}

export async function syncStandings(store: Store, f: Fetcher) {
  const r = await f.get(urls.standings());
  const rows = parseStandings(r.body);
  const hash = await sha256(JSON.stringify(rows));
  await store.standings(rows.map((x) => ({ source: "lg_official", group_code: x.group, lg_team_id: x.lg_team_id, rank: x.rank, gp: x.gp, w: x.w, l: x.l, otw: x.otw, otl: x.otl, pts: x.pts, gf: x.gf, ga: x.ga, gd: x.gd, streak: x.streak, source_url: urls.standings(), payload_hash: hash })));
  return { rows: rows.length, hash };
}

export const STOP_AFTER_MISSING = 2;

/** mode: schedule | gamenight | sweep | backfill */
export async function run(store: Store, f: Fetcher, mode: string, opts: { ids?: number[]; now?: string; reparse?: boolean } = {}) {
  const out: any = { mode, results: [], errors: [] };
  const roster = await store.rosterUserIds?.();
  try {
    if (mode === "schedule") out.schedule = await syncSchedule(store, f);
    let ids: number[] = [];
    if (mode === "backfill") ids = opts.ids ?? [];
    if (mode === "gamenight" || mode === "sweep") ids = await store.pendingGameIds(opts.now ?? new Date().toISOString(), 15, 7);
    if (mode === "sweep") ids = [...new Set([...ids, ...(await store.recentVerifiedIds(7))])];
    // If LG serves signed-out (box-score-less) pages, every later game page will be the same.
    // Stop after STOP_AFTER_MISSING in a row instead of spending ~40 LG requests per run on pages
    // we cannot read; the rest are listed as skipped so nothing is silently dropped.
    let missingInRow = 0;
    for (const id of ids) {
      if (missingInRow >= STOP_AFTER_MISSING) { out.results.push({ id, action: "skipped", error: "no_box_score_upstream" }); continue; }
      const r = await syncGame(store, f, id, roster, opts.now, opts.reparse === true && mode === "backfill");
      missingInRow = r.action === "parse_error" && r.error === "no_box_score" ? missingInRow + 1 : 0;
      out.results.push(r);
    }
    if (mode !== "backfill" || ids.length) out.standings = await syncStandings(store, f);
  } catch (e) {
    if (e instanceof SourceOutage) out.errors.push({ outage: e.message, status: e.status }); else out.errors.push({ error: String(e) });
  }
  // Per-run accounting. A game page LG served but we could not read is rejected, not "ok":
  // since 2026-12-03 every LG3S game page failed the header parse while runs still reported ok.
  const rejected = out.results.filter((r: any) => r.action === "parse_error");
  const skipped = out.results.filter((r: any) => r.action === "skipped");
  const failedChecks = out.results.filter((r: any) => r.passed === false && r.action !== "parse_error");
  out.counts = { checked: out.results.length - skipped.length, accepted: out.results.length - rejected.length - failedChecks.length - skipped.length,
    rejected: rejected.length, failed_checks: failedChecks.length, skipped: skipped.length };
  if (rejected.length) {
    const byCode: Record<string, number[]> = {};
    for (const r of rejected) (byCode[r.error] ??= []).push(r.id);
    for (const [code, ids] of Object.entries(byCode)) out.errors.push({ source_layout: code, games: ids.length, ids: ids.slice(0, 40) });
  }
  if (skipped.length) out.errors.push({ action_needed: "browser_sync", reason: "LG shows LG3S box scores only to signed-in members; run LG3S Browser Sync from a signed-in LG tab",
    skipped: skipped.length, ids: skipped.map((r: any) => r.id).slice(0, 40) });
  const read = out.counts.accepted + out.counts.failed_checks; // game pages that parsed
  const noGameRead = out.counts.checked > 0 && read === 0;
  out.status = !out.errors.length ? "ok" : !noGameRead && (read > 0 || out.schedule || out.standings) ? "partial" : "failed";
  return out;
}
