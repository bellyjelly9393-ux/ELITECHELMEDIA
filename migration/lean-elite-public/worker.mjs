// Public site: pages, read-only public APIs and nothing else. No sign-in, no sample data, no writes.
import { readStats } from "../lean-elite-accepted/lean-elite-functional/stats-feed.mjs";
import { liveApi } from "../lean-elite-preview/live-api.mjs";
import { corePages, publicPages } from "./pages.mjs";

const security = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" };
const strict = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const pages = new Set(publicPages.map(page => "/" + page));
pages.add("/assets/lg3s-world/rink-preview.html");
const core = new Set(corePages.map(page => "/" + page));
const teamArt = /^\/assets\/(?:lgchl\/s55\/team[0-9]+\.png|lg3s\/art\/nation-[a-z-]+\.webp)$/;

// The original pages use stream players, public data feeds and inline setup scripts.
async function pageCsp(html) {
  const hashes = [];
  for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=|application\/(?:ld\+)?json/.test(attributes) || !body) continue;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.replace(/\r\n?/g, "\n")));
    hashes.push("'sha256-" + btoa(String.fromCharCode(...new Uint8Array(digest))) + "'");
  }
  const data = "https://lrgllzvwgvqagcpiyvfd.supabase.co";
  return "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net https://player.twitch.tv " + hashes.join(" ") +
    "; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:" +
    "; media-src 'self' blob: https:; connect-src 'self' data: blob: " + data + " " + data.replace("https:", "wss:") + " https://cdn.jsdelivr.net" +
    "; frame-src 'self' https://player.twitch.tv https://clips.twitch.tv https://www.twitch.tv https://www.youtube.com https://www.youtube-nocookie.com" +
    "; base-uri 'none'; form-action 'self'; frame-ancestors 'self'" +
    (/lgchl-player-profile\.js|hitmen-recap\.js/.test(html) ? "; script-src-attr 'unsafe-inline'" : "");
}

function secured(result, extra = {}) {
  const headers = new Headers(result.headers);
  for (const [name, value] of Object.entries({ ...security, ...extra })) headers.set(name, value);
  return new Response(result.body, { status: result.status, headers });
}
const missing = (method, status = 404, extra = {}) => secured(new Response(method === "HEAD" ? null : "Not found", {
  status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra },
}), { "Content-Security-Policy": strict });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!["GET", "HEAD"].includes(request.method)) return missing(request.method, 405, { Allow: "GET, HEAD" });
    if (url.pathname === "/api/league-leaderboard") return secured(await readStats(request, env));
    const api = liveApi(url.pathname);
    if (api) return secured(await api(request), { "Content-Security-Policy": strict });
    if (url.pathname.startsWith("/api/")) return missing(request.method);
    const path = url.pathname === "/" ? "/index.html" : url.pathname;
    if (path.endsWith(".html") && !pages.has(path)) return missing(request.method);
    if (pages.has(path)) {
      // Always read the whole page: a "not modified" answer would carry no body to build its policy from,
      // and a browser would then apply the wrong policy to its saved copy.
      const page = await env.ASSETS.fetch(new Request(new URL(path, url)));
      if (page.status !== 200) return missing(request.method);
      const html = await page.text();
      const headers = new Headers(page.headers);
      for (const name of ["Content-Length", "ETag", "Last-Modified"]) headers.delete(name);
      headers.set("Cache-Control", "no-cache");
      return secured(new Response(request.method === "HEAD" ? null : html, { status: 200, headers }),
        { "Content-Security-Policy": core.has(path) ? strict : await pageCsp(html) });
    }
    let result = await env.ASSETS.fetch(new Request(new URL(path + url.search, url), request));
    if (result.status === 404 && teamArt.test(path)) result = await env.ASSETS.fetch(new Request(new URL("/assets/brand/ecm-crest.webp", url), request));
    return result.status === 404 ? missing(request.method) : secured(result);
  },
};
