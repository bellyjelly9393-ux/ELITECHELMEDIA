# ECM Pull (phone pull)

Runs the LG stats pull from any browser, phone included, without Claude in Chrome.

LeagueGaming's Cloudflare blocks every server-side route (cloud browsers, the workspace shell,
Supabase edge functions get HTTP 403). It lets the user's own browser through. So the pull runs
there: a bookmarklet fetches the public LG pages same-origin in the user's own tab, one every
20-25 seconds, and stops at the first Cloudflare check or non-200 page. Nothing is solved or bypassed,
and no cookie, token or password leaves the tab.

The box-score parser is the same `__boxx` as `tools/lgchl-pull/browser.js`. Member stats use the same
`team_memberstats_query` form as `lg-stats-sync`.

## What one run reads (current config, top of `pull.js`)

1. LG World Juniors (league 77, season 33): standings page and playoffs page.
2. Playoff game ids from the playoffs page, or each team's schedule when that page lists series only
   (ids under 100000 are playoff games; round-robin ids are 9xxxxx and are skipped).
3. Every one of those box scores, plus the LGCHL S55 Memorial Cup semifinal (games 20472-20478).
4. World Juniors member stats: skaters and goalies, playoffs and round robin.

Games with no box score yet (not played) are recorded as skipped, not guessed.

## Use it

1. Copy everything in `bookmarklet.txt`.
2. Make a bookmark named `ECM Pull` and paste that text as its URL.
   - Android Chrome: bookmark any page (menu, star), then edit the bookmark.
   - iPhone Safari: bookmark any page, then edit it in Bookmarks.
3. Open any leaguegaming.com page and run the bookmark (Android: type `ECM Pull` in the address bar
   and tap the bookmark suggestion).
4. Keep the screen on with that tab open (about 12-15 minutes). A panel shows progress.
5. Tap **Share file** or **Download file** and hand the `ecm-pull-YYYY-MM-DD.json` file over.

## Turn the file into drops

```
python3 tools/phone-pull/to_drops.py ecm-pull-YYYY-MM-DD.json OUT_DIR
```

Writes per league: `games/` (game JSON + skater/goalie CSVs, via `tools/lgchl-pull/convert.py`),
`raw/` box scores, standings and playoff tables as Markdown, member-stats CSVs, and `PULL_REPORT.md`.

## Change or test it

Edit `pull.js` (the readable source), then:

```
cd tools/phone-pull && npm install && npm test
```

`npm test` rebuilds `bookmarklet.txt` and runs the built bookmarklet in jsdom against a mock LG site:
a full run, and a run that hits a Cloudflare page mid-way (must stop and keep what it read).
The round trip through the converter:

```
python3 tools/phone-pull/to_drops.py tools/phone-pull/test/out/pull.json /tmp/drops
```

The test fixtures are rebuilt from real converted games in `wjhc-drops/` and `lgchl-drops/`,
so the round trip must reproduce those files field for field.
