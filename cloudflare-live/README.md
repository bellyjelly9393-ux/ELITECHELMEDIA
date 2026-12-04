# Live Cloudflare site files (elitechelmedia.app)

These are copies of files as deployed to the Cloudflare Worker `elitechel-media`
(version `df78790b-53f0-4109-b217-2863a9e50f07`, deployed Dec 4, 2026).

The live Cloudflare site is NOT built from this repo's `main` branch. Its homepage
(`index.html`) and `lgchl-media.html` differ from `main`, and `launch-notes.js` only
exists on the live site. They are kept here so GitHub tracks what is actually live.
Do not copy them over the `main` versions without checking the differences.

Changes in this deploy (on top of the previous live version `ec9b3f0b-31a6-4880-9526-c860d96f99db`):
- `lgchl-media.html`: restored `<script src="hitman-nightly.js?v=20261204-r2" defer>` and bumped the `hitman-nightly.css` version.
- `launch-notes.js`: removed the injected note "Hitman Radio video episodes are not available on this site."
- `index.html`: homepage note no longer says "Episode video is not available on this site."; it links the Dec 2 double feature.

Shared with the repo root (identical to live):
- `assets/hitman-radio/nightly/episodes.json`: Dec 2 recaps added as the featured pair, videos and posters served from R2
  (`https://pub-0a291dbedfd641e39b1b65bafc8d4991.r2.dev/`). Older episodes whose MP4s are not on this site are flagged
  `"unavailable": true`.
- `hitman-nightly.js`: archive entries flagged `unavailable` are listed but not clickable, and never replace a featured card.
- `hitman-nightly.css`: styling for unavailable archive entries.

The two poster copies here are also deployed as static assets (not referenced by the manifest, which uses the R2 poster URLs).

Rollback: redeploy Worker version `ec9b3f0b-31a6-4880-9526-c860d96f99db`.
