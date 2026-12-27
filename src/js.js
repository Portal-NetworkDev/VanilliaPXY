import { Parser } from "acorn";
import * as eslintScope from "eslint-scope";

const { analyze } = eslintScope;

const GLOBAL_OBJECTS = new Set(["window", "document", "self", "globalThis"]);
const FRAME_OBJECTS = new Set(["top", "parent", "opener"]);
const SHIMS = {
  self: "$vp$loc",
  top: "$vp$topLoc",
  parent: "$vp$parentLoc",
  opener: "$vp$openerLoc"
};

const cache = new Map();
const cacheLimit = 24 * 1024 * 1024;
let cacheBytes = 0;

function memberName(node) {
  if (!node || node.type !== "MemberExpression") return null;
  if (!node.computed && node.property.type === "Identifier") return node.property.name;
  if (node.computed && node.property.type === "Literal" && typeof node.property.value === "string") return node.property.value;
  return null;
}

function isWriteTarget(node, parent) {
  if (!parent) return false;
  if (parent.type === "AssignmentExpression" && parent.left === node) return true;
  if (parent.type === "AssignmentPattern" && parent.left === node) return true;
  if (parent.type === "UpdateExpression" && parent.argument === node) return true;
  if (parent.type === "UnaryExpression" && parent.operator === "delete" && parent.argument === node) return true;
  if ((parent.type === "ForInStatement" || parent.type === "ForOfStatement") && parent.left === node) return true;
  if (parent.type === "CallExpression" && parent.callee === node) return true;
  if (parent.type === "NewExpression" && parent.callee === node) return true;
  if (parent.type === "TaggedTemplateExpression" && parent.tag === node) return true;
  return false;
}

function globalKind(node, refs) {
  if (!node) return null;
  if (node.type === "ChainExpression") return globalKind(node.expression, refs);
  if (node.type === "Identifier") {
    if (!refs.has(node) || refs.get(node) !== null) return null;
    if (GLOBAL_OBJECTS.has(node.name)) return "self";
    if (FRAME_OBJECTS.has(node.name)) return node.name;
    return null;
  }
  if (node.type === "MemberExpression") {
    const prop = memberName(node);
    if (!prop || prop === "location") return null;
    const base = globalKind(node.object, refs);
    if (base !== "self") return null;
    if (prop === "document" || prop === "window" || prop === "self") return "self";
    if (FRAME_OBJECTS.has(prop)) return prop;
    return null;
  }
  return null;
}

function parseSource(source, moduleMode) {
  const options = { ecmaVersion: "latest", allowHashBang: true, allowAwaitOutsideFunction: true, ranges: true };
  const tryParse = (sourceType) => {
    try {
      return {
        ast: Parser.parse(source, { ...options, sourceType, allowReturnOutsideFunction: sourceType === "script" }),
        sourceType
      };
    } catch {
      return null;
    }
  };
  if (moduleMode) return tryParse("module") || tryParse("script");
  return tryParse("script") || tryParse("module");
}

function collectReferences(ast, sourceType) {
  const scopeManager = analyze(ast, { ecmaVersion: 2022, sourceType });
  const refs = new Map();
  for (const scope of scopeManager.scopes) {
    for (const reference of scope.references) {
      refs.set(reference.identifier, reference.resolved || null);
    }
  }
  return refs;
}

function walk(node, parent, grand, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node, parent, grand);
  for (const key in node) {
    if (key === "type" || key === "start" || key === "end") continue;
    const value = node[key];
    if (!value) continue;
    if (Array.isArray(value)) {
      for (const child of value) {
        if (child && typeof child.type === "string") walk(child, node, parent, visit);
      }
    } else if (typeof value.type === "string") {
      walk(value, node, parent, visit);
    }
  }
}

function transform(source, moduleMode) {
  const parsed = parseSource(source, moduleMode);
  if (!parsed) return source;
  let refs;
  try {
    refs = collectReferences(parsed.ast, parsed.sourceType);
  } catch {
    return source;
  }
  const memberEdits = [];
  const identEdits = [];
  walk(parsed.ast, null, null, (node, parent, grand) => {
    if (node.type === "MemberExpression") {
      if (memberName(node) !== "location") return;
      const kind = globalKind(node.object, refs);
      if (kind) {
        memberEdits.push({ start: node.start, end: node.end, text: SHIMS[kind] });
        return;
      }
      if (!node.object || node.object.type === "Super") return;
      const objectText = source.slice(node.object.start, node.object.end);
      if (!objectText || objectText.includes("?.") || objectText.includes("location")) return;
      if (parent && parent.type === "AssignmentExpression" && parent.operator === "=" && parent.left === node && !node.optional) {
        const valueText = source.slice(parent.right.start, parent.right.end);
        if (!valueText || valueText.includes("location")) return;
        memberEdits.push({ start: parent.start, end: parent.end, text: "$vp$locSet((" + objectText + "), (" + valueText + "))" });
        return;
      }
      if (node.optional || isWriteTarget(node, parent)) return;
      memberEdits.push({ start: node.start, end: node.end, text: "$vp$locProp((" + objectText + "))" });
      return;
    }
    if (node.type !== "Identifier" || node.name !== "location") return;
    if (!refs.has(node) || refs.get(node) !== null) return;
    if (parent) {
      if (parent.type === "MemberExpression" && parent.property === node) return;
      if (parent.type === "Property" && parent.shorthand && parent.value === node) {
        if (grand && grand.type === "ObjectPattern") return;
        identEdits.push({ start: node.start, end: node.end, text: "location: $vp$loc" });
        return;
      }
      if (parent.type === "Property" && parent.key === node && !parent.computed && parent.value !== node) return;
      if (parent.type === "PropertyDefinition" && parent.key === node && !parent.computed) return;
      if (parent.type === "MethodDefinition" && parent.key === node && !parent.computed) return;
      if (parent.type === "ExportSpecifier" || parent.type === "ImportSpecifier") return;
      if (parent.type === "LabeledStatement" || parent.type === "BreakStatement" || parent.type === "ContinueStatement") return;
    }
    identEdits.push({ start: node.start, end: node.end, text: "$vp$loc" });
  });
  if (!memberEdits.length && !identEdits.length) return source;
  memberEdits.sort((a, b) => a.start - b.start);
  const filtered = identEdits.filter(edit => !memberEdits.some(range => edit.start >= range.start && edit.end <= range.end));
  const edits = memberEdits.concat(filtered).sort((a, b) => a.start - b.start || a.end - b.end);
  let out = "";
  let position = 0;
  for (const edit of edits) {
    if (edit.start < position) continue;
    out += source.slice(position, edit.start) + edit.text;
    position = edit.end;
  }
  return out + source.slice(position);
}

function remember(source, result) {
  const size = result.length * 2;
  if (size > cacheLimit / 4) return;
  cache.set(source, result);
  cacheBytes += size;
  while (cacheBytes > cacheLimit && cache.size > 1) {
    const oldest = cache.keys().next().value;
    const value = cache.get(oldest);
    cache.delete(oldest);
    cacheBytes -= value.length * 2;
  }
}

export function rewriteJsSource(source, { module = false } = {}) {
  const text = String(source ?? "");
  if (!text || text.indexOf("location") < 0) return text;
  const cached = cache.get(text);
  if (cached !== undefined) {
    cache.delete(text);
    cache.set(text, cached);
    return cached;
  }
  let result;
  try {
    result = transform(text, module);
  } catch {
    result = text;
  }
  remember(text, result);
  return result;
}
