# Carbon Arena OBS Browser Sources

In the GBR OBS Desk, open **Pregame** to preview the arena off air. In **OBS setup**, use **Copy Carbon Arena OBS URL**, then paste the private link into the GBR Browser Source above gameplay. Set the source to 1920 × 1080 at 60 FPS and enable **Control audio via OBS**. The link is valid for 90 days. The browser source uses the Desk's published scene, so changing the preview tab is safe while on air.

In the OBS Desk, choose **World Juniors · Czechia** and select a matchup from tonight’s LeagueGaming schedule. The Program monitor previews the private Carbon Arena off air. Click **Copy Carbon Arena OBS URL** for a 90-day link to that matchup. Add the source at 1920 × 1080 and 60 FPS. Each link stays on its original matchup when the Desk selection changes. Add the gameplay link as a separate OBS source.

The LGWJC Season 33 automation runs at **11 a.m. Eastern** on the tournament’s Sunday, Monday, and Tuesday game days through December 22, 2026. It reads the public Czechia schedule and the assigned game sheets, and publishes posted starters to `data/wjr/czechia-pregame.json` on the `wjr-pregame-data` branch. LeagueGaming game IDs keep repeated opponents separate. Refresh the Desk or the OBS Browser Source to pick up the latest published lineup. Sheets awaiting starters show a pending lineup.

To validate a manual run, save the public schedule as `schedule.html`, then run `python3 tools/wjr/czechia-pregame.py plan <directory> <Eastern date>`. Save each listed game sheet as `<game ID>.html` in that directory. Use the `build` action to inspect the snapshot and `publish` to update the data branch. The importer requires `lxml` and uses authenticated GitHub CLI for publishing.

The hosted arena is built from the private Elite Labs `feat/carbon-matchups` branch (Czechia pregame plus matchup mode). The packaging script allowlists the rink renderer, broadcast rig, textures, and Three.js dependencies. It reads the existing geometry and assets directly. The Playbook and Replay pages, data, and server are outside the package.

To refresh the bundle, generate the models with `npm run build:skater` in the private arena directory. Run `node tools/carbon-broadcast-pack.mjs <carbon-arena directory> <key file> api/_lg3s-carbon-pack.cjs` from this repository. The key file contains the 32-byte hex key mirrored in the sensitive `ICEVISION_CARBON_KEY` Vercel variable. Keep the key file outside Git and share it through the team's secret store. Changing the key requires repacking the bundle and generating fresh OBS links.

## Live Hub matchups (any World Juniors or LGCHL game)

The Elite Live Hub's game strip lists Czechia's World Juniors games and every other World Juniors and LGCHL game in tonight's lineup feed (`/api/live-lineups`). Czechia games open `/czechia/arena/lg-<game ID>/`. Every other game opens Carbon's matchup mode at `/carbon/match/<wjhc|lgchl>-<game ID>/broadcast.html?team=match&game=<same key>`.

The matchup route only issues six-hour public viewer passes, one game per pass (cookie path `/carbon/match/<key>/`, signing context `ecm-carbon-access-v1:match:<key>:`). It has no OBS program or staff preview links, and a Czechia pass does not open it.

Carbon loads `arena-graphics.html?game=<key>` as its lineup layer. That page reads the feed and `data/live/team-kits.json`, then sends Carbon both team names and uniform colors, so a new matchup needs no Carbon rebuild. Home skates on the left in its dark kit, away on the right in its white kit. If the two kits are too close, the away team wears its dark set.

To refresh team colors, save the `/api/lgchl-playoffs` response and run `python3 tools/live/build-team-kits.py <saved json>`. LGCHL colors are read from `assets/lgchl/jerseys/team<id>.webp`. World Juniors colors are a hand table in the script. Fix any wrong team in the script's `OVERRIDES` table and re-run.
