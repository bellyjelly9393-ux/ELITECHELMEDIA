// Run with: node --test test-carbon-worker-route.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routeCarbon} from './cloudflare-live/carbon-route.mjs';

const base='https://preview.example.test';
const env={ICEVISION_CARBON_KEY:'fixture-test-key-not-a-real-secret'};
const req=(path,method='GET',headers={})=>new Request(base+path,{method,headers});
function harness(){
 const calls=[];
 const fake=async(q,r,key)=>{
  calls.push({q,key});
  r.setHeader('Cache-Control','private, no-store');
  if(q.query.asset==='viewer-session') return r.setHeader('Set-Cookie','test=fixture; Secure; HttpOnly; SameSite=Strict').status(204).end();
  if(q.query.asset==='program-link') return r.status(200).json({token:'synthetic-test-token'});
  return r.status(200).end(new Uint8Array([1,2,3]));
 };
 return {calls,run:(request)=>routeCarbon(request,env,fake)};
}
test('unrelated traffic is left to existing Worker',async()=>{const h=harness();assert.equal(await h.run(req('/elite-live-hub.html')),null);assert.equal(h.calls.length,0)});
test('Czechia game ID and asset are extracted from path',async()=>{const h=harness();const r=await h.run(req('/czechia/arena/lg-923960/broadcast.html?team=czechia&game=lg-923960'));assert.equal(r.status,200);assert.equal(h.calls[0].q.query.fixture,'lg-923960');assert.equal(h.calls[0].q.query.asset,'broadcast.html');assert.equal(h.calls[0].key,env.ICEVISION_CARBON_KEY);assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[1,2,3])});
test('GBR nested asset is passed without Czechia fixture',async()=>{const h=harness();await h.run(req('/lg3s-gb/arena/vendor/three/build/three.module.js'));assert.equal(h.calls[0].q.query.fixture,undefined);assert.equal(h.calls[0].q.query.asset,'vendor/three/build/three.module.js')});
test('viewer-session preserves cookie and has no 204 body',async()=>{const h=harness();const r=await h.run(req('/czechia/arena/lg-923960/viewer-session','POST',{origin:base}));assert.equal(r.status,204);assert.match(r.headers.get('set-cookie'),/HttpOnly/);assert.equal(await r.text(),'');assert.equal(h.calls[0].q.method,'POST')});
test('program request forwards authorization and JSON response',async()=>{const h=harness();const r=await h.run(req('/czechia/arena/lg-923960/program-link','POST',{authorization:'Bearer synthetic'}));assert.equal(h.calls[0].q.headers.authorization,'Bearer synthetic');assert.deepEqual(await r.json(),{token:'synthetic-test-token'})});
test('HEAD response has no body',async()=>{const h=harness();const r=await h.run(req('/lg3s-gb/arena/broadcast.html','HEAD'));assert.equal(r.status,200);assert.equal(await r.text(),'')});
test('query cannot override fixture or asset, including duplicates',async()=>{const h=harness();for(const q of ['fixture=lg-9','asset=program-link','game=lg-1&game=lg-2'])assert.equal((await h.run(req('/czechia/arena/lg-1/broadcast.html?'+q))).status,400);assert.equal(h.calls.length,0)});
test('malformed fixture and direct pack routes are blocked',async()=>{const h=harness();for(const p of ['/czechia/arena/not-a-game/broadcast.html','/api/_lg3s-carbon-pack.cjs','/api/lg3s-carbon.js','/czechia/arena/lg-1/'])assert.equal((await h.run(req(p))).status,404);assert.equal(h.calls.length,0)});
test('cross-origin POST is blocked before handler',async()=>{const h=harness();assert.equal((await h.run(req('/czechia/arena/lg-1/viewer-session','POST',{origin:'https://other.example.test'}))).status,403);assert.equal(h.calls.length,0)});
test('handler errors fail closed with no-store',async()=>{const r=await routeCarbon(req('/lg3s-gb/arena/broadcast.html'),env,async()=>{throw Error('synthetic')});assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/)});
test('actual handler rejects missing binding without reading a real key',async()=>{const r=await routeCarbon(req('/czechia/arena/lg-1/viewer-session','POST'),{});assert.equal(r.status,503);assert.match(r.headers.get('cache-control'),/no-store/)});
