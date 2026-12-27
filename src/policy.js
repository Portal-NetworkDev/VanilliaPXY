const blockedHosts = new Set([
  "pornhub.com", "www.pornhub.com", "xvideos.com", "www.xvideos.com",
  "xhamster.com", "www.xhamster.com", "xnxx.com", "www.xnxx.com",
  "youporn.com", "www.youporn.com", "redtube.com", "www.redtube.com",
  "spankbang.com", "www.spankbang.com", "tube8.com", "www.tube8.com",
  "youjizz.com", "www.youjizz.com"
]);

const blockedSuffixes = [
  ".pornhub.com", ".xvideos.com", ".xhamster.com", ".xnxx.com", ".youporn.com",
  ".redtube.com", ".spankbang.com", ".tube8.com", ".youjizz.com"
];

export function parseTarget(value) {
  if (!value) return null;
  let target;
  try {
    target = new URL(String(value));
  } catch {
    return null;
  }
  if (target.username || target.password) return null;
  if (target.protocol !== "http:" && target.protocol !== "https:") return null;
  if (isBlockedHost(target.hostname)) return null;
  return target;
}

export function isBlockedHost(hostname) {
  const host = String(hostname ?? "").toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  return blockedHosts.has(host) || blockedSuffixes.some(suffix => host.endsWith(suffix));
}

export function isPrivateAddress(address) {
  let value = String(address ?? "").toLowerCase();
  if (value.includes(":")) {
    const normalized = value.replace(/^(?:0{1,4}:){5}ffff:/, "::ffff:").replace(/^(?:0{1,4}:){6}/, "::");
    const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    const hexMapped = normalized.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) {
      const high = parseInt(hexMapped[1], 16);
      const low = parseInt(hexMapped[2], 16);
      return isPrivateAddress([high >> 8, high & 255, low >> 8, low & 255].join("."));
    }
    if (normalized === "::" || normalized === "::1") return true;
    value = normalized;
    if (value.startsWith("fc") || value.startsWith("fd")) return true;
    if (/^fe[89ab]/.test(value)) return true;
    if (value.startsWith("ff")) return true;
    if (value.startsWith("64:ff9b:") || value.startsWith("100::")) return true;
    return false;
  }
  const parts = value.split(".").map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export async function validateTarget(value, { allowPrivate = false, lookup = null } = {}) {
  const target = parseTarget(value);
  if (!target) return null;
  if (allowPrivate) return target;
  const host = target.hostname.toLowerCase().replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost")) return null;
  if (host.startsWith("[") || host.includes(":") || IPV4.test(host)) {
    const bare = host.startsWith("[") ? host.slice(1, -1) : host;
    return isPrivateAddress(bare) ? null : target;
  }
  if (lookup) {
    let records;
    try {
      records = await lookup(host);
    } catch {
      return null;
    }
    if (!records.length || records.some(address => isPrivateAddress(address))) return null;
  }
  return target;
}

export async function validateRedirect(location, base, options = {}) {
  if (!location) return null;
  let resolved;
  try {
    resolved = new URL(location, base);
  } catch {
    return null;
  }
  return validateTarget(resolved.href, options);
}
