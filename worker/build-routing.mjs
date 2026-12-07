// Generates _redirects and _headers from vercel.json so both hosts share one source of truth.
import { readFileSync, writeFileSync } from 'node:fs';
const v = JSON.parse(readFileSync('vercel.json', 'utf8'));
const lines = ['# Generated from vercel.json by worker/build-routing.mjs. Do not edit by hand.',
  // html_handling is "none" so .html URLs behave like Vercel; the root index needs an explicit alias.
  '/ /index.html 200'];
for (const r of v.redirects) {
  if (r.has || r.missing || /[:*(]/.test(r.source)) throw new Error('Needs manual port: ' + r.source);
  lines.push(`${r.source} ${r.destination} ${r.statusCode || (r.permanent ? 308 : 307)}`);
}
for (const r of v.rewrites) {
  if (r.destination.startsWith('/api/')) continue; // handled in worker/index.mjs
  if (r.has || /[:*(]/.test(r.source)) throw new Error('Needs manual port: ' + r.source);
  lines.push(`${r.source} ${r.destination} 200`);
}
writeFileSync('_redirects', lines.join('\n') + '\n');
const h = (v.headers || []).map(b => [b.source, ...b.headers.map(x => `  ${x.key}: ${x.value}`)].join('\n'));
writeFileSync('_headers', h.join('\n\n') + '\n');
console.log('rules', lines.length - 1, 'header blocks', h.length);
