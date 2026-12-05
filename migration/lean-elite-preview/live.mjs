// Build step for the original Elite Live Hub and its public OBS pages. Source files are copied
// from the committed repository unchanged, apart from an added script and stylesheet
// tag, a one-time rink reload script and the removal of stray text on the OBS overlay.
import { execFileSync } from "node:child_process";

export const livePages = ["elite-live-hub.html", "czechia-obs.html", "public-broadcast-stage.html", "obs-overlay.html", "obs-stage.html"];
const code = ["elite-live-hub.js", "elite-live-hub-week.js", "elite-live-hub-arena.js", "elite-live-hub-environments.js",
  "elite-live-hub.css", "elite-live-hub-environments.css", "broadcast-tokens.css", "live-hub-home-nav.css", "media-desk.js",
  "czechia-pregame-feed.js", "player-card-renderer.js", "obs-teams.js", "public-broadcast-stage.css", "public-broadcast-stage.js",
  "obs-overlay.css", "obs-overlay.js", "obs-scenes.js", "obs-stage.css", "obs-stage.js", "obs-config.js", "obs-side-panel.js"];
// The standard (non-Carbon) rink that the pregame pages embed.
const rink = "assets/lg3s-world/rink-preview.html";
const data = ["assets/lgchl/rosters/main-rosters-s55.json", "data/live/wjhc-week.json", "data/lg3s/gb-obs-lineup.json",
  rink, "assets/lg3s-world/lg3s-rink-bridge.js", "assets/lg3s-world/arena.webp"];
const artFolders = ["assets/lg3s-world/assets/", "assets/lg3s-world/fonts/", "assets/elite-live-hub/", "assets/broadcast/", "assets/lg3s-world/flags/", "assets/lg3s/flags/",
  "assets/lg3s/jerseys/", "assets/lgchl/jerseys/", "assets/lgchl/s55/", "assets/lg3s/art/"];

export function liveFiles(repo) {
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 64 * 1024 * 1024 });
  const tree = new Set(git("ls-tree", "-r", "--name-only", "HEAD").toString().split("\n").filter(Boolean));
  const wanted = new Set([...livePages, ...code, ...data]);
  for (const path of tree) {
    if (artFolders.some(folder => path.startsWith(folder)) && /\.(png|jpe?g|webp|svg|json|js|css|woff2|txt)$/.test(path)) wanted.add(path);
    if (/^assets\/lg3s\/team[^/]*\.(png|webp|svg)$/.test(path)) wanted.add(path);
  }
  const files = new Map();
  const read = path => {
    if (!files.has(path)) files.set(path, git("show", "HEAD:" + path));
  };
  for (const path of wanted) read(path);
  // Art that the copied pages, scripts and styles name directly.
  for (const path of [...wanted].filter(p => /\.(html|js|css|json)$/.test(p))) {
    for (const [, name] of files.get(path).toString().matchAll(/(assets\/[A-Za-z0-9_\-./@]+\.(?:png|jpe?g|webp|svg|woff2?|glb))/g)) {
      if (tree.has(name)) read(name);
    }
  }

  const edit = (path, pattern, replacement) => {
    const before = files.get(path).toString();
    const after = before.replace(pattern, replacement);
    if (after === before) throw new Error("Live Hub source changed: " + path);
    files.set(path, Buffer.from(after));
  };
  // The original overlay prints a stray "\n\n" on air; drop just those characters.
  edit("obs-overlay.html", /\\n\\n(?=\s*<div id="obsStatus")/, "");
  edit("elite-live-hub.html", /<\/head>/, '<link rel="stylesheet" href="preview-fixes.css">\n</head>');
  edit("czechia-obs.html", /<\/html>/, '<script src="rink-retry.js"></script>\n</html>');
  // With no upcoming game the on-air side panel said "Schedule loading" for good, even after the feed answered.
  edit("obs-side-panel.js", /Schedule loading(?=<\/p>)/, "'+(t?'No game scheduled':'Schedule loading')+'");
  // One added script marks what this preview cannot do. It does not change the hub's own code.
  edit("elite-live-hub.html", /<\/body>/, '<script src="preview-notes.js"></script>\n</body>');
  return files;
}
