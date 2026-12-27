import { createProxy } from "./core.js";
import { CookieJar } from "./cookies.js";
import { adblockEnabled } from "./adblock.js";

const allowPrivate = typeof process !== "undefined" && process.env && process.env.ALLOW_PRIVATE_TARGETS === "true";
const adBlock = adblockEnabled();
const jar = new CookieJar();

async function workerUpstream(url, { method, headers, body, signal }) {
  const init = { method, headers, redirect: "manual", signal };
  if (body) {
    init.body = body;
    init.duplex = "half";
  }
  const response = await fetch(url, init);
  const pairs = [];
  for (const [name, value] of response.headers) {
    if (name === "content-encoding" || name === "content-length" || name === "set-cookie") continue;
    pairs.push([name, value]);
  }
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : (response.headers.get("set-cookie") ? [response.headers.get("set-cookie")] : []);
  for (const cookie of cookies) pairs.push(["set-cookie", cookie]);
  return { status: response.status, headers: pairs, body: response.body };
}

const proxy = createProxy({
  jar,
  upstream: workerUpstream,
  decode: async bytes => bytes,
  compress: null,
  lookup: null,
  allowPrivate,
  rewrite: true,
  adBlock,
  timeout: 30000,
  maxRewriteSize: 64 * 1024 * 1024,
  endpoint: "/vanillia?url=",
  swPath: "/service-worker.js",
  wsPath: "/ws",
  forwardLength: false
});

function toWebBody(body) {
  if (!body) return null;
  if (body instanceof Uint8Array) return body;
  const iterator = body[Symbol.asyncIterator]();
  return new ReadableStream({
    async pull(controller) {
      try {
        const step = await iterator.next();
        if (step.done) controller.close();
        else controller.enqueue(step.value instanceof Uint8Array ? step.value : new Uint8Array(step.value));
      } catch (error) {
        controller.error(error);
      }
    },
    cancel() {
      if (iterator.return) return iterator.return();
    }
  });
}

export async function handleWorkerRequest(request) {
  const headers = {};
  for (const [key, value] of request.headers) {
    if (key.toLowerCase() === "set-cookie") continue;
    headers[key.toLowerCase()] = value;
  }
  const method = String(request.method || "GET").toUpperCase();
  const url = new URL(request.url);
  const response = await proxy({
    url: request.url,
    method,
    headers,
    body: method === "GET" || method === "HEAD" ? null : request.body,
    signal: request.signal,
    proxyOrigin: url.origin
  });
  return new Response(toWebBody(response.body), {
    status: response.status,
    headers: response.headers
  });
}

export default { fetch: handleWorkerRequest };
