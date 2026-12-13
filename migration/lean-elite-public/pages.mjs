// The public launch is a closed list. Anything not named here, or referenced by a page named here, is not shipped.
export const host = "elitechelmedia.app";
export const corePages = ["index.html", "league-leaderboard.html", "league-leaderboards.html"];
// The standard Live Hub and the viewer pages it embeds for the pregame rink and the Hitmen tile.
export const hubPages = ["elite-live-hub.html", "czechia-obs.html", "public-broadcast-stage.html", "obs-overlay.html", "obs-stage.html"];
export const mediaPages = [
  "lgchl-media.html", "lgchl-regular-season.html", "lgchl-leaders.html", "lgchl-power.html", "lgchl-game.html", "lgchl-player.html",
  "lg3s-media.html", "lg3s-team.html", "playoff-stats.html",
  "wildman-media.html", "hitmen-media.html", "hitmen-recap.html", "hitmen-postgame.html",
  "s55-night-in-review-2026-11-15.html", "s55-night-in-review-2026-11-16.html", "s55-opening-night-2026-11-15.html",
  "s55-pressure-cooker-2026-11-15.html", "s55-pressure-cooker-2026-11-16.html", "s55-rivalry-report-2026-11-15.html",
  "s55-rivalry-report-2026-11-16.html", "s55-road-to-cup-2026-11-15.html", "s55-road-to-cup-2026-11-16.html",
  "s55-series-roundup-2026-11-16.html",
];
export const publicPages = [...corePages, ...hubPages, ...mediaPages];
