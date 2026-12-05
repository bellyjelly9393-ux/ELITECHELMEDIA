// Step 3 pages, listed by hand. Imported by the build and by the Worker.
export const sections = {
  "LGCHL hub": ["lgchl-media.html", "lgchl-regular-season.html", "lgchl-leaders.html", "lgchl-power.html", "lgchl-game.html", "lgchl-player.html", "game-center.html", "multiview.html"],
  "LG3s hub": ["lg3s-media.html"],
  "Team rooms": ["lgchl-team.html", "lg3s-team.html", "lg3s-gb-locker.html", "lg3s-gb-panorama.html"],
  "Player cards": ["player-cards.html", "elite-chel-cards.html", "players.html", "rosters.html"],
  "Playoff coverage": ["playoff-central.html", "playoff-hq.html", "playoff-stats.html", "road-to-cup.html", "pressure-cooker.html", "rivalry-report.html"],
  "Editorials": ["media.html", "wildman-media.html", "hitmen-media.html", "hitmen-recap.html", "hitmen-postgame.html",
    "s55-night-in-review-2026-11-15.html", "s55-night-in-review-2026-11-16.html", "s55-opening-night-2026-11-15.html",
    "s55-pressure-cooker-2026-11-15.html", "s55-pressure-cooker-2026-11-16.html", "s55-rivalry-report-2026-11-15.html",
    "s55-rivalry-report-2026-11-16.html", "s55-road-to-cup-2026-11-15.html", "s55-road-to-cup-2026-11-16.html",
    "s55-series-roundup-2026-11-16.html"],
};
export const sitePages = Object.values(sections).flat();

