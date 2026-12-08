# Carbon Arena on the live Cloudflare Worker

The live Worker `elitechel-media` is built from a local `wt-launch` folder (not from GitHub). It needs two small
source changes, a few files from this branch, and one secret. Verified Dec 7, 2026 by running the live bundle
(downloaded from Cloudflare) locally with exactly these changes.

## 1. Source changes in `wt-launch`

**`migration/lean-elite-public/pages.mjs`**: add the arena lineup layer to the hub pages. Carbon frames it and
only reports "ready" once it loads; without it the Live Hub times out and falls back to the plain rink.

```js
var hubPages = ["elite-live-hub.html", "czechia-obs.html", "public-broadcast-stage.html", "obs-overlay.html", "obs-stage.html", "arena-graphics.html"];
```

**`migration/lean-elite-public/worker.mjs`**: route Carbon first, before the GET/HEAD-only check (the viewer pass
is a POST). Carbon sets its own Content-Security-Policy; `secured()` only adds nosniff and referrer headers.

```js
import { carbonRoute } from '<path to this branch>/worker/index.mjs';

  async fetch(request, env) {
    const carbon = carbonRoute(request);
    if (carbon) return secured(await carbon);
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) return missing(request.method, 405, { Allow: "GET, HEAD" });
    ...
```

`carbonRoute` handles `/lg3s-gb/arena/*`, `/czechia/arena/<fixture>/*` and `/carbon/match/<wjhc|lgchl>-<id>/*`
and needs `api/lg3s-carbon.js`, `api/_lg3s-carbon-pack.cjs` and `worker/adapter.mjs` from this branch.
The Worker must keep the `nodejs_compat` flag (Carbon uses `node:crypto` and `node:zlib`).

## 2. Files to deploy from this branch

- `api/_lg3s-carbon-pack.cjs`: rebuilt Dec 7 with a **new** key (from elite-labs `feat/carbon-matchups` b4f8f39).
- `api/lg3s-carbon.js`, `worker/adapter.mjs`, `worker/index.mjs`
- Live Hub matchup mode: `elite-live-hub.html`, `elite-live-hub-arena.js`, `arena-graphics.html`, `arena-graphics.js`,
  `data/live/team-kits.json`
- `cloudflare-live/launch-notes.js` → `/launch-notes.js`: the "Carbon Arena is not available" note is removed.
- `cloudflare-live/index.html` → `/index.html`: matching text change.

## 3. Secret

```
npx wrangler secret put ICEVISION_CARBON_KEY --name elitechel-media
```

Paste the 64-character key from `ICEVISION_CARBON_KEY.txt` (sent in chat Dec 7). Never commit it.

## 4. After deploy

- Live Hub → pick a game → the 3D rink, lineups and player cards switch to it.
- OBS: program and channel links signed with the old key no longer work, and they pointed at the old Vercel domain
  anyway. Reissue the Czechia and GBR links from the OBS Desk on elitechelmedia.app.
- Rollback: redeploy version `85dbb7fd-8f60-4062-ae73-0df51cd1e810`.

## Checked locally

- Live bundle plus these changes: hub page 200 with its existing policy, other POSTs still 405, unknown APIs 404,
  live lineups unchanged.
- Matchup viewer pass 204; arena 200 with its own CSP; no pass 403; Czechia pass 204.
- Headless Chrome: Live Hub → Broncos @ Raiders opens Carbon mode with lineups, kits and skaters; no CSP violations.
- Test suite: same 20 failures as current `main`, none new.

CPU: the first request on each Worker instance decrypts the pack (about 11–14 ms of CPU). The free plan allows
10 ms per request, with some flexibility for occasional overruns. Watch for "exceeded CPU" errors after launch.
