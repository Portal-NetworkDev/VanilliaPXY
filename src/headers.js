import { proxyValue, unproxyValue, proxyHref } from "./url.js";

const HOP_BY_HOP = new Set([
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "proxy-connection", "te", "trailer", "transfer-encoding", "upgrade"
]);

const REQUEST_STRIP = new Set([
  "host", "cookie", "referer", "origin", "accept-encoding", "content-length",
  "forwarded", "via", "x-real-ip", "true-client-ip", "x-client-ip",
  "x-cluster-client-ip", "cdn-loop", "sec-fetch-site", "proxy-connection",
  "x-invocation-id"
]);

const REQUEST_STRIP_PREFIXES = [
  "x-vercel-", "x-forwarded-", "x-invoke-", "x-matched-", "x-now-", "x-zeit-",
  "x-nf-", "x-netlify-", "cf-", "fastly-", "x-amz-cf-"
];

function isPlatformHeader(name) {
  for (const prefix of REQUEST_STRIP_PREFIXES) if (name.startsWith(prefix)) return true;
  return false;
}

const RESPONSE_STRIP = new Set([
  "clear-site-data", "strict-transport-security", "public-key-pins",
  "public-key-pins-report-only", "alt-svc", "nel", "report-to",
  "reporting-endpoints", "expect-ct", "timing-allow-origin",
  "cross-origin-opener-policy", "cross-origin-embedder-policy",
  "cross-origin-opener-policy-report-only", "origin-agent-cluster",
  "x-frame-options", "referrer-policy", "x-xss-protection",
  "content-security-policy", "content-security-policy-report-only",
  "content-security-policy-report-to", "permissions-policy",
  "feature-policy", "access-control-allow-origin", "access-control-allow-credentials",
  "access-control-allow-headers", "access-control-allow-methods",
  "access-control-expose-headers", "access-control-max-age",
  "access-control-request-headers", "access-control-request-method"
]);

const CACHE_HEADERS = new Set(["cache-control", "expires", "etag", "last-modified", "age", "pragma"]);

const SECOND_LEVEL = new Set(["co.uk", "org.uk", "ac.uk", "gov.uk", "com.au", "net.au", "org.au", "co.nz", "co.jp", "co.in", "com.br", "com.cn", "com.mx", "com.tw", "co.kr", "com.sg", "com.hk", "com.tr", "co.za", "github.io", "gitlab.io", "netlify.app", "vercel.app", "pages.dev", "workers.dev", "herokuapp.com", "appspot.com", "blogspot.com", "cloudfront.net", "azurewebsites.net", "onrender.com", "fly.dev", "web.app", "firebaseapp.com", "surge.sh", "now.sh", "glitch.me", "repl.co", "streamlit.app", "railway.app"]);

export function headerText(headers, name) {
  const value = headers[name];
  if (value == null) return "";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

function connectionTokens(headers) {
  const tokens = new Set();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === "connection") {
      for (const token of headerText(headers, key).split(",")) {
        const trimmed = token.trim().toLowerCase();
        if (trimmed) tokens.add(trimmed);
      }
    }
  }
  return tokens;
}

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function siteKey(hostname) {
  if (/^[\d.]+$/.test(hostname) || hostname.includes(":")) return hostname;
  const labels = String(hostname).toLowerCase().split(".").filter(Boolean);
  if (labels.length <= 2) return labels.join(".");
  const lastTwo = labels.slice(-2).join(".");
  if (SECOND_LEVEL.has(lastTwo) && labels.length >= 3) return labels.slice(-3).join(".");
  return lastTwo;
}

function fetchSite(refererOrigin, targetOrigin) {
  if (!refererOrigin) return "none";
  try {
    if (refererOrigin === targetOrigin) return "same-origin";
    if (siteKey(new URL(refererOrigin).hostname) === siteKey(new URL(targetOrigin).hostname)) return "same-site";
  } catch {}
  return "cross-site";
}

export function buildUpstreamHeaders(incoming, target, { cookie = "", proxyOrigin = "", prefix = "", mount = "", pageUrl = "" } = {}) {
  const result = {};
  const drop = connectionTokens(incoming);
  for (const [rawName, rawValue] of Object.entries(incoming)) {
    if (rawValue == null) continue;
    const name = rawName.toLowerCase();
    if (HOP_BY_HOP.has(name) || drop.has(name) || REQUEST_STRIP.has(name) || isPlatformHeader(name)) continue;
    if (name === "accept-encoding") continue;
    result[name] = Array.isArray(rawValue) ? rawValue.join(", ") : String(rawValue);
  }

  const rawReferer = headerText(incoming, "referer");
  const upstreamReferer = rawReferer ? unproxyValue(rawReferer, proxyOrigin, prefix, mount) : null;
  const rawOrigin = headerText(incoming, "origin");
  const pageOrigin = upstreamReferer ? originOf(upstreamReferer) : pageUrl ? originOf(pageUrl) : null;
  if (upstreamReferer) {
    const refererOrigin = originOf(upstreamReferer);
    result.referer = refererOrigin && refererOrigin !== target.origin ? refererOrigin + "/" : upstreamReferer;
  }
  if (rawOrigin) result.origin = pageOrigin || target.origin;

  const destination = headerText(incoming, "sec-fetch-dest");
  if (destination) result["sec-fetch-dest"] = destination;
  const mode = headerText(incoming, "sec-fetch-mode");
  if (mode) result["sec-fetch-mode"] = mode;
  const user = headerText(incoming, "sec-fetch-user");
  if (user) result["sec-fetch-user"] = user;
  const site = headerText(incoming, "sec-fetch-site");
  if (pageOrigin && (upstreamReferer || rawOrigin)) result["sec-fetch-site"] = fetchSite(pageOrigin, target.origin);
  else if (site) result["sec-fetch-site"] = mode === "navigate" ? "none" : site;
  if (result.authorization && mode === "navigate" && pageOrigin && pageOrigin !== target.origin) delete result.authorization;

  result["accept-encoding"] = "gzip, deflate, br";
  if (cookie) result.cookie = cookie;
  return result;
}

export function rewriteLocation(value, base, prefix) {
  if (!value) return value;
  try {
    const resolved = new URL(value, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return value;
    return proxyHref(resolved.href, prefix);
  } catch {
    return value;
  }
}

export function rewriteRefresh(value, base, prefix) {
  if (!value) return value;
  const match = String(value).match(/^(\s*[\d.]+\s*[;,]\s*url\s*=\s*)(['"]?)(.*?)(\2)\s*$/i);
  if (!match) return value;
  const target = match[3].trim();
  if (!target) return value;
  const rewritten = proxyValue(target, base, prefix);
  return match[1] + match[2] + rewritten + match[4];
}

export function rewriteLinkHeader(value, base, prefix) {
  return String(value).replace(/<([^<>]*)>/g, (match, url) => {
    const rewritten = proxyValue(url, base, prefix);
    return "<" + rewritten + ">";
  });
}

export function filterResponseHeaders(pairs, { rewritten = false } = {}) {
  const dropTokens = new Set();
  for (const [name, value] of pairs) {
    if (name === "connection") {
      for (const token of String(value).split(",")) {
        const trimmed = token.trim().toLowerCase();
        if (trimmed) dropTokens.add(trimmed);
      }
    }
  }
  const out = [];
  for (const [name, value] of pairs) {
    if (HOP_BY_HOP.has(name) || dropTokens.has(name) || RESPONSE_STRIP.has(name)) continue;
    if (name === "set-cookie") continue;
    if (rewritten && CACHE_HEADERS.has(name)) continue;
    out.push([name, value]);
  }
  if (rewritten) out.push(["cache-control", "no-cache"]);
  return out;
}

