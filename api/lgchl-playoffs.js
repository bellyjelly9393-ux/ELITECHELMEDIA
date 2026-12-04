// GET /api/lgchl-playoffs
// Season 55 LGCHL playoff bracket. The official LeagueGaming playoff pages are the source
// of truth (bracket shape, byes, seeds, series score, game list). public.lgchl_games fills
// in a final score when the existing league sync has it and the series page does not yet.
// A saved snapshot is served if LeagueGaming or Supabase is unavailable.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rest } from './_lgchl.js';
// Vercel packages this .js endpoint as CommonJS. Load the .mjs parser with
// native dynamic import, not a static import that becomes require(.mjs).
const playoffModule = () => import('../lib/lgchl-playoff.mjs');

const UA = 'Elitechel-Media-Esports/1.0 (playoff bracket; elitechelmedia.com)';
const FRESH_MS = 120000;
const STALE_MS = 30000;

function readSnapshot() {
  return JSON.parse(readFileSync(join(process.cwd(), 'assets', 'lgchl', 'playoffs', 's55.json'), 'utf8'));
}

let snapshot = null;
try {
  snapshot = readSnapshot();
} catch {
  snapshot = { ok: false, leagues: [], teams: {}, stale: true, stale_reason: 'snapshot_missing' };
}

let memory = null;
let memoryAt = 0;
let inflight = null;

function curlHtml(url, isBlocked) {
  return new Promise((resolve, reject) => {
    const child = spawn('curl', ['-sS', '-L', '--max-time', '20', '-A', UA, '-H', 'Accept: text/html', '-H', 'Accept-Language: en-US,en;q=0.9', '-w', '\n%{http_code}', url]);
    const chunks = [];
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('curl_timeout')); }, 22000);
    child.stdout.on('data', (buf) => chunks.push(buf));
    child.stderr.on('data', (buf) => { err += buf; });
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(err || 'curl_' + code));
      const raw = Buffer.concat(chunks).toString('utf8');
      const cut = raw.lastIndexOf('\n');
      const status = Number(raw.slice(cut + 1));
      const html = raw.slice(0, cut);
      if (!html || status === 403 || status === 429 || isBlocked(html)) return reject(new Error('lg_blocked'));
      if (status && status >= 400) return reject(new Error('lg_' + status));
      resolve(html);
    });
  });
}

export async function fetchLg(url) {
  const { isBlocked } = await playoffModule();
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: AbortSignal.timeout(12000),
    });
    const html = await res.text();
    if (res.status === 403 || res.status === 429 || isBlocked(html) || !res.ok) throw new Error('lg_' + res.status);
    return html;
  } catch {
    return curlHtml(url, isBlocked);
  }
}

async function loadTeams() {
  const rows = await rest('lgchl_teams?select=lg_team_id,name,abbr,nickname,league,conference&season=eq.55');
  return Object.fromEntries(rows.map((t) => [t.lg_team_id, {
    id: t.lg_team_id,
    name: t.name,
    nick: t.nickname || t.name,
    abbr: t.abbr || '',
    league: t.league || '',
    conference: t.conference || '',
    logo: `assets/lgchl/s55/team${t.lg_team_id}.png`,
  }]));
}

async function loadScores(ids) {
  const rows = await rest(`lgchl_games?select=lg_game_id,away_lg_team_id,home_lg_team_id,away_score,home_score,status,game_at&lg_game_id=in.(${ids.join(',')})`);
  return new Map(rows.map((row) => [row.lg_game_id, row]));
}

// The saved Nov 17 draw predates the Round 2 game IDs. Fetch all *indexed*
// postseason games, then attach only exact-match Round 2 pairings in the parser;
// later rounds take their games from the same rows once both teams are known.
async function loadRoundTwoIndex() {
  return rest('lgchl_games?select=lg_game_id,away_lg_team_id,home_lg_team_id,away_score,home_score,status,game_at,decided_in' +
    '&lg_league_id=eq.39&season=eq.55&game_at=gte.2026-11-15T00:00:00Z&order=game_at.asc,lg_game_id.asc');
}

export async function loadPlayoffs(now = Date.now()) {
  const { refreshFromSources } = await playoffModule();
  if (memory && now - memoryAt < (memory.stale ? STALE_MS : FRESH_MS)) return memory;
  if (!inflight) {
    inflight = (async () => {
      const { mergeRoundTwoGames, advanceRounds } = await playoffModule();
      let rows;
      try { rows = await loadRoundTwoIndex(); } catch { rows = null; }
      const merge = board => rows?.length ? advanceRounds(mergeRoundTwoGames(board, rows), rows) : board;
      const coversFinals = board => {
        const slots = (board.leagues || []).flatMap(l => [...l.conferences.flatMap(c => c.rounds.flatMap(r => r.slots)), l.final]).concat(board.championship?.semi, board.championship?.final).filter(Boolean);
        const finalIds = new Set(slots.flatMap(s => (s.games || []).filter(g => g.status === 'final').map(g => Number(g.id))));
        const finals = (rows || []).filter(r => r.status === 'final');
        return finals.length > 0 && finals.every(r => finalIds.has(Number(r.lg_game_id)));
      };
      // The independent game index is already populated with official scores.
      // Rebuild from the saved draw first; avoid a slow fan-out to dozens of HTML pages
      // on every cold request when the indexed results can account for the postseason.
      if (snapshot?.bracket && snapshot?.matchups && rows?.length) {
        const indexed = new Map(rows.map(r => [Number(r.lg_game_id), r]));
        const base = await refreshFromSources({ snapshot, now,
          fetchHtml: async () => { throw new Error('use_index'); },
          loadScores: async ids => new Map(ids.filter(id => indexed.has(Number(id))).map(id => [id, indexed.get(Number(id))])),
        });
        const board = merge(base);
        // Never claim a fresh bracket if any indexed final is missing from it.
        if (!board.stale && coversFinals(board)) return board;
      }
      const official = await refreshFromSources({ snapshot, fetchHtml: fetchLg, loadTeams, loadScores, now });
      const board = merge(official);
      if (!rows?.length) return { ...board, stale: true, stale_reason: 'round2_index_unavailable' };
      return coversFinals(board) ? board : { ...board, stale: true, stale_reason: 'postseason_index_incomplete' };
    })()
      .catch(() => ({ ...snapshot, ok: true, stale: true, stale_reason: 'lg_unavailable', refresh_seconds: 30 }))
      .finally(() => { inflight = null; });
  }
  const value = await inflight;
  memory = value;
  memoryAt = now;
  return value;
}

export function __resetPlayoffCache() {
  memory = null;
  memoryAt = 0;
  inflight = null;
}

export default async function handler(req, res) {
  const { toPublic, bracketUrl } = await playoffModule();
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ ok: false, error: 'method_not_allowed' });
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    const full = await loadPlayoffs();
    const body = toPublic(full);
    if (!body.leagues?.length) throw new Error('empty');
    const seconds = body.stale ? 15 : 60;
    res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${seconds}, must-revalidate`);
    return res.status(200).json(body);
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    const fallback = toPublic(snapshot);
    if (fallback?.leagues?.length) {
      return res.status(200).json({ ...fallback, stale: true, stale_reason: 'lg_unavailable' });
    }
    return res.status(503).json({ ok: false, error: 'playoff_bracket_unavailable', source_url: bracketUrl() });
  }
}
