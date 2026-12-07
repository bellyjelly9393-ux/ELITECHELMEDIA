// Route the encrypted Carbon package through the existing access-control handler.
import carbonHandler from '../api/lg3s-carbon.js';

const CZECH = '/czechia/arena/';
const GBR = '/lg3s-gb/arena/';
const FIXTURE = /^(?:germany|usa|sweden|lg-[1-9]\d{0,9})$/;
const noStore = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const unavailable = () => new Response('Carbon Arena is unavailable.', {status:503,headers:noStore});

// Returns null only for unrelated routes. Mount before static-asset routing.
export async function routeCarbon(request, env, handle = carbonHandler.withSecret) {
  const url = new URL(request.url);
  const path = url.pathname;
  let fixture, asset;
  if (path.startsWith(CZECH)) {
    const parts = path.slice(CZECH.length).split('/');
    fixture = parts.shift();
    asset = parts.join('/');
    if (!FIXTURE.test(fixture)) return new Response(null,{status:404,headers:noStore});
  } else if (path.startsWith(GBR)) {
    asset = path.slice(GBR.length);
  } else if (path === CZECH.slice(0,-1) || path === GBR.slice(0,-1) || path === '/api/lg3s-carbon' || path === '/api/lg3s-carbon.js' || path.startsWith('/api/_lg3s-carbon-pack')) {
    return new Response(null,{status:404,headers:noStore});
  } else {
    return null;
  }
  if (!asset || !/^[A-Za-z0-9._/-]+$/.test(asset) || asset.split('/').some(p=>!p || p==='.' || p==='..')) {
    return new Response(null,{status:404,headers:noStore});
  }
  // Path parameters are authoritative. Do not accept query-string overrides.
  const query = Object.create(null);
  for (const [name,value] of url.searchParams) {
    if (Object.hasOwn(query,name) || name === 'fixture' || name === 'asset') {
      return new Response(null,{status:400,headers:noStore});
    }
    query[name]=value;
  }
  query.asset=asset;
  if (fixture !== undefined) query.fixture=fixture;
  if (request.method === 'POST') {
    const origin=request.headers.get('origin');
    if (origin !== null && origin !== url.origin) return new Response(null,{status:403,headers:noStore});
  }
  const req={query,method:request.method,headers:Object.fromEntries(request.headers)};
  const headers=new Headers(noStore);
  let status=200, body=null, ended=false;
  const res={
    setHeader(name,value){headers.set(name,String(value));return this;},
    status(code){status=code;return this;},
    end(value){body=value??null;ended=true;return this;},
    json(value){headers.set('Content-Type','application/json; charset=utf-8');return this.end(JSON.stringify(value));}
  };
  try {
    await handle(req,res,env?.ICEVISION_CARBON_KEY);
    if (!ended) return unavailable();
    return new Response(request.method==='HEAD'||[204,205,304].includes(status)?null:body,{status,headers});
  } catch {
    return unavailable();
  }
}
