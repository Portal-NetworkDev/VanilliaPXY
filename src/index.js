import http from "node:http";
import dns from "node:dns/promises";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { request as undiciRequest } from "undici";
import { WebSocketServer, WebSocket } from "ws";
import { server as wisp } from "@mercuryworkshop/wisp-js/server";
import { createProxy } from "./core.js";
import { CookieJar, sessionFromCookieHeader } from "./cookies.js";
import { buildUpstreamHeaders } from "./headers.js";
import { validateTarget } from "./policy.js";
import { isAdUrl, adblockEnabled } from "./adblock.js";

const timeout = Number(process.env.UPSTREAM_TIMEOUT) || 30000;
const maxRewriteSize = Number(process.env.MAX_REWRITE_SIZE) || 64 * 1024 * 1024;
const maxHeaderSize = Number(process.env.MAX_HEADER_SIZE) || 32768;
const maxWebSocketPayload = Number(process.env.MAX_WS_PAYLOAD) || 16 * 1024 * 1024;
const allowPrivate = process.env.ALLOW_PRIVATE_TARGETS === "true";
const rewriteEnabled = process.env.REWRITE !== "false";
const adBlockEnabled = adblockEnabled(process.env);
const endpoint = process.env.PROXY_ENDPOINT || "/vanillia?url=";
const wispPath = process.env.WISP_PATH || "/wisp/";

wisp.options.allow_private_ips = allowPrivate;
wisp.options.allow_loopback_ips = allowPrivate;

const gunzip = promisify(zlib.gunzip);
const inflate = promisify(zlib.inflate);
const inflateRaw = promisify(zlib.inflateRaw);
const brotliDecompress = promisify(zlib.brotliDecompress);
const gzip = promisify(zlib.gzip);
const zstdDecompress = typeof zlib.zstdDecompress === "function" ? promisify(zlib.zstdDecompress) : null;

async function decodeBody(bytes, encoding, limit) {
  const options = Number.isFinite(limit) && limit > 0 ? { maxOutputLength: limit } : null;
  const run = fn => options ? fn(bytes, options) : fn(bytes);
  const value = String(encoding).toLowerCase().trim();
  if (value === "gzip" || value === "x-gzip") return new Uint8Array(await run(gunzip));
  if (value === "deflate") {
    try {
      return new Uint8Array(await run(inflate));
    } catch {
      return new Uint8Array(await run(inflateRaw));
    }
  }
  if (value === "br") return new Uint8Array(await run(brotliDecompress));
  if (value === "zstd" && zstdDecompress) return new Uint8Array(await run(zstdDecompress));
  throw new Error("Unsupported encoding");
}

async function compressBody(bytes) {
  return new Uint8Array(await gzip(bytes, { level: 6 }));
}

async function lookup(host) {
  const records = await dns.lookup(host, { all: true, verbatim: true });
  return records.map(record => record.address);
}

function pairsFromHeaders(headers) {
  const pairs = [];
  for (const key of Object.keys(headers)) {
    const value = headers[key];
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) pairs.push([key.toLowerCase(), String(item)]);
    } else {
      pairs.push([key.toLowerCase(), String(value)]);
    }
  }
  return pairs;
}

async function upstream(url, { method, headers, body, signal }) {
  const response = await undiciRequest(url, {
    method,
    headers,
    body: body || undefined,
    signal,
    maxRedirections: 0,
    headersTimeout: timeout,
    bodyTimeout: timeout
  });
  return {
    status: response.statusCode,
    headers: pairsFromHeaders(response.headers),
    body: response.body
  };
}

const jar = new CookieJar();
const proxy = createProxy({
  jar,
  upstream,
  decode: decodeBody,
  compress: compressBody,
  lookup,
  allowPrivate,
  rewrite: rewriteEnabled,
  adBlock: adBlockEnabled,
  timeout,
  maxRewriteSize,
  endpoint,
  swPath: "/service-worker.js",
  wsPath: "/ws"
});

const mount = proxy.mount;
const prefix = proxy.prefix;
const validation = proxy.validation;

function configuredUserAgent(headers) {
  const raw = String(headers.cookie || "");
  for (const part of raw.split(";")) {
    const index = part.indexOf("=");
    if (index < 0 || part.slice(0, index).trim() !== "alasis_ua") continue;
    try {
      const value = decodeURIComponent(part.slice(index + 1).trim());
      return value.length <= 512 && !/[\\r\\n\\0]/.test(value) ? value : "";
    } catch { return ""; }
  }
  return "";
}

function normalizeHeaders(nodeHeaders) {
  const headers = {};
  for (const key of Object.keys(nodeHeaders)) {
    const value = nodeHeaders[key];
    if (value == null) continue;
    headers[key.toLowerCase()] = value;
  }
  return headers;
}

async function handleRequest(req, res) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
  const protocol = forwardedProto === "https" || req.socket.encrypted ? "https" : "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0].trim();
  const proxyOrigin = protocol + "://" + host;
  const method = String(req.method || "GET").toUpperCase();
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on("close", onClose);
  req.on("aborted", () => controller.abort());

  let response;
  try {
    response = await proxy({
      url: proxyOrigin + req.url,
      method,
      headers: normalizeHeaders(req.headers),
      body: method === "GET" || method === "HEAD" ? null : req,
      signal: controller.signal,
      proxyOrigin
    });
  } catch {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end("Unable to reach upstream");
    } else {
      res.destroy();
    }
    res.off("close", onClose);
    return;
  }

  if (res.destroyed) {
    res.off("close", onClose);
    return;
  }

  try {
    const flat = [];
    for (const [name, value] of response.headers) flat.push(name, String(value));
    res.writeHead(response.status, flat);
    const body = response.body;
    if (method === "HEAD" || response.status === 204 || response.status === 304 || !body) {
      res.end();
      return;
    }
    if (body instanceof Uint8Array) {
      res.end(Buffer.from(body));
      return;
    }
    for await (const chunk of body) {
      if (res.destroyed) {
        if (typeof body.destroy === "function") body.destroy();
        break;
      }
      if (!res.write(chunk)) {
        await new Promise(resolve => {
          const done = () => {
            res.off("drain", done);
            res.off("close", done);
            resolve();
          };
          res.on("drain", done);
          res.on("close", done);
        });
      }
    }
    if (!res.writableEnded) res.end();
  } catch {
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end("Unable to reach upstream");
    } else {
      res.destroy();
    }
  } finally {
    res.off("close", onClose);
  }
}

const server = http.createServer({ maxHeaderSize }, (req, res) => {
  handleRequest(req, res);
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: maxWebSocketPayload,
  handleProtocols(protocols, request) {
    const wanted = request.__vpxProtocol;
    if (wanted && protocols.has(wanted)) return wanted;
    return false;
  }
});

function rejectUpgrade(socket, status, message) {
  try {
    socket.write("HTTP/1.1 " + status + " " + message + "\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
  } catch {}
  socket.destroy();
}

async function handleWebSocket(req, socket, head) {
  let requestUrl;
  try {
    requestUrl = new URL(req.url, "http://localhost");
  } catch {
    return rejectUpgrade(socket, 400, "Bad Request");
  }
  const rawTarget = requestUrl.searchParams.get("url");
  if (adBlockEnabled) {
    let adTarget = null;
    try {
      adTarget = new URL(rawTarget);
    } catch {}
    if (adTarget && isAdUrl(adTarget)) return rejectUpgrade(socket, 403, "Forbidden");
  }
  const target = await validateTarget(rawTarget, validation);
  if (!target) return rejectUpgrade(socket, 403, "Forbidden");

  const httpTarget = new URL(target.href);
  const wsTarget = new URL(target.href);
  wsTarget.protocol = httpTarget.protocol === "https:" ? "wss:" : "ws:";

  const rawCookie = String(req.headers.cookie || "");
  let sessionId = sessionFromCookieHeader(rawCookie);
  if (!sessionId) sessionId = randomUUID();
  const cookie = jar.cookieHeader(sessionId, httpTarget, rawCookie);
  const protocol = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase() === "https" ? "https" : "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost").split(",")[0].trim();
  const proxyOrigin = protocol + "://" + host;
  const upstreamHeaders = buildUpstreamHeaders(normalizeHeaders(req.headers), httpTarget, { cookie, proxyOrigin, prefix, mount });
  const forcedUserAgent = configuredUserAgent(req.headers);
  if (forcedUserAgent) upstreamHeaders["user-agent"] = forcedUserAgent;
  for (const key of Object.keys(upstreamHeaders)) if (key.startsWith("sec-websocket-")) delete upstreamHeaders[key];

  const protocolHeader = req.headers["sec-websocket-protocol"];
  const protocols = protocolHeader ? String(protocolHeader).split(",").map(item => item.trim()).filter(Boolean) : [];
  const clientOptions = { headers: upstreamHeaders, handshakeTimeout: timeout, maxPayload: maxWebSocketPayload };
  const upstreamSocket = protocols.length
    ? new WebSocket(wsTarget, protocols, clientOptions)
    : new WebSocket(wsTarget, clientOptions);

  let opened = false;
  let closed = false;
  const timer = setTimeout(() => {
    if (!opened) {
      upstreamSocket.terminate();
      rejectUpgrade(socket, 504, "Gateway Timeout");
    }
  }, timeout);

  upstreamSocket.on("open", () => {
    if (opened) return;
    opened = true;
    clearTimeout(timer);
    if (socket.destroyed) {
      upstreamSocket.close();
      return;
    }
    req.__vpxProtocol = upstreamSocket.protocol || "";
    wss.handleUpgrade(req, socket, head, client => {
      const sendClose = (code, reason) => {
        if (closed) return;
        closed = true;
        let safeCode = Number(code) || 1000;
        if (safeCode === 1005 || safeCode === 1006 || safeCode < 1000 || safeCode >= 5000) safeCode = 1000;
        const text = reason ? String(reason).slice(0, 120) : "";
        if (client.readyState === WebSocket.OPEN) client.close(safeCode, text);
        else client.terminate();
        if (upstreamSocket.readyState === WebSocket.OPEN) upstreamSocket.close(safeCode, text);
        else if (upstreamSocket.readyState !== WebSocket.CLOSED) upstreamSocket.terminate();
      };
      client.on("message", (data, isBinary) => {
        if (upstreamSocket.readyState === WebSocket.OPEN) upstreamSocket.send(data, { binary: isBinary });
      });
      upstreamSocket.on("message", (data, isBinary) => {
        if (client.readyState === WebSocket.OPEN) client.send(data, { binary: isBinary });
      });
      client.on("close", (code, reason) => sendClose(code, reason));
      upstreamSocket.on("close", (code, reason) => sendClose(code, reason));
      client.on("error", () => sendClose(1011, ""));
      upstreamSocket.on("error", () => sendClose(1011, ""));
    });
  });

  const failUpstream = () => {
    if (opened) return;
    opened = true;
    clearTimeout(timer);
    rejectUpgrade(socket, 502, "Bad Gateway");
  };
  upstreamSocket.on("unexpected-response", (request, response) => {
    response.destroy();
    failUpstream();
  });
  upstreamSocket.on("error", failUpstream);
  upstreamSocket.on("close", failUpstream);
}

server.on("upgrade", (req, socket, head) => {
  let pathname;
  try {
    pathname = new URL(req.url, "http://localhost").pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname === wispPath) {
    req.url = wispPath;
    wisp.routeRequest(req, socket, head);
    return;
  }
  if (pathname === "/ws") {
    handleWebSocket(req, socket, head).catch(() => rejectUpgrade(socket, 500, "Internal Server Error"));
    return;
  }
  socket.destroy();
});

server.headersTimeout = timeout + 5000;
server.requestTimeout = 0;
server.keepAliveTimeout = 65000;

export { server, handleRequest };
