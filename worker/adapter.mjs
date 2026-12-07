// Minimal Vercel (req, res) adapter for the handlers we explicitly port.
// Only the request/response surface those handlers use is implemented.
export function adaptNode(handler) {
  return async (request, params = {}) => {
    const url = new URL(request.url);
    const query = Object.fromEntries(url.searchParams);
    Object.assign(query, params); // rewrite params win, like Vercel destination params
    const headers = {};
    for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
    let body;
    if (!['GET', 'HEAD'].includes(request.method)) {
      const type = headers['content-type'] || '';
      const text = await request.text();
      if (type.includes('application/json')) {
        try { body = text ? JSON.parse(text) : undefined; }
        catch { return new Response('Invalid JSON', { status: 400 }); }
      } else if (type.includes('application/x-www-form-urlencoded')) {
        body = Object.fromEntries(new URLSearchParams(text));
      } else body = text;
    }
    const req = { method: request.method, url: url.pathname + url.search, headers, query, body };
    let done;
    const finished = new Promise(r => (done = r));
    const out = new Headers();
    const res = {
      statusCode: 200,
      headersSent: false,
      status(code) { this.statusCode = code; return this; },
      setHeader(k, v) {
        out.delete(k);
        for (const item of [].concat(v)) out.append(k, String(item));
        return this;
      },
      getHeader(k) { return out.get(k) ?? undefined; },
      json(obj) {
        if (!out.has('content-type')) out.set('content-type', 'application/json; charset=utf-8');
        return this.end(JSON.stringify(obj));
      },
      send(b) {
        if (b !== null && typeof b === 'object' && !(b instanceof Uint8Array)) return this.json(b);
        if (typeof b === 'string' && !out.has('content-type')) out.set('content-type', 'text/html; charset=utf-8');
        return this.end(b);
      },
      end(b) {
        if (this.headersSent) return this;
        this.headersSent = true;
        const noBody = request.method === 'HEAD' || [204, 304].includes(this.statusCode);
        done(new Response(noBody ? null : (b ?? null), { status: this.statusCode, headers: out }));
        return this;
      },
    };
    const ran = Promise.resolve(handler(req, res)).catch(err => {
      console.error('handler error', err && err.name, err && err.message);
      if (!res.headersSent) res.status(500).end('Internal error');
    });
    await ran;
    if (!res.headersSent) res.status(500).end('Handler finished without a response');
    return finished;
  };
}
