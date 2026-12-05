// Builds the static homepage from committed repository content. Output goes to a new directory.
//   node migration/lean-elite-home/build.mjs <new-output-dir>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { navigation } from "./navigation.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const readRepo = path => execFileSync("git", ["-C", repo, "show", "HEAD:" + path], { maxBuffer: 16 * 1024 * 1024 });

const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const day = date => new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const posterPath = episode => {
  const path = episode.poster.split("?")[0];
  if (!/^assets\/hitman-radio\/nightly\/[a-z0-9-]+\.(jpg|webp|png)$/.test(path)) throw new Error("Unexpected poster path: " + path);
  return path;
};
const topic = episode => (episode.id.includes("world-juniors") ? "LG World Juniors" : "LGCHL playoffs") + " " + episode.type;

export function selectStories(feed) {
  // The oldest feed entries have no id or description, so they are not eligible.
  const newest = feed.episodes.filter(e => e.id && e.date && e.title && e.headline && e.description && e.poster)
    .sort((a, b) => b.date.localeCompare(a.date));
  const lead = newest.find(e => e.id === feed.featured?.[0] && e.date === newest[0].date) ?? newest[0];
  return {
    lead,
    more: newest.filter(e => e !== lead).slice(0, 3),
    playoffs: newest.filter(e => e.id.includes("season55") && /playoff|round/i.test(e.id + " " + e.title)).slice(0, 4),
  };
}

export function renderHome(template, feed, menu = "") {
  const { lead, more, playoffs } = selectStories(feed);
  const image = episode => `<img src="${escape(posterPath(episode))}" alt="" width="1280" height="720">`;
  const kicker = episode => `<p class="kicker">${escape(topic(episode))} &middot; <time datetime="${escape(episode.date)}">${escape(day(episode.date))}</time></p>`;
  const latest = `    <article class="lead">
      ${image(lead)}
      <div>${kicker(lead)}<h2>${escape(lead.headline)}</h2><p>${escape(lead.description)}</p></div>
    </article>
    <ul class="home-stories">
${more.map(e => `      <li>${image(e)}${kicker(e)}<h3>${escape(e.headline)}</h3></li>`).join("\n")}
    </ul>`;
  const wire = `    <ul class="wire">
${playoffs.map(e => `      <li><time datetime="${escape(e.date)}">${escape(day(e.date).replace(/, \d{4}$/, ""))}</time><h3>${escape(e.headline)}</h3></li>`).join("\n")}
    </ul>`;
  const fill = (html, marker, value) => {
    if (html.split(marker).length !== 2) throw new Error("Template marker missing: " + marker);
    return html.replace(marker, () => value);
  };
  const page = fill(fill(template, "<!--LATEST-->", latest), "<!--PLAYOFFS-->", wire);
  return menu ? fill(page, "<!--NAV-->", menu) : page;
}

export function buildHome(output) {
  if (existsSync(output)) throw new Error("Use a new output directory: " + output);
  const feed = JSON.parse(readRepo("assets/hitman-radio/nightly/episodes.json"));
  const { lead, more } = selectStories(feed);
  const menu = navigation(readRepo);
  const files = new Map([
    ["index.html", Buffer.from(renderHome(readFileSync(join(here, "index.template.html"), "utf8"), feed, menu.markup))],
    ["home-shell.css", readFileSync(join(here, "home-shell.css"))],
    ["navigation.css", readFileSync(join(here, "navigation.css"))],
    ["public-navigation.js", menu.script],
  ]);
  const shared = ["wildman-home.css", "live-hub-home-nav.css", "public-navigation.css", "assets/brand/ecm-crest.webp",
    ...["Anton", "Kanit-BlackItalic", "Teko", "BarlowSemiCondensed-Medium", "BarlowSemiCondensed-SemiBold", "BarlowSemiCondensed-Bold"].map(name => `assets/fonts/${name}.woff`),
    ...[lead, ...more].map(posterPath)];
  for (const path of shared) files.set(path, readRepo(path));
  for (const [path, bytes] of files) {
    const target = join(output, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes, { flag: "wx" });
  }
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (!process.argv[2]) throw new Error("Usage: node build.mjs <new-output-dir>");
  const files = buildHome(resolve(process.argv[2]));
  console.log("Built", files.size, "files,", [...files.values()].reduce((n, b) => n + b.length, 0), "bytes.");
}
