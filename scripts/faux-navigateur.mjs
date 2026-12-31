// Un navigateur de carton pour Node : juste assez de page et de carte graphique pour construire la
// vraie scène et compter ce qu'elle demande à dessiner. Rien n'est affiché, et rien n'est installé.
// Tout y est figé (hasard, date, horloge) : deux passages donnent les mêmes nombres.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const PUBLIC = new URL("../public/", import.meta.url), noop = () => {};
const define = (o, k, value) => Object.defineProperty(o, k, { value, configurable: true, writable: true });

/** Ce que la carte graphique a reçu depuis le dernier clear(). */
export const drawn = { calls: 0, triangles: 0 };
export const clear = () => (drawn.calls = drawn.triangles = 0);
let who = null; // Map origine → { calls, triangles }, seulement si on la demande
let drawing = null; // objet en train d'être dessiné
function count(mode, n, copies = 1) {
  const t = mode === 4 ? (n / 3) * copies : 0; // 4 = TRIANGLES
  drawn.calls++, (drawn.triangles += t);
  if (!who) return;
  let o = drawing;
  while (o && !o._from) o = o.parent;
  const key = o?._from ?? "effets", e = who.get(key) ?? who.set(key, { calls: 0, triangles: 0 }).get(key);
  e.calls++, (e.triangles += t);
}

// ---------- Carte graphique ----------
const PARAMS = { VERSION: "WebGL 2.0", SHADING_LANGUAGE_VERSION: "WebGL GLSL ES 3.00", MAX_TEXTURE_IMAGE_UNITS: 32, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_TEXTURE_SIZE: 16384, MAX_CUBE_MAP_TEXTURE_SIZE: 16384, MAX_VERTEX_ATTRIBS: 16, MAX_VERTEX_UNIFORM_VECTORS: 4096, MAX_VARYING_VECTORS: 32, MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_SAMPLES: 8, MAX_UNIFORM_BUFFER_BINDINGS: 24, SCISSOR_BOX: new Int32Array([0, 0, 1, 1]), VIEWPORT: new Int32Array([0, 0, 1, 1]) };
const names = new Map(); // constante demandée → numéro, attribué à la première lecture
let next = 1e5;
const constant = (k) => names.get(k) ?? (names.set(k, k === "TRIANGLES" ? 4 : /^TEXTURE\d+$/.test(k) ? 33984 + Number(k.slice(7)) : next++), names.get(k));
const nameOf = (n) => [...names].find(([, v]) => v === n)?.[0];
const GL = {
  getExtension: (n) => (/color_buffer|float_linear/.test(n) ? {} : null), getSupportedExtensions: () => [], isContextLost: () => false,
  getContextAttributes: () => ({ alpha: false, antialias: false, depth: false, stencil: false }), getParameter: (p) => PARAMS[nameOf(p)] ?? 0,
  getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }), getShaderParameter: () => true, getShaderInfoLog: () => "", getProgramInfoLog: () => "",
  getProgramParameter: (p, k) => (/ACTIVE/.test(nameOf(k)) ? 0 : true), checkFramebufferStatus: () => constant("FRAMEBUFFER_COMPLETE"), getError: () => 0, getUniformLocation: () => ({}), getAttribLocation: () => 0,
  drawElements: (m, n) => count(m, n), drawArrays: (m, first, n) => count(m, n), drawElementsInstanced: (m, n, type, at, copies) => count(m, n, copies), drawArraysInstanced: (m, first, n, copies) => count(m, n, copies),
};
const gl = new Proxy({}, { get: (o, k) => GL[k] ?? o[k] ?? (typeof k !== "string" ? undefined : /^[A-Z]/.test(k) ? constant(k) : /^(create|fenceSync)/.test(k) ? () => ({}) : noop) });

// ---------- Dessin à plat ----------
const pixels = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }), ramp = () => ({ addColorStop: noop });
const pencil = (canvas) => new Proxy({ canvas, measureText: (s) => ({ width: String(s).length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }), createLinearGradient: ramp, createRadialGradient: ramp, createConicGradient: ramp, createPattern: () => ({ setTransform: noop }), getImageData: (x, y, w, h) => pixels(w, h), createImageData: pixels, getTransform: () => ({}) }, { get: (o, k) => (k in o ? o[k] : noop), set: (o, k, v) => ((o[k] = v), true) });

// ---------- Page ----------
class Element extends EventTarget {
  constructor(tag = "div") {
    super();
    const kinds = new Set();
    Object.assign(this, { tagName: tag.toUpperCase(), style: { setProperty: noop, removeProperty: noop }, dataset: {}, children: [], attributes: {}, parentNode: null, className: "", innerHTML: "", textContent: "", clientWidth: 1640, clientHeight: 1000, offsetParent: null });
    this.classList = { add: (...k) => k.forEach((x) => kinds.add(x)), remove: (...k) => k.forEach((x) => kinds.delete(x)), contains: (k) => kinds.has(k), toggle: (k, on = !kinds.has(k)) => (kinds[on ? "add" : "delete"](k), on) };
    if (tag === "canvas") Object.assign(this, { width: 300, height: 150 });
  }
  get ownerDocument() { return page; }
  /** Le HTML n'est pas lu : un élément rempli par innerHTML fait semblant d'avoir un premier enfant. */
  get firstChild() { return this.children[0] ?? (this._inside ??= new Element()); }
  get lastChild() { return this.children.at(-1) ?? this.firstChild; }
  getRootNode() { return page; }
  append(...list) { for (const c of list) if (c instanceof Element) c.remove(), this.children.push(c), (c.parentNode = this); }
  appendChild(c) { return this.append(c), c; }
  prepend(...list) { this.append(...list); }
  insertBefore(c) { return this.append(c), c; }
  removeChild(c) { return c.remove(), c; }
  replaceChildren(...list) { for (const c of [...this.children]) c.remove(); this.append(...list); }
  remove() { const up = this.parentNode; if (up) up.children.splice(up.children.indexOf(this), 1), (this.parentNode = null); }
  setAttribute(k, v) { this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  removeAttribute(k) { delete this.attributes[k]; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  contains() { return false; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 1640, bottom: 1000, width: 1640, height: 1000, x: 0, y: 0 }; }
  getContext(kind) { return kind === "2d" ? (this._pencil ??= pencil(this)) : ((gl.canvas = this), gl); }
  toDataURL() { return "data:,"; }
}
for (const k of ["focus", "blur", "click", "setPointerCapture", "releasePointerCapture", "scrollIntoView", "insertAdjacentHTML", "showModal", "close"]) Element.prototype[k] = noop;
/** Image « chargée » dès qu'on lui donne une adresse. */
class Picture extends Element {
  constructor() {
    super("img");
    Object.assign(this, { width: 64, height: 64, naturalWidth: 64, naturalHeight: 64, complete: true });
  }
  set src(v) { this._src = v, queueMicrotask(() => (this.onload?.({}), this.dispatchEvent(new Event("load")))); }
  get src() { return this._src; }
  decode() { return Promise.resolve(); }
}
const make = (tag) => (tag === "img" ? new Picture() : new Element(tag));
const page = Object.assign(new Element("html"), { createElement: make, createElementNS: (ns, tag) => make(tag), createTextNode: () => new Element("#text"), hasFocus: () => true, hidden: false, visibilityState: "visible", fonts: { ready: Promise.resolve(), load: async () => [], add: noop } });
Object.assign(page, { documentElement: page, body: new Element("body"), head: new Element("head"), activeElement: null, defaultView: globalThis, getElementById: () => null });

// ---------- Horloge à la main ----------
const START = Date.parse("2026-12-26T11:00:00Z"); // midi à Paris
let clock = 0, frames = [], timers = [], count_ = 0;
/** Passe dt millisecondes, puis appelle ce qui attendait (minuteries, puis image). */
export function step(dt = 1000 / 30) {
  clock += dt;
  const due = timers.filter((t) => t.at <= clock).sort((a, b) => a.at - b.at);
  timers = timers.filter((t) => t.at > clock);
  for (const t of due) t.every && timers.push({ ...t, at: clock + t.every }), t.f(...t.args);
  const list = frames;
  frames = [];
  for (const { f } of list) f(performance.now());
}
const later = (f, ms = 0, args = [], every = 0) => (timers.push({ id: ++count_, f, at: clock + Math.max(0, ms), args, every }), count_);

/** Met en place la fausse page. store = réglages enregistrés ; origins = dire d'où vient chaque objet dessiné. */
export async function install({ store = {}, origins = false } = {}) {
  const g = globalThis, bus = new EventTarget(), kept = new Map(Object.entries(store));
  let seed = 20261226;
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const RealDate = Date;
  g.Date = class extends RealDate {
    constructor(...a) { a.length ? super(...a) : super(START + clock); }
    static now() { return START + clock; }
  };
  performance.now = () => clock;
  g.requestAnimationFrame = (f) => (frames.push({ id: ++count_, f }), count_);
  g.cancelAnimationFrame = (id) => (frames = frames.filter((x) => x.id !== id));
  g.setTimeout = (f, ms, ...a) => later(f, ms, a), g.setInterval = (f, ms, ...a) => later(f, ms, a, Math.max(1, ms)), g.clearTimeout = g.clearInterval = (id) => (timers = timers.filter((t) => t.id !== id));
  Object.assign(g, { window: g, self: g, document: page, innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1, HTMLElement: Element, HTMLCanvasElement: Element, Element, Node: Element, Image: Picture, WebGL2RenderingContext: class {}, Path2D: class {}, ProgressEvent: Event });
  define(g, "localStorage", { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k) });
  define(g, "sessionStorage", { getItem: () => null, setItem: noop, removeItem: noop });
  define(g, "navigator", { userAgent: "Chrome/140", platform: "Linux", language: "fr", maxTouchPoints: 0 });
  define(g, "location", new URL("http://127.0.0.1/"));
  g.addEventListener = bus.addEventListener.bind(bus), g.removeEventListener = bus.removeEventListener.bind(bus), g.dispatchEvent = bus.dispatchEvent.bind(bus);
  g.matchMedia = () => Object.assign(new EventTarget(), { matches: false });
  g.getComputedStyle = () => ({ getPropertyValue: () => "" });
  g.ResizeObserver = g.MutationObserver = g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  g.createImageBitmap = async () => ({ width: 64, height: 64, close: noop });
  // Les modèles sont lus sur le disque, sans serveur.
  g.Request = class { constructor(url) { this.url = String(url); } };
  g.fetch = async (r) => {
    const path = String(r.url ?? r).replace(/^http:\/\/127\.0\.0\.1/, "").replace(/\?.*$/, ""), bytes = /^\//.test(path) ? await readFile(fileURLToPath(new URL("." + path, PUBLIC))) : Buffer.alloc(0);
    return { ok: true, status: 200, url: path, headers: new Headers(), arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), text: async () => bytes.toString(), json: async () => JSON.parse(bytes), blob: async () => new Blob([bytes]) };
  };
  if (!origins) return {};
  const { Object3D } = await import("three"), add = Object3D.prototype.add, P = Object3D.prototype;
  P.add = function (...list) {
    for (const o of list) if (o && !o._from) {
      const at = new Error().stack.split("\n").slice(2).map((l) => /public\/([\w-]+\.js):(\d+)/.exec(l)).find((m) => m && !/^(batch|gang|tiers|quarters)\./.test(m[1]));
      if (at) o._from = `${at[1]}:${at[2]}`;
    }
    return add.apply(this, list);
  };
  P.onBeforeRender = P.onBeforeShadow = function () { drawing = this; };
  P.onAfterRender = P.onAfterShadow = () => (drawing = null);
  return { start: () => (who = new Map()), stop: () => { const w = who; who = null; return w; } };
}
