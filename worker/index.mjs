import { adaptNode } from './adapter.mjs';
import liveLineups from '../api/live-lineups.js';
import lg3sCarbon from '../api/lg3s-carbon.js';

// Carbon Arena routes for the Cloudflare Worker. These mirror the vercel.json rewrites:
//   /lg3s-gb/arena/<asset>                -> GB Carbon (OBS program links, staff preview)
//   /czechia/arena/<fixture>/<asset>      -> Czechia World Juniors fixtures
//   /carbon/match/<wjhc|lgchl>-<id>/<asset> -> public Live Hub matchup mode (viewer passes only)
const carbon = adaptNode(lg3sCarbon);
const lineups = adaptNode(liveLineups);
const safe = s => { try { return decodeURIComponent(s); } catch { return s; } };

export function carbonRoute(request) {
  const { pathname } = new URL(request.url);
  let m;
  if ((m = pathname.match(/^\/lg3s-gb\/arena\/(.*)$/))) return carbon(request, { asset: safe(m[1]) });
  if ((m = pathname.match(/^\/czechia\/arena\/([^/]+)\/(.*)$/))) return carbon(request, { fixture: safe(m[1]), asset: safe(m[2]) });
  if ((m = pathname.match(/^\/carbon\/match\/([^/]+)\/(.*)$/))) return carbon(request, { match: safe(m[1]), asset: safe(m[2]) });
  return null;
}

export default {
  async fetch(request, env) {
    const carbonResponse = carbonRoute(request);
    if (carbonResponse) return carbonResponse;
    const { pathname } = new URL(request.url);
    if (pathname === '/api/live-lineups') return lineups(request);
    if (pathname.startsWith('/api/')) return new Response('Not ported to Workers yet.', { status: 501 });
    return env.ASSETS.fetch(request);
  },
};
