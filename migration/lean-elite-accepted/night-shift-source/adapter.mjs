function queryObject(searchParams) {
  const query = Object.create(null);
  for (const [key, value] of searchParams) {
    const current = query[key];
    if (current === undefined) query[key] = value;
    else if (Array.isArray(current)) current.push(value);
    else query[key] = [current, value];
  }
  return query;
}

async function jsonRequestBody(request, maximumBytes) {
  if (!request.body) return {};
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") {
    return Response.json({ error: "Expected JSON" }, { status: 415 });
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts = [];
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximumBytes) {
        await reader.cancel();
        return Response.json({ error: "Request body too large" }, { status: 413 });
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join(""));
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  } finally {
    reader.releaseLock();
  }
}

// Pilot subset for handlers with req/res signatures. Native Request handlers,
// including the signed webhook, should receive the original Request directly.
export function adaptHandler(handler, { parseJson = false, maximumBytes = 65536 } = {}) {
  return async function runHandler(request) {
    const url = new URL(request.url);
    const req = {
      method: request.method,
      url: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      query: queryObject(url.searchParams),
    };
    if (parseJson) {
      req.body = await jsonRequestBody(request, maximumBytes);
      if (req.body instanceof Response) return req.body;
    }

    const headers = new Headers();
    let status = 200;
    let result;
    function finish(body = null) {
      if (result) throw new Error("Handler sent more than one response");
      const omitBody = req.method === "HEAD" || [204, 205, 304].includes(status);
      result = new Response(omitBody ? null : body, { status, headers });
      return res;
    }
    const res = {
      setHeader(name, values) {
        headers.delete(name);
        for (const value of Array.isArray(values) ? values : [values]) {
          headers.append(name, String(value));
        }
        return res;
      },
      status(code) {
        status = code;
        return res;
      },
      json(value) {
        if (!headers.has("content-type")) {
          headers.set("content-type", "application/json; charset=utf-8");
        }
        return finish(JSON.stringify(value));
      },
      send: finish,
      end: finish,
    };

    await handler(req, res);
    if (!result) return Response.json({ error: "No handler response" }, { status: 500 });
    return result;
  };
}
