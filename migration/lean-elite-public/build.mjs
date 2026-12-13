// Builds the public launch candidate into a new directory. It publishes nothing.
//   node migration/lean-elite-public/build.mjs <new-output-dir>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildHome } from "../lean-elite-home/build.mjs";
import { adaptLeaderboard, readAccepted } from "../lean-elite-preview/build.mjs";
import { liveFiles } from "../lean-elite-preview/live.mjs";
import { siteFiles } from "../lean-elite-preview/site.mjs";
import { host, mediaPages, publicPages } from "./pages.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const included = new Set(publicPages);
const datedPages = ["lgchl-media.html", "lgchl-regular-season.html", "lg3s-media.html", "playoff-stats.html", "wildman-media.html",
  "hitmen-media.html", "hitmen-recap.html", "hitmen-postgame.html", "lgchl-power.html"];
const text = /\.(?:html|js|css|json|txt|svg)$/;

function swap(source, pattern, replacement, label) {
  const found = source.match(new RegExp(pattern.source, "g"));
  if (found?.length !== 1) throw new Error("Source changed: " + label);
  return source.replace(pattern, () => replacement);
}
const rewrite = (files, path, edits) => {
  let source = files.get(path).toString();
  for (const [pattern, replacement] of edits) source = swap(source, pattern, replacement, path + " " + pattern.source);
  files.set(path, Buffer.from(source));
};

// Removes one element, and everything inside it, by id.
function removeElement(source, id) {
  const at = source.indexOf(' id="' + id + '"');
  if (at < 0) throw new Error("Source changed: no element " + id);
  const start = source.lastIndexOf("<", at);
  const tag = source.slice(start + 1).match(/^[a-z0-9]+/i)[0];
  const tags = new RegExp("<(/?)" + tag + "(?=[\\s>])[^>]*>", "gi");
  tags.lastIndex = start;
  let depth = 0;
  for (let match; (match = tags.exec(source));) {
    depth += match[1] ? -1 : 1;
    if (depth === 0) return source.slice(0, start) + source.slice(tags.lastIndex);
  }
  throw new Error("Source changed: unclosed element " + id);
}

// Menu entries that lead to pages or features outside this launch.
function trimMenu(script) {
  const markup = JSON.parse(script.match(/const markup=(".*");/)[1]);
  const trimmed = [
    /\s*<a href="game-center\.html[^"]*">Hitmen Live<\/a>/,
    /\s*<a href="multiview\.html">Multiview<\/a>/,
    /\s*<div class="ecm-nav-group ecm-locker-nav">\s*<div class="lg-locker-mount"[^>]*>\s*<a [^>]*>Locker rooms<\/a>\s*<\/div>\s*<\/div>/,
    /\s*<a href="lgchl-media\.html#lgRadioSec">Hitman Radio<\/a>/,
  ].reduce((html, pattern) => swap(html, pattern, "", "menu " + pattern.source), markup);
  return { markup, trimmed, script: swap(script, /const markup=.*;(?=\r?\n)/, "const markup=" + JSON.stringify(trimmed) + ";", "menu script") };
}

export function buildPublic(output) {
  if (existsSync(output)) throw new Error("Use a new output directory: " + output);
  const assets = join(output, "public-assets");
  const files = new Map();
  // The first part to name a file wins.
  const add = (path, bytes) => { if (!files.has(path)) files.set(path, bytes); };
  const board = adaptLeaderboard(readAccepted());
  // The homepage builder writes its own folder; use a temporary one and remove it.
  for (const [path, bytes] of buildHome(join(output, "home"))) add(path, bytes);
  rmSync(join(output, "home"), { recursive: true, force: true });
  for (const [path, bytes] of board) add(path, bytes);
  for (const [path, bytes] of liveFiles(repo)) add(path, bytes);
  for (const [path, bytes] of siteFiles(repo, mediaPages).files) add(path, bytes);

  // Pages the accepted leaderboard set carries but this launch does not.
  for (const path of [...files.keys()]) if (path.endsWith(".html") && !included.has(path) && !path.startsWith("assets/")) files.delete(path);

  const menu = trimMenu(files.get("public-navigation.js").toString());
  files.set("public-navigation.js", Buffer.from(menu.script));
  for (const page of ["index.html", "league-leaderboard.html", "league-leaderboards.html"]) {
    files.set(page, Buffer.from(files.get(page).toString().replace(menu.markup, () => menu.trimmed)));
  }

  const newest = files.get("index.html").toString().match(/<time datetime="(\d{4}-\d{2}-\d{2})">([^<]+)<\/time>/)[2];
  rewrite(files, "index.html", [
    [/<p class="note">Episode video is not available on this build yet\.<\/p>/,
      '<p class="note">Dated coverage: the newest story here is from ' + newest + ". Episode video is not available on this site.</p>"],
    [/\s*<a href="lgchl-team\.html">Team rooms<\/a>/, ""],
    [/\s*<a href="player-cards\.html">Player cards<\/a>/, ""],
    [/\s*<a href="lg3s-team\.html">National team rooms<\/a>/, ""],
    [/<p>Team coverage and Hitmen Radio\.<\/p>/, "<p>Team coverage.</p>"],
    [/\s*<a href="lgchl-media\.html#lgRadioSec">Hitman Radio<\/a>(?=\s*<\/li>)/, ""],
    [/<a class="btn btn-gold" href="playoff-hq\.html">Bracket and scores: Playoff HQ<\/a>/, '<a class="btn btn-gold" href="playoff-stats.html">Season 55 playoff stats</a>'],
    [/<p>Streams, schedule, scoreboard and the OBS broadcast stage\. The 3D Carbon Arena is not available on this build\.<\/p>/,
      "<p>Stream directory, schedule and scores. Playback depends on a channel being on air. The 3D Carbon Arena is not available.</p>"],
  ]);

  for (const page of ["league-leaderboard.html", "league-leaderboards.html"]) {
    rewrite(files, page, [[/Private preview\. Statistics load from the configured read-only feed\./, "Statistics load from the public league feed."]]);
  }
  rewrite(files, "league-leaderboards.js", [
    [/\['synthetic-fixture','public-supabase'\]\.includes\(label\)/, "label==='public-supabase'"],
    [/load\(\)\{const request=\+\+state\.request,league=state\.league;state\.rows=\[\];state\.page=1;state\.loading=true;state\.failed=false;\$\('lb-data-note'\)\.textContent='Private preview\. Statistics load from the configured read-only feed\.';/,
      "load(){const request=++state.request,league=state.league;state.rows=[];state.page=1;state.loading=true;state.failed=false;$('lb-data-note').textContent='Statistics load from the public league feed.';"],
    [/  const sample=source==='synthetic-fixture';\r?\n/, ""],
    [/\$\('lb-data-note'\)\.textContent=sample\?[^;]*;/, "$('lb-data-note').textContent='Rankings use the public league statistics feed.';"],
    [/\(sample\?' synthetic fixture records loaded\.':' records loaded from the public league feed\.'\)/, "' records loaded from the public league feed.'"],
  ]);

  // The 3D arena has no key here, so never ask for a viewer pass: go straight to the standard rink.
  rewrite(files, "elite-live-hub-arena.js", [[/if \(!webglOK\(\)\) return mountPublic\(g, token\);/, "return mountPublic(g, token);"]]);

  // The 3D arena is not part of this site, so nothing on the Live Hub may advertise it.
  const reword = (path, pairs) => {
    let source = files.get(path).toString();
    for (const [from, to] of pairs) {
      if (!source.includes(from)) throw new Error("Source changed: " + path + " " + from);
      source = source.replaceAll(from, () => to);
    }
    files.set(path, Buffer.from(source));
  };
  reword("elite-live-hub.html", [["live scores and the Carbon 3D arena", "live scores"], ["multiview and the Carbon 3D arena", "and multiview"], ["Elite Live Hub · Carbon 3D · World Juniors", "Elite Live Hub · World Juniors"],
    ['data-text="Carbon Arena">Carbon Arena<', 'data-text="Pregame Rink">Pregame Rink<'], ["The Carbon rink shows", "The pregame rink shows"], ['<a href="#arena">Carbon Arena</a>', '<a href="#arena">Pregame Rink</a>']]);
  reword("elite-live-hub.js", [["Carbon Arena pregame with lineups", "Pregame rink with lineups"], ["Explore Carbon Arena", "Open the pregame rink"],
    ["Carbon pregame", "Pregame rink"], ["Open in Carbon Arena", "Open in pregame rink"], ["lineups and 3D rink", "lineups and rink"]]);
  reword("elite-live-hub-week.js", [["Carbon pregame", "Pregame rink"]]);
  reword("elite-live-hub-arena.js", [["Applies when the 3D rink is ready", "The 3D view is not available"], [" Camera and spotlight controls need the 3D Carbon view.", " Camera and spotlight controls are not available."]]);
  // The Great Britain 3D room is a separate app that is not part of this launch.
  rewrite(files, "lg3s-media.html", [[/\s*<a class="lg3-locker-gb" href="lg3s-gb-locker\.html">[^<]*<\/a>/, ""]]);
  rewrite(files, "lg3s-team.html", [[/\s*<p>Great Britain keeps its separate <a href="lg3s-gb-locker\.html">[^<]*<\/a>\.<\/p>/, ""]]);

  // Hitman Radio video files are too large to ship, so no page may ask for one. The written page and audio stay.
  for (const page of ["lgchl-media.html", "lgchl-regular-season.html"]) {
    rewrite(files, page, [[/<script\b[^>]*src="hitman-nightly\.js[^"]*"[^>]*><\/script>/, ""]]);
    rewrite(files, page, [[/(?=<\/head>)/, "<style>.hn-in{display:none!important}</style>"]]);
  }
  files.delete("hitman-nightly.js");

  // Desk blocks that open pages or features outside this launch: playoff games, team rooms, voting and the old bracket.
  let desk = files.get("lgchl-media.html").toString();
  for (const id of ["ecmSegmentsHome", "lgTeamRooms", "cup"]) desk = removeElement(desk, id);
  desk = desk.replace(/\s*<a href="#(?:lgTeamRooms|lgPressure|lgRivalry|lgRoad)">[^<]*<\/a>/g, "");
  desk = swap(desk, /<script\b[^>]*src="lgchl-segments-home\.js[^"]*"[^>]*><\/script>/, "", "desk segments script");
  files.set("lgchl-media.html", Buffer.from(desk));

  // The new homepage has no bracket, predictor or Memorial Cup section: keep the words, drop the dead link.
  for (const page of publicPages) {
    let source = files.get(page).toString();
    source = source.replace(/<a\b[^>]*href="index\.html#(?:predictor|bracket|memorial-cup)"[^>]*>([\s\S]*?)<\/a>/g, "$1");
    if (page === "playoff-stats.html") source = source.replace(/<a\b[^>]*href="index\.html#playoffs"[^>]*>(?:Live Playoff Bracket|Explore full bracket)[\s\S]*?<\/a>/g, "");
    files.set(page, Buffer.from(source));
  }

  // A link to a section that no longer exists opens the page itself instead.
  for (const page of publicPages) {
    const source = files.get(page).toString().replace(/href="([a-z0-9-]+\.html)#([A-Za-z][\w-]*)"/g, (all, target, id) =>
      included.has(target) && !["top", "archive"].includes(id) && !files.get(target).toString().includes('id="' + id + '"') ? 'href="' + target + '"' : all);
    files.set(page, Buffer.from(source));
  }

  const pageTag = '<script src="launch-notes.js"></script>\n';
  // Broadcast frames are embedded or captured full screen; they get no labels.
  const noNotes = new Set(["czechia-obs.html", "public-broadcast-stage.html", "obs-overlay.html", "obs-stage.html", "index.html", "league-leaderboard.html", "league-leaderboards.html"]);
  for (const page of publicPages) {
    let source = files.get(page).toString();
    if (page === "lgchl-media.html") source = swap(source, /(?=<\/head>)/, '<script defer src="media-menu.js"></script>', "desk menu");
    if (!noNotes.has(page)) {
      const end = source.lastIndexOf("</body>") >= 0 ? source.lastIndexOf("</body>") : source.lastIndexOf("</html>");
      source = end >= 0 ? source.slice(0, end) + pageTag + source.slice(end) : source + pageTag;
      source = source.includes("</head>") ? swap(source, /(?=<\/head>)/, '<link rel="stylesheet" href="site-fixes.css">\n', page + " head")
        : '<link rel="stylesheet" href="site-fixes.css">\n' + source;
    }
    files.set(page, Buffer.from(source));
  }

  const lists = "window.ECM_PUBLIC_PAGES=" + JSON.stringify(publicPages) + ";\nwindow.ECM_DATED_PAGES=" + JSON.stringify(datedPages) + ";\n";
  files.set("launch-notes.js", Buffer.concat([Buffer.from(lists), readFileSync(join(here, "launch-notes.js"))]));
  const fixes = readFileSync(join(here, "../lean-elite-preview/preview-fixes.css"), "utf8");
  files.set("site-fixes.css", Buffer.from(fixes + "\n.ecm-note{margin:12px auto;max-width:1100px;padding:10px 14px;border:1px solid #c9a24b;border-radius:6px;background:#101820;color:#f4f4f4;font:14px/1.4 system-ui,sans-serif}\n"));
  files.delete("preview-fixes.css");
  rewrite(files, "elite-live-hub.html", [[/<link rel="stylesheet" href="preview-fixes\.css">\r?\n?/, ""], [/<script src="preview-notes\.js"><\/script>\r?\n?/, ""]]);
  for (const name of ["rink-retry.js", "media-menu.js"]) files.set(name, Buffer.from(readFileSync(join(here, "../lean-elite-preview", name), "utf8").replace("Preview mitigation", "Mitigation")));

  // Some pages carry the old menu in their markup; the script replaces it, but the file must not list those pages either.
  const fallback = menu.trimmed.replace(/\s*<a data-ecm-home [^>]*>[^<]*<\/a>/g, "");
  for (const page of publicPages) {
    const source = files.get(page).toString();
    const after = source.replace(/(<nav\b[^>]*\bid="nav"(?![^>]*data-ecm-menu)[^>]*>)[\s\S]*?(<\/nav>)/, (all, open, close) => open + fallback + close);
    if (after !== source) files.set(page, Buffer.from(after));
  }
  const share = "assets/brand/ecm-share.jpg";
  if ([...files].some(([path, bytes]) => path.endsWith(".html") && bytes.includes(share)) && !files.has(share)) {
    files.set(share, execFileSync("git", ["-C", repo, "show", "HEAD:" + share], { maxBuffer: 16 * 1024 * 1024 }));
  }

  // Old addresses in page metadata and share links point at the new hostname.
  for (const [path, bytes] of files) {
    if (!text.test(path)) continue;
    const before = bytes.toString();
    const after = before.replace(/wildmanhockey-elitechelmedia\.app|wildmanhockey-esportshub\.vercel\.app/g, host);
    if (after !== before) files.set(path, Buffer.from(after));
  }

  for (const [path, bytes] of files) {
    const target = join(assets, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes, { flag: "wx" });
  }
  // No account id and no routes: this config cannot publish anything by itself.
  writeFileSync(join(output, "wrangler.jsonc"), JSON.stringify({
    name: "elitechel-media",
    main: relative(output, join(here, "worker.mjs")).replaceAll("\\", "/"),
    compatibility_date: "2026-12-03",
    compatibility_flags: ["nodejs_compat"],
    workers_dev: false,
    preview_urls: false,
    vars: { STATS_SOURCE: "supabase" },
    // Only pages and APIs run code; other static files are served directly.
    assets: { directory: "./public-assets", binding: "ASSETS", run_worker_first: ["/", "/*.html", "/api/*"], html_handling: "none", not_found_handling: "none" },
  }, null, 2) + "\n");
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (!process.argv[2]) throw new Error("Usage: node build.mjs <new-output-dir>");
  const files = buildPublic(resolve(process.argv[2]));
  console.log("Built", files.size, "files,", [...files.values()].reduce((n, b) => n + b.length, 0), "bytes.");
}
