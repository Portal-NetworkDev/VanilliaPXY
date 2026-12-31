import { CookieJar, sessionFromCookieHeader, sessionCookieHeader } from "./cookies.js";
import { validateTarget, validateRedirect } from "./policy.js";
import { buildUpstreamHeaders, headerText, filterResponseHeaders, rewriteLocation, rewriteRefresh, rewriteLinkHeader } from "./headers.js";
import { mountPath, prefixFor, parseProxiedPath, unproxyValue, normalizeAddress, normalizeTargetUrl, proxyHref } from "./url.js";
import { rewriteHtml, rewriteCss, rewriteSvg, rewriteManifest } from "./rewriter.js";
import { rewriteJsSource } from "./js.js";
import { runtimeScript, workerRuntime } from "./runtime.js";
import { serviceWorkerResponse } from "./service-worker.js";
import { fetchSiteIcon } from "./icon.js";
import { isAdUrl, adblockStyle, adblockResponse } from "./adblock.js";

export const VERSION = "1.0.0";

const encoder = new TextEncoder();

function baseType(value) {
  return String(value || "").split(";", 1)[0].trim().toLowerCase();
}

function textResponse(status, message, extra = []) {
  return {
    status,
    headers: [
      ["content-type", "text/plain; charset=utf-8"],
      ["cache-control", "no-store"],
      ["x-robots-tag", "noindex, nofollow, noarchive"],
      ["access-control-allow-origin", "*"],
      ...extra
    ],
    body: encoder.encode(message)
  };
}

function jsonResponse(status, data, extra = []) {
  return {
    status,
    headers: [
      ["content-type", "application/json; charset=utf-8"],
      ["cache-control", "no-store"],
      ["x-robots-tag", "noindex, nofollow, noarchive"],
      ["access-control-allow-origin", "*"],
      ...extra
    ],
    body: encoder.encode(JSON.stringify(data))
  };
}

function emptyResponse(status, extra = []) {
  return { status, headers: [...extra], body: null };
}

function responseFromWeb(response) {
  return response.text().then(text => ({
    status: response.status,
    headers: [...response.headers.entries()],
    body: encoder.encode(text)
  }));
}

function headerValue(pairs, name) {
  const lower = name.toLowerCase();
  for (const [key, value] of pairs) if (key === lower) return value;
  return "";
}

function valuesOf(pairs, name) {
  const lower = name.toLowerCase();
  const out = [];
  for (const [key, value] of pairs) if (key === lower) out.push(value);
  return out;
}

async function readAll(body, limit) {
  if (!body) return new Uint8Array(0);
  if (body instanceof Uint8Array) return body.length > limit ? { passthrough: body } : body;
  const chunks = [];
  let size = 0;
  const iterator = body[Symbol.asyncIterator]();
  for (;;) {
    const step = await iterator.next();
    if (step.done) break;
    const chunk = step.value instanceof Uint8Array ? step.value : new Uint8Array(step.value);
    size += chunk.length;
    if (size > limit) {
      async function* replay() {
        for (const buffered of chunks) yield buffered;
        yield chunk;
        for (;;) {
          const next = await iterator.next();
          if (next.done) return;
          yield next.value instanceof Uint8Array ? next.value : new Uint8Array(next.value);
        }
      }
      return { passthrough: replay() };
    }
    chunks.push(chunk);
  }
  if (chunks.length === 1) return chunks[0];
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function sniffCharset(bytes, contentType, html) {
  const match = String(contentType || "").match(/charset\s*=\s*["']?([^\s;"']+)/i);
  if (match) return match[1];
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return "utf-8";
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  if (html && bytes.length) {
    const head = new TextDecoder("latin1").decode(bytes.subarray(0, Math.min(bytes.length, 4096)));
    const meta = head.match(/<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9_\-:.]+)/i);
    if (meta) return meta[1];
  }
  return "utf-8";
}

function decodeText(bytes, contentType, html) {
  const label = sniffCharset(bytes, contentType, html);
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    try {
      return new TextDecoder("utf-8").decode(bytes);
    } catch {
      return "";
    }
  }
}

function insertAfterPrologue(code, prelude) {
  const match = code.match(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(?:"use strict"|'use strict')\s*;?/);
  if (match) return code.slice(0, match[0].length) + "\n" + prelude + "\n" + code.slice(match[0].length);
  return prelude + "\n" + code;
}

function isWorkerDest(dest) {
  return dest === "worker" || dest === "sharedworker" || dest === "serviceworker";
}

function classify(type) {
  if (type === "text/html" || type === "application/xhtml+xml") return "html";
  if (type === "text/css") return "css";
  if (type === "image/svg+xml") return "svg";
  if (type === "application/manifest+json") return "manifest";
  if (type === "text/javascript" || type === "application/javascript" || type === "application/x-javascript" ||
      type === "text/ecmascript" || type === "application/ecmascript" || type === "text/jscript" || type === "application/node") return "js";
  return null;
}

function translateHeaders(pairs, { target, prefix, rewritten, dropBody }) {
  const filtered = filterResponseHeaders(pairs, { rewritten });
  const out = [];
  for (const [name, value] of filtered) {
    if (dropBody && (name === "content-length" || name === "content-encoding")) continue;
    if (name === "location") {
      out.push([name, rewriteLocation(value, target.href, prefix)]);
      continue;
    }
    if (name === "refresh") {
      out.push([name, rewriteRefresh(value, target.href, prefix)]);
      continue;
    }
    if (name === "link") {
      out.push([name, rewriteLinkHeader(value, target.href, prefix)]);
      continue;
    }
    if (name === "content-location") {
      out.push([name, rewriteLocation(value, target.href, prefix)]);
      continue;
    }
    if (name === "content-type" && rewritten) {
      out.push([name, baseType(value) + "; charset=utf-8"]);
      continue;
    }
    if (name === "x-robots-tag" || name === "cross-origin-resource-policy") continue;
    out.push([name, value]);
  }
  return out;
}

function configuredUserAgent(headers) {
  const raw = headerText(headers || {}, "cookie");
  for (const part of String(raw).split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0, index).trim() !== "alasis_ua") continue;
    try {
      const value = decodeURIComponent(part.slice(index + 1).trim());
      if (value.length > 512 || /[\\r\\n\\0]/.test(value)) return "";
      return value;
    } catch { return ""; }
  }
  return "";
}

function appendUniqueHeader(headers, name, value) {
  for (let i = 0; i < headers.length; i++) {
    if (headers[i][0] === name) {
      headers[i] = [name, value];
      return;
    }
  }
  headers.push([name, value]);
}

export function createProxy(options = {}) {
  const jar = options.jar || new CookieJar();
  const upstream = options.upstream;
  const decodeBytes = options.decode || (async bytes => bytes);
  const compressBytes = options.compress || null;
  const lookup = options.lookup || null;
  const allowPrivate = Boolean(options.allowPrivate);
  const rewriteEnabled = options.rewrite !== false;
  const timeout = Number(options.timeout) || 30000;
  const maxRewriteSize = Number(options.maxRewriteSize) || 64 * 1024 * 1024;
  const swPath = options.swPath || "/service-worker.js";
  const wsPath = options.wsPath || "/ws";
  const forwardLength = options.forwardLength !== false;
  const adBlock = options.adBlock !== false;
  const mount = mountPath(options.endpoint || options.mount || "/vanillia");
  const prefix = prefixFor(mount);
  const validation = { allowPrivate, lookup };
  const cookieEndpoint = mount + "/api/cookie";
  const iconCache = new Map();

  function cachedIcon(href) {
    const now = Date.now();
    const hit = iconCache.get(href);
    if (hit && hit.expires > now) return hit.promise;
    const promise = fetchSiteIcon(href, { upstream, validate: value => validateTarget(value, validation), timeout }).catch(() => null);
    iconCache.set(href, { promise, expires: now + 3600000 });
    if (iconCache.size > 200) iconCache.delete(iconCache.keys().next().value);
    return promise;
  }

  function sessionFor(headers) {
    const raw = headerText(headers, "cookie");
    const existing = sessionFromCookieHeader(raw);
    if (existing) return { id: existing, raw, isNew: false };
    return { id: crypto.randomUUID(), raw, isNew: true };
  }

  function sessionHeader(request, session) {
    if (!session.isNew) return null;
    return sessionCookieHeader(session.id, String(request.proxyOrigin || "").startsWith("https:"));
  }

  function withCookies(headers, sessionCookie, mirrorCookies) {
    if (sessionCookie) headers.push(["set-cookie", sessionCookie]);
    for (const cookie of mirrorCookies) headers.push(["set-cookie", cookie]);
    return headers;
  }

  function makeHeadBuilder(target) {
    return ({ target: pageTarget, base, hasBase }) => {
      const bootstrapBase = hasBase ? base : pageTarget;
      const cfg = {
        target: pageTarget,
        base,
        hasBase,
        prefix,
        mount,
        sw: swPath,
        ws: wsPath,
        cookieEndpoint,
        origin: target.origin,
        workerBootstrap: workerRuntime(bootstrapBase, prefix, wsPath)
      };
      return runtimeScript(cfg) + (adBlock ? adblockStyle() : "");
    };
  }

  async function rewriteBody(kind, text, target, dest) {
    if (kind === "html") {
      const iconHref = "/favicon?url=" + encodeURIComponent(target.href);
      return rewriteHtml(text, target.href, {
        prefix,
        renderHead: makeHeadBuilder(target),
        iconHref
      });
    }
    if (kind === "css") return rewriteCss(text, target.href, prefix);
    if (kind === "svg") {
      return rewriteSvg(text, target.href, { prefix });
    }
    if (kind === "manifest") return rewriteManifest(text, target.href, prefix);
    if (kind === "js") {
      const rewritten = rewriteJsSource(text, { module: false });
      if (isWorkerDest(dest)) return insertAfterPrologue(rewritten, workerRuntime(target.href, prefix, wsPath));
      return rewritten;
    }
    return text;
  }

  async function proxyRequest(request, reqUrl, targetHref, session, options = {}) {
    if (adBlock) {
      let adTarget = null;
      try {
        adTarget = new URL(targetHref);
      } catch {}
      if (adTarget && isAdUrl(adTarget, { navigation: headerText(request.headers || {}, "sec-fetch-dest").toLowerCase() === "document" })) return adblockResponse(request);
    }
    const target = await validateTarget(targetHref, validation);
    if (!target) return textResponse(403, "Target is not allowed");
    const method = String(request.method || "GET").toUpperCase();
    const headers = request.headers || {};
    const proxyOrigin = request.proxyOrigin || reqUrl.origin;
    const sessionCookie = sessionHeader(request, session);
    const cookieHeader = jar.cookieHeader(session.id, target, session.raw);
    const upstreamHeaders = buildUpstreamHeaders(headers, target, { cookie: cookieHeader, proxyOrigin, prefix, mount, pageUrl: jar.getLastPage(session.id) || "" });
    const forcedUserAgent = configuredUserAgent(headers);
    if (forcedUserAgent) upstreamHeaders["user-agent"] = forcedUserAgent;
    let body = null;
    if (method !== "GET" && method !== "HEAD" && request.body) {
      body = request.body;
      if (forwardLength) {
        const length = headerText(headers, "content-length");
        if (length) upstreamHeaders["content-length"] = length;
      }
    }

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeout);
    const onAbort = () => controller.abort();
    if (request.signal) {
      if (request.signal.aborted) controller.abort();
      else request.signal.addEventListener("abort", onAbort, { once: true });
    }

    let upstreamResponse;
    try {
      upstreamResponse = await upstream(target.href, { method, headers: upstreamHeaders, body, signal: controller.signal });
    } catch (error) {
      clearTimeout(timer);
      if (request.signal) request.signal.removeEventListener("abort", onAbort);
      return textResponse(timedOut ? 504 : 502, timedOut ? "Upstream request timed out" : "Unable to reach upstream");
    }

    const pairs = upstreamResponse.headers || [];
    const status = upstreamResponse.status;
    const setCookies = valuesOf(pairs, "set-cookie");
    const mirrorCookies = jar.store(session.id, target, setCookies);
    const location = headerValue(pairs, "location");
    if (location) {
      const allowedRedirect = await validateRedirect(location, target.href, validation);
      if (!allowedRedirect) {
        if (upstreamResponse.body && upstreamResponse.body.destroy) upstreamResponse.body.destroy();
        return textResponse(403, "Redirect target is not allowed");
      }
    }

    const contentType = headerValue(pairs, "content-type");
    const type = baseType(contentType);
    const dest = headerText(headers, "sec-fetch-dest");
    const mode = headerText(headers, "sec-fetch-mode");
    const kind = rewriteEnabled && method !== "HEAD" && status !== 204 && status !== 304 && status !== 206 ? classify(type) : null;
    const isNavigation = mode === "navigate" || dest === "document";
    if (kind === "html" && isNavigation && status >= 200 && status < 300) jar.setLastPage(session.id, target.href);

    if (!kind || !upstreamResponse.body) {
      clearTimeout(timer);
      const headersOut = translateHeaders(pairs, { target, prefix, rewritten: false, dropBody: false });
      withCookies(headersOut, sessionCookie, mirrorCookies);
      appendUniqueHeader(headersOut, "x-robots-tag", "noindex, nofollow, noarchive");
      appendUniqueHeader(headersOut, "cross-origin-resource-policy", "cross-origin");
      const noBody = method === "HEAD" || status === 204 || status === 304 || !upstreamResponse.body;
      return { status, headers: headersOut, body: noBody ? null : upstreamResponse.body };
    }

    const declaredLength = Number(headerValue(pairs, "content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > maxRewriteSize) {
      clearTimeout(timer);
      const headersOut = translateHeaders(pairs, { target, prefix, rewritten: false, dropBody: false });
      withCookies(headersOut, sessionCookie, mirrorCookies);
      appendUniqueHeader(headersOut, "x-robots-tag", "noindex, nofollow, noarchive");
      appendUniqueHeader(headersOut, "cross-origin-resource-policy", "cross-origin");
      return { status, headers: headersOut, body: upstreamResponse.body };
    }

    try {
      const rewriteLimit = kind === "js" ? Math.min(maxRewriteSize, 2 * 1024 * 1024) : maxRewriteSize;
      const rawBytes = await readAll(upstreamResponse.body, rewriteLimit);
      if (rawBytes?.passthrough) {
        clearTimeout(timer);
        const headersOut = translateHeaders(pairs, { target, prefix, rewritten: false, dropBody: false });
        withCookies(headersOut, sessionCookie, mirrorCookies);
        appendUniqueHeader(headersOut, "x-robots-tag", "noindex, nofollow, noarchive");
        appendUniqueHeader(headersOut, "cross-origin-resource-policy", "cross-origin");
        return { status, headers: headersOut, body: rawBytes.passthrough };
      }
      if (!rawBytes) return textResponse(413, "Response exceeds rewrite limit");

      const encoding = headerValue(pairs, "content-encoding").toLowerCase().trim();
      let decodedBytes = rawBytes;
      if (encoding && encoding !== "identity") {
        try {
          decodedBytes = await decodeBytes(rawBytes, encoding, rewriteLimit);
        } catch {
          const headersOut = translateHeaders(pairs, { target, prefix, rewritten: false, dropBody: false });
          withCookies(headersOut, sessionCookie, mirrorCookies);
          appendUniqueHeader(headersOut, "x-robots-tag", "noindex, nofollow, noarchive");
          appendUniqueHeader(headersOut, "cross-origin-resource-policy", "cross-origin");
          return { status, headers: headersOut, body: rawBytes };
        }
      }
      if (decodedBytes.length > rewriteLimit) return textResponse(413, "Response exceeds rewrite limit");

      const text = decodeText(decodedBytes, contentType, kind === "html");
      const output = await rewriteBody(kind, text, target, dest);
      let outputBytes = encoder.encode(output);
      const headersOut = translateHeaders(pairs, { target, prefix, rewritten: true, dropBody: true });
      let compressed = false;
      if (compressBytes && outputBytes.length > 1024 && /(?:^|,)\s*gzip\s*(?:[,;]|$)/i.test(headerText(headers, "accept-encoding"))) {
        try {
          const packed = await compressBytes(outputBytes);
          if (packed && packed.length < outputBytes.length) {
            outputBytes = packed;
            compressed = true;
          }
        } catch {}
      }
      if (compressed) {
        headersOut.push(["content-encoding", "gzip"]);
        const vary = headerValue(headersOut, "vary");
        appendUniqueHeader(headersOut, "vary", vary ? (/(?:^|,)\s*accept-encoding\s*(?:,|$)/i.test(vary) ? vary : vary + ", Accept-Encoding") : "Accept-Encoding");
      } else {
        for (let i = headersOut.length - 1; i >= 0; i--) if (headersOut[i][0] === "vary" && /^\s*accept-encoding\s*$/i.test(headersOut[i][1])) headersOut.splice(i, 1);
      }
      headersOut.push(["content-length", String(outputBytes.length)]);
      withCookies(headersOut, sessionCookie, mirrorCookies);
      appendUniqueHeader(headersOut, "x-robots-tag", "noindex, nofollow, noarchive");
      appendUniqueHeader(headersOut, "cross-origin-resource-policy", "cross-origin");
      return { status, headers: headersOut, body: outputBytes };
    } catch {
      return textResponse(timedOut ? 504 : 502, timedOut ? "Upstream request timed out" : "Unable to read upstream response");
    } finally {
      clearTimeout(timer);
      if (request.signal) request.signal.removeEventListener("abort", onAbort);
    }
  }

  async function handle(request) {
    const reqUrl = new URL(request.url);
    const pathname = reqUrl.pathname;
    const method = String(request.method || "GET").toUpperCase();
    const proxyOrigin = request.proxyOrigin || reqUrl.origin;
    const headers = request.headers || {};

    if (pathname === "/health" && (method === "GET" || method === "HEAD")) {
      return jsonResponse(200, { status: "ok", version: VERSION });
    }
    if (pathname === "/robots.txt" && (method === "GET" || method === "HEAD")) {
      return {
        status: 200,
        headers: [["content-type", "text/plain; charset=utf-8"], ["cache-control", "no-store"], ["x-robots-tag", "noindex, nofollow, noarchive"]],
        body: encoder.encode("User-agent: *\nDisallow: /\n")
      };
    }
    if (pathname === swPath && (method === "GET" || method === "HEAD")) {
      return responseFromWeb(serviceWorkerResponse({ prefix, mount, swPath }));
    }
    if (pathname === "/favicon.ico") return emptyResponse(204, [["cache-control", "public, max-age=3600"]]);
    if (pathname === "/api/icon" && (method === "GET" || method === "HEAD")) {
      const target = await validateTarget(reqUrl.searchParams.get("url"), validation);
      if (!target) return textResponse(403, "Target is not allowed");
      const icon = await cachedIcon(target.href);
      return jsonResponse(icon ? 200 : 404, icon
        ? { url: target.href, icon: "/favicon?url=" + encodeURIComponent(target.href) }
        : { url: target.href, icon: null },
        [["cache-control", "public, max-age=3600"]]);
    }
    if (pathname === "/favicon" && (method === "GET" || method === "HEAD")) {
      const target = await validateTarget(reqUrl.searchParams.get("url"), validation);
      if (!target) return textResponse(403, "Target is not allowed");
      const icon = await cachedIcon(target.href);
      if (!icon) return textResponse(404, "Website icon not found");
      return {
        status: 200,
        headers: [
          ["content-type", (String(icon.contentType).split(";")[0] || "application/octet-stream").trim()],
          ["cache-control", "public, max-age=3600"],
          ["x-robots-tag", "noindex, nofollow, noarchive"],
          ["access-control-allow-origin", "*"],
          ["content-length", String(icon.body.length)]
        ],
        body: icon.body
      };
    }
    if (pathname === cookieEndpoint && method === "POST") {
      const session = sessionFor(headers);
      let changed = false;
      try {
        const body = await readAll(request.body, 65536);
        if (body) {
          const data = JSON.parse(new TextDecoder().decode(body));
          const target = await validateTarget(data.url, validation);
          if (target && typeof data.cookie === "string") {
            jar.applyDocumentCookie(session.id, target, data.cookie);
            changed = true;
          }
        }
      } catch {}
      const extra = [];
      const cookie = sessionHeader(request, session);
      if (cookie) extra.push(["set-cookie", cookie]);
      return emptyResponse(changed ? 204 : 400, extra);
    }
    if (method === "OPTIONS") {
      return emptyResponse(204, [
        ["access-control-allow-origin", "*"],
        ["access-control-allow-methods", "GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS"],
        ["access-control-allow-headers", "*"],
        ["access-control-max-age", "86400"]
      ]);
    }
    if (pathname === wsPath) return textResponse(426, "Upgrade required");
    if (pathname === mount) {
      const session = sessionFor(headers);
      let rawTarget = reqUrl.searchParams.get("url");
      if (rawTarget) {
        rawTarget = normalizeAddress(normalizeTargetUrl(rawTarget));
      } else if (reqUrl.searchParams.has("q")) {
        const search = new URL("https://www.google.com/search");
        for (const [name, value] of reqUrl.searchParams) {
          if (name !== "url" && name !== "server") search.searchParams.append(name, value);
        }
        rawTarget = search.href;
      }
      if (!rawTarget) return textResponse(400, "Missing url parameter");
      return proxyRequest(request, reqUrl, rawTarget, session);
    }
    if (prefix !== "/" && pathname.startsWith(prefix)) {
      const session = sessionFor(headers);
      const raw = parseProxiedPath(pathname, reqUrl.search, prefix);
      if (!raw) return textResponse(400, "Invalid target URL");
      return proxyRequest(request, reqUrl, raw, session);
    }
    const session = sessionFor(headers);
    if (!session.isNew) {
      const referer = headerText(headers, "referer");
      let base = referer ? unproxyValue(referer, proxyOrigin, prefix, mount) : null;
      if (!base) base = jar.getLastPage(session.id);
      if (base) {
        let targetUrl;
        try {
          targetUrl = new URL(pathname + reqUrl.search, base);
        } catch {
          targetUrl = null;
        }
        if (targetUrl && (targetUrl.protocol === "http:" || targetUrl.protocol === "https:")) {
          const mode = headerText(headers, "sec-fetch-mode");
          if (mode === "navigate" && (method === "GET" || method === "HEAD")) {
            const extra = [["location", proxyHref(targetUrl.href, prefix)], ["cache-control", "no-store"], ["x-robots-tag", "noindex, nofollow, noarchive"]];
            const cookie = sessionHeader(request, session);
            if (cookie) extra.push(["set-cookie", cookie]);
            return emptyResponse(302, extra);
          }
          return proxyRequest(request, reqUrl, targetUrl.href, session);
        }
      }
    }
    return textResponse(404, "Not found");
  }

  handle.jar = jar;
  handle.mount = mount;
  handle.prefix = prefix;
  handle.swPath = swPath;
  handle.wsPath = wsPath;
  handle.validation = validation;
  handle.allowPrivate = allowPrivate;
  handle.adBlock = adBlock;
  handle.timeout = timeout;
  return handle;
}
