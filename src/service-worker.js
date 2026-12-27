const workerBody = String.raw`
var prefix = __VP_PREFIX__;
var mount = __VP_MOUNT__;
var swPath = __VP_SW__;
var ownOrigin = self.location.origin;
var fallbackTarget = new URL(self.location.href).searchParams.get("target") || "";
var exactInternal = [swPath, "/favicon", "/favicon.ico", "/api/icon", "/api/cookie", "/health", "/robots.txt", "/ws", mount];

self.addEventListener("install", function(event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", function(event) {
  event.waitUntil(self.clients.claim());
});

function normalizeTarget(value) {
  var text = String(value == null ? "" : value);
  if (/^https?%3a/i.test(text)) {
    try { text = decodeURIComponent(text); } catch (e) {}
  }
  var match = /^(https?):\/(?!\/)/i.exec(text);
  if (match) text = match[1] + "://" + text.slice(match[0].length);
  return text;
}

function upstreamOf(value) {
  if (!value) return null;
  var url;
  try {
    url = new URL(value, ownOrigin);
  } catch (e) {
    return null;
  }
  if (url.origin !== ownOrigin) return null;
  if (url.pathname.indexOf(prefix) === 0) {
    var raw = normalizeTarget(url.pathname.slice(prefix.length)) + url.search + url.hash;
    return /^https?:\/\//i.test(raw) ? raw : null;
  }
  if (url.pathname === mount && url.searchParams.has("url")) {
    var target = normalizeTarget(url.searchParams.get("url"));
    return /^https?:\/\//i.test(target) ? target + url.hash : null;
  }
  return null;
}

function isInternal(pathname) {
  if (exactInternal.indexOf(pathname) >= 0) return true;
  if (pathname.indexOf("/api/") === 0 || pathname.indexOf("/wisp/") === 0) return true;
  return false;
}

function resolveBase(event, request) {
  var clientPromise = event.clientId ? self.clients.get(event.clientId).catch(function() { return null; }) : Promise.resolve(null);
  return clientPromise.then(function(client) {
    var base = client ? upstreamOf(client.url) : null;
    if (base) return base;
    var referrer = upstreamOf(request.referrer);
    if (referrer) return referrer;
    if (fallbackTarget) {
      try { return new URL("/", fallbackTarget).href; } catch (e) {}
    }
    return null;
  });
}

function proxyHref(target) {
  var text = String(target == null ? "" : target);
  var hashIndex = text.indexOf("#");
  var hash = hashIndex >= 0 ? text.slice(hashIndex) : "";
  var base = hashIndex >= 0 ? text.slice(0, hashIndex) : text;
  return mount + "?url=" + encodeURIComponent(base) + hash;
}

function proxyRequest(event, request, url) {
  return resolveBase(event, request).then(function(base) {
    if (!base) return fetch(request);
    var target;
    try {
      target = new URL(url.pathname + url.search + url.hash, base).href;
    } catch (e) {
      return fetch(request);
    }
    if (!/^https?:\/\//i.test(target)) return fetch(request);
    var proxied = ownOrigin + proxyHref(target);
    if (request.mode === "navigate" && (request.method === "GET" || request.method === "HEAD")) {
      return Response.redirect(proxied, 302);
    }
    var init = { method: request.method, headers: request.headers, credentials: "include", redirect: "follow" };
    if (request.method === "GET" || request.method === "HEAD") return fetch(proxied, init);
    if (!request.body) return fetch(proxied, init);
    return request.arrayBuffer().then(function(buffer) {
      init.body = buffer;
      return fetch(proxied, init);
    }).catch(function() {
      return fetch(request);
    });
  }).catch(function() {
    return fetch(request);
  });
}

self.addEventListener("fetch", function(event) {
  var request = event.request;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }
  if (url.origin !== ownOrigin) return;
  if (url.pathname.indexOf(prefix) === 0) return;
  if (isInternal(url.pathname)) return;
  event.respondWith(proxyRequest(event, request, url));
});
`;

export function serviceWorkerScript({ prefix = "/vanillia/", mount = "/vanillia", swPath = "/service-worker.js" } = {}) {
  return workerBody
    .split("__VP_PREFIX__").join(JSON.stringify(String(prefix)))
    .split("__VP_MOUNT__").join(JSON.stringify(String(mount)))
    .split("__VP_SW__").join(JSON.stringify(String(swPath)));
}

export function serviceWorkerResponse(options = {}) {
  return new Response(serviceWorkerScript(options), {
    status: 200,
    headers: {
      "content-type": "application/javascript; charset=utf-8",
      "cache-control": "no-cache, no-store, must-revalidate",
      "service-worker-allowed": "/"
    }
  });
}
