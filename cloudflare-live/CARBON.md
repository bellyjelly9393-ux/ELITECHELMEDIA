# Carbon Arena on the Cloudflare Worker

The live Worker (`elitechel-media`) does not serve Carbon yet. This branch has everything it needs.

## What to add to the live Worker

1. **Routes.** Before the static-assets hand-off, send these paths to `carbonRoute()` from `worker/index.mjs`
   (it wraps `api/lg3s-carbon.js` with `worker/adapter.mjs`):
   - `/lg3s-gb/arena/*`: GB Carbon (OBS program links, staff preview)
   - `/czechia/arena/<fixture>/*`: Czechia World Juniors fixtures
   - `/carbon/match/<wjhc|lgchl>-<id>/*`: public Live Hub matchup mode (viewer passes only)

   Add all three to `assets.run_worker_first` so the Worker runs before static assets.
2. **Secret.** `ICEVISION_CARBON_KEY` (64 hex characters) as a Worker secret. The pack in
   `api/_lg3s-carbon-pack.cjs` was rebuilt on Dec 7, 2026 with a **new** key, so the old Vercel key no longer opens it.
3. **Content-Security-Policy.** Carbon responses set their own CSP (`frame-ancestors 'self'`, scripts and
   WebGL from the same origin). Do not overwrite it with the strict "core page" policy. `elite-live-hub.html`
   must allow `frame-src 'self'` and `connect-src 'self'` so the Live Hub can request a viewer pass and frame
   `/carbon/match/<game>/broadcast.html`.
4. **Launch note.** Deploy `cloudflare-live/launch-notes.js` from this branch: the "3D Carbon Arena is not
   available" note is removed. `cloudflare-live/index.html` has the matching text change.

## OBS

Program and channel links signed with the old key stop working, and they pointed at the old Vercel domain anyway.
Reissue the Czechia and GBR links from the OBS Desk on elitechelmedia.app and paste them into the OBS browser sources.

## Checked locally (wrangler 4.x, `nodejs_compat`)

- Matchup viewer pass, `broadcast.html`, three.js, skater models: 200. Wrong game or bad match ID: 404.
- The arena renders in headless Chrome with the real pack: WHL East Final G1 with both lineups and team kits.
- Czechia and GB routes unchanged.
- Test suite: same 20 failures as current `main`, none new.

CPU note: decrypting the pack takes about 11–14 ms the first time each Worker instance runs. The Workers free plan
allows 10 ms per request, with some flexibility for occasional overruns. Watch for "exceeded CPU" errors after launch.
