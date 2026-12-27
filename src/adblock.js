const AD_DOMAINS = new Set([
  "doubleclick.net",
  "googlesyndication.com",
  "googlesyndication.net",
  "googleadservices.com",
  "googletagservices.com",
  "adservice.google.com",
  "2mdn.net",
  "admob.com",
  "adsafeprotected.com",
  "adnxs.com",
  "adnxs-simple.com",
  "appnexus.com",
  "amazon-adsystem.com",
  "criteo.com",
  "criteo.net",
  "taboola.com",
  "outbrain.com",
  "pubmatic.com",
  "rubiconproject.com",
  "magnite.com",
  "openx.net",
  "casalemedia.com",
  "contextweb.com",
  "indexww.com",
  "media.net",
  "adsrvr.org",
  "bidswitch.net",
  "smartadserver.com",
  "yieldmo.com",
  "teads.tv",
  "sharethrough.com",
  "mgid.com",
  "revcontent.com",
  "adskeeper.com",
  "zergnet.com",
  "zedo.com",
  "adform.net",
  "flashtalking.com",
  "serving-sys.com",
  "sizmek.com",
  "moatads.com",
  "doubleverify.com",
  "integralads.com",
  "mathtag.com",
  "adsymptotic.com",
  "turn.com",
  "adroll.com",
  "advertising.com",
  "adtechus.com",
  "yieldmanager.com",
  "yieldlab.net",
  "stickyadstv.com",
  "springserve.com",
  "innovid.com",
  "tremorhub.com",
  "telaria.com",
  "spotxchange.com",
  "spotx.tv",
  "freewheel.tv",
  "fwmrm.net",
  "mopub.com",
  "inmobi.com",
  "applovin.com",
  "smaato.net",
  "loopme.me",
  "beachfront.com",
  "popads.net",
  "popmyads.com",
  "propellerads.com",
  "onclickads.net",
  "adcash.com",
  "clickadu.com",
  "hilltopads.net",
  "adsterra.com",
  "exoclick.com",
  "trafficjunky.net",
  "playwire.com",
  "intergient.com",
  "ezoic.net",
  "mediavine.com",
  "adthrive.com",
  "raptive.com",
  "freestar.io",
  "freestar.com",
  "monumetric.com",
  "sovrn.com",
  "lijit.com",
  "triplelift.com",
  "gumgum.com",
  "undertone.com",
  "ads.tiktok.com",
  "ads-twitter.com",
  "static.ads-twitter.com",
  "px.ads.linkedin.com",
  "ads.linkedin.com",
  "snap.licdn.com",
  "ct.pinterest.com",
  "ads.pinterest.com",
  "alb.reddit.com",
  "px.quora.com",
  "bat.bing.com",
  "tr.snapchat.com",
  "an.yandex.ru"
]);

const TRACKER_DOMAINS = new Set([
  "google-analytics.com",
  "analytics.google.com",
  "googletagmanager.com",
  "comscore.com",
  "scorecardresearch.com",
  "quantserve.com",
  "imrworldwide.com",
  "clarity.ms",
  "hotjar.com",
  "hotjar.io",
  "fullstory.com",
  "mouseflow.com",
  "crazyegg.com",
  "luckyorange.com",
  "mc.yandex.ru",
  "analytics.tiktok.com",
  "analytics.twitter.com",
  "assoc-amazon.com",
  "omtrdc.net",
  "demdex.net",
  "everesttech.net",
  "krxd.net",
  "bluekai.com",
  "ml314.com",
  "exelator.com",
  "agkn.com",
  "tapad.com"
]);

const AD_SCRIPT_PATHS = /(?:^|\/)(?:adsbygoogle|fbevents|prebid(?:[-.][^/]*)?)\.js$/i;
const AD_PATH_PREFIXES = ["/pagead/", "/gampad/"];
const encoder = new TextEncoder();
const pixel = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), char => char.charCodeAt(0));

function headerOf(headers, name) {
  if (!headers) return "";
  const target = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === target) {
      const value = headers[key];
      return Array.isArray(value) ? value.join(", ") : String(value ?? "");
    }
  }
  return "";
}

function hostMatches(host, domains) {
  if (domains.has(host)) return true;
  const labels = host.split(".");
  for (let i = 1; i < labels.length - 1; i++) {
    if (domains.has(labels.slice(i).join("."))) return true;
  }
  return false;
}

export function adblockEnabled(env) {
  const source = env || (typeof process !== "undefined" && process.env ? process.env : null);
  return !(source && String(source.AD_BLOCK || "").toLowerCase() === "false");
}

export function isAdUrl(value, { navigation = false } = {}) {
  let url;
  try {
    url = value instanceof URL ? value : new URL(String(value));
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (hostMatches(host, AD_DOMAINS)) return true;
  if (navigation) return false;
  if (hostMatches(host, TRACKER_DOMAINS)) return true;
  const path = url.pathname || "/";
  if (AD_SCRIPT_PATHS.test(path)) return true;
  const lowerPath = path.toLowerCase();
  for (const prefix of AD_PATH_PREFIXES) if (lowerPath.startsWith(prefix)) return true;
  if ((host === "www.facebook.com" || host === "web.facebook.com" || host === "m.facebook.com" || host === "connect.facebook.net") && (path === "/tr" || path === "/tr/" || path.startsWith("/signals/"))) return true;
  if (host === "sc-static.net" && lowerPath.startsWith("/scevent")) return true;
  if ((host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com") && (lowerPath.startsWith("/api/stats/ads") || lowerPath.startsWith("/youtubei/v1/player/ad_break") || lowerPath.startsWith("/youtubei/v1/ad"))) return true;
  return false;
}

export function adblockResponse(request) {
  const headers = request.headers || {};
  const dest = headerOf(headers, "sec-fetch-dest").toLowerCase();
  const base = [["cache-control", "no-store"]];
  if (dest === "document") {
    return {
      status: 403,
      headers: [["content-type", "text/plain; charset=utf-8"], ["x-robots-tag", "noindex, nofollow, noarchive"], ["access-control-allow-origin", "*"], ...base],
      body: encoder.encode("Blocked by built-in ad blocker")
    };
  }
  if (dest === "script" || dest === "worker" || dest === "sharedworker" || dest === "serviceworker") {
    return {
      status: 200,
      headers: [["content-type", "application/javascript; charset=utf-8"], ["content-length", "0"], ["cross-origin-resource-policy", "cross-origin"], ...base],
      body: encoder.encode("")
    };
  }
  if (dest === "style" || dest === "stylesheet") {
    return {
      status: 200,
      headers: [["content-type", "text/css; charset=utf-8"], ["content-length", "0"], ["cross-origin-resource-policy", "cross-origin"], ...base],
      body: encoder.encode("")
    };
  }
  if (dest === "image") {
    return {
      status: 200,
      headers: [["content-type", "image/gif"], ["content-length", String(pixel.length)], ["cross-origin-resource-policy", "cross-origin"], ...base],
      body: pixel
    };
  }
  if (dest === "iframe" || dest === "frame" || dest === "embed" || dest === "object" || dest === "fencedframe") {
    return {
      status: 200,
      headers: [["content-type", "text/html; charset=utf-8"], ["content-length", "0"], ...base],
      body: encoder.encode("")
    };
  }
  return { status: 204, headers: [...base, ["access-control-allow-origin", "*"]], body: null };
}

export function adblockStyle() {
  return '<style data-vanillia-adblock>ins.adsbygoogle,.adsbygoogle,.adsbox,.ads,.adsense,.advert,.adverts,.sidebar-ads,.ads-wrapper,.ads-slot,.ad-banner,.ad-banners,.ad-container,.ad-wrapper,.ad-slot,.ad-unit,.ad-box,.ad-space,.ad-placeholder,.advertisement,.advertising,.sponsored-ad,.sponsored-content,.native-ad,.promoted-ad,.google-ad,.ads-container,#ad-banner,#ad-container,#ad-wrapper,#ad-slot,#google_ads_frame,[id^="google_ads"],[id*="google_ads"],[id^="div-gpt-ad"],[data-ad],[data-ad-client],[data-ad-slot],[data-ad-unit],[data-google-query-id],iframe[src*="doubleclick.net"],iframe[src*="googlesyndication.com"],iframe[src*="amazon-adsystem.com"],iframe[src*="googletagservices.com"],iframe[src*="adnxs.com"],iframe[src*="taboola"],iframe[src*="outbrain"],[class^="ad-"],[class*=" ad-"],[id^="ad-"],[id^="ad_"],[id*="-ad-"],[id*="_ad_"]{display:none !important}</style>';
}
