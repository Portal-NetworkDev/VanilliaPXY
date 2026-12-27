const maxPageSize = 2 * 1024 * 1024;
const maxIconSize = 4 * 1024 * 1024;
const maxRedirects = 5;
const iconAccept = "image/avif,image/webp,image/png,image/svg+xml,image/x-icon,image/*,*/*;q=0.1";

function tagAttr(tag, name) {
  const doubleQuoted = tag.match(new RegExp("\\b" + name + "\\s*=\\s*\"([^\"]*)\"", "i"));
  if (doubleQuoted) return doubleQuoted[1];
  const singleQuoted = tag.match(new RegExp("\\b" + name + "\\s*=\\s*'([^']*)'", "i"));
  if (singleQuoted) return singleQuoted[1];
  const bare = tag.match(new RegExp("\\b" + name + "\\s*=\\s*([^\\s>]+)", "i"));
  return bare ? bare[1] : null;
}

function decode(value) {
  return String(value ?? "").replace(/&amp;/gi, "&").replace(/&quot;/gi, "\"").replace(/&#39;/g, "'");
}

export function extractIcon(html, base) {
  const tags = String(html || "").match(/<link\b[^>]*>/gi) || [];
  let manifest = null;
  for (const tag of tags) {
    const rawHref = tagAttr(tag, "href");
    if (!rawHref) continue;
    const href = decode(rawHref);
    const rel = String(tagAttr(tag, "rel") || "").toLowerCase().split(/\s+/);
    if (rel.includes("manifest") && !manifest) manifest = href;
    if (rel.includes("icon") || rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed") || rel.includes("mask-icon")) {
      try {
        const url = new URL(href, base);
        if (url.protocol === "http:" || url.protocol === "https:") return { url: url.href, manifest };
      } catch {}
    }
  }
  return { url: null, manifest };
}

async function readLimited(body, limit) {
  const chunks = [];
  let size = 0;
  const iterator = body[Symbol.asyncIterator]();
  for (;;) {
    const step = await iterator.next();
    if (step.done) break;
    const bytes = step.value instanceof Uint8Array ? step.value : new Uint8Array(step.value);
    size += bytes.length;
    if (size > limit) {
      if (iterator.return) await iterator.return();
      return null;
    }
    chunks.push(bytes);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function headerValue(headers, name) {
  for (const [key, value] of headers) if (key === name) return value;
  return "";
}

export async function fetchSiteIcon(targetUrl, { upstream, validate, timeout = 30000 }) {
  async function fetchResource(initial, limit, accept) {
    let current = initial;
    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      const allowed = await validate(current);
      if (!allowed) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await upstream(allowed.href, {
          method: "GET",
          headers: { accept, "accept-encoding": "identity", "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" },
          body: null,
          signal: controller.signal
        });
        const location = headerValue(response.headers, "location");
        if (response.status >= 300 && response.status < 400 && location) {
          if (response.body && response.body[Symbol.asyncIterator]) {
            const iterator = response.body[Symbol.asyncIterator]();
            if (iterator.return) iterator.return().catch(() => {});
          }
          if (redirects >= maxRedirects) return null;
          current = new URL(location, allowed).href;
          continue;
        }
        if (response.status < 200 || response.status >= 300 || !response.body) return null;
        const body = await readLimited(response.body, limit);
        if (!body) return null;
        return { body, contentType: headerValue(response.headers, "content-type") || "application/octet-stream", url: allowed.href };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  }

  const allowedTarget = await validate(targetUrl);
  if (!allowedTarget) return null;
  let manifestUrl = null;
  const page = await fetchResource(allowedTarget.href, maxPageSize, "text/html,application/xhtml+xml,*/*;q=0.1");
  if (page) {
    const extracted = extractIcon(new TextDecoder().decode(page.body), page.url);
    if (extracted.manifest) {
      try {
        const resolved = new URL(extracted.manifest, page.url);
        if (resolved.protocol === "http:" || resolved.protocol === "https:") manifestUrl = resolved.href;
      } catch {}
    }
    if (extracted.url) {
      const icon = await fetchResource(extracted.url, maxIconSize, iconAccept);
      if (icon) return icon;
    }
  }
  if (manifestUrl) {
    const manifest = await fetchResource(manifestUrl, maxPageSize, "application/manifest+json,application/json,text/json,*/*;q=0.1");
    if (manifest) {
      try {
        const data = JSON.parse(new TextDecoder().decode(manifest.body));
        const icons = Array.isArray(data.icons) ? data.icons : [];
        const ranked = icons
          .filter(icon => icon && typeof icon.src === "string")
          .map(icon => {
            const score = String(icon.sizes || "").split(/\s+/).reduce((best, size) => {
              const match = size.match(/^(\d+)x(\d+)$/i);
              return match ? Math.max(best, Number(match[1]) * Number(match[2])) : best;
            }, 0);
            return { src: icon.src, score };
          })
          .sort((a, b) => b.score - a.score);
        for (const item of ranked) {
          let iconUrl;
          try {
            iconUrl = new URL(item.src, manifest.url);
          } catch {
            continue;
          }
          if (iconUrl.protocol !== "http:" && iconUrl.protocol !== "https:") continue;
          const icon = await fetchResource(iconUrl.href, maxIconSize, iconAccept);
          if (icon) return icon;
        }
      } catch {}
    }
  }
  const fallback = allowedTarget.origin + "/favicon.ico";
  return fetchResource(fallback, maxIconSize, iconAccept);
}
