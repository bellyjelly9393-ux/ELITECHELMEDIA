const origin = "https://lrgllzvwgvqagcpiyvfd.supabase.co";
const pageSize = 500;
const maxOffset = 10000;
const publicViews = new Map([
  ["wm_lgchl_s55_player_leaders", "lg_user_id,gamertag,player_kind,position,lg_team_id,team_name,gp,points,goals,assists,shots,hits,plus_minus,save_pct,gaa,goalie_shots_against,goalie_goals_against"],
  ["lg3s_public_skater_leaders", "lg_user_id,gamertag,nation,gp,p,g,a,shots,hits,plus_minus"],
  ["lg3s_public_goalie_leaders", "lg_user_id,gamertag,nations_played_for,gp,sv_pct,gaa_per_game,sv"],
]);

const noStore = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function json(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { ...noStore, ...headers } });
}

export async function readStats(request, bindings, fetcher = fetch) {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  const query = new URL(request.url).searchParams;
  const feed = query.get("feed");
  const columns = publicViews.get(feed);
  const rawOffset = query.get("offset") ?? "0";
  const offset = Number(rawOffset);
  if (!columns || !/^\d{1,5}$/.test(rawOffset) || offset > maxOffset ||
      query.getAll("feed").length !== 1 || query.getAll("offset").length > 1 ||
      [...query.keys()].some(key => !["feed", "offset"].includes(key))) {
    return json({ error: "invalid_stats_query" }, 400);
  }
  const publicKey = bindings.STATS_PUBLISHABLE_KEY;
  if (bindings.STATS_SOURCE !== "supabase" || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey ?? "")) {
    return json({ error: "stats_not_configured" }, 503);
  }
  const upstream = new URL("/rest/v1/" + feed, origin);
  upstream.search = new URLSearchParams({
    select: columns,
    order: feed === "wm_lgchl_s55_player_leaders" ? "lg_user_id.asc,gamertag.asc,player_kind.asc" : "lg_user_id.asc",
    offset: String(offset),
    limit: String(pageSize),
  });
  try {
    const result = await fetcher(upstream, {
      method: "GET",
      headers: { apikey: publicKey, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) return json({ error: "stats_feed_unavailable" }, 502);
    const rows = await result.json();
    const selected = columns.split(",");
    if (!Array.isArray(rows) || rows.length > pageSize || rows.some(row => !row || Array.isArray(row) ||
        typeof row !== "object" || selected.some(column => !Object.hasOwn(row, column)) ||
        typeof row.gamertag !== "string" || !Number.isSafeInteger(row.lg_user_id) || row.lg_user_id <= 0)) {
      return json({ error: "unexpected_stats_response" }, 502);
    }
    const headers = { "X-ECIN-Data": "public-supabase" };
    if (rows.length) {
      const next = offset + rows.length;
      if (next > maxOffset) return json({ error: "stats_row_limit" }, 502);
      headers["X-ECIN-Next-Offset"] = String(next);
    }
    return json(rows.map(row => Object.fromEntries(selected.map(column => [column, row[column]]))), 200, headers);
  } catch {
    return json({ error: "stats_feed_unavailable" }, 502);
  }
}
