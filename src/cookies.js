export const SESSION_COOKIE = "__vanillia_sid";
export const MIRROR_MARKER = "__vp_";

const SECOND_LEVEL = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "net.uk", "ltd.uk", "plc.uk",
  "com.au", "net.au", "org.au", "edu.au", "gov.au", "id.au",
  "co.nz", "net.nz", "org.nz", "govt.nz", "ac.nz",
  "co.jp", "ne.jp", "or.jp", "ac.jp", "go.jp", "ed.jp",
  "com.br", "net.br", "org.br", "gov.br", "edu.br",
  "com.cn", "net.cn", "org.cn", "gov.cn", "edu.cn",
  "co.in", "net.in", "org.in", "gov.in", "ac.in", "edu.in",
  "com.mx", "org.mx", "gob.mx", "edu.mx",
  "com.tw", "org.tw", "net.tw", "edu.tw", "gov.tw",
  "co.kr", "or.kr", "ne.kr", "go.kr", "ac.kr",
  "com.sg", "org.sg", "net.sg", "edu.sg", "gov.sg",
  "com.hk", "org.hk", "net.hk", "edu.hk", "gov.hk",
  "com.tr", "org.tr", "net.tr", "gov.tr", "edu.tr",
  "co.za", "org.za", "net.za", "gov.za", "ac.za",
  "com.ar", "org.ar", "net.ar", "gov.ar", "edu.ar",
  "com.co", "org.co", "net.co", "gov.co", "edu.co",
  "com.pe", "org.pe", "net.pe", "gob.pe", "edu.pe",
  "com.ve", "org.ve", "net.ve", "gob.ve",
  "co.id", "or.id", "ac.id", "go.id", "web.id",
  "co.th", "or.th", "ac.th", "go.th", "in.th",
  "com.my", "org.my", "net.my", "edu.my", "gov.my",
  "com.ph", "org.ph", "net.ph", "edu.ph", "gov.ph",
  "com.vn", "org.vn", "net.vn", "edu.vn", "gov.vn",
  "co.il", "org.il", "net.il", "ac.il", "gov.il",
  "com.ua", "org.ua", "net.ua", "gov.ua", "edu.ua",
  "com.ru", "org.ru", "net.ru", "pp.ru",
  "com.pl", "org.pl", "net.pl", "edu.pl", "gov.pl",
  "co.ke", "or.ke", "ac.ke", "go.ke",
  "com.ng", "org.ng", "net.ng", "edu.ng", "gov.ng",
  "com.eg", "org.eg", "net.eg", "edu.eg", "gov.eg",
  "com.sa", "org.sa", "net.sa", "edu.sa", "gov.sa",
  "com.pk", "org.pk", "net.pk", "edu.pk", "gov.pk",
  "com.bd", "org.bd", "net.bd", "edu.bd", "gov.bd",
  "com.np", "org.np", "net.np", "edu.np", "gov.np",
  "com.lk", "org.lk", "net.lk", "edu.lk", "gov.lk",
  "co.zw", "org.zw", "ac.zw", "gov.zw",
  "github.io", "gitlab.io", "netlify.app", "vercel.app", "pages.dev", "workers.dev",
  "herokuapp.com", "appspot.com", "blogspot.com", "cloudfront.net", "azurewebsites.net",
  "onrender.com", "fly.dev", "web.app", "firebaseapp.com", "surge.sh", "now.sh",
  "glitch.me", "repl.co", "streamlit.app", "railway.app"
]);

const DEFAULT_PATH = "/";

function defaultPath(pathname) {
  if (!pathname || pathname[0] !== "/") return DEFAULT_PATH;
  const index = pathname.lastIndexOf("/");
  if (index <= 0) return DEFAULT_PATH;
  return pathname.slice(0, index);
}

function domainMatches(host, domain) {
  return host === domain || host.endsWith("." + domain);
}

function validDomainAttribute(host, requested) {
  if (!requested || requested.includes("..") || !/^[a-z0-9.-]+$/.test(requested)) return null;
  if (!requested.includes(".") || SECOND_LEVEL.has(requested)) return null;
  if (IPV4.test(host) || host.includes(":")) return null;
  return domainMatches(host, requested) ? requested : null;
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function parseSetCookie(header, requestUrl) {
  const parts = String(header).split(";");
  const pair = parts.shift() ?? "";
  const equals = pair.indexOf("=");
  if (equals <= 0) return null;
  const name = pair.slice(0, equals).trim();
  const value = pair.slice(equals + 1).trim();
  if (!name || /[\s;,]/.test(name)) return null;
  const host = requestUrl.hostname.toLowerCase().replace(/\.$/, "");
  let domain = null;
  let path = null;
  let expires = Infinity;
  let maxAge = null;
  let expiresAttribute = null;
  let secure = false;
  let httpOnly = false;
  let sameSite = "lax";
  for (const part of parts) {
    const index = part.indexOf("=");
    const key = (index < 0 ? part : part.slice(0, index)).trim().toLowerCase();
    const val = index < 0 ? "" : part.slice(index + 1).trim();
    if (key === "domain") {
      const requested = val.toLowerCase().replace(/^\./, "").replace(/\.$/, "");
      domain = validDomainAttribute(host, requested);
    } else if (key === "path") {
      if (val.startsWith("/")) path = val;
    } else if (key === "expires") {
      const parsed = Date.parse(val);
      if (Number.isFinite(parsed)) expiresAttribute = parsed;
    } else if (key === "max-age") {
      const seconds = Number(val);
      if (Number.isFinite(seconds)) maxAge = seconds;
    } else if (key === "secure") {
      secure = true;
    } else if (key === "httponly") {
      httpOnly = true;
    } else if (key === "samesite") {
      const mode = val.toLowerCase();
      if (mode === "strict" || mode === "none" || mode === "lax") sameSite = mode;
    }
  }
  if (maxAge !== null) expires = maxAge <= 0 ? 0 : Date.now() + maxAge * 1000;
  else if (expiresAttribute !== null) expires = expiresAttribute;
  return {
    name,
    value,
    domain: domain || host,
    hostOnly: !domain,
    path: path || defaultPath(requestUrl.pathname),
    expires,
    secure,
    httpOnly,
    sameSite,
    created: Date.now()
  };
}

function pathMatches(requestPath, cookiePath) {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  if (cookiePath.endsWith("/")) return true;
  return requestPath.charAt(cookiePath.length) === "/";
}

function cookieKey(cookie) {
  return cookie.domain + "\n" + cookie.path + "\n" + cookie.name;
}

function parseCookieHeader(header) {
  const pairs = [];
  if (!header) return pairs;
  for (const piece of String(header).split(";")) {
    const equals = piece.indexOf("=");
    if (equals <= 0) continue;
    const name = piece.slice(0, equals).trim();
    const value = piece.slice(equals + 1).trim();
    if (!name) continue;
    pairs.push({ name, value });
  }
  return pairs;
}

export class CookieJar {
  constructor({ maxSessions = 4000, maxCookies = 800, sessionTtl = 30 * 24 * 3600 * 1000 } = {}) {
    this.maxSessions = maxSessions;
    this.maxCookies = maxCookies;
    this.sessionTtl = sessionTtl;
    this.sessions = new Map();
    this.operations = 0;
  }

  session(id) {
    let entry = this.sessions.get(id);
    if (!entry) {
      entry = { cookies: new Map(), lastPage: null, touched: Date.now() };
      this.sessions.set(id, entry);
    } else {
      entry.touched = Date.now();
      this.sessions.delete(id);
      this.sessions.set(id, entry);
    }
    if (++this.operations % 256 === 0) this.sweep();
    return entry;
  }

  sweep() {
    const now = Date.now();
    for (const [id, entry] of this.sessions) {
      if (now - entry.touched > this.sessionTtl) this.sessions.delete(id);
    }
    while (this.sessions.size > this.maxSessions) {
      const oldest = this.sessions.keys().next().value;
      this.sessions.delete(oldest);
    }
  }

  setLastPage(id, url) {
    const entry = this.session(id);
    entry.lastPage = url;
  }

  getLastPage(id) {
    const entry = this.sessions.get(id);
    return entry ? entry.lastPage : null;
  }

  store(id, requestUrl, setCookieHeaders) {
    if (!setCookieHeaders || !setCookieHeaders.length) return [];
    const entry = this.session(id);
    const mirrors = [];
    const now = Date.now();
    for (const header of setCookieHeaders) {
      const cookie = parseSetCookie(header, requestUrl);
      if (!cookie) continue;
      const key = cookieKey(cookie);
      if (cookie.expires <= now) {
        entry.cookies.delete(key);
      } else {
        entry.cookies.set(key, cookie);
        if (entry.cookies.size > this.maxCookies) {
          const oldestKey = entry.cookies.keys().next().value;
          entry.cookies.delete(oldestKey);
        }
      }
      mirrors.push(this.mirrorCookie(cookie, now));
    }
    return mirrors;
  }

  mirrorCookie(cookie, now) {
    const scopedName = cookie.name + MIRROR_MARKER + cookie.domain;
    let line = scopedName + "=" + cookie.value + "; Path=/; SameSite=Lax";
    if (cookie.httpOnly) line += "; HttpOnly";
    if (cookie.secure || /^__(?:Secure|Host)-/i.test(cookie.name)) line += "; Secure";
    if (Number.isFinite(cookie.expires)) {
      const remaining = Math.floor((cookie.expires - now) / 1000);
      line += "; Max-Age=" + (remaining > 0 ? Math.min(remaining, 34560000) : 0);
    }
    return line;
  }

  visibleCookies(id, url) {
    const entry = this.sessions.get(id);
    if (!entry) return [];
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const path = url.pathname || "/";
    const secure = url.protocol === "https:";
    const now = Date.now();
    const matched = [];
    for (const [key, cookie] of entry.cookies) {
      if (cookie.expires <= now) {
        entry.cookies.delete(key);
        continue;
      }
      if (cookie.hostOnly ? host !== cookie.domain : !domainMatches(host, cookie.domain)) continue;
      if (!pathMatches(path, cookie.path)) continue;
      if (cookie.secure && !secure) continue;
      matched.push(cookie);
    }
    matched.sort((a, b) => b.path.length - a.path.length || a.created - b.created);
    return matched;
  }

  cookieHeader(id, url, browserCookieHeader) {
    const jarCookies = this.visibleCookies(id, url);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const merged = new Map();
    for (const cookie of jarCookies) {
      if (!merged.has(cookie.name)) merged.set(cookie.name, cookie.value);
    }
    for (const pair of parseCookieHeader(browserCookieHeader)) {
      if (pair.name === SESSION_COOKIE) continue;
      const marker = pair.name.lastIndexOf(MIRROR_MARKER);
      if (marker <= 0) continue;
      const scope = pair.name.slice(marker + MIRROR_MARKER.length).toLowerCase();
      if (SECOND_LEVEL.has(scope)) continue;
      if (!scope.includes(".") && host !== scope) continue;
      if (!domainMatches(host, scope)) continue;
      merged.set(pair.name.slice(0, marker), pair.value);
    }
    return [...merged.entries()].map(([name, value]) => name + "=" + value).join("; ");
  }

  applyDocumentCookie(id, url, rawCookie) {
    const entry = this.session(id);
    const now = Date.now();
    const cookie = parseSetCookieForScript(rawCookie, url);
    if (!cookie) return;
    const key = cookieKey(cookie);
    if (cookie.expires <= now) entry.cookies.delete(key);
    else {
      entry.cookies.set(key, cookie);
      if (entry.cookies.size > this.maxCookies) entry.cookies.delete(entry.cookies.keys().next().value);
    }
  }
}

function parseSetCookieForScript(raw, url) {
  const parts = String(raw).split(";");
  const pair = parts.shift() ?? "";
  const equals = pair.indexOf("=");
  if (equals <= 0) return null;
  const name = pair.slice(0, equals).trim();
  const value = pair.slice(equals + 1).trim();
  if (!name) return null;
  let path = defaultPath(url.pathname);
  let expires = Infinity;
  let expiresAttribute = null;
  let maxAge = null;
  let secure = false;
  let httpOnly = false;
  let sameSite = "lax";
  for (const part of parts) {
    const index = part.indexOf("=");
    const key = (index < 0 ? part : part.slice(0, index)).trim().toLowerCase();
    const val = index < 0 ? "" : part.slice(index + 1).trim();
    if (key === "path" && val.startsWith("/")) path = val;
    else if (key === "expires") {
      const parsed = Date.parse(val);
      if (Number.isFinite(parsed)) expiresAttribute = parsed;
    } else if (key === "max-age") {
      const seconds = Number(val);
      if (Number.isFinite(seconds)) maxAge = seconds;
    } else if (key === "secure") secure = true;
    else if (key === "httponly") httpOnly = true;
    else if (key === "samesite" && ["lax", "strict", "none"].includes(val.toLowerCase())) sameSite = val.toLowerCase();
  }
  if (maxAge !== null) expires = maxAge <= 0 ? 0 : Date.now() + maxAge * 1000;
  else if (expiresAttribute !== null) expires = expiresAttribute;
  return {
    name,
    value,
    domain: url.hostname.toLowerCase().replace(/\.$/, ""),
    hostOnly: true,
    path,
    expires,
    secure,
    httpOnly,
    sameSite,
    created: Date.now()
  };
}

export function sessionFromCookieHeader(header) {
  for (const pair of parseCookieHeader(header)) {
    if (pair.name === SESSION_COOKIE && /^[a-z0-9-]{16,64}$/i.test(pair.value)) return pair.value;
  }
  return null;
}

export function sessionCookieHeader(id, secure) {
  return SESSION_COOKIE + "=" + id + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000" + (secure ? "; Secure" : "");
}

