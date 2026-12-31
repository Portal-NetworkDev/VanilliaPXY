const pageRuntimeBody = String.raw`
var marker = Symbol.for("VanilliaPXY.runtime");
if (globalThis[marker]) return;
globalThis[marker] = true;
var nativeFetch = typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null;
var nativeXhrOpen = XMLHttpRequest.prototype.open;
var nativeSendBeacon = navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null;
var nativeWindowOpen = typeof globalThis.open === "function" ? globalThis.open.bind(globalThis) : null;
var nativeWindowPostMessage = typeof globalThis.postMessage === "function" ? globalThis.postMessage : null;
var origin = location.origin;
var prefix = cfg.prefix;
var mount = cfg.mount;
var markerName = "__vp_";
var SKIP = /^(?:#|data:|blob:|about:|javascript:|mailto:|tel:|sms:|magnet:|filesystem:|ws:|wss:)/i;
var HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
var BARE_HOST = /^(?:(?:www|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i;
var FILE_SUFFIXES = { js: 1, mjs: 1, cjs: 1, css: 1, map: 1, json: 1, html: 1, htm: 1, xml: 1, txt: 1, png: 1, jpg: 1, jpeg: 1, gif: 1, svg: 1, webp: 1, avif: 1, ico: 1, wasm: 1, woff: 1, woff2: 1, ttf: 1, otf: 1, eot: 1, mp3: 1, mp4: 1, webm: 1, ogg: 1, wav: 1, pdf: 1, zip: 1, php: 1, asp: 1, aspx: 1, jsp: 1 };
var SECOND_LEVEL = { "co.uk": 1, "org.uk": 1, "ac.uk": 1, "gov.uk": 1, "com.au": 1, "net.au": 1, "org.au": 1, "co.nz": 1, "co.jp": 1, "co.in": 1, "com.br": 1, "com.cn": 1, "com.mx": 1, "com.tw": 1, "co.kr": 1, "com.sg": 1, "com.hk": 1, "com.tr": 1, "co.za": 1, "github.io": 1, "gitlab.io": 1, "netlify.app": 1, "vercel.app": 1, "pages.dev": 1, "workers.dev": 1, "herokuapp.com": 1, "appspot.com": 1, "blogspot.com": 1, "cloudfront.net": 1, "azurewebsites.net": 1, "onrender.com": 1, "fly.dev": 1, "web.app": 1, "firebaseapp.com": 1, "surge.sh": 1, "now.sh": 1, "glitch.me": 1, "repl.co": 1, "streamlit.app": 1, "railway.app": 1 };

function decodeEntities(value) {
  return String(value == null ? "" : value)
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, function(m, code) { var n = parseInt(code, 16); return isFinite(n) && n > 0 && n <= 1114111 ? String.fromCodePoint(n) : m; })
    .replace(/&#(\d+);/g, function(m, code) { var n = Number(code); return isFinite(n) && n > 0 && n <= 1114111 ? String.fromCodePoint(n) : m; });
}

function escapeAttr(value, quote) {
  var out = String(value == null ? "" : value).replace(/&/g, "&amp;");
  return quote === "'" ? out.replace(/'/g, "&#39;") : out.replace(/"/g, "&quot;");
}

function bareHost(value) {
  var input = String(value).trim();
  if (!BARE_HOST.test(input) || /\s/.test(input)) return false;
  var authority = input.split(/[\/?#]/, 1)[0].split(":")[0].toLowerCase();
  var label = authority.slice(authority.lastIndexOf(".") + 1);
  return !FILE_SUFFIXES[label];
}

function normalizeTarget(value) {
  var text = String(value == null ? "" : value);
  if (/^https?%3a/i.test(text)) {
    try { text = decodeURIComponent(text); } catch (e) {}
  }
  var match = /^(https?):\/(?!\/)/i.exec(text);
  if (match) text = match[1] + "://" + text.slice(match[0].length);
  return text;
}

function proxyUrl(href) {
  var text = String(href == null ? "" : href);
  var hashIndex = text.indexOf("#");
  var hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
  var target = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  return mount + "?url=" + encodeURIComponent(target) + hash;
}

function proxyPathUrl(href) {
  var text = String(href == null ? "" : href);
  var hashIndex = text.indexOf("#");
  var hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
  var rest = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  var queryIndex = rest.indexOf("?");
  var query = queryIndex >= 0 ? rest.slice(queryIndex) : "";
  if (queryIndex >= 0) rest = rest.slice(0, queryIndex);
  return prefix + encodeURIComponent(rest) + query + hash;
}

function isProxyQuery(value) {
  if (!mount) return false;
  var relative = value === mount || value.indexOf(mount + "?") === 0;
  var absolute = value === origin + mount || value.indexOf(origin + mount + "?") === 0;
  if (!relative && !absolute) return false;
  try {
    var parsed = new URL(value, "http://local");
    return parsed.pathname === mount && (parsed.searchParams.has("url") || parsed.searchParams.has("q"));
  } catch (e) {
    return false;
  }
}

function stripProxy(href) {
  try {
    var url = new URL(href, origin);
    if (url.origin !== origin) return null;
    if (url.pathname.indexOf(prefix) === 0) {
      var raw = normalizeTarget(url.pathname.slice(prefix.length)) + url.search + url.hash;
      if (/^https?:\/\//i.test(raw)) return raw;
    }
    if (mount && url.pathname === mount && url.searchParams.has("url")) {
      var target = normalizeTarget(url.searchParams.get("url"));
      if (/^https?:\/\//i.test(target)) return target + url.hash;
    }
  } catch (e) {}
  return null;
}

function currentUpstream() {
  var raw = stripProxy(location.href);
  if (raw) {
    try { return new URL(raw); } catch (e) {}
  }
  return new URL(cfg.target);
}

function resolveBase() {
  if (cfg.hasBase && cfg.base) return cfg.base;
  return currentUpstream().href;
}

function toProxy(value, baseOverride, formAction) {
  if (value == null) return value;
  var input = String(value).trim();
  if (formAction && (!input || input.charAt(0) === "#")) {
    var page = currentUpstream().href;
    var pageHash = page.indexOf("#");
    if (pageHash >= 0) page = page.slice(0, pageHash);
    if (input.charAt(0) === "#") page += input;
    return proxyPathUrl(page);
  }
  if (!input) return value;
  if (SKIP.test(input)) return value;
  if (input.indexOf(prefix) === 0) {
    var relativePath = input.slice(prefix.length).split(/[?#]/, 1)[0];
    if (/^https?:\/\//i.test(normalizeTarget(relativePath))) return input;
  }
  if (input.indexOf(origin + prefix) === 0) {
    var absolutePath = input.slice(origin.length + prefix.length).split(/[?#]/, 1)[0];
    if (/^https?:\/\//i.test(normalizeTarget(absolutePath))) return input;
  }
  if (isProxyQuery(input)) return input;
  var candidate = input;
  if (!HAS_SCHEME.test(input) && input.charAt(0) !== "/" && input.indexOf("./") !== 0 && input.indexOf("../") !== 0 && input.charAt(0) !== "?") {
    if (bareHost(input)) candidate = "https://" + input;
  }
  var resolved;
  try {
    resolved = new URL(candidate, baseOverride || resolveBase());
  } catch (e) {
    return value;
  }
  if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return value;
  if (resolved.origin === origin && resolved.pathname.indexOf(prefix) === 0 && /^https?:\/\//i.test(normalizeTarget(resolved.pathname.slice(prefix.length)))) return resolved.pathname + resolved.search + resolved.hash;
  if (mount && resolved.origin === origin && resolved.pathname === mount && (resolved.searchParams.has("url") || resolved.searchParams.has("q"))) return resolved.pathname + resolved.search + resolved.hash;
  if (resolved.origin === origin && resolved.pathname !== mount) {
    try {
      var mapped = new URL(resolved.pathname + resolved.search + resolved.hash, resolveBase());
      if (mapped.protocol === "http:" || mapped.protocol === "https:") return formAction ? proxyPathUrl(mapped.href) : proxyUrl(mapped.href);
    } catch (e) {}
  }
  return formAction ? proxyPathUrl(resolved.href) : proxyUrl(resolved.href);
}

function ensureFormAction(form) {
  if (!form || !form.getAttribute) return;
  var raw = form.getAttribute("action");
  var trimmed = raw == null ? "" : String(raw).trim();
  if (trimmed && trimmed.charAt(0) !== "#") return;
  var page = currentUpstream().href;
  var pageHash = page.indexOf("#");
  if (pageHash >= 0) page = page.slice(0, pageHash);
  if (trimmed.charAt(0) === "#") page += trimmed;
  try { form.setAttribute("action", page); } catch (e) {}
}

function ensureSubmitAction(event) {
  var form = event && event.target;
  if (form && String(form.tagName || "").toUpperCase() === "FORM") ensureFormAction(form);
}

function upstreamOf(value) {
  if (value == null) return value;
  var raw = stripProxy(String(value));
  return raw || value;
}

function attrUpstreamOf(value) {
  if (value == null) return value;
  var raw = stripProxy(String(value));
  if (!raw) return value;
  try {
    var url = new URL(raw);
    if (url.origin === currentUpstream().origin) return url.pathname + url.search + url.hash;
  } catch (e) {}
  return raw;
}

function currentHost() {
  try { return currentUpstream().hostname.toLowerCase(); } catch (e) { return ""; }
}

function registrable(host) {
  if (/^[\d.]+$/.test(host) || host.indexOf(":") >= 0) return host;
  var parts = String(host).split(".");
  if (parts.length <= 2) return host;
  var lastTwo = parts.slice(-2).join(".");
  return SECOND_LEVEL[lastTwo] ? parts.slice(-3).join(".") : lastTwo;
}

function rewriteSrcsetRuntime(value, mapper) {
  var input = String(value == null ? "" : value);
  var out = [];
  var index = 0;
  while (index < input.length) {
    while (index < input.length && /[\s,]/.test(input[index])) index++;
    if (index >= input.length) break;
    var start = index;
    while (index < input.length && !/\s/.test(input[index])) index++;
    var candidate = input.slice(start, index);
    var isData = /^data:/i.test(candidate);
    var closed = false;
    while (candidate.charAt(candidate.length - 1) === ",") {
      candidate = candidate.slice(0, -1);
      closed = true;
    }
    if (!candidate) continue;
    var descriptor = "";
    if (!closed && index < input.length) {
      while (index < input.length && /\s/.test(input[index])) index++;
      var descriptorStart = index;
      while (index < input.length && input[index] !== ",") index++;
      descriptor = input.slice(descriptorStart, index).trim();
      if (input[index] === ",") index++;
    }
    var rewritten = isData || /^(?:blob|about):/i.test(candidate) ? candidate : String(mapper(candidate));
    out.push(rewritten + (descriptor ? " " + descriptor : ""));
  }
  return out.join(", ");
}

function proxyCss(value) {
  return String(value == null ? "" : value).replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi, function(match, d, s, bare) {
    var url = d !== undefined ? d : s !== undefined ? s : bare || "";
    var quote = d !== undefined ? "\"" : s !== undefined ? "'" : "";
    var rewritten = toProxy(url);
    if (rewritten === url) return match;
    return "url(" + quote + rewritten + quote + ")";
  });
}

function proxyMarkup(value) {
  var markup = String(value == null ? "" : value);
  markup = markup.replace(/(\b(?:href|src|poster|cite|formaction|action|manifest|background|data|xlink:href)\s*=\s*)(["'])(.*?)(\2)/gi, function(match, lead, quote, url, close) {
    var decoded = decodeEntities(url);
    var attrName = lead.replace(/[\s=]/g, "").toLowerCase();
    var rewritten = toProxy(decoded, undefined, attrName === "action" || attrName === "formaction");
    if (rewritten === decoded) return match;
    return lead + quote + escapeAttr(rewritten, quote) + close;
  });
  markup = markup.replace(/(\bsrcset\s*=\s*)(["'])(.*?)(\2)/gi, function(match, lead, quote, val, close) {
    var rewritten = rewriteSrcsetRuntime(decodeEntities(val), function(u) { return toProxy(u); });
    return lead + quote + escapeAttr(rewritten, quote) + close;
  });
  markup = markup.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style\s*>)/gi, function(match, open, css, close) {
    return open + proxyCss(css) + close;
  });
  markup = markup.replace(/(\bstyle\s*=\s*)(["'])(.*?)(\2)/gi, function(match, lead, quote, val, close) {
    return lead + quote + escapeAttr(proxyCss(decodeEntities(val)), quote) + close;
  });
  markup = markup.replace(/(<(?:script|link)\b)([^>]*)>/gi, function(match, open, attrs) {
    return open + attrs.replace(/\s+integrity\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "") + ">";
  });
  return markup;
}

function unproxyCss(value) {
  return String(value == null ? "" : value).replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi, function(match, d, s, bare) {
    var url = d !== undefined ? d : s !== undefined ? s : bare || "";
    var quote = d !== undefined ? "\"" : s !== undefined ? "'" : "";
    var restored = upstreamOf(url);
    if (!restored || restored === url) return match;
    return "url(" + quote + restored + quote + ")";
  });
}

function replaceGlobal(name, value) {
  var hidden = name.indexOf("$vp$") === 0;
  try { globalThis[name] = value; } catch (e) {}
  try {
    var desc = Object.getOwnPropertyDescriptor(globalThis, name);
    if (!desc || desc.value !== value || (hidden && desc.enumerable)) Object.defineProperty(globalThis, name, { configurable: true, writable: true, enumerable: false, value: value });
  } catch (e) {}
}

function locationBase() {
  try { if (typeof Location !== "undefined" && Location.prototype) return Location.prototype; } catch (e) {}
  return Object.prototype;
}
function defineLocationValueOf(shim) {
  try { Object.defineProperty(shim, "valueOf", { value: function() { return shim; }, enumerable: false, writable: false, configurable: false }); } catch (e) {}
  try {
    if (typeof Location === "undefined" || !Location.prototype || Object.getPrototypeOf(shim) !== Location.prototype) Object.defineProperty(shim, Symbol.toStringTag, { configurable: true, value: "Location" });
  } catch (e) {}
}
function emptyAncestorOrigins() {
  var proto = { contains: function() { return false; }, item: function() { return null; } };
  try {
    Object.defineProperty(proto, "length", { configurable: true, enumerable: false, get: function() { return 0; } });
    Object.defineProperty(proto, "constructor", { configurable: true, writable: true, enumerable: false, value: Object });
    Object.defineProperty(proto, Symbol.toStringTag, { configurable: true, value: "DOMStringList" });
  } catch (e) {}
  return Object.create(proto);
}
function defineLocationAncestorOrigins(shim, getList) {
  var fallback = null;
  try {
    Object.defineProperty(shim, "ancestorOrigins", {
      enumerable: true,
      configurable: false,
      get: function() {
        try {
          var list = getList && getList();
          if (list) return list;
        } catch (e) {}
        if (!fallback) fallback = emptyAncestorOrigins();
        return fallback;
      }
    });
  } catch (e) {}
}
function defineLocationMethod(shim, name, fn) {
  try { Object.defineProperty(shim, name, { value: fn, enumerable: true, writable: false, configurable: false }); } catch (e) { try { shim[name] = fn; } catch (e2) {} }
}

var locationShim = (function() {
  var props = ["href", "origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"];
  function current() {
    var href = location.href;
    var raw = stripProxy(href);
    try { return new URL(raw || href); } catch (e) { return new URL(cfg.target); }
  }
  function go(value, replace) {
    var s = String(value);
    if (s.charAt(0) === "#") {
      if (replace) location.replace(s); else location.assign(s);
      return;
    }
    var target = String(toProxy(s, current().href));
    if (replace) location.replace(target); else location.assign(target);
  }
  var shim = Object.create(locationBase());
  defineLocationValueOf(shim);
  defineLocationAncestorOrigins(shim, function() { return location.ancestorOrigins; });
  for (var i = 0; i < props.length; i++) {
    (function(prop) {
      try {
        Object.defineProperty(shim, prop, {
          enumerable: true,
          configurable: false,
          get: function() { return current()[prop]; },
          set: function(value) {
            if (prop === "origin") return;
            if (prop === "href") { go(value, false); return; }
            if (prop === "hash") {
              var h = String(value);
              if (h && h.charAt(0) !== "#") h = "#" + h;
              location.assign(h);
              return;
            }
            var url = current();
            url[prop] = String(value);
            go(url.href, false);
          }
        });
      } catch (e) {}
    })(props[i]);
  }
  defineLocationMethod(shim, "assign", function(value) { go(value, false); });
  defineLocationMethod(shim, "reload", function() { location.reload(); });
  defineLocationMethod(shim, "replace", function(value) { go(value, true); });
  defineLocationMethod(shim, "toString", function() { return current().href; });
  return shim;
})();

function frameShim(getFrame) {
  function currentFrame() { try { return getFrame(); } catch (e) { return null; } }
  function current() {
    var frame = currentFrame();
    var href = location.href;
    try { if (frame) href = frame.location.href; } catch (e) {}
    var raw = stripProxy(href);
    try { return new URL(raw || href); } catch (e) { return new URL(cfg.target); }
  }
  function go(value, replace) {
    var s = String(value);
    var target = s.charAt(0) === "#" ? s : String(toProxy(s, current().href));
    var frame = currentFrame();
    try {
      if (frame) {
        if (replace) frame.location.replace(target); else frame.location.assign(target);
        return;
      }
    } catch (e) {}
    if (replace) location.replace(target); else location.assign(target);
  }
  var shim = Object.create(locationBase());
  defineLocationValueOf(shim);
  defineLocationAncestorOrigins(shim, function() { var frame = currentFrame(); return frame && frame.location ? frame.location.ancestorOrigins : null; });
  var props = ["href", "origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"];
  for (var i = 0; i < props.length; i++) {
    (function(prop) {
      try {
        Object.defineProperty(shim, prop, {
          enumerable: true,
          configurable: false,
          get: function() { return current()[prop]; },
          set: function(value) {
            if (prop === "origin") return;
            if (prop === "href") { go(value, false); return; }
            var url = current();
            url[prop] = String(value);
            go(url.href, false);
          }
        });
      } catch (e) {}
    })(props[i]);
  }
  defineLocationMethod(shim, "assign", function(value) { go(value, false); });
  defineLocationMethod(shim, "reload", function() { var frame = currentFrame(); try { if (frame) frame.location.reload(); } catch (e) {} });
  defineLocationMethod(shim, "replace", function(value) { go(value, true); });
  defineLocationMethod(shim, "toString", function() { return current().href; });
  return shim;
}

var locationPropCache = typeof WeakMap === "function" ? new WeakMap() : null;
function locationShimForWindow(win) {
  if (viewTargets) win = viewTargets.get(win) || win;
  if (win === globalThis || win === window || win === self) return locationShim;
  if (locationPropCache) {
    var cached = locationPropCache.get(win);
    if (cached) return cached;
    var created = frameShim(function() { return win; });
    locationPropCache.set(win, created);
    return created;
  }
  return frameShim(function() { return win; });
}
function locationProp(obj) {
  if (obj != null) {
    try {
      if (obj === globalThis || obj === window || obj === self) return locationShim;
      if (viewTargets && viewTargets.has(obj)) return locationShimForWindow(obj);
      if (typeof Document !== "undefined" && obj instanceof Document) return obj === document ? locationShim : obj.defaultView ? locationShimForWindow(obj.defaultView) : locationShim;
      if (typeof Window !== "undefined" && obj instanceof Window) return locationShimForWindow(obj);
    } catch (e) {}
  }
  return obj.location;
}
function locationSet(obj, value) {
  if (obj != null) {
    try {
      if (obj === globalThis || obj === window || obj === self) {
        locationShim.href = value;
        return;
      }
      if (viewTargets && viewTargets.has(obj)) {
        locationShimForWindow(obj).href = value;
        return;
      }
      if (typeof Document !== "undefined" && obj instanceof Document) {
        (obj === document ? locationShim : obj.defaultView ? locationShimForWindow(obj.defaultView) : locationShim).href = value;
        return;
      }
      if (typeof Window !== "undefined" && obj instanceof Window) {
        locationShimForWindow(obj).href = value;
        return;
      }
    } catch (e) {}
  }
  obj.location = value;
}
replaceGlobal("$vp$locProp", locationProp);
replaceGlobal("$vp$locSet", locationSet);
function defineAccessor(name, getter, setter) {
  try {
    Object.defineProperty(globalThis, name, { configurable: true, enumerable: false, get: getter, set: setter });
  } catch (e) {}
}
function isSelfWindow(win) {
  try {
    return win === globalThis || win === window || win === self;
  } catch (e) {
    return false;
  }
}
function topLocation() {
  var win = null;
  try { win = top; } catch (e) {}
  if (!win) return null;
  if (isSelfWindow(win)) return locationShim;
  return locationShimForWindow(win);
}
function parentLocation() {
  var win = null;
  try { win = parent; } catch (e) {}
  if (!win) return null;
  if (isSelfWindow(win)) return locationShim;
  return locationShimForWindow(win);
}
function openerLocation() {
  var win = null;
  try { win = opener; } catch (e) {}
  if (!win) return null;
  if (isSelfWindow(win)) return locationShim;
  return locationShimForWindow(win);
}
function navigateLocation(shim, value) {
  if (!shim) throw new TypeError("Cannot set properties of null (setting 'location')");
  shim.href = value;
}
defineAccessor("$vp$loc", function() { return locationShim; }, function(value) { locationShim.href = value; });
defineAccessor("$vp$topLoc", topLocation, function(value) { navigateLocation(topLocation(), value); });
defineAccessor("$vp$parentLoc", parentLocation, function(value) { navigateLocation(parentLocation(), value); });
defineAccessor("$vp$openerLoc", openerLocation, function(value) { navigateLocation(openerLocation(), value); });

var cookieDescriptor = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
if (cookieDescriptor && cookieDescriptor.get && cookieDescriptor.set && cookieDescriptor.configurable) {
  try {
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: cookieDescriptor.configurable,
      enumerable: cookieDescriptor.enumerable,
      get: function() {
        var raw = cookieDescriptor.get.call(this);
        if (!raw) return "";
        var host = currentHost();
        var parts = raw.split("; ");
        var out = [];
        for (var i = 0; i < parts.length; i++) {
          var part = parts[i];
          var eq = part.indexOf("=");
          if (eq <= 0) continue;
          var name = part.slice(0, eq);
          var at = name.lastIndexOf(markerName);
          if (at <= 0) continue;
          var scope = name.slice(at + markerName.length).toLowerCase();
          if (host !== scope && host.slice(-(scope.length + 1)) !== "." + scope) continue;
          out.push(name.slice(0, at) + "=" + part.slice(eq + 1));
        }
        return out.join("; ");
      },
      set: function(value) {
        var input = String(value);
        var semi = input.indexOf(";");
        var pair = semi < 0 ? input : input.slice(0, semi);
        var attrs = semi < 0 ? "" : input.slice(semi);
        var eq = pair.indexOf("=");
        if (eq <= 0) return;
        var name = pair.slice(0, eq).trim();
        if (!name) return;
        var cookieValue = pair.slice(eq + 1);
        var host = currentHost();
        var domainMatch = attrs.match(/;\s*Domain=([^;]+)/i);
        var requested = domainMatch ? domainMatch[1].trim().toLowerCase().replace(/^\./, "").replace(/\.$/, "") : "";
        var scope = requested && requested.indexOf(".") > 0 && !SECOND_LEVEL[requested] && (host === requested || host.slice(-(requested.length + 1)) === "." + requested) ? requested : host;
        var cleaned = attrs
          .replace(/;\s*Domain=[^;]*/gi, "")
          .replace(/;\s*Path=[^;]*/gi, "")
          .replace(/;\s*Secure/gi, "")
          .replace(/;\s*HttpOnly/gi, "")
          .replace(/;\s*SameSite=[^;]*/gi, "")
          .replace(/;\s*Partitioned/gi, "");
        cookieDescriptor.set.call(this, name + markerName + scope + "=" + cookieValue + "; Path=/" + cleaned);
        try {
          nativeFetch(location.origin + cfg.cookieEndpoint, {
            method: "POST",
            credentials: "include",
            keepalive: true,
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url: currentUpstream().href, cookie: input })
          }).catch(function() {});
        } catch (e) {}
      }
    });
  } catch (e) {}
}

(function() {
  if (!globalThis.cookieStore) return;
  var nativeStore = globalThis.cookieStore;
  function stripScoped(item) {
    if (!item || typeof item.name !== "string") return null;
    var at = item.name.lastIndexOf(markerName);
    if (at <= 0) return null;
    var scope = item.name.slice(at + markerName.length).toLowerCase();
    var host = currentHost();
    if (host !== scope && host.slice(-(scope.length + 1)) !== "." + scope) return null;
    var copy = {};
    for (var key in item) copy[key] = item[key];
    copy.name = item.name.slice(0, at);
    return copy;
  }
  function scopedName(name) { return String(name) + markerName + currentHost(); }
  var wrapped = {
    get: function(name) {
      return nativeStore.get(scopedName(name)).then(function(item) { return stripScoped(item); });
    },
    getAll: function(options) {
      return nativeStore.getAll(options).then(function(items) {
        var out = [];
        for (var i = 0; i < items.length; i++) {
          var item = stripScoped(items[i]);
          if (item) out.push(item);
        }
        return out;
      });
    },
    set: function(name, value, options) {
      var next = {};
      if (options && typeof options === "object") {
        for (var key in options) next[key] = options[key];
      }
      next.path = "/";
      delete next.domain;
      return nativeStore.set(scopedName(name), value, next);
    },
    delete: function(name) { return nativeStore.delete(scopedName(name)); }
  };
  try { Object.defineProperty(globalThis, "cookieStore", { configurable: true, enumerable: true, get: function() { return wrapped; } }); } catch (e) {}
})();

function patchDescriptor(proto, prop, handlers) {
  if (!proto) return;
  var desc = Object.getOwnPropertyDescriptor(proto, prop);
  if (!desc || !desc.configurable) return;
  try {
    Object.defineProperty(proto, prop, {
      configurable: desc.configurable,
      enumerable: desc.enumerable,
      get: handlers.get ? function() { return handlers.get.call(this, desc); } : desc.get,
      set: handlers.set ? function(value) { return handlers.set.call(this, value, desc); } : desc.set
    });
  } catch (e) {}
}

patchDescriptor(Document.prototype, "URL", { get: function() { return currentUpstream().href; } });
patchDescriptor(Document.prototype, "documentURI", { get: function() { return currentUpstream().href; } });
patchDescriptor(Node.prototype, "baseURI", {
  get: function() {
    try {
      var doc = this.nodeType === 9 ? this : this.ownerDocument;
      if (doc) {
        var list = doc.getElementsByTagName("base");
        for (var i = 0; i < list.length; i++) {
          if (list[i].hasAttribute("href")) {
            var href = list[i].href;
            if (href) return href;
          }
        }
      }
    } catch (e) {}
    return currentUpstream().href;
  }
});
(function() {
  var desc = Object.getOwnPropertyDescriptor(Document.prototype, "referrer");
  if (!desc || !desc.configurable) return;
  var original = desc.get;
  try {
    Object.defineProperty(Document.prototype, "referrer", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function() {
        var value = original.call(this);
        var raw = value ? stripProxy(value) : null;
        return raw || value;
      }
    });
  } catch (e) {}
})();
patchDescriptor(Document.prototype, "domain", {
  get: function() { return registrable(currentHost()); },
  set: function() {}
});
(function() {
  try {
    var desc = Object.getOwnPropertyDescriptor(window, "origin");
    if (desc && desc.configurable) {
      Object.defineProperty(window, "origin", { configurable: true, enumerable: desc.enumerable, get: function() { return currentUpstream().origin; } });
    }
  } catch (e) {}
})();

(function() {
  if (!globalThis.History || !History.prototype.pushState) return;
  var nativePush = History.prototype.pushState;
  var nativeReplace = History.prototype.replaceState;
  function historyUrl(value) {
    var current = currentUpstream();
    var raw = stripProxy(String(value));
    var resolved;
    if (raw) {
      try { resolved = new URL(raw); } catch (e) { return null; }
    } else {
      try { resolved = new URL(String(value), current.href); } catch (e) { return null; }
    }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return null;
    if (resolved.origin !== current.origin) return null;
    var proxied = proxyUrl(resolved.href);
    return proxied;
  }
  function fail(value) {
    return new DOMException("Failed to execute 'pushState' on 'History': A history state object with URL '" + String(value) + "' cannot be created in a document with origin '" + currentUpstream().origin + "'.", "SecurityError");
  }
  History.prototype.pushState = function(state, unused, url) {
    if (url === undefined || url === null) return nativePush.call(this, state, unused);
    var next = historyUrl(url);
    if (!next) throw fail(url);
    return nativePush.call(this, state, unused, next);
  };
  History.prototype.replaceState = function(state, unused, url) {
    if (url === undefined || url === null) return nativeReplace.call(this, state, unused);
    var next = historyUrl(url);
    if (!next) throw fail(url);
    return nativeReplace.call(this, state, unused, next);
  };
})();

function installUrlProperty(proto, prop, formAction) {
  if (!proto) return;
  var desc = Object.getOwnPropertyDescriptor(proto, prop);
  if (!desc || !desc.get || !desc.set || !desc.configurable) return;
  try {
    Object.defineProperty(proto, prop, {
      configurable: desc.configurable,
      enumerable: desc.enumerable,
      get: function() { return upstreamOf(desc.get.call(this)); },
      set: function(value) { return desc.set.call(this, toProxy(String(value), undefined, formAction === true)); }
    });
  } catch (e) {}
}

function installSrcsetProperty(proto) {
  if (!proto) return;
  var desc = Object.getOwnPropertyDescriptor(proto, "srcset");
  if (!desc || !desc.get || !desc.set || !desc.configurable) return;
  try {
    Object.defineProperty(proto, "srcset", {
      configurable: desc.configurable,
      enumerable: desc.enumerable,
      get: function() { return rewriteSrcsetRuntime(desc.get.call(this), function(u) { return upstreamOf(u); }); },
      set: function(value) { return desc.set.call(this, rewriteSrcsetRuntime(String(value), function(u) { return toProxy(u); })); }
    });
  } catch (e) {}
}

function installUrlParts(proto) {
  if (!proto) return;
  var hrefDesc = Object.getOwnPropertyDescriptor(proto, "href");
  if (!hrefDesc || !hrefDesc.get || !hrefDesc.set) return;
  var parts = ["origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"];
  for (var i = 0; i < parts.length; i++) {
    (function(part) {
      var nativePart = Object.getOwnPropertyDescriptor(proto, part);
      if (!nativePart || !nativePart.get || !nativePart.configurable) return;
      try {
        Object.defineProperty(proto, part, {
          configurable: nativePart.configurable,
          enumerable: nativePart.enumerable,
          get: function() {
            var nativeHref = hrefDesc.get.call(this);
            var raw = stripProxy(nativeHref);
            if (!raw) return nativePart.get.call(this);
            try { return new URL(raw)[part]; } catch (e) { return nativePart.get.call(this); }
          },
          set: function(value) {
            var nativeHref = hrefDesc.get.call(this);
            var raw = stripProxy(nativeHref);
            if (!raw) { if (nativePart.set) nativePart.set.call(this, value); return; }
            try {
              var url = new URL(raw);
              url[part] = String(value);
              hrefDesc.set.call(this, toProxy(url.href));
            } catch (e) {
              if (nativePart.set) nativePart.set.call(this, value);
            }
          }
        });
      } catch (e) {}
    })(parts[i]);
  }
  try {
    Object.defineProperty(proto, "toString", {
      configurable: true,
      writable: true,
      value: function() { return hrefDesc.get.call(this); }
    });
  } catch (e) {}
}

installUrlParts(HTMLAnchorElement.prototype);
installUrlParts(HTMLAreaElement.prototype);
installUrlProperty(HTMLAnchorElement.prototype, "href");
installUrlProperty(HTMLAreaElement.prototype, "href");
if (globalThis.HTMLBaseElement) {
  var baseHrefDesc = Object.getOwnPropertyDescriptor(HTMLBaseElement.prototype, "href");
  if (baseHrefDesc && baseHrefDesc.get && baseHrefDesc.set && baseHrefDesc.configurable) {
    try {
      Object.defineProperty(HTMLBaseElement.prototype, "href", {
        configurable: baseHrefDesc.configurable,
        enumerable: baseHrefDesc.enumerable,
        get: function() { return upstreamOf(baseHrefDesc.get.call(this)); },
        set: function(value) { return baseHrefDesc.set.call(this, toProxy(String(value), currentUpstream().href)); }
      });
    } catch (e) {}
  }
}
installUrlProperty(HTMLLinkElement.prototype, "href");
installUrlProperty(HTMLImageElement.prototype, "src");
installSrcsetProperty(HTMLImageElement.prototype);
installUrlProperty(HTMLScriptElement.prototype, "src");
installUrlProperty(HTMLIFrameElement.prototype, "src");
installUrlProperty(HTMLSourceElement.prototype, "src");
installSrcsetProperty(HTMLSourceElement.prototype);
installUrlProperty(HTMLMediaElement.prototype, "src");
installUrlProperty(HTMLVideoElement.prototype, "poster");
installUrlProperty(HTMLTrackElement.prototype, "src");
installUrlProperty(HTMLEmbedElement.prototype, "src");
installUrlProperty(HTMLObjectElement.prototype, "data");
installUrlProperty(HTMLFormElement.prototype, "action", true);
installUrlProperty(HTMLInputElement.prototype, "formAction", true);
installUrlProperty(HTMLButtonElement.prototype, "formAction", true);
if (globalThis.HTMLFormElement) {
  var nativeFormSubmit = HTMLFormElement.prototype.submit;
  if (nativeFormSubmit) {
    try {
      HTMLFormElement.prototype.submit = function() {
        ensureFormAction(this);
        return nativeFormSubmit.call(this);
      };
    } catch (e) {}
  }
  if (globalThis.document && document.addEventListener) {
    document.addEventListener("submit", ensureSubmitAction, true);
    if (globalThis.addEventListener) globalThis.addEventListener("submit", ensureSubmitAction, false);
  }
}
installUrlProperty(HTMLQuoteElement.prototype, "cite");
installUrlProperty(HTMLModElement.prototype, "cite");
function installDropProperty(proto, prop) {
  if (!proto) return;
  var desc = Object.getOwnPropertyDescriptor(proto, prop);
  if (!desc || !desc.get || !desc.set || !desc.configurable) return;
  try {
    Object.defineProperty(proto, prop, {
      configurable: desc.configurable,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function() {}
    });
  } catch (e) {}
}
installDropProperty(HTMLScriptElement.prototype, "integrity");
installDropProperty(HTMLLinkElement.prototype, "integrity");

var URL_ATTRS = { href: 1, src: 1, poster: 1, cite: 1, formaction: 1, action: 1, manifest: 1, background: 1, "xlink:href": 1, data: 1 };
var nativeSetAttribute = Element.prototype.setAttribute;
var nativeGetAttribute = Element.prototype.getAttribute;
try {
  Element.prototype.setAttribute = function(name, value) {
    var lower = String(name).toLowerCase();
    if (lower === "integrity") return;
    if (lower === "srcset" || lower === "imagesrcset") value = rewriteSrcsetRuntime(String(value), function(u) { return toProxy(u); });
    else if (lower === "style") value = proxyCss(String(value));
    else if (lower === "srcdoc") value = proxyMarkup(String(value));
    else if (URL_ATTRS[lower] === 1) {
      var tag = this.tagName ? String(this.tagName).toLowerCase() : "";
      if (lower === "formaction" || (lower === "action" && tag === "form")) value = toProxy(String(value), undefined, true);
      else if (lower !== "data" || tag === "object") value = toProxy(String(value));
    }
    return nativeSetAttribute.call(this, name, value);
  };
  Element.prototype.getAttribute = function(name) {
    var value = nativeGetAttribute.call(this, name);
    if (value == null) return value;
    var lower = String(name).toLowerCase();
    if (lower === "srcset" || lower === "imagesrcset") return rewriteSrcsetRuntime(value, function(u) { return upstreamOf(u); });
    if (URL_ATTRS[lower] === 1 && (lower !== "data" || (this.tagName && this.tagName.toLowerCase() === "object"))) {
      var tag = this.tagName ? String(this.tagName).toLowerCase() : "";
      if ((tag === "script" && lower === "src") || (tag === "link" && lower === "href")) return attrUpstreamOf(value);
      return upstreamOf(value);
    }
    return value;
  };
} catch (e) {}

function patchInnerHTML(proto) {
  if (!proto) return;
  var desc = Object.getOwnPropertyDescriptor(proto, "innerHTML");
  if (!desc || !desc.get || !desc.set || !desc.configurable) return;
  try {
    Object.defineProperty(proto, "innerHTML", {
      configurable: desc.configurable,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function(value) { return desc.set.call(this, proxyMarkup(value)); }
    });
  } catch (e) {}
}
patchInnerHTML(Element.prototype);
if (globalThis.ShadowRoot) patchInnerHTML(ShadowRoot.prototype);

(function() {
  if (!globalThis.Element) return;
  var outer = Object.getOwnPropertyDescriptor(Element.prototype, "outerHTML");
  if (outer && outer.get && outer.set && outer.configurable) {
    try {
      Object.defineProperty(Element.prototype, "outerHTML", {
        configurable: true,
        enumerable: outer.enumerable,
        get: outer.get,
        set: function(value) { return outer.set.call(this, proxyMarkup(value)); }
      });
    } catch (e) {}
  }
  var nativeInsert = Element.prototype.insertAdjacentHTML;
  if (nativeInsert) {
    try { Element.prototype.insertAdjacentHTML = function(position, html) { return nativeInsert.call(this, position, proxyMarkup(html)); }; } catch (e) {}
  }
})();

(function() {
  var proto = Document.prototype;
  var nativeWrite = proto.write;
  var nativeWriteln = proto.writeln;
  if (nativeWrite) {
    try { proto.write = function() { var args = Array.prototype.map.call(arguments, proxyMarkup); return nativeWrite.apply(this, args); }; } catch (e) {}
  }
  if (nativeWriteln) {
    try { proto.writeln = function() { var args = Array.prototype.map.call(arguments, proxyMarkup); return nativeWriteln.apply(this, args); }; } catch (e) {}
  }
})();

if (globalThis.Range && Range.prototype.createContextualFragment) {
  var nativeFragment = Range.prototype.createContextualFragment;
  try { Range.prototype.createContextualFragment = function(html) { return nativeFragment.call(this, proxyMarkup(html)); }; } catch (e) {}
}
if (globalThis.DOMParser && DOMParser.prototype.parseFromString) {
  var nativeParse = DOMParser.prototype.parseFromString;
  try {
    DOMParser.prototype.parseFromString = function(input, type) {
      var args = Array.prototype.slice.call(arguments);
      if (String(type).toLowerCase() === "text/html") args[0] = proxyMarkup(input);
      return nativeParse.apply(this, args);
    };
  } catch (e) {}
}

(function() {
  var proto = globalThis.CSSStyleDeclaration && CSSStyleDeclaration.prototype;
  if (!proto) return;
  var nativeSet = proto.setProperty;
  if (nativeSet) {
    try { proto.setProperty = function(name, value, priority) { return nativeSet.call(this, name, proxyCss(String(value)), priority); }; } catch (e) {}
  }
  var desc = Object.getOwnPropertyDescriptor(proto, "cssText");
  if (desc && desc.get && desc.set && desc.configurable) {
    try {
      Object.defineProperty(proto, "cssText", {
        configurable: true,
        enumerable: desc.enumerable,
        get: desc.get,
        set: function(value) { return desc.set.call(this, proxyCss(String(value))); }
      });
    } catch (e) {}
  }
})();

(function() {
  if (typeof Proxy !== "function" || !globalThis.HTMLElement) return;
  var urlProps = { "background": 1, "background-image": 1, "border-image": 1, "border-image-source": 1, "list-style": 1, "list-style-image": 1, "content": 1, "cursor": 1, "mask": 1, "mask-image": 1, "-webkit-mask": 1, "-webkit-mask-image": 1, "-webkit-mask-box-image": 1, "-webkit-mask-box-image-source": 1, "shape-outside": 1 };
  var styleCache = typeof WeakMap === "function" ? new WeakMap() : null;
  function hyphenate(name) {
    if (name.indexOf("-") >= 0) return name;
    return name.replace(/[A-Z]/g, function(ch) { return "-" + ch.toLowerCase(); });
  }
  function wrapStyle(decl) {
    if (!decl || typeof decl !== "object") return decl;
    if (styleCache && styleCache.has(decl)) return styleCache.get(decl);
    var proxy = new Proxy(decl, {
      get: function(target, prop) {
        if (typeof prop !== "string") return Reflect.get(target, prop, target);
        if (prop === "cssText" || urlProps[hyphenate(prop)] === 1) {
          var text = Reflect.get(target, prop, target);
          return typeof text === "string" ? unproxyCss(text) : text;
        }
        var value = Reflect.get(target, prop, target);
        if (typeof value === "function") {
          if (prop === "getPropertyValue") return function(name) { return unproxyCss(String(value.call(target, name))); };
          return value.bind(target);
        }
        return value;
      },
      set: function(target, prop, value) {
        if (typeof prop === "string" && urlProps[hyphenate(prop)] === 1 && String(value).toLowerCase().indexOf("url(") >= 0) {
          target.setProperty(hyphenate(prop), proxyCss(String(value)));
          return true;
        }
        return Reflect.set(target, prop, value, target);
      }
    });
    if (styleCache) styleCache.set(decl, proxy);
    return proxy;
  }
  function patchStyle(proto) {
    if (!proto) return;
    var desc = Object.getOwnPropertyDescriptor(proto, "style");
    if (!desc || !desc.get || !desc.configurable) return;
    try {
      Object.defineProperty(proto, "style", {
        configurable: true,
        enumerable: desc.enumerable,
        get: function() { return wrapStyle(desc.get.call(this)); },
        set: function(value) { return desc.set.call(this, value); }
      });
    } catch (e) {}
  }
  patchStyle(globalThis.HTMLElement && HTMLElement.prototype);
  patchStyle(globalThis.SVGElement && SVGElement.prototype);
  patchStyle(globalThis.MathMLElement && MathMLElement.prototype);
})();

(function() {
  if (!nativeFetch) return;
  function bufferBody(body) {
    if (body && typeof ReadableStream !== "undefined" && body instanceof ReadableStream) return new Response(body).arrayBuffer();
    return null;
  }
  function buildRequest(proxied, input, init, preparedBody) {
    if (!(input instanceof Request)) {
      if (init === undefined) return proxied;
      var plain = {};
      for (var key in init) plain[key] = init[key];
      return new Request(proxied, plain);
    }
    var src = init || {};
    var opts = {};
    var names = ["method", "headers", "mode", "credentials", "cache", "redirect", "referrer", "referrerPolicy", "integrity", "keepalive", "signal"];
    for (var i = 0; i < names.length; i++) {
      var n = names[i];
      opts[n] = src[n] !== undefined ? src[n] : input[n];
    }
    if (src.window !== undefined) opts.window = src.window;
    var method = String(opts.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      if (preparedBody !== undefined) opts.body = preparedBody;
      else if (src.body !== undefined) opts.body = src.body;
      else if (input.body) {
        if (input.bodyUsed) opts.body = null;
        else { opts.body = input.body; opts.duplex = "half"; }
      }
    }
    return new Request(proxied, opts);
  }
  globalThis.fetch = function(input, init) {
    try {
      if (typeof input === "string" || input instanceof URL) {
        var proxied = String(toProxy(String(input)));
        var pending = init && bufferBody(init.body);
        if (pending) return pending.then(function(buf) {
          var plain = {};
          for (var key in init) plain[key] = init[key];
          plain.body = buf;
          return nativeFetch(proxied, plain);
        });
        return nativeFetch(proxied, init);
      }
      if (input instanceof Request) {
        var target = String(toProxy(input.url));
        var method = String((init && init.method) || input.method || "GET").toUpperCase();
        var hasInitBody = Boolean(init) && init.body !== undefined;
        var pendingInit = hasInitBody ? bufferBody(init.body) : null;
        if (pendingInit) return pendingInit.then(function(buf) { return nativeFetch(buildRequest(target, input, init, buf)); });
        if (!hasInitBody && method !== "GET" && method !== "HEAD" && input.body && !input.bodyUsed) {
          return input.arrayBuffer().then(function(buf) { return nativeFetch(buildRequest(target, input, init, buf)); });
        }
        return nativeFetch(buildRequest(target, input, init));
      }
    } catch (e) {
      return Promise.reject(e);
    }
    return nativeFetch(input, init);
  };
  var reqDesc = Object.getOwnPropertyDescriptor(Request.prototype, "url");
  if (reqDesc && reqDesc.get && reqDesc.configurable) {
    try { Object.defineProperty(Request.prototype, "url", { configurable: true, enumerable: reqDesc.enumerable, get: function() { return upstreamOf(reqDesc.get.call(this)); } }); } catch (e) {}
  }
  var resDesc = Object.getOwnPropertyDescriptor(Response.prototype, "url");
  if (resDesc && resDesc.get && resDesc.configurable) {
    try { Object.defineProperty(Response.prototype, "url", { configurable: true, enumerable: resDesc.enumerable, get: function() { return upstreamOf(resDesc.get.call(this)); } }); } catch (e) {}
  }
  var NativeRequest = globalThis.Request;
  if (NativeRequest) {
    var ProxyRequest = function(input, init) {
      if (typeof input === "string" || input instanceof URL) return init === undefined ? new NativeRequest(String(toProxy(String(input)))) : new NativeRequest(String(toProxy(String(input))), init);
      return init === undefined ? new NativeRequest(input) : new NativeRequest(input, init);
    };
    ProxyRequest.prototype = NativeRequest.prototype;
    replaceGlobal("Request", ProxyRequest);
  }
})();

try {
  XMLHttpRequest.prototype.open = function(method, url) {
    var args = Array.prototype.slice.call(arguments);
    if (args.length > 1) args[1] = String(toProxy(String(url)));
    return nativeXhrOpen.apply(this, args);
  };
  var xhrUrl = Object.getOwnPropertyDescriptor(XMLHttpRequest.prototype, "responseURL");
  if (xhrUrl && xhrUrl.get && xhrUrl.configurable) {
    Object.defineProperty(XMLHttpRequest.prototype, "responseURL", { configurable: true, enumerable: xhrUrl.enumerable, get: function() { return upstreamOf(xhrUrl.get.call(this)); } });
  }
} catch (e) {}

if (nativeSendBeacon) {
  try {
    navigator.sendBeacon = function(url, data) {
      var args = Array.prototype.slice.call(arguments);
      args[0] = String(toProxy(String(url)));
      return nativeSendBeacon.apply(navigator, args);
    };
  } catch (e) {}
}

if (nativeWindowOpen) {
  replaceGlobal("open", function(url) {
    var args = Array.prototype.slice.call(arguments);
    if (args.length && args[0] != null && String(args[0]).trim() !== "") args[0] = String(toProxy(String(args[0])));
    return nativeWindowOpen.apply(globalThis, args);
  });
}

var NativeEventSource = globalThis.EventSource;
if (NativeEventSource) {
  var ProxyEventSource = function(url, config) {
    var target = String(toProxy(String(url)));
    return config === undefined ? new NativeEventSource(target) : new NativeEventSource(target, config);
  };
  ProxyEventSource.prototype = NativeEventSource.prototype;
  ["CONNECTING", "OPEN", "CLOSED"].forEach(function(key) { ProxyEventSource[key] = NativeEventSource[key]; });
  replaceGlobal("EventSource", ProxyEventSource);
}

function websocketTarget(value) {
  var input = String(value).trim();
  var resolved;
  try {
    if (/^wss?:/i.test(input)) {
      var wsUrl = new URL(input);
      resolved = (wsUrl.protocol === "wss:" ? "https:" : "http:") + "//" + wsUrl.host + wsUrl.pathname + wsUrl.search;
    } else if (/^https?:/i.test(input)) {
      resolved = new URL(input).href;
    } else {
      resolved = new URL(input, resolveBase()).href;
    }
  } catch (e) {
    return String(value);
  }
  return origin + cfg.ws + "?url=" + encodeURIComponent(resolved);
}

var NativeWebSocket = globalThis.WebSocket;
if (NativeWebSocket) {
  var ProxyWebSocket = function(url, protocols) {
    var target = websocketTarget(url);
    return protocols === undefined ? new NativeWebSocket(target) : new NativeWebSocket(target, protocols);
  };
  ProxyWebSocket.prototype = NativeWebSocket.prototype;
  ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function(key) { ProxyWebSocket[key] = NativeWebSocket[key]; });
  replaceGlobal("WebSocket", ProxyWebSocket);
  var wsUrlDesc = Object.getOwnPropertyDescriptor(NativeWebSocket.prototype, "url");
  if (wsUrlDesc && wsUrlDesc.get && wsUrlDesc.configurable) {
    try {
      Object.defineProperty(NativeWebSocket.prototype, "url", {
        configurable: true,
        enumerable: wsUrlDesc.enumerable,
        get: function() {
          var raw = wsUrlDesc.get.call(this);
          try {
            var parsed = new URL(raw);
            if (parsed.origin === origin && parsed.pathname === cfg.ws && parsed.searchParams.has("url")) {
              var target = new URL(parsed.searchParams.get("url"));
              target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
              return target.href;
            }
          } catch (e) {}
          return raw;
        }
      });
    } catch (e) {}
  }
}

function workerScriptUrl(value) {
  var input = String(value);
  if (/^(?:blob:|data:)/i.test(input)) return input;
  return String(toProxy(input));
}

var NativeWorker = globalThis.Worker;
if (NativeWorker) {
  var ProxyWorker = function(scriptURL, options) {
    var target = workerScriptUrl(scriptURL);
    return options === undefined ? new NativeWorker(target) : new NativeWorker(target, options);
  };
  ProxyWorker.prototype = NativeWorker.prototype;
  replaceGlobal("Worker", ProxyWorker);
}
var NativeSharedWorker = globalThis.SharedWorker;
if (NativeSharedWorker) {
  var ProxySharedWorker = function(scriptURL, options) {
    var target = workerScriptUrl(scriptURL);
    if (options === undefined) return new NativeSharedWorker(target);
    if (typeof options === "string") return new NativeSharedWorker(target, options);
    return new NativeSharedWorker(target, options);
  };
  ProxySharedWorker.prototype = NativeSharedWorker.prototype;
  replaceGlobal("SharedWorker", ProxySharedWorker);
}

var NativeBlob = globalThis.Blob;
if (NativeBlob && cfg.workerBootstrap) {
  var ProxyBlob = function(parts, options) {
    var list;
    if (parts === undefined) list = [];
    else if (typeof parts === "string") list = [parts];
    else list = Array.prototype.slice.call(parts);
    var opts = options || {};
    var type = String(opts.type || "").toLowerCase().split(";")[0].trim();
    var source = "";
    for (var i = 0; i < list.length; i++) if (typeof list[i] === "string") source += list[i];
    var jsType = !type || type === "text/javascript" || type === "application/javascript" || type === "application/x-javascript" || type === "text/ecmascript";
    if (jsType && /(?:importScripts\s*\(|onmessage\s*=|self\.onmessage|WorkerGlobalScope|addEventListener\s*\(\s*["']message["'])/.test(source)) {
      var bootstrap = cfg.workerBootstrap.split("__VP_BASE__").join(JSON.stringify(resolveBase()));
      list.unshift(bootstrap);
    }
    return new NativeBlob(list, options);
  };
  ProxyBlob.prototype = NativeBlob.prototype;
  replaceGlobal("Blob", ProxyBlob);
}

if (navigator.serviceWorker && globalThis.ServiceWorkerContainer && ServiceWorkerContainer.prototype.register) {
  try {
    var nativeRegister = ServiceWorkerContainer.prototype.register;
    ServiceWorkerContainer.prototype.register = function(scriptURL, options) {
      var resolved;
      try { resolved = new URL(String(scriptURL), resolveBase()).href; } catch (e) { resolved = String(scriptURL); }
      var isolated = new URL(cfg.sw, location.origin);
      isolated.searchParams.set("target", resolved);
      var next = { scope: "/" };
      if (options && typeof options === "object" && options.updateViaCache) next.updateViaCache = options.updateViaCache;
      return nativeRegister.call(this, isolated.href, next);
    };
    try {
      var fallback = new URL(cfg.sw, location.origin);
      nativeRegister.call(navigator.serviceWorker, fallback.href, { scope: "/" }).catch(function() {});
    } catch (e) {}
  } catch (e) {}
}

var envelopeKey = "__vanillia_pm_9f3c__";
var clientsKey = "__vanillia_clients_9f3c__";
var clientId = "c" + Math.random().toString(36).slice(2) + Date.now().toString(36);
var clientOrigin = cfg.origin || origin;
var msgProto = typeof MessageEvent === "function" ? MessageEvent.prototype : null;
var nativeMsgData = msgProto ? Object.getOwnPropertyDescriptor(msgProto, "data") : null;
var nativeMsgOrigin = msgProto ? Object.getOwnPropertyDescriptor(msgProto, "origin") : null;
var nativeMsgSource = msgProto ? Object.getOwnPropertyDescriptor(msgProto, "source") : null;
function sharedClients() {
  var holder = globalThis;
  try {
    var topWin = window.top;
    if (topWin && topWin[marker]) holder = topWin;
  } catch (e) {}
  try {
    if (!holder[clientsKey]) Object.defineProperty(holder, clientsKey, { configurable: true, value: new Map() });
    return holder[clientsKey];
  } catch (e) {
    return null;
  }
}
var clients = sharedClients();
try {
  if (clients) clients.set(clientId, { win: window, origin: clientOrigin });
} catch (e) {}
function mapTargetOrigin(value) {
  if (typeof value !== "string" || value === "*" || value === "/") return value;
  if (value === origin) return value;
  try {
    var url = new URL(value);
    if (url.protocol === "http:" || url.protocol === "https:") return origin;
  } catch (e) {}
  return value;
}
function senderOrigin(event) {
  try {
    var source = event && (nativeMsgSource && nativeMsgSource.get ? nativeMsgSource.get.call(event) : event.source);
    var href = source && source.location && source.location.href;
    if (!href) return null;
    var raw = stripProxy(String(href));
    if (raw) return new URL(raw).origin;
  } catch (e) {}
  return null;
}
function isProxiedWindow(win) {
  try {
    return Boolean(win && win[marker]);
  } catch (e) {
    return false;
  }
}
function envelopeFor(message, senderId, senderOriginValue) {
  if (message && typeof message === "object" && message[envelopeKey] === true) return message;
  var env = {};
  env[envelopeKey] = true;
  env[envelopeKey + "id"] = senderId;
  env[envelopeKey + "origin"] = senderOriginValue;
  env[envelopeKey + "data"] = message;
  return env;
}
function makePostMessageFor(target, senderId, senderOriginValue) {
  return function(message, targetOrigin, transfer) {
    var proxied = isProxiedWindow(target);
    var mapped = proxied;
    if (!mapped) {
      try { mapped = target.origin === origin; } catch (e) {}
    }
    var outgoing = proxied ? envelopeFor(message, senderId, senderOriginValue) : message;
    if (arguments.length >= 3) {
      return nativeWindowPostMessage.call(target, outgoing, mapped ? mapTargetOrigin(targetOrigin) : targetOrigin, transfer);
    }
    if (arguments.length === 2) {
      if (mapped && typeof targetOrigin === "string") return nativeWindowPostMessage.call(target, outgoing, mapTargetOrigin(targetOrigin));
      if (mapped && targetOrigin && typeof targetOrigin === "object" && !Array.isArray(targetOrigin)) {
        try {
          var opts = {};
          if ("targetOrigin" in targetOrigin) opts.targetOrigin = mapTargetOrigin(targetOrigin.targetOrigin);
          if ("transfer" in targetOrigin) opts.transfer = targetOrigin.transfer;
          return nativeWindowPostMessage.call(target, outgoing, opts);
        } catch (e) {}
      }
      return nativeWindowPostMessage.call(target, outgoing, targetOrigin);
    }
    return nativeWindowPostMessage.call(target, outgoing);
  };
}
var views = new Map();
var viewTargets = typeof WeakMap === "function" ? new WeakMap() : null;
var parentView = null;
function getView(rawWin) {
  if (!rawWin || rawWin === window) return rawWin;
  var existing = views.get(rawWin);
  if (existing) return existing;
  var boundCache = new Map();
  var post = makePostMessageFor(rawWin, clientId, clientOrigin);
  var view = new Proxy(rawWin, {
    get: function(target, prop) {
      if (prop === "postMessage") return post;
      if (prop === "window" || prop === "self" || prop === "globalThis" || prop === "frames") return view;
      var value;
      try { value = Reflect.get(target, prop, target); } catch (e) { return undefined; }
      if (typeof value !== "function") return value;
      if (typeof prop === "string" && /^[A-Z]/.test(prop)) return value;
      var hit = boundCache.get(prop);
      if (hit && hit.source === value) return hit.bound;
      var bound = value.bind(target);
      boundCache.set(prop, { source: value, bound: bound });
      return bound;
    },
    set: function(target, prop, value) { try { return Reflect.set(target, prop, value, target); } catch (e) { return false; } }
  });
  views.set(rawWin, view);
  if (viewTargets) viewTargets.set(view, rawWin);
  return view;
}
function resolveSource(id) {
  if (!id) return null;
  if (id === clientId) return window;
  var entry = null;
  try { entry = clients ? clients.get(id) : null; } catch (e) {}
  if (!entry || !entry.win) return null;
  var raw = entry.win;
  if (raw === window) return window;
  return getView(raw);
}
function installPostMessage(win) {
  if (!win || !nativeWindowPostMessage) return;
  try {
    Object.defineProperty(win, "postMessage", { configurable: true, writable: true, value: makePostMessageFor(win, clientId, clientOrigin) });
  } catch (e) {}
}
installPostMessage(globalThis);
(function() {
  if (!nativeWindowPostMessage || typeof Proxy !== "function") return;
  try {
    if (!window.parent || window.parent === window) return;
    var desc = Object.getOwnPropertyDescriptor(window, "parent");
    if (!desc || !desc.configurable) return;
    parentView = getView(window.parent);
    Object.defineProperty(window, "parent", { configurable: true, enumerable: desc.enumerable, get: function() { return parentView; } });
  } catch (e) {}
})();
(function() {
  if (!globalThis.HTMLIFrameElement) return;
  var desc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "contentWindow");
  if (!desc || !desc.get || !desc.configurable) return;
  try {
    Object.defineProperty(HTMLIFrameElement.prototype, "contentWindow", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function() {
        var child = desc.get.call(this);
        try { if (child) return getView(child); } catch (e) {}
        return child;
      }
    });
  } catch (e) {}
})();

(function() {
  if (!msgProto || !nativeMsgData || !nativeMsgData.get || !nativeMsgData.configurable) return;
  try {
    Object.defineProperty(msgProto, "data", {
      configurable: true,
      enumerable: nativeMsgData.enumerable,
      get: function() {
        var value = nativeMsgData.get.call(this);
        if (value && typeof value === "object" && value[envelopeKey] === true) {
          return value[envelopeKey + "data"];
        }
        return value;
      }
    });
    if (nativeMsgOrigin && nativeMsgOrigin.get && nativeMsgOrigin.configurable) {
      Object.defineProperty(msgProto, "origin", {
        configurable: true,
        enumerable: nativeMsgOrigin.enumerable,
        get: function() {
          var rawData = nativeMsgData.get.call(this);
          if (rawData && typeof rawData === "object" && rawData[envelopeKey] === true) {
            var envOrigin = rawData[envelopeKey + "origin"];
            if (envOrigin) return envOrigin;
          }
          var found = senderOrigin(this);
          if (found) return found;
          return nativeMsgOrigin.get.call(this);
        }
      });
    }
    if (nativeMsgSource && nativeMsgSource.get && nativeMsgSource.configurable) {
      Object.defineProperty(msgProto, "source", {
        configurable: true,
        enumerable: nativeMsgSource.enumerable,
        get: function() {
          var rawData = nativeMsgData.get.call(this);
          if (rawData && typeof rawData === "object" && rawData[envelopeKey] === true) {
            var resolved = resolveSource(rawData[envelopeKey + "id"]);
            if (resolved) return resolved;
          }
          return nativeMsgSource.get.call(this);
        }
      });
    }
  } catch (e) {}
})();

(function() {
  var siteOrigin = new URL(cfg.target).origin;
  function makeView(area) {
    var storagePrefix = "vp|" + siteOrigin + "|";
    function keys() {
      var list = [];
      for (var i = 0; i < area.length; i++) {
        var key = area.key(i);
        if (key && key.indexOf(storagePrefix) === 0) list.push(key.slice(storagePrefix.length));
      }
      return list;
    }
    var methods = {
      getItem: function(key) { var v = area.getItem(storagePrefix + String(key)); return v === null ? null : v; },
      setItem: function(key, value) { area.setItem(storagePrefix + String(key), String(value)); },
      removeItem: function(key) { area.removeItem(storagePrefix + String(key)); },
      clear: function() { var list = keys(); for (var i = 0; i < list.length; i++) area.removeItem(storagePrefix + list[i]); },
      key: function(index) { var list = keys(); var i = Number(index); return i >= 0 && i < list.length ? list[i] : null; }
    };
    return new Proxy({}, {
      get: function(target, prop) {
        if (prop === "length") return keys().length;
        if (prop === Symbol.toStringTag) return "Storage";
        if (typeof prop !== "string") return undefined;
        if (Object.prototype.hasOwnProperty.call(methods, prop)) return methods[prop];
        var value = area.getItem(storagePrefix + prop);
        return value === null ? undefined : value;
      },
      set: function(target, prop, value) {
        if (typeof prop === "string") area.setItem(storagePrefix + prop, String(value));
        return true;
      },
      deleteProperty: function(target, prop) {
        if (typeof prop === "string") area.removeItem(storagePrefix + prop);
        return true;
      },
      has: function(target, prop) {
        if (typeof prop !== "string") return false;
        return Object.prototype.hasOwnProperty.call(methods, prop) || area.getItem(storagePrefix + prop) !== null;
      },
      ownKeys: function() { return keys(); },
      getOwnPropertyDescriptor: function(target, prop) {
        if (typeof prop !== "string") return undefined;
        var value = area.getItem(storagePrefix + prop);
        if (value === null) return undefined;
        return { value: value, writable: true, enumerable: true, configurable: true };
      }
    });
  }
  try {
    var nativeLocal = window.localStorage;
    var nativeSession = window.sessionStorage;
    var localView = makeView(nativeLocal);
    var sessionView = makeView(nativeSession);
    Object.defineProperty(window, "localStorage", { configurable: true, enumerable: true, get: function() { return localView; } });
    Object.defineProperty(window, "sessionStorage", { configurable: true, enumerable: true, get: function() { return sessionView; } });
  } catch (e) {}
  try {
    if (globalThis.IDBFactory) {
      var idbPrefix = "vp|" + siteOrigin + "|";
      ["open", "deleteDatabase"].forEach(function(method) {
        var nativeMethod = IDBFactory.prototype[method];
        if (typeof nativeMethod !== "function") return;
        IDBFactory.prototype[method] = function(name) {
          var args = Array.prototype.slice.call(arguments);
          args[0] = idbPrefix + String(name);
          return nativeMethod.apply(this, args);
        };
      });
    }
  } catch (e) {}
  try {
    if (globalThis.CacheStorage) {
      var cachePrefix = "vp|" + siteOrigin + "|";
      var nativeOpen = CacheStorage.prototype.open;
      var nativeHas = CacheStorage.prototype.has;
      var nativeDelete = CacheStorage.prototype.delete;
      var nativeKeys = CacheStorage.prototype.keys;
      CacheStorage.prototype.open = function(name) { return nativeOpen.call(this, cachePrefix + String(name)); };
      CacheStorage.prototype.has = function(name) { return nativeHas.call(this, cachePrefix + String(name)); };
      CacheStorage.prototype.delete = function(name) { return nativeDelete.call(this, cachePrefix + String(name)); };
      CacheStorage.prototype.keys = function() {
        return nativeKeys.call(this).then(function(names) {
          return names.filter(function(name) { return name.indexOf(cachePrefix) === 0; }).map(function(name) { return name.slice(cachePrefix.length); });
        });
      };
      CacheStorage.prototype.match = function(request, options) {
        var self = this;
        return nativeKeys.call(this).then(function(names) {
          var scoped = names.filter(function(name) { return name.indexOf(cachePrefix) === 0; });
          function step(index) {
            if (index >= scoped.length) return undefined;
            return nativeOpen.call(self, scoped[index]).then(function(cache) { return cache.match(request, options); }).then(function(hit) { return hit || step(index + 1); });
          }
          return step(0);
        });
      };
    }
  } catch (e) {}
})();

if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
  try {
    navigator.serviceWorker.getRegistration("/").then(function(registration) {
      if (registration) return;
      return navigator.serviceWorker.register(cfg.sw, { scope: "/" });
    }).catch(function() {});
  } catch (e) {}
}
`;

const workerRuntimeTemplate = String.raw`
(function() {
  var marker = Symbol.for("VanilliaPXY.worker");
  if (globalThis[marker]) return;
  globalThis[marker] = true;
  var baseUrl = __VP_BASE__;
  var prefix = __VP_PREFIX__;
  var wsPath = __VP_WS__;
  var origin = location.origin;
  var mount = prefix.length > 1 && prefix.charAt(prefix.length - 1) === "/" ? prefix.slice(0, -1) : prefix;
  var absolutePrefix = /^https?:$/.test(location.protocol) || /^https?:/.test(origin) ? origin + prefix : prefix;
  var absoluteMount = /^https?:$/.test(location.protocol) || /^https?:/.test(origin) ? origin + mount : mount;
  var SKIP = /^(?:#|data:|blob:|about:|javascript:|mailto:|tel:|sms:|magnet:|filesystem:|ws:|wss:)/i;
  var HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
  function normalizeTarget(value) {
    var text = String(value == null ? "" : value);
    if (/^https?%3a/i.test(text)) {
      try { text = decodeURIComponent(text); } catch (e) {}
    }
    var match = /^(https?):\/(?!\/)/i.exec(text);
    if (match) text = match[1] + "://" + text.slice(match[0].length);
    return text;
  }
  function proxyUrl(href) {
    var text = String(href == null ? "" : href);
    var hashIndex = text.indexOf("#");
    var hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
    var target = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
    return absoluteMount + "?url=" + encodeURIComponent(target) + hash;
  }
  function isProxyQuery(value) {
    if (!mount) return false;
    var relative = value === mount || value.indexOf(mount + "?") === 0;
    var absolute = value === absoluteMount || value.indexOf(absoluteMount + "?") === 0;
    if (!relative && !absolute) return false;
    try {
      var parsed = new URL(value, "http://local");
      return parsed.pathname === mount && (parsed.searchParams.has("url") || parsed.searchParams.has("q"));
    } catch (e) {
      return false;
    }
  }
  function toProxy(value, baseOverride) {
    if (value == null) return value;
    var input = String(value).trim();
    if (!input) return value;
    if (SKIP.test(input)) return value;
    if (input.indexOf(prefix) === 0) {
      var relativePath = input.slice(prefix.length).split(/[?#]/, 1)[0];
      if (/^https?:\/\//i.test(normalizeTarget(relativePath))) return input;
    }
    if (input.indexOf(absolutePrefix) === 0) {
      var absolutePath = input.slice(absolutePrefix.length).split(/[?#]/, 1)[0];
      if (/^https?:\/\//i.test(normalizeTarget(absolutePath))) return input;
    }
    if (isProxyQuery(input)) return input;
    var resolved;
    try { resolved = new URL(input, baseOverride || baseUrl); } catch (e) { return value; }
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return value;
    if (resolved.origin === origin && resolved.pathname.indexOf(prefix) === 0 && /^https?:\/\//i.test(normalizeTarget(resolved.pathname.slice(prefix.length)))) return resolved.pathname + resolved.search + resolved.hash;
    if (resolved.origin === origin && resolved.pathname === mount && (resolved.searchParams.has("url") || resolved.searchParams.has("q"))) return resolved.pathname + resolved.search + resolved.hash;
    if (resolved.origin === origin && resolved.pathname.indexOf(prefix) !== 0) {
      try {
        var mapped = new URL(resolved.pathname + resolved.search + resolved.hash, baseUrl);
        if (mapped.protocol === "http:" || mapped.protocol === "https:") return proxyUrl(mapped.href);
      } catch (e) {}
    }
    return proxyUrl(resolved.href);
  }
  function unproxy(value) {
    try {
      var url = new URL(String(value), origin);
      if (url.origin !== origin) return null;
      if (url.pathname.indexOf(prefix) === 0) {
        var raw = normalizeTarget(url.pathname.slice(prefix.length)) + url.search + url.hash;
        return /^https?:\/\//i.test(raw) ? raw : null;
      }
      if (url.pathname === mount && url.searchParams.has("url")) {
        var target = normalizeTarget(url.searchParams.get("url"));
        return /^https?:\/\//i.test(target) ? target + url.hash : null;
      }
    } catch (e) {}
    return null;
  }
  function workerLocationBase() {
    try { if (self.location) return Object.getPrototypeOf(self.location); } catch (e) {}
    return Object.prototype;
  }
  function createLocationShim(getHref) {
    var shim = Object.create(workerLocationBase());
    var props = ["href", "origin", "protocol", "host", "hostname", "port", "pathname", "search", "hash"];
    function current() {
      var href = getHref();
      var raw = unproxy(href);
      try { return new URL(raw || href); } catch (e) { return new URL(baseUrl); }
    }
    for (var i = 0; i < props.length; i++) {
      (function(prop) {
        try {
          Object.defineProperty(shim, prop, {
            enumerable: true,
            configurable: false,
            get: function() { return current()[prop]; },
            set: function() {}
          });
        } catch (e) {}
      })(props[i]);
    }
    var methods = { assign: function() {}, reload: function() {}, replace: function() {}, toString: function() { return current().href; } };
    for (var name in methods) {
      try { Object.defineProperty(shim, name, { value: methods[name], enumerable: true, writable: false, configurable: false }); } catch (e) {}
    }
    return shim;
  }
  var locationShim = createLocationShim(function() { return self.location.href; });
  try {
    Object.defineProperty(globalThis, "$vp$loc", {
      configurable: true,
      enumerable: false,
      get: function() { return locationShim; },
      set: function() {}
    });
    Object.defineProperty(globalThis, "$vp$topLoc", { configurable: true, enumerable: false, get: function() { return locationShim; }, set: function() {} });
    Object.defineProperty(globalThis, "$vp$parentLoc", { configurable: true, enumerable: false, get: function() { return locationShim; }, set: function() {} });
    Object.defineProperty(globalThis, "$vp$openerLoc", { configurable: true, enumerable: false, get: function() { return locationShim; }, set: function() {} });
  } catch (e) {}
  function locationProp(obj) {
    if (obj === globalThis || obj === self) return locationShim;
    return obj.location;
  }
  function locationSet(obj, value) {
    if (obj === globalThis || obj === self) {
      locationShim.href = value;
      return;
    }
    obj.location = value;
  }
  try {
    Object.defineProperty(globalThis, "$vp$locProp", { configurable: true, enumerable: false, writable: true, value: locationProp });
    Object.defineProperty(globalThis, "$vp$locSet", { configurable: true, enumerable: false, writable: true, value: locationSet });
  } catch (e) {}

  var nativeFetch = typeof globalThis.fetch === "function" ? globalThis.fetch.bind(globalThis) : null;
  if (nativeFetch) {
    function bufferBody(body) {
      if (body && typeof ReadableStream !== "undefined" && body instanceof ReadableStream) return new Response(body).arrayBuffer();
      return null;
    }
    function buildRequest(proxied, input, init, preparedBody) {
      if (!(input instanceof Request)) {
        if (init === undefined) return proxied;
        var plain = {};
        for (var key in init) plain[key] = init[key];
        return new Request(proxied, plain);
      }
      var src = init || {};
      var opts = {};
      var names = ["method", "headers", "mode", "credentials", "cache", "redirect", "referrer", "referrerPolicy", "integrity", "keepalive", "signal"];
      for (var i = 0; i < names.length; i++) {
        var n = names[i];
        opts[n] = src[n] !== undefined ? src[n] : input[n];
      }
      var method = String(opts.method || "GET").toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        if (preparedBody !== undefined) opts.body = preparedBody;
        else if (src.body !== undefined) opts.body = src.body;
        else if (input.body && !input.bodyUsed) { opts.body = input.body; opts.duplex = "half"; }
      }
      return new Request(proxied, opts);
    }
    globalThis.fetch = function(input, init) {
      try {
        if (typeof input === "string" || input instanceof URL) {
          var proxied = String(toProxy(String(input)));
          var pending = init && bufferBody(init.body);
          if (pending) return pending.then(function(buf) {
            var plain = {};
            for (var key in init) plain[key] = init[key];
            plain.body = buf;
            return nativeFetch(proxied, plain);
          });
          return nativeFetch(proxied, init);
        }
        if (input instanceof Request) {
          var target = String(toProxy(input.url));
          var method = String((init && init.method) || input.method || "GET").toUpperCase();
          var hasInitBody = Boolean(init) && init.body !== undefined;
          var pendingInit = hasInitBody ? bufferBody(init.body) : null;
          if (pendingInit) return pendingInit.then(function(buf) { return nativeFetch(buildRequest(target, input, init, buf)); });
          if (!hasInitBody && method !== "GET" && method !== "HEAD" && input.body && !input.bodyUsed) {
            return input.arrayBuffer().then(function(buf) { return nativeFetch(buildRequest(target, input, init, buf)); });
          }
          return nativeFetch(buildRequest(target, input, init));
        }
      } catch (e) {
        return Promise.reject(e);
      }
      return nativeFetch(input, init);
    };
    try {
      var reqDesc = Object.getOwnPropertyDescriptor(Request.prototype, "url");
      if (reqDesc && reqDesc.get && reqDesc.configurable) {
        Object.defineProperty(Request.prototype, "url", { configurable: true, enumerable: reqDesc.enumerable, get: function() { var raw = unproxy(reqDesc.get.call(this)); return raw || reqDesc.get.call(this); } });
      }
    } catch (e) {}
    try {
      var resDesc = Object.getOwnPropertyDescriptor(Response.prototype, "url");
      if (resDesc && resDesc.get && resDesc.configurable) {
        Object.defineProperty(Response.prototype, "url", { configurable: true, enumerable: resDesc.enumerable, get: function() { var raw = unproxy(resDesc.get.call(this)); return raw || resDesc.get.call(this); } });
      }
    } catch (e) {}
  }

  if (typeof XMLHttpRequest === "function") {
    var nativeOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function(method, url) {
      var args = Array.prototype.slice.call(arguments);
      if (args.length > 1) args[1] = String(toProxy(String(url)));
      return nativeOpen.apply(this, args);
    };
  }
  var NativeWorkerRequest = globalThis.Request;
  if (NativeWorkerRequest) {
    var WorkerRequest = function(input, init) {
      if (typeof input === "string" || input instanceof URL) return init === undefined ? new NativeWorkerRequest(String(toProxy(String(input)))) : new NativeWorkerRequest(String(toProxy(String(input))), init);
      return init === undefined ? new NativeWorkerRequest(input) : new NativeWorkerRequest(input, init);
    };
    WorkerRequest.prototype = NativeWorkerRequest.prototype;
    try { globalThis.Request = WorkerRequest; } catch (e) {}
  }

  function websocketTarget(value) {
    var input = String(value).trim();
    var resolved;
    try {
      if (/^wss?:/i.test(input)) {
        var wsUrl = new URL(input);
        resolved = (wsUrl.protocol === "wss:" ? "https:" : "http:") + "//" + wsUrl.host + wsUrl.pathname + wsUrl.search;
      } else if (/^https?:/i.test(input)) {
        resolved = new URL(input).href;
      } else {
        resolved = new URL(input, baseUrl).href;
      }
    } catch (e) { return String(value); }
    return origin + wsPath + "?url=" + encodeURIComponent(resolved);
  }
  var NativeWebSocket = globalThis.WebSocket;
  if (NativeWebSocket) {
    var ProxyWebSocket = function(url, protocols) {
      var target = websocketTarget(url);
      return protocols === undefined ? new NativeWebSocket(target) : new NativeWebSocket(target, protocols);
    };
    ProxyWebSocket.prototype = NativeWebSocket.prototype;
    ["CONNECTING", "OPEN", "CLOSING", "CLOSED"].forEach(function(key) { ProxyWebSocket[key] = NativeWebSocket[key]; });
    try { globalThis.WebSocket = ProxyWebSocket; } catch (e) {}
  }
  var NativeEventSource = globalThis.EventSource;
  if (NativeEventSource) {
    var ProxyEventSource = function(url, config) {
      var target = String(toProxy(String(url)));
      return config === undefined ? new NativeEventSource(target) : new NativeEventSource(target, config);
    };
    ProxyEventSource.prototype = NativeEventSource.prototype;
    try { globalThis.EventSource = ProxyEventSource; } catch (e) {}
  }
  var nativeImportScripts = typeof globalThis.importScripts === "function" ? globalThis.importScripts.bind(globalThis) : null;
  if (nativeImportScripts) {
    globalThis.importScripts = function() {
      var args = Array.prototype.map.call(arguments, function(url) {
        var input = String(url);
        return /^(?:blob:|data:)/i.test(input) ? input : String(toProxy(input));
      });
      return nativeImportScripts.apply(globalThis, args);
    };
  }
  ["Worker", "SharedWorker"].forEach(function(name) {
    var Native = globalThis[name];
    if (!Native) return;
    var Proxy = function(scriptURL, options) {
      var input = String(scriptURL);
      var target = /^(?:blob:|data:)/i.test(input) ? input : String(toProxy(input));
      return options === undefined ? new Native(target) : new Native(target, options);
    };
    Proxy.prototype = Native.prototype;
    try { globalThis[name] = Proxy; } catch (e) {}
  });
})();
`;

export function serializeConfig(cfg) {
  return JSON.stringify(cfg)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function runtimeScript(cfg) {
  return "<script data-vanillia-runtime>(function(cfg){" + pageRuntimeBody + "})(" + serializeConfig(cfg) + ");</script>";
}

export function workerRuntime(baseUrl, prefix, wsPath) {
  return workerRuntimeTemplate
    .split("__VP_BASE__").join(JSON.stringify(String(baseUrl)))
    .split("__VP_PREFIX__").join(JSON.stringify(String(prefix)))
    .split("__VP_WS__").join(JSON.stringify(String(wsPath)));
}
