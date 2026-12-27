import { proxyValue, proxyFormValue, proxyPathHref, rewriteSrcset } from "./url.js";
import { rewriteJsSource } from "./js.js";

const RAW_TEXT_TAGS = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "plaintext"]);
const URL_ATTRIBUTES = new Set(["href", "src", "action", "poster", "cite", "formaction", "manifest", "background", "xlink:href"]);
const JS_TYPES = new Set(["", "text/javascript", "application/javascript", "application/x-javascript", "text/ecmascript", "application/ecmascript", "text/jscript"]);
const BASE_TAG = /<base\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const ICON_LINK = /<link\b(?=[^>]*\brel\s*=\s*(?:"[^"]*icon[^"]*"|'[^']*icon[^']*'|[^\s>]*icon))[^>]*>/i;
const REFRESH_CONTENT = /^(\s*[\d.]*\s*;?\s*url\s*=\s*)(['"]?)(.*?)(\2)\s*$/i;

export function decodeEntities(value) {
  return String(value ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);/gi, (match, code) => {
      const n = parseInt(code, 16);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    })
    .replace(/&#(\d+);/g, (match, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    });
}

function escapeAttr(value, quote) {
  let out = String(value ?? "").replace(/&/g, "&amp;");
  if (quote === "'") out = out.replace(/'/g, "&#39;");
  else out = out.replace(/"/g, "&quot;");
  return out;
}

function parseAttributes(html, start, end, baseOffset) {
  const attrs = [];
  let i = start;
  while (i < end) {
    while (i < end && /[\s/]/.test(html[i])) i++;
    if (i >= end) break;
    const nameStart = i;
    while (i < end && !/[\s=/>]/.test(html[i])) i++;
    const name = html.slice(nameStart, i);
    if (!name) {
      i++;
      continue;
    }
    let j = i;
    while (j < end && /\s/.test(html[j])) j++;
    let value = null;
    let quote = "";
    let attrEnd = i;
    if (html[j] === "=") {
      j++;
      while (j < end && /\s/.test(html[j])) j++;
      quote = html[j] === "\"" || html[j] === "'" ? html[j] : "";
      if (quote) {
        const valueStart = j + 1;
        const close = html.indexOf(quote, valueStart);
        const valueEnd = close < 0 || close > end ? end : close;
        value = html.slice(valueStart, valueEnd);
        j = valueEnd + 1;
      } else {
        const valueStart = j;
        while (j < end && !/[\s>]/.test(html[j])) j++;
        value = html.slice(valueStart, j);
      }
      attrEnd = j;
    }
    attrs.push({
      name,
      lower: name.toLowerCase(),
      start: nameStart - baseOffset,
      end: attrEnd - baseOffset,
      value,
      quote
    });
    i = attrEnd;
  }
  return attrs;
}

function applyEdits(text, edits) {
  if (!edits.length) return text;
  edits.sort((a, b) => b.start - a.start);
  let out = text;
  for (const edit of edits) out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
  return out;
}

function attrMap(attrs) {
  const map = new Map();
  for (const attr of attrs) if (!map.has(attr.lower)) map.set(attr.lower, attr);
  return map;
}

function scriptType(type) {
  return String(type || "").split(";", 1)[0].trim().toLowerCase();
}

export function rewriteCss(css, base, prefix) {
  const text = String(css ?? "");
  if (!text) return text;
  let out = text.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi, (match, doubleQuoted, singleQuoted, bare) => {
    const value = doubleQuoted ?? singleQuoted ?? bare ?? "";
    const quote = doubleQuoted !== undefined ? "\"" : singleQuoted !== undefined ? "'" : "";
    const rewritten = proxyValue(value, base, prefix);
    if (rewritten === value) return match;
    return "url(" + quote + rewritten + quote + ")";
  });
  out = out.replace(/(@import\s+)("([^"]*)"|'([^']*)')/gi, (match, lead, wrapped, doubleQuoted, singleQuoted) => {
    const value = doubleQuoted ?? singleQuoted ?? "";
    const quote = doubleQuoted !== undefined ? "\"" : "'";
    const rewritten = proxyValue(value, base, prefix);
    if (rewritten === value) return match;
    return lead + quote + rewritten + quote;
  });
  return out;
}

function urlLikeSpecifier(value, base) {
  if (typeof value !== "string") return false;
  if (!/^(?:\.{0,2}\/|[a-z][a-z0-9+.-]*:)/i.test(value)) return false;
  try {
    new URL(value, base);
    return true;
  } catch {
    return false;
  }
}

export function rewriteImportMap(json, base, prefix) {
  try {
    const map = JSON.parse(json);
    if (!map || typeof map !== "object") return json;
    const rewriteMap = (entries) => {
      if (!entries || typeof entries !== "object") return entries;
      const next = {};
      for (const key of Object.keys(entries)) {
        let newKey = key;
        if (urlLikeSpecifier(key, base)) {
          const rewrittenKey = proxyValue(key, base, prefix);
          if (rewrittenKey !== key) newKey = rewrittenKey;
        }
        let value = entries[key];
        if (typeof value === "string") {
          const rewrittenValue = proxyValue(value, base, prefix);
          if (rewrittenValue !== value) value = rewrittenValue;
        }
        next[newKey] = value;
      }
      return next;
    };
    if (map.imports) map.imports = rewriteMap(map.imports);
    if (map.scopes && typeof map.scopes === "object") {
      const scopes = {};
      for (const scopeKey of Object.keys(map.scopes)) {
        let newKey = scopeKey;
        if (urlLikeSpecifier(scopeKey, base)) {
          const rewrittenKey = proxyValue(scopeKey, base, prefix);
          if (rewrittenKey !== scopeKey) newKey = rewrittenKey;
        }
        scopes[newKey] = rewriteMap(map.scopes[scopeKey]);
      }
      map.scopes = scopes;
    }
    delete map.integrity;
    return JSON.stringify(map);
  } catch {
    return json;
  }
}

export function rewriteManifest(text, manifestUrl, prefix) {
  try {
    const data = JSON.parse(text);
    if (!data || typeof data !== "object") return text;
    const fix = (value) => (typeof value === "string" ? proxyValue(value, manifestUrl, prefix) : value);
    for (const field of ["start_url", "scope", "id"]) if (typeof data[field] === "string") data[field] = fix(data[field]);
    const fixIcons = (list) => {
      if (!Array.isArray(list)) return;
      for (const icon of list) if (icon && typeof icon.src === "string") icon.src = fix(icon.src);
    };
    fixIcons(data.icons);
    fixIcons(data.screenshots);
    if (Array.isArray(data.shortcuts)) {
      for (const shortcut of data.shortcuts) {
        if (!shortcut) continue;
        if (typeof shortcut.url === "string") shortcut.url = fix(shortcut.url);
        fixIcons(shortcut.icons);
      }
    }
    if (data.share_target && typeof data.share_target.action === "string") data.share_target.action = fix(data.share_target.action);
    if (Array.isArray(data.protocol_handlers)) {
      for (const handler of data.protocol_handlers) if (handler && typeof handler.url === "string") handler.url = fix(handler.url);
    }
    if (Array.isArray(data.file_handlers)) {
      for (const handler of data.file_handlers) if (handler && typeof handler.action === "string") handler.action = fix(handler.action);
    }
    if (data.note_taking && typeof data.note_taking.new_note_url === "string") data.note_taking.new_note_url = fix(data.note_taking.new_note_url);
    return JSON.stringify(data);
  } catch {
    return text;
  }
}

function rewriteJsAttribute(code, module) {
  if (!code || code.indexOf("location") < 0) return code;
  return rewriteJsSource(code, { module: Boolean(module) });
}

function proxyFormEndpoint(value, state) {
  const decoded = decodeEntities(value);
  const trimmed = decoded.trim();
  if (!trimmed || trimmed.charAt(0) === "#") {
    try {
      const resolved = new URL(trimmed || state.pageUrl, state.base);
      if (resolved.protocol === "http:" || resolved.protocol === "https:") return proxyPathHref(resolved.href, state.prefix);
    } catch {}
    return decoded;
  }
  return proxyFormValue(trimmed, state.base, state.prefix);
}

function processTag(tagName, attrs, rawTag, state) {
  const { base, prefix, depth, svg } = state;
  const map = attrMap(attrs);
  const edits = [];
  let urlChanged = false;
  let skip = false;

  if (!svg) {
    if (tagName === "meta") {
      const equiv = String(map.get("http-equiv")?.value ?? "").trim().toLowerCase();
      const metaName = String(map.get("name")?.value ?? "").trim().toLowerCase();
      if (equiv === "content-security-policy" || equiv === "content-security-policy-report-only") skip = true;
      if (metaName === "referrer") skip = true;
    }
  }
  if (skip) return { text: "", skip: true };

  const setAttr = (attr, nextValue) => {
    const quote = attr.quote === "'" ? "'" : "\"";
    edits.push({ start: attr.start, end: attr.end, text: attr.name + "=" + quote + escapeAttr(nextValue, quote) + quote });
  };
  const removeAttr = (attr) => {
    edits.push({ start: attr.start, end: attr.end, text: "" });
  };

  for (const attr of attrs) {
    const lower = attr.lower;
    const value = attr.value;
    const isFormEndpoint = !svg && (lower === "formaction" || (tagName === "form" && lower === "action"));
    if (isFormEndpoint) {
      const decoded = decodeEntities(value ?? "");
      const rewritten = proxyFormEndpoint(value ?? "", state);
      if (rewritten !== decoded) setAttr(attr, rewritten);
      continue;
    }
    if (value == null) continue;

    if (lower === "style") {
      const decoded = decodeEntities(value);
      const rewritten = rewriteCss(decoded, base, prefix);
      if (rewritten !== decoded) setAttr(attr, rewritten);
      continue;
    }

    if (lower === "srcset" || lower === "imagesrcset") {
      const decoded = decodeEntities(value);
      const rewritten = rewriteSrcset(decoded, base, prefix);
      if (rewritten !== decoded) setAttr(attr, rewritten);
      continue;
    }

    if (lower === "srcdoc" && tagName === "iframe" && depth < 2) {
      const decoded = decodeEntities(value);
      const inner = rewriteHtml(decoded, base, {
        prefix,
        renderHead: state.renderHead,
        iconHref: "",
        depth: depth + 1
      });
      if (inner !== decoded) setAttr(attr, inner);
      continue;
    }

    if (lower === "ping") {
      const decoded = decodeEntities(value);
      const parts = decoded.split(/\s+/).filter(Boolean).map(part => proxyValue(part, base, prefix));
      const joined = parts.join(" ");
      if (joined !== decoded) setAttr(attr, joined);
      continue;
    }

    if (tagName === "meta" && lower === "content" && String(map.get("http-equiv")?.value ?? "").trim().toLowerCase() === "refresh") {
      const decoded = decodeEntities(value);
      const match = decoded.match(REFRESH_CONTENT);
      if (!match) continue;
      const target = match[3].trim();
      if (!target) continue;
      const rewritten = proxyValue(target, base, prefix);
      if (rewritten !== target) setAttr(attr, match[1] + match[2] + rewritten + match[4]);
      continue;
    }

    const isUrlAttr = URL_ATTRIBUTES.has(lower) || (lower === "data" && tagName === "object");
    if (isUrlAttr) {
      const decoded = decodeEntities(value);
      if (lower === "href" && /^javascript:/i.test(decoded.trim())) {
        const code = decoded.trim().slice("javascript:".length);
        if (code && !code.includes("%") && code.includes("location")) {
          const rewrittenCode = rewriteJsAttribute(code, false);
          if (rewrittenCode !== code) setAttr(attr, "javascript:" + rewrittenCode);
        }
        continue;
      }
      const rewritten = proxyValue(decoded, tagName === "base" && lower === "href" ? state.pageUrl : base, prefix);
      if (rewritten !== decoded) {
        setAttr(attr, rewritten);
        if (tagName === "script" || tagName === "link") urlChanged = true;
      }
      continue;
    }

    if (lower.length > 2 && lower.startsWith("on") && value.includes("location")) {
      const decoded = decodeEntities(value);
      const rewritten = rewriteJsAttribute(decoded, false);
      if (rewritten !== decoded) setAttr(attr, rewritten);
    }
  }

  if (urlChanged && (tagName === "script" || tagName === "link")) {
    const integrity = map.get("integrity");
    if (integrity) removeAttr(integrity);
  }

  if (!svg && tagName === "form" && !map.has("action")) {
    const encoded = proxyFormEndpoint("", state);
    if (encoded) {
      const insertAt = 1 + tagName.length;
      edits.push({ start: insertAt, end: insertAt, text: " action=\"" + escapeAttr(encoded, "\"") + "\"" });
    }
  }

  if (!edits.length) return { text: rawTag, skip: false };
  return { text: applyEdits(rawTag, edits), skip: false };
}

function parseOpenTag(html, lt) {
  const length = html.length;
  let j = lt + 1;
  while (j < length && !/[\s/>]/.test(html[j])) j++;
  const name = html.slice(lt + 1, j).toLowerCase();
  let k = j;
  let quote = "";
  while (k < length) {
    const ch = html[k];
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === "\"" || ch === "'") {
      quote = ch;
    } else if (ch === ">") {
      break;
    }
    k++;
  }
  const close = k < length ? k : length;
  const stop = k < length ? k + 1 : length;
  return { name, attrStart: j, attrEnd: close, close, stop, raw: html.slice(lt, stop) };
}

function findRawClose(html, tagName, from) {
  const pattern = new RegExp("</" + tagName + "(?=[\\s/>])", "ig");
  pattern.lastIndex = from;
  const match = pattern.exec(html);
  if (!match) return { contentEnd: html.length, closeEnd: html.length };
  const closeEnd = html.indexOf(">", match.index);
  return { contentEnd: match.index, closeEnd: closeEnd < 0 ? html.length : closeEnd + 1 };
}

function unwrapCdata(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith("<![CDATA[") && trimmed.endsWith("]]>")) {
    const inner = trimmed.slice(9, -3);
    return { inner, lead: text.slice(0, text.indexOf("<![CDATA[")), tail: text.slice(text.lastIndexOf("]]>") + 3) };
  }
  return null;
}

function rewriteRawContent(tagName, content, state) {
  if (tagName === "style") {
    const cdata = unwrapCdata(content);
    const inner = cdata ? cdata.inner : content;
    const rewritten = rewriteCss(inner, state.base, state.prefix);
    if (cdata) return cdata.lead + "<![CDATA[" + rewritten + "]]>" + cdata.tail;
    return rewritten;
  }
  if (tagName === "script") {
    const cdata = unwrapCdata(content);
    const inner = cdata ? cdata.inner : content;
    const type = scriptType(state.scriptType);
    if (type === "importmap") {
      const rewritten = rewriteImportMap(inner, state.base, state.prefix);
      return cdata ? cdata.lead + "<![CDATA[" + rewritten + "]]>" + cdata.tail : rewritten;
    }
    const isJs = type === "module" || JS_TYPES.has(type) || /(?:java|ecma)script|^text\/js/i.test(type);
    if (!isJs) return content;
    const rewritten = rewriteJsAttribute(inner, type === "module");
    if (rewritten === inner) return content;
    return cdata ? cdata.lead + "<![CDATA[" + rewritten + "]]>" + cdata.tail : rewritten;
  }
  return content;
}

function rewriteMarkup(html, pageUrl, options, svg) {
  const text = String(html ?? "");
  const prefix = options.prefix;
  const depth = options.depth || 0;
  let effectiveBase = pageUrl;
  let hasBase = false;
  if (!svg) {
    const baseMatch = text.match(BASE_TAG);
    if (baseMatch) {
      const rawHref = decodeEntities(baseMatch[1] ?? baseMatch[2] ?? baseMatch[3] ?? "").trim();
      if (rawHref) {
        try {
          const resolved = new URL(rawHref, pageUrl);
          if (resolved.protocol === "http:" || resolved.protocol === "https:") {
            effectiveBase = resolved.href;
            hasBase = true;
          }
        } catch {}
      }
    }
  }
  const headParts = [];
  if (!svg && options.renderHead) {
    const rendered = options.renderHead({ target: pageUrl, base: effectiveBase, hasBase });
    if (rendered) headParts.push(rendered);
  }
  if (!svg && options.iconHref && !ICON_LINK.test(text)) {
    headParts.push("<link rel=\"icon\" data-vanillia-icon href=\"" + escapeAttr(options.iconHref, "\"") + "\">");
  }
  const headMarkup = headParts.join("");
  const state = { base: effectiveBase, pageUrl, prefix, depth, svg, renderHead: options.renderHead, scriptType: "" };

  let out = "";
  let index = 0;
  let injected = false;
  let injectPosition = -1;
  const length = text.length;

  while (index < length) {
    const lt = text.indexOf("<", index);
    if (lt < 0) {
      out += text.slice(index);
      break;
    }
    if (lt > index) out += text.slice(index, lt);
    if (text.startsWith("<!--", lt)) {
      const end = text.indexOf("-->", lt + 4);
      const stop = end < 0 ? length : end + 3;
      out += text.slice(lt, stop);
      index = stop;
      continue;
    }
    if (text.startsWith("<![CDATA[", lt)) {
      const end = text.indexOf("]]>", lt + 9);
      const stop = end < 0 ? length : end + 3;
      out += text.slice(lt, stop);
      index = stop;
      continue;
    }
    const nextChar = text[lt + 1];
    if (nextChar === "!" || nextChar === "?") {
      const end = text.indexOf(">", lt + 2);
      const stop = end < 0 ? length : end + 1;
      out += text.slice(lt, stop);
      index = stop;
      continue;
    }
    if (nextChar === "/") {
      const end = text.indexOf(">", lt + 2);
      const stop = end < 0 ? length : end + 1;
      out += text.slice(lt, stop);
      index = stop;
      continue;
    }
    if (!nextChar || !/[A-Za-z]/.test(nextChar)) {
      out += "<";
      index = lt + 1;
      continue;
    }

    const tag = parseOpenTag(text, lt);
    const attrs = parseAttributes(text, tag.attrStart, tag.attrEnd, lt);
    const map = attrMap(attrs);
    state.scriptType = map.get("type")?.value ?? "";
    const hasSrc = map.has("src");
    const processed = processTag(tag.name, attrs, tag.raw, state);

    out += processed.text;
    if (processed.skip) {
      index = tag.stop;
      continue;
    }

    if (!svg && tag.name === "head" && !injected) {
      out += headMarkup;
      injected = true;
    } else if (!svg && tag.name === "html" && injectPosition < 0) {
      injectPosition = out.length;
    }

    index = tag.stop;

    if (RAW_TEXT_TAGS.has(tag.name) && tag.name !== "plaintext") {
      const found = findRawClose(text, tag.name, index);
      const content = text.slice(index, found.contentEnd);
      const closing = text.slice(found.contentEnd, found.closeEnd);
      if (tag.name === "script" && hasSrc) {
        out += content;
      } else {
        out += rewriteRawContent(tag.name, content, state);
      }
      out += closing;
      index = found.closeEnd;
    }
  }

  if (!injected && headMarkup) {
    if (injectPosition >= 0) out = out.slice(0, injectPosition) + headMarkup + out.slice(injectPosition);
    else {
      const doctype = out.match(/^\s*<!doctype\b[^>]*>/i);
      if (doctype) out = out.slice(0, doctype[0].length) + headMarkup + out.slice(doctype[0].length);
      else out = headMarkup + out;
    }
  }
  return out;
}

export function rewriteHtml(html, pageUrl, options = {}) {
  const opts = {
    prefix: options.prefix || "/vanillia/",
    renderHead: options.renderHead || null,
    iconHref: options.iconHref || "",
    depth: options.depth || 0
  };
  if (opts.depth > 2) return String(html ?? "");
  return rewriteMarkup(html, pageUrl, opts, false);
}

export function rewriteSvg(svg, svgUrl, options = {}) {
  const opts = {
    prefix: options.prefix || "/vanillia/",
    iconHref: "",
    depth: options.depth || 0
  };
  return rewriteMarkup(svg, svgUrl, opts, true);
}
