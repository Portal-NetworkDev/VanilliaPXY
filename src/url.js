export const DEFAULT_MOUNT = "/vanillia";

const SKIP_SCHEME = /^(?:#|data:|blob:|about:|javascript:|mailto:|tel:|sms:|magnet:|filesystem:|chrome:|chrome-extension:|moz-extension:|edge:|view-source:|ws:|wss:)/i;
const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const BARE_HOST = /^(?:(?:www|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i;
const FILE_SUFFIXES = new Set([
  "js", "mjs", "cjs", "css", "map", "json", "html", "htm", "xhtml", "xml", "txt",
  "png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "ico", "bmp", "wasm",
  "woff", "woff2", "ttf", "otf", "eot", "mp3", "mp4", "webm", "ogg", "wav", "flac",
  "pdf", "zip", "gz", "tar", "rar", "7z", "php", "asp", "aspx", "jsp"
]);

export function mountPath(endpoint) {
  if (!endpoint) return DEFAULT_MOUNT;
  try {
    const path = new URL(endpoint, "http://local").pathname.replace(/\/+$/, "");
    return path && path !== "/" ? path : DEFAULT_MOUNT;
  } catch {
    return DEFAULT_MOUNT;
  }
}

export function prefixFor(mount) {
  return mount.endsWith("/") ? mount : mount + "/";
}

function mountForPrefix(prefix) {
  if (!prefix) return DEFAULT_MOUNT;
  return prefix.length > 1 && prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
}

function decodeTargetPath(value) {
  const text = String(value ?? "");
  if (!/^https?%3a/i.test(text)) return text;
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function normalizeTargetUrl(value) {
  let text = decodeTargetPath(value);
  const match = /^(https?):\/(?!\/)/i.exec(text);
  if (match) text = match[1] + "://" + text.slice(match[0].length);
  return text;
}

export function proxyHref(value, prefix) {
  const text = String(value ?? "");
  const hashIndex = text.indexOf("#");
  const hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
  const target = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  return mountForPrefix(prefix) + "?url=" + encodeURIComponent(target) + hash;
}

export function proxyPathHref(value, prefix) {
  const text = String(value ?? "");
  const hashIndex = text.indexOf("#");
  const hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
  let base = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  const queryIndex = base.indexOf("?");
  const query = queryIndex >= 0 ? base.slice(queryIndex) : "";
  if (queryIndex >= 0) base = base.slice(0, queryIndex);
  return (prefix || "/vanillia/") + encodeURIComponent(base) + query + hash;
}

export function proxyFormValue(value, base, prefix) {
  const raw = String(value ?? "");
  const input = raw.trim();
  if (!input || input.charAt(0) === "#") {
    try {
      const resolved = new URL(input || base, base);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") return proxyPathHref(resolved.href, prefix);
    } catch {}
    return value;
  }
  if (SKIP_SCHEME.test(input)) return value;
  let candidate = input;
  if (!HAS_SCHEME.test(input) && !input.startsWith("/") && !input.startsWith("./") && !input.startsWith("../")) {
    if (bareHost(input)) candidate = "https://" + input;
  }
  try {
    const resolved = new URL(candidate, base);
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return value;
    return proxyPathHref(resolved.href, prefix);
  } catch {
    return value;
  }
}

function isProxiedPath(input, prefix) {
  if (!prefix || !input.startsWith(prefix)) return false;
  try {
    const url = new URL(input, "http://proxy.local");
    return url.pathname.startsWith(prefix) && isHttp(normalizeTargetUrl(url.pathname.slice(prefix.length)));
  } catch {
    return false;
  }
}

function isProxyQuery(input, mount) {
  if (!mount) return false;
  if (input !== mount && !input.startsWith(mount + "?")) return false;
  try {
    const url = new URL(input, "http://proxy.local");
    return url.pathname === mount && (url.searchParams.has("url") || url.searchParams.has("q"));
  } catch {
    return false;
  }
}

export function isHttp(value) {
  return /^https?:\/\//i.test(String(value ?? ""));
}

export function bareHost(value) {
  const input = String(value ?? "").trim();
  if (!BARE_HOST.test(input) || /\s/.test(input)) return false;
  const authority = input.split(/[/?#]/, 1)[0].split(":")[0].toLowerCase();
  const label = authority.slice(authority.lastIndexOf(".") + 1);
  return !FILE_SUFFIXES.has(label);
}

export function normalizeAddress(value) {
  const input = String(value ?? "").trim();
  return bareHost(input) ? "https://" + input : input;
}

export function isCaptchaResource(value, base) {
  try {
    const url = new URL(normalizeAddress(value), base);
    const host = url.hostname.toLowerCase();
    const googleHost = host === "google.com" || host.endsWith(".google.com");
    const recaptchaHost = host === "recaptcha.net" || host.endsWith(".recaptcha.net");
    const gstaticHost = host === "gstatic.com" || host.endsWith(".gstatic.com");
    if (url.protocol !== "https:") return false;
    const captchaPath = /\/(?:recaptcha|captcha|challenge)(?:\/|$)/i.test(url.pathname);
    const verifyKey = googleHost && /(?:^|[?&])(?:k|sitekey|render)=/i.test(url.search);
    return (googleHost || recaptchaHost || gstaticHost) && (captchaPath || verifyKey);
  } catch {
    return false;
  }
}

export function parseProxiedPath(pathname, search, prefix) {
  if (!prefix || !pathname.startsWith(prefix)) return null;
  const raw = normalizeTargetUrl(pathname.slice(prefix.length)) + (search || "");
  return isHttp(raw) ? raw : null;
}

export function proxyValue(value, base, prefix) {
  const raw = String(value ?? "");
  const input = raw.trim();
  if (!input || SKIP_SCHEME.test(input)) return value;
  const mount = mountForPrefix(prefix);
  if (isProxiedPath(input, prefix)) return input;
  if (isProxyQuery(input, mount)) return input;
  if (isCaptchaResource(input, base)) return value;
  let candidate = input;
  if (!HAS_SCHEME.test(input) && !input.startsWith("/") && !input.startsWith("./") && !input.startsWith("../") && !input.startsWith("?")) {
    if (bareHost(input)) candidate = "https://" + input;
  }
  let resolved;
  try {
    resolved = new URL(candidate, base);
  } catch {
    return value;
  }
  if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return value;
  if (isCaptchaResource(resolved.href, base)) return value;
  return proxyHref(resolved.href, prefix);
}

export function unproxyValue(value, origin, prefix, mount) {
  if (!value) return null;
  let url;
  try {
    url = new URL(value, origin + "/");
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (prefix && url.pathname.startsWith(prefix)) {
    const raw = normalizeTargetUrl(url.pathname.slice(prefix.length)) + url.search;
    if (isHttp(raw)) return raw;
  }
  if (mount && url.pathname === mount && url.searchParams.has("url")) {
    const raw = normalizeTargetUrl(url.searchParams.get("url"));
    if (isHttp(raw)) return raw + url.hash;
  }
  return null;
}

export function rewriteSrcset(value, base, prefix) {
  const input = String(value ?? "");
  const out = [];
  let index = 0;
  while (index < input.length) {
    while (index < input.length && /[\s,]/.test(input[index])) index++;
    if (index >= input.length) break;
    const start = index;
    while (index < input.length && !/\s/.test(input[index])) index++;
    let candidate = input.slice(start, index);
    const isData = /^data:/i.test(candidate);
    let closed = false;
    while (candidate.endsWith(",")) {
      candidate = candidate.slice(0, -1);
      closed = true;
    }
    if (!candidate) continue;
    if (isData && !closed) {
      const comma = candidate.indexOf(",");
      if (comma >= 0) candidate = candidate.slice(0, comma + 1) + candidate.slice(comma + 1);
    }
    let descriptor = "";
    if (!closed && index < input.length) {
      while (index < input.length && /[\s]/.test(input[index])) index++;
      const descriptorStart = index;
      while (index < input.length && input[index] !== ",") index++;
      descriptor = input.slice(descriptorStart, index).trim();
      if (input[index] === ",") index++;
    }
    const rewritten = isData || /^blob:|^about:/i.test(candidate) ? candidate : proxyValue(candidate, base, prefix);
    out.push(rewritten + (descriptor ? " " + descriptor : ""));
  }
  return out.join(", ");
}
