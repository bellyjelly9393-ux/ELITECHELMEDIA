# Live Cloudflare site files (elitechelmedia.app)

These are copies of files as deployed to the Cloudflare Worker `elitechel-media`
(version `85dbb7fd-8f60-4062-ae73-0df51cd1e810`, deployed Dec 4, 2026).

The live Cloudflare site is NOT built from this repo's `main` branch. Its homepage
(`index.html`) and `lgchl-media.html` differ from `main`, and `launch-notes.js` only
exists on the live site. They are kept here so GitHub tracks what is actually live.
Do not copy them over the `main` versions without checking the differences.

## Pending: Hitmen Radio video restore (branch `fix/hitmen-radio-media-r2`)

### Why the player broke on Dec 9
Worker `elitechel-media` was redeployed Dec 9, 2026 at 00:05 UTC from
`carbon-live/migration/lean-elite-public` (a local folder, not in this repo). That build lists
`index.html` in `corePages`, so the homepage gets the `strict` policy again:
`default-src 'none'` with no `media-src` and `img-src 'self' data:`. That blocks every video and
every outside poster on the homepage. The Dec 4 relaxed homepage policy (above) was lost.

### Why older episodes were greyed out
Workers static assets can't hold any single file over 25 MiB. Episode MP4s are 30-97 MB.

### The fix
1. **R2 custom domain:** Cloudflare dashboard > R2 > `ecm-media` > Settings > Custom Domains >
   Connect Domain > `media.elitechelmedia.app`.
2. **Upload:** add repo secrets `CLOUDFLARE_API_TOKEN` (Workers R2 Storage: Edit) and
   `CLOUDFLARE_ACCOUNT_ID`, then run Actions > "Hitmen Radio media to R2". It copies everything
   in `assets/hitman-radio/nightly/` to `ecm-media/hitman-radio/nightly/`.
   The two Dec 2 files (`lgchl_r3_recap_720p.mp4`, `wjc_week2_review_720p.mp4` and their
   `_poster.jpg`) are not in this repo; they must already be at the bucket root.
3. **Homepage policy:** in `lean-elite-public/worker.mjs`, give the homepage the media-page policy
   while leaderboards stay strict. Change the line that builds `core`:
   ```js
   // before
   const core = new Set(corePages.map((page) => "/" + page));
   // after: the homepage carries the Hitmen Radio player
   const core = new Set(corePages.filter((page) => page !== "index.html").map((page) => "/" + page));
   ```
4. **Deploy** with the updated `assets/hitman-radio/nightly/episodes.json` from this branch
   (videos now point at `https://media.elitechelmedia.app/...`; no `unavailable` flags).
   `pageCsp` already allows `media-src https:` and `img-src https:`, so no other policy change is needed.

### Check after deploy
- `https://media.elitechelmedia.app/hitman-radio/nightly/2026-11-29-season55-round3-preview.mp4` plays in a browser.
- Homepage: both Dec 2 cards show posters and play; archive cards are clickable.
- Response headers on `/` show `media-src 'self' blob: https:`.

Rollback: redeploy the previous Worker version; the R2 uploads and custom domain are harmless to leave.

## Current live version (`85dbb7fd-8f60-4062-ae73-0df51cd1e810`)

Fixes the homepage so the Dec 2 recaps can be clicked and watched there.

- `index.html`: restored the Hitmen Radio player (`#hitmanNightly`) at the top of the homepage,
  with `hitman-nightly.css` / `hitman-nightly.js` and the studio sign scripts, featuring the
  Dec 2 double feature. A Hitmen Radio jump link was added to the quick nav. The dated Nov 29
  story cards remain below; the note now points at the on-page player as well as the LGCHL desk.
- Worker CSP (not a file in this folder): `index.html` used to be a "core page" with a strict
  policy that allowed no media and no third-party images. The homepage now gets a slightly
  relaxed policy that still defaults to `'none'`, but adds
  `media-src 'self' blob: https://pub-0a291dbedfd641e39b1b65bafc8d4991.r2.dev` and the same
  R2 host on `img-src`, so the featured recap videos and posters can load. Leaderboard core
  pages keep the old strict policy. This change is in the deployed Worker script only.

`lgchl-media.html`, `launch-notes.js`, `episodes.json`, and the greyed-out archive were not
changed in this version.

## Previous version (`df78790b-53f0-4109-b217-2863a9e50f07`)

- `lgchl-media.html`: restored `<script src="hitman-nightly.js?v=20261204-r2" defer>` and bumped the `hitman-nightly.css` version.
- `launch-notes.js`: removed the injected note "Hitman Radio video episodes are not available on this site."
- `index.html`: homepage note no longer said "Episode video is not available on this site."; it linked the Dec 2 double feature, but did not include the player.

Shared with the repo root (identical to live):
- `assets/hitman-radio/nightly/episodes.json`: Dec 2 recaps added as the featured pair, videos and posters served from R2
  (`https://pub-0a291dbedfd641e39b1b65bafc8d4991.r2.dev/`). Older episodes whose MP4s are not on this site are flagged
  `"unavailable": true`.
- `hitman-nightly.js`: archive entries flagged `unavailable` are listed but not clickable, and never replace a featured card.
- `hitman-nightly.css`: styling for unavailable archive entries.

The two poster copies here are also deployed as static assets (not referenced by the manifest, which uses the R2 poster URLs).

Rollback: redeploy Worker version `df78790b-53f0-4109-b217-2863a9e50f07` to undo only this homepage-player fix,
or `ec9b3f0b-31a6-4880-9526-c860d96f99db` to undo this morning's radio restore as well.
