# Live Cloudflare site files (elitechelmedia.app)

These are copies of files as deployed to the Cloudflare Worker `elitechel-media`
(version `2e2878c1-251d-4b9b-9354-3bff44332714`, deployed Dec 6, 2026).

The live Cloudflare site is NOT built from this repo's `main` branch. Its homepage
(`index.html`) and `lgchl-media.html` differ from `main`, and `launch-notes.js` only
exists on the live site. They are kept here so GitHub tracks what is actually live.
Do not copy them over the `main` versions without checking the differences.

## Current live version (`2e2878c1-251d-4b9b-9354-3bff44332714`)

Features the approved Hitmen Radio episode "LGCHL League Finals Preview" (Dec 6, old-look Graham/David cut) on the homepage and LGCHL Media players.

- `index.html`: Hitmen Radio player (`#hitmanNightly`) still at the top of the homepage. The episodes manifest cache-bust is `?v=20261206-finals`. The dated-coverage note now points at the Finals Preview as the latest episode and keeps links to the Dec 2 recaps.
- `lgchl-media.html`: same manifest cache-bust (`?v=20261206-finals`) so the media desk loads the new featured episode.
- `assets/hitman-radio/nightly/episodes.json` (repo root, identical to live): new featured episode `2026-12-06-season55-league-finals-preview`, with the 720p video and poster on R2 (`https://pub-0a291dbedfd641e39b1b65bafc8d4991.r2.dev/`). The two Dec 2 recaps stay listed immediately after it. The 24 older episodes whose MP4s are not on this site remain `"unavailable": true` and greyed out.
- Worker script is unchanged from `85dbb7fd` (homepage CSP already allows R2 media). Only the three files above were uploaded in this deploy.

The poster copy here is for the record; the live player uses the R2 poster URL.

Rollback: redeploy Worker version `85dbb7fd-8f60-4062-ae73-0df51cd1e810` to undo this Finals Preview feature and restore the Dec 2 double feature as the featured pair.

## Previous version (`85dbb7fd-8f60-4062-ae73-0df51cd1e810`)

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
