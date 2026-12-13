#!/usr/bin/env node
'use strict';
// Read-only migration inventory. Run from the existing Git checkout.
// Reads Git tree metadata and vercel.json only; never reads environment values.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const MAX_FILE = 25 * 1024 * 1024;
const MAX_FILES = 20000;
function parseTree(raw) {
  return raw.split('\0').filter(Boolean).map(record => {
    const tab = record.indexOf('\t');
    if (tab < 0) throw new Error('Unexpected git ls-tree record');
    const [mode,type,oid,size] = record.slice(0,tab).trim().split(/\s+/);
    return {path:record.slice(tab+1),mode,type,size:size==='-'?null:Number(size)};
  });
}
function classify(f) {
  const p=f.path, lower=p.toLowerCase(), parts=lower.split('/');
  if (f.type!=='blob'||f.mode==='120000') return 'review-special';
  if (parts.some(x=>x.startsWith('.')||/(^|[-_.])(secret|credentials?|password|token|private|backup|archive|key)([-_.]|$)/.test(x))||/\.(pem|p12|pfx|key|env|sqlite|db|sql|log|zip|tar|gz|7z|bak)$/i.test(p)) return 'review-sensitive';
  if (lower.startsWith('api/')) return 'api-source';
  if (/\.(mp4|webm|mov|mkv|wav|mp3|glb|gltf|bin|wasm)$/i.test(p)) return 'review-media';
  if (/\.(html|htm|css|js|mjs|json|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf)$/i.test(p)) {
    if (parts.length===1||/^(assets|public|css|js|images|fonts)\//.test(lower)) return 'asset-candidate';
  }
  return 'review-other';
}
function summarize(files) {
  const counts={}, bytes={}, large=[], candidates=[];
  for (const f of files) {
    const c=classify(f);
    counts[c]=(counts[c]||0)+1;
    bytes[c]=(bytes[c]||0)+(f.size||0);
    if (f.size!==null&&f.size>MAX_FILE) large.push({path:f.path,bytes:f.size,category:c});
    if(c==='asset-candidate') candidates.push(f);
  }
  return {trackedFiles:files.length,counts,bytes,largeFiles:large,candidateCount:candidates.length,
    candidateBytes:candidates.reduce((a,b)=>a+(b.size||0),0),
    candidateLimits:{maxFiles:MAX_FILES,maxFileBytes:MAX_FILE,
      countWithinLimit:candidates.length<=MAX_FILES,
      sizeWithinLimit:candidates.every(f=>f.size<=MAX_FILE)}};
}
function routePlan(v) {
  return {
    redirects:(v.redirects||[]).map(r=>({from:r.source,to:r.destination,status:r.permanent?308:307})),
    rewrites:(v.rewrites||[]).map(r=>({from:r.source,to:r.destination,kind:r.destination.startsWith('/api/')?'api':'static'})),
    functionOverrides:Object.keys(v.functions||{}),
    headerPaths:(v.headers||[]).map(h=>h.source),
    hasCronConfig:Array.isArray(v.crons)&&v.crons.length>0
  };
}
if(process.argv.includes('--self-test')){
  const f=parseTree('100644 blob abc 42\tindex.html\0'+'100644 blob def 99\tapi/test.js\0');
  assert.equal(f.length,2);assert.equal(f[0].size,42);
  assert.equal(classify(f[0]),'asset-candidate');assert.equal(classify(f[1]),'api-source');
  assert.equal(classify({path:'assets/private/data.json',type:'blob',mode:'100644'}),'review-sensitive');
  assert.equal(classify({path:'assets/a.mp4',type:'blob',mode:'100644'}),'review-media');
  assert.equal(classify({path:'assets/link',type:'blob',mode:'120000'}),'review-special');
  assert.equal(summarize([{...f[0],size:MAX_FILE+1}]).candidateLimits.sizeWithinLimit,false);
  assert.equal(routePlan({redirects:[{source:'/a',destination:'/b',permanent:true}]}).redirects[0].status,308);
  console.log('Preflight unit checks passed.');process.exit(0);
}
const git=(args)=>execFileSync('git',args,{encoding:'utf8',maxBuffer:64*1024*1024});
const root=git(['rev-parse','--show-toplevel']).trim();process.chdir(root);
const commit=git(['rev-parse','HEAD']).trim();
const files=parseTree(git(['ls-tree','-r','-l','-z',commit]));
const v=JSON.parse(git(['show',commit+':vercel.json']));
const report={commit,branch:git(['rev-parse','--abbrev-ref','HEAD']).trim(),...summarize(files),
  routing:routePlan(v),apiPaths:files.filter(f=>classify(f)==='api-source').map(f=>f.path),
  caution:'Candidate assets are NOT a safe deployment allowlist. Review private/admin paths, source maps, nested source and JSON, encrypted packs, LFS pointers and media before packaging. No files copied, secrets read or deployed.'};
console.log(JSON.stringify(report,null,2));
