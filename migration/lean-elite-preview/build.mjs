// The accepted leaderboard files and the menu they share with the homepage, used by the public build.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { navigation } from "../lean-elite-home/navigation.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const accepted = resolve(here, "../lean-elite-accepted/lean-elite-functional/staged");
const modified = new Set(["league-leaderboard.html", "league-leaderboards.html", "league-leaderboards.js", "public-navigation.js"]);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

export function readAccepted() {
  const manifest = JSON.parse(readFileSync(join(accepted, "manifest.json"), "utf8"));
  return new Map(manifest.assets.map(asset => {
    const bytes = modified.has(asset.path)
      ? readFileSync(join(accepted, "public-assets", asset.path))
      : execFileSync("git", ["-C", repo, "show", manifest.source + ":" + asset.path], { maxBuffer: 16 * 1024 * 1024 });
    if (hash(bytes) !== asset.sha256) throw new Error("Not the accepted bytes: " + asset.path);
    return [asset.path, bytes];
  }));
}

const head = path => execFileSync("git", ["-C", repo, "show", "HEAD:" + path], { maxBuffer: 16 * 1024 * 1024 });

function edit(text, pattern, replacement, label) {
  const found = text.match(new RegExp(pattern.source, "g"));
  if (found?.length !== 1) throw new Error("Accepted source changed: " + label);
  return text.replace(pattern, () => replacement);
}

export function adaptLeaderboard(files) {
  const menu = navigation(head);
  // The same script the homepage loads. The accepted copy only differed from the site's by dropping the locker-room chooser.
  files.set("public-navigation.js", menu.script);
  const change = (path, edits) => {
    let text = files.get(path).toString();
    for (const [pattern, replacement, label] of edits) text = edit(text, pattern, replacement, path + " " + label);
    files.set(path, Buffer.from(text));
  };
  for (const page of ["league-leaderboard.html", "league-leaderboards.html"]) {
    change(page, [
      [/(?<=<nav class="nav" id="nav" aria-label="Main">)[\s\S]*?(?=<\/nav>)/, menu.markup, "menu"],
      [/(?<=<nav class="nav" id="nav" aria-label="Main")(?=>)/, " data-ecm-menu", "menu owner"],
      // Its only job on these pages was opening the phone menu, which the shared script now does.
      [/<script src="league-nav\.js[^"]*" defer><\/script>/, "", "old menu script"],
      [/(?=<\/head>)/, '<link rel="stylesheet" href="navigation.css">', "menu styles"],
    ]);
  }
  change("league-leaderboards.js", [
    [/const playerName=.*;(?=\r?\n)/, "const playerName=p=>esc(p.gamertag);", "player links"],
    [/const hockeyCard=.*;(?=\r?\n)/, "const hockeyCard=()=>'';", "card links"],
  ]);
  return files;
}
