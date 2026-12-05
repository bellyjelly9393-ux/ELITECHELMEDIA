// Step 3: the original LGCHL, LG3s, team room, player card, playoff and editorial pages. Pages are listed
// by hand; everything they reference is collected from the committed repository, byte for byte.
import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { sections, sitePages } from "./pages.mjs";

export { sections, sitePages };

// Never copied, whatever links to them: staff, War Room and archive code.
const restricted = /^(?:(?:admin|management|practice-series)-guard\.js|[^/]*war-room[^/]*\.(?:html|js|css)|vod-[^/]*\.js|obs-control\.[a-z]+|live-pipeline-status\.js|hitmen-vod-handoff\.js|api\/.*)$/;
const asset = /\.(?:js|mjs|css|json|png|jpe?g|webp|svg|gif|mp3|woff2?|ttf|txt|vtt)$/;
const image = /\.(?:png|jpe?g|webp|svg)$/;
const limit = 20 * 1024 * 1024;

export function siteFiles(repo, pages = sitePages) {
  const git = (...args) => execFileSync("git", ["-C", repo, ...args], { maxBuffer: 64 * 1024 * 1024 });
  const tree = new Map(git("ls-tree", "-r", "-l", "HEAD").toString().split("\n").filter(Boolean)
    .map(line => { const [meta, path] = line.split("\t"); return [path, Number(meta.split(/\s+/)[3])]; }));
  const files = new Map();
  const skipped = new Set();
  const queue = [...pages];
  const want = path => {
    if (!tree.has(path) || files.has(path)) return;
    if (restricted.test(path) || tree.get(path) > limit) { skipped.add(path); return; }
    queue.push(path);
  };
  while (queue.length) {
    const path = queue.shift();
    if (files.has(path)) continue;
    const bytes = git("show", "HEAD:" + path);
    files.set(path, bytes);
    if (!/\.(?:html|js|mjs|css|json)$/.test(path)) continue;
    const text = bytes.toString();
    const folder = posix.dirname(path);
    // Quoted or url() references to local files.
    for (const [, name] of text.matchAll(/["'`(=]\s*(?:\.\/|\/)?((?:\.\.\/)*[A-Za-z0-9_@\-][A-Za-z0-9_@\-./ ]*\.[A-Za-z0-9]{2,5})(?=[?#"'`)\s])/g)) {
      for (const candidate of [posix.normalize(name), posix.normalize(posix.join(folder, name))]) {
        if (asset.test(candidate)) want(candidate);
      }
    }
    // Art folders that scripts complete at run time, such as "assets/lgchl/s55/team" + id + ".png".
    for (const [, prefix] of text.matchAll(/["'`]\/?(assets\/(?:[A-Za-z0-9_\-]+\/)+)[A-Za-z0-9_\-]*(?=\$\{|["'`]\s*\+)/g)) {
      if (prefix.split("/").length > 2) for (const name of tree.keys()) if (name.startsWith(prefix) && image.test(name)) want(name);
    }
  }
  return { files, skipped };
}
