// Builds pull.js into a one-line bookmarklet (bookmarklet.txt). `node build.mjs`
import { readFileSync, writeFileSync } from 'node:fs';
import { minify } from 'terser';

const src = readFileSync(new URL('./pull.js', import.meta.url), 'utf8');
const { code } = await minify(src, { compress: { passes: 2 }, mangle: true, format: { comments: false, ascii_only: true } });
if (/\n/.test(code)) throw new Error('minified code still has a newline');
// Only % needs escaping for a javascript: URL; everything else stays readable.
const url = 'javascript:' + code.replace(/%/g, '%25');
writeFileSync(new URL('./bookmarklet.txt', import.meta.url), url + '\n');
console.log('bookmarklet.txt', url.length, 'characters');
