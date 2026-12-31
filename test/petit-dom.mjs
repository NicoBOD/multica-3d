// Un petit navigateur pour Node, sans dépendance : il lit le HTML que l'interface écrit, trouve les boutons et fait
// remonter les clics. Ni mise en page ni 3D (pour elle : scripts/faux-navigateur.mjs). Les mesures valent toutes zéro.
import { readFileSync } from "node:fs";
import vm from "node:vm";

const VOID = /^(area|base|br|col|hr|img|input|link|meta|source|track|wbr)$/, RAW = /^(script|style|textarea|title)$/;
const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, n, x, name) => (name ? NAMED[name] ?? all : String.fromCodePoint(n ? Number(n) : parseInt(x, 16))));
const encode = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`), noop = () => {};

// ---------- événements ----------
class Target {
  #heard = [];
  addEventListener(type, f, o) {
    const capture = o === true || Boolean(o?.capture);
    if (f && !this.#heard.some((h) => h.type === type && h.f === f && h.capture === capture)) this.#heard.push({ type, f, capture, once: Boolean(o?.once) });
    o?.signal?.addEventListener("abort", () => this.removeEventListener(type, f, o));
  }
  removeEventListener(type, f, o) {
    const capture = o === true || Boolean(o?.capture);
    this.#heard = this.#heard.filter((h) => h.type !== type || h.f !== f || h.capture !== capture);
  }
  hear(e, capture) {
    let stop = false;
    e.stopImmediatePropagation = () => ((stop = true), e.stopPropagation());
    Object.defineProperty(e, "currentTarget", { value: this, configurable: true });
    for (const h of [...this.#heard]) if (h.type === e.type && !stop && (capture === null || h.capture === capture)) {
      if (h.once) this.removeEventListener(h.type, h.f, h.capture);
      typeof h.f === "function" ? h.f.call(this, e) : h.f.handleEvent(e);
    }
    if (capture !== true) this[`on${e.type}`]?.(e);
  }
  dispatchEvent(e) {
    Object.defineProperty(e, "target", { value: this, configurable: true });
    const path = [];
    for (let x = this.parentNode; x; x = x.parentNode) path.push(x);
    if (path.at(-1) === document) path.push(win);
    for (const x of [...path].reverse()) if (!e.cancelBubble) x.hear(e, true);
    if (!e.cancelBubble) this.hear(e, null);
    if (e.bubbles) for (const x of path) if (!e.cancelBubble) x.hear(e, false);
    return !e.defaultPrevented;
  }
}

// ---------- sélecteurs ----------
const split = (s, sep) => { // au premier niveau : ni dans [], ni dans ()
  const out = [""];
  let deep = 0, quote = null;
  for (const c of s) {
    if (quote) quote = c === quote ? null : quote;
    else if (c === '"' || c === "'") quote = c;
    else if ("[(".includes(c)) deep++;
    else if ("])".includes(c)) deep--;
    if (!deep && !quote && sep.test(c)) out.push(c, "");
    else out[out.length - 1] += c;
  }
  return out;
};
const PART = /^(?:([\w*-]+)|#((?:\\.|[\w-])+)|\.((?:\\.|[\w-])+)|\[\s*([\w-]+)\s*(?:([~^$*|]?=)\s*(?:"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|([^\]\s]+))\s*)?\]|:([\w-]+)(?:\(((?:[^()]|\([^()]*\))*)\))?)/;
const bare = (s) => s.replace(/\\(.)/g, "$1");
const PSEUDO = {
  not: (el, a) => !matches(el, a), is: (el, a) => matches(el, a), where: (el, a) => matches(el, a), has: (el, a) => Boolean(el.querySelector(a)), scope: (el, a, root) => el === root,
  checked: (el) => el.checked || el.selected, disabled: (el) => el.disabled, enabled: (el) => !el.disabled, focus: (el) => document.activeElement === el, "focus-visible": (el) => document.activeElement === el, "focus-within": (el) => el.contains(document.activeElement),
  "first-child": (el) => el.parentNode?.children[0] === el, "last-child": (el) => el.parentNode?.children.at(-1) === el, "popover-open": () => false, hover: () => false, empty: (el) => !el.childNodes.length, root: (el) => el === document.documentElement,
};
function fits(el, compound, root) {
  for (let s = compound; s; ) {
    const m = PART.exec(s);
    if (!m) throw new Error(`Sélecteur que le petit navigateur ne connaît pas : ${compound}`);
    const [all, tag, id, cls, attr, op, a, b, c, pseudo, arg] = m;
    s = s.slice(all.length);
    if (tag && tag !== "*" && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
    if (id && el.id !== bare(id)) return false;
    if (cls && !el.classList.contains(bare(cls))) return false;
    if (attr) {
      const v = el.getAttribute(attr), want = bare(a ?? b ?? c ?? "");
      if (v === null || (op && !{ "=": v === want, "^=": v.startsWith(want), "$=": v.endsWith(want), "*=": v.includes(want), "~=": v.split(/\s+/).includes(want), "|=": v === want || v.startsWith(`${want}-`) }[op])) return false;
    }
    if (pseudo) {
      if (!PSEUDO[pseudo]) throw new Error(`Sélecteur que le petit navigateur ne connaît pas : ${compound}`);
      if (!PSEUDO[pseudo](el, arg, root)) return false;
    }
  }
  return true;
}
const known = new Map();
/** « a > b c » → [["a", ""], ["b", ">"], ["c", " "]] */
function read(selector) {
  if (known.has(selector)) return known.get(selector);
  const out = split(selector, /,/).filter((s) => s !== ",").map((one) => {
    const steps = [];
    let link = "";
    for (const s of split(one.trim(), /[\s>+~]/)) {
      if (!s) continue;
      if (/^[\s>+~]$/.test(s)) link = s.trim() || link || " ";
      else steps.push([s, link]), (link = "");
    }
    return steps;
  });
  known.set(selector, out);
  return out;
}
function chain(el, steps, root, n = steps.length - 1) {
  if (!(el instanceof Element) || !fits(el, steps[n][0], root)) return false;
  const link = steps[n][1];
  if (!n) return !link || (link === ">" ? el.parentNode === root : true);
  if (link === ">") return chain(el.parentNode, steps, root, n - 1);
  if (link === "+") return chain(el.previousElementSibling, steps, root, n - 1);
  for (let x = link === "~" ? el.previousElementSibling : el.parentNode; x; x = link === "~" ? x.previousElementSibling : x.parentNode) if (chain(x, steps, root, n - 1)) return true;
  return false;
}
const matches = (el, selector, root = null) => read(selector).some((steps) => chain(el, steps, root));

// ---------- éléments ----------
class Text {
  nodeType = 3; parentNode = null;
  constructor(data) { this.data = String(data); }
  get textContent() { return this.data; }
  remove() { this.parentNode?.removeChild(this); }
}
const css = () => new Proxy({ setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] ?? ""; } }, { get: (o, k) => o[k] ?? "" });
export class Element extends Target {
  nodeType = 1; parentNode = null; childNodes = []; style = css(); scrollTop = 0; scrollLeft = 0; selectionStart = 0; selectionEnd = 0;
  #attrs = new Map(); #value = null; #checked = null;
  constructor(tag = "div") {
    super();
    this.tagName = this.nodeName = tag.toUpperCase();
    if (tag === "template") this.content = new Element("fragment");
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === "string" ? this.#attrs.get(`data-${kebab(k)}`) : undefined), set: (_, k, v) => (this.setAttribute(`data-${kebab(k)}`, v), true), has: (_, k) => this.#attrs.has(`data-${kebab(k)}`),
      deleteProperty: (_, k) => (this.removeAttribute(`data-${kebab(k)}`), true), ownKeys: () => [...this.#attrs.keys()].filter((k) => k.startsWith("data-")).map((k) => k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())), getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    });
    const list = () => (this.className ? this.className.split(/\s+/) : []), put = (l) => (this.className = [...new Set(l)].join(" "));
    this.classList = { contains: (k) => list().includes(k), add: (...k) => put([...list(), ...k]), remove: (...k) => put(list().filter((x) => !k.includes(x))), toggle: (k, on = !list().includes(k)) => (put(on ? [...list(), k] : list().filter((x) => x !== k)), on) };
  }
  // attributs
  getAttribute(k) { return this.#attrs.get(k) ?? null; }
  setAttribute(k, v) { this.#attrs.set(k, String(v)); }
  removeAttribute(k) { this.#attrs.delete(k); }
  hasAttribute(k) { return this.#attrs.has(k); }
  toggleAttribute(k, on = !this.#attrs.has(k)) { on ? this.setAttribute(k, "") : this.removeAttribute(k); return on; }
  get attributes() { return [...this.#attrs].map(([name, value]) => ({ name, value })); }
  get className() { return this.getAttribute("class") ?? ""; }
  set className(v) { this.setAttribute("class", v); }
  get value() {
    if (this.tagName === "SELECT") return (this.options.find((o) => o.selected) ?? this.options[0])?.value ?? "";
    return this.#value ?? (this.tagName === "TEXTAREA" ? this.textContent : this.getAttribute("value") ?? (this.tagName === "OPTION" ? this.textContent : ""));
  }
  set value(v) {
    if (this.tagName === "SELECT") for (const o of this.options) o.selected = o.value === String(v);
    else this.#value = String(v ?? ""), (this.selectionStart = this.selectionEnd = this.#value.length);
  }
  get defaultValue() { return this.tagName === "TEXTAREA" ? this.textContent : this.getAttribute("value") ?? ""; }
  get checked() { return this.#checked ?? this.hasAttribute("checked"); }
  set checked(v) { this.#checked = Boolean(v); }
  get type() { return this.getAttribute("type") ?? { INPUT: "text", BUTTON: "submit" }[this.tagName] ?? ""; }
  set type(v) { this.setAttribute("type", v); }
  // arbre
  get children() { return this.childNodes.filter((x) => x.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes.at(-1) ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get parentElement() { return this.parentNode instanceof Element ? this.parentNode : null; }
  #beside(n, list) { return list?.[list.indexOf(this) + n] ?? null; }
  get nextSibling() { return this.#beside(1, this.parentNode?.childNodes); }
  get nextElementSibling() { return this.#beside(1, this.parentNode?.children); }
  get previousElementSibling() { return this.#beside(-1, this.parentNode?.children); }
  get isConnected() { return document.contains(this); }
  get ownerDocument() { return document; }
  get offsetParent() { for (let x = this; x instanceof Element; x = x.parentNode) if (x.hidden) return null; return this.isConnected ? document.body : null; }
  getRootNode() { return document; }
  contains(x) { for (; x; x = x.parentNode) if (x === this) return true; return false; }
  insertBefore(x, ref) {
    if (x.tagName === "FRAGMENT") return [...x.childNodes].forEach((c) => this.insertBefore(c, ref)), x;
    x.remove(), (x.parentNode = this);
    this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, x);
    return x;
  }
  #nodes(list) { return list.map((x) => (x?.nodeType ? x : new Text(x))); }
  appendChild(x) { return this.insertBefore(x, null); }
  append(...list) { this.#nodes(list).forEach((x) => this.appendChild(x)); }
  prepend(...list) { const first = this.firstChild; this.#nodes(list).forEach((x) => this.insertBefore(x, first)); }
  before(...list) { this.#nodes(list).forEach((x) => this.parentNode.insertBefore(x, this)); }
  after(...list) { const next = this.nextSibling; this.#nodes(list).forEach((x) => this.parentNode.insertBefore(x, next)); }
  replaceWith(...list) { this.before(...list), this.remove(); }
  replaceChildren(...list) { [...this.childNodes].forEach((x) => x.remove()), this.append(...list); }
  removeChild(x) {
    if (x.contains?.(document.activeElement)) document.activeElement = document.body;
    this.childNodes.splice(this.childNodes.indexOf(x), 1), (x.parentNode = null);
    return x;
  }
  remove() { this.parentNode?.removeChild(this); }
  cloneNode(deep) { const x = new Element(this.tagName.toLowerCase()); this.attributes.forEach((a) => x.setAttribute(a.name, a.value)); if (deep) x.innerHTML = this.innerHTML; return x; }
  get textContent() { return this.childNodes.map((x) => x.textContent).join(""); }
  set textContent(v) { this.replaceChildren(...(v === null || v === "" ? [] : [new Text(v)])); }
  get innerText() { return this.textContent; }
  get innerHTML() { return (this.content ?? this).childNodes.map((x) => (x.nodeType === 3 ? encode(x.data) : x.outerHTML)).join(""); }
  set innerHTML(html) { (this.content ?? this).replaceChildren(), parse(html, this.content ?? this); }
  get outerHTML() { const t = this.tagName.toLowerCase(); return `<${t}${this.attributes.map((a) => ` ${a.name}="${encode(a.value)}"`).join("")}>${VOID.test(t) ? "" : `${this.innerHTML}</${t}>`}`; }
  set outerHTML(html) { const box = new Element("fragment"); parse(html, box), this.replaceWith(...box.childNodes.slice()); }
  insertAdjacentHTML(where, html) { const box = new Element("fragment"); parse(html, box); this[{ beforebegin: "before", afterbegin: "prepend", beforeend: "append", afterend: "after" }[where]](...box.childNodes.slice()); }
  // recherche
  matches(s) { return matches(this, s); }
  closest(s) { for (let x = this; x instanceof Element; x = x.parentNode) if (matches(x, s)) return x; return null; }
  querySelectorAll(s) { const out = [], walk = (x) => { for (const c of x.children) matches(c, s, this) && out.push(c), walk(c); }; walk(this); return out; }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
  getElementsByTagName(s) { return this.querySelectorAll(s); }
  // formulaires
  get elements() { const list = this.querySelectorAll("input, select, textarea, button"); for (const x of list) if (x.name) list[x.name] ??= x; return list; }
  get form() { return this.closest("form"); }
  get options() { return this.querySelectorAll("option"); }
  get selected() { return this.#checked ?? this.hasAttribute("selected"); }
  set selected(v) { this.#checked = Boolean(v); }
  get labels() { return []; }
  checkValidity() { return true; }
  reportValidity() { return true; }
  setSelectionRange(a, b) { (this.selectionStart = a), (this.selectionEnd = b); }
  requestSubmit(by = null) {
    const go = this.dispatchEvent(Object.assign(new Event("submit", { bubbles: true, cancelable: true }), { submitter: by }));
    if (go && this.getAttribute("method") === "dialog") this.closest("dialog")?.close(by?.value);
  }
  // gestes
  focus() {
    const was = document.activeElement;
    if (was === this || this.disabled || !this.isConnected) return;
    document.activeElement = this;
    was?.dispatchEvent(new Event("blur")), was?.dispatchEvent(new Event("focusout", { bubbles: true }));
    this.dispatchEvent(new Event("focus")), this.dispatchEvent(new Event("focusin", { bubbles: true }));
  }
  blur() { if (document.activeElement === this) (document.activeElement = document.body), this.dispatchEvent(new Event("blur")); }
  click() {
    if (this.disabled) return;
    if (/^(checkbox|radio)$/.test(this.type) && this.tagName === "INPUT") (this.checked = this.type === "radio" || !this.checked), this.dispatchEvent(new Event("input", { bubbles: true })), this.dispatchEvent(new Event("change", { bubbles: true }));
    const go = this.dispatchEvent(new Event("click", { bubbles: true, cancelable: true }));
    if (go && this.tagName === "BUTTON" && this.type === "submit") this.form?.requestSubmit(this);
  }
  showModal() { this.open = true; }
  show() { this.open = true; }
  close(v) { if (!this.open) return; this.open = false; if (v !== undefined) this.returnValue = v; this.dispatchEvent(new Event("close")); }
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  getClientRects() { return this.offsetParent ? [this.getBoundingClientRect()] : []; }
  getAnimations() { return []; }
  animate() { return { finished: Promise.resolve(), cancel: noop, addEventListener: noop }; }
  getContext() { return null; }
}
for (const k of ["scrollIntoView", "scrollBy", "scrollTo", "select", "setPointerCapture", "releasePointerCapture", "showPopover", "hidePopover", "setCustomValidity"]) Element.prototype[k] = noop;
for (const k of ["clientWidth", "clientHeight", "offsetWidth", "offsetHeight", "offsetTop", "offsetLeft", "scrollWidth", "scrollHeight"]) Element.prototype[k] = 0;
for (const k of ["hidden", "disabled", "open", "required", "readOnly", "multiple", "inert"]) Object.defineProperty(Element.prototype, k, { get() { return this.hasAttribute(k.toLowerCase()); }, set(v) { this.toggleAttribute(k.toLowerCase(), Boolean(v)); } });
for (const [k, name = k.toLowerCase()] of [["id"], ["name"], ["title"], ["href"], ["src"], ["placeholder"], ["htmlFor", "for"], ["min"], ["max"], ["role"], ["lang"], ["rel"], ["download"], ["tabIndex"]]) Object.defineProperty(Element.prototype, k, { get() { return this.getAttribute(name) ?? ""; }, set(v) { this.setAttribute(name, v); } });

/** Lit du HTML bien fermé, comme celui de l'interface, et range ses éléments dans `box`. */
function parse(html, box) {
  const text = String(html), stack = [box], tags = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let from = 0;
  const say = (s) => s && stack.at(-1).appendChild(new Text(decode(s)));
  for (let m; (m = tags.exec(text)); from = tags.lastIndex) {
    say(text.slice(from, m.index));
    const [, end, tag, rest] = m;
    if (end) {
      const at = stack.findLastIndex((x) => x.tagName === end.toUpperCase());
      if (at > 0) stack.length = at;
    } else if (tag) {
      const x = new Element(tag.toLowerCase()), name = tag.toLowerCase();
      for (const [, k, a, b, c] of rest.matchAll(/([^\s"'=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) x.setAttribute(k, decode(a ?? b ?? c ?? ""));
      stack.at(-1).appendChild(x);
      if (RAW.test(name)) {
        const stop = text.toLowerCase().indexOf(`</${name}`, tags.lastIndex), raw = text.slice(tags.lastIndex, stop < 0 ? text.length : stop);
        x.appendChild(new Text(name === "script" || name === "style" ? raw : decode(raw.replace(/^\n/, ""))));
        tags.lastIndex = stop < 0 ? text.length : stop;
      }
      if (!VOID.test(name) && !/\/\s*$/.test(rest)) stack.push(x);
    }
  }
  say(text.slice(from));
}

// ---------- page ----------
class Page extends Target {
  nodeType = 9; hidden = false; visibilityState = "visible"; cookie = ""; title = ""; readyState = "complete"; fonts = { ready: Promise.resolve(), load: async () => [] };
  documentElement = new Element("html"); head = new Element("head"); body = new Element("body");
  get children() { return [this.documentElement]; }
  get activeElement() { return this.on ?? this.body; }
  set activeElement(x) { this.on = x; }
  contains(x) { for (; x; x = x.parentNode) if (x === this.documentElement) return true; return false; }
  createElement(tag) { return new Element(tag); }
  createElementNS(_, tag) { return new Element(tag); }
  createTextNode(s) { return new Text(s); }
  createDocumentFragment() { return new Element("fragment"); }
  getElementById(id) { return this.querySelector(`#${id}`); }
  hasFocus() { return true; }
  elementFromPoint() { return null; }
  querySelectorAll(s) { return [...(matches(this.documentElement, s) ? [this.documentElement] : []), ...this.documentElement.querySelectorAll(s)]; }
  querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
}
const document = new Page(), win = new Target();
document.documentElement.parentNode = document;
document.documentElement.append(document.head, document.body);

/** Pose la page dans Node : `document`, `window`, une mémoire vide et des observateurs muets. html : le fichier à lire. */
export function openWindow({ html = null, storage = {} } = {}) {
  const kept = new Map(Object.entries(storage)), observer = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  const put = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  const memory = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, String(v)), removeItem: (k) => void kept.delete(k), clear: () => kept.clear(), key: (n) => [...kept.keys()][n] ?? null, get length() { return kept.size; } };
  const location = { origin: "http://bureau.test", protocol: "http:", host: "bureau.test", hostname: "bureau.test", port: "", pathname: "/", search: "", hash: "", href: "http://bureau.test/", reload: noop, assign: noop, replace: noop };
  const go = (_state, _title, url) => { if (url) location.hash = /#.*$/.exec(url)?.[0] ?? ""; };
  for (const [k, v] of Object.entries({
    window: globalThis, self: globalThis, document, localStorage: memory, sessionStorage: memory, location, history: { state: null, length: 1, pushState: go, replaceState: go, back: noop, forward: noop, scrollRestoration: "auto" },
    navigator: { language: "fr-FR", languages: ["fr-FR"], userAgent: "petit navigateur", platform: "Linux", onLine: true, maxTouchPoints: 0, hardwareConcurrency: 4, clipboard: { writeText: async () => {} } },
    innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, isSecureContext: false, screen: { width: 1280, height: 800 }, scrollX: 0, scrollY: 0, scrollTo: noop,
    HTMLElement: Element, Element, Node: Element, MutationObserver: observer, ResizeObserver: observer, IntersectionObserver: observer, CSS: { escape: (s) => String(s).replace(/[^\w-]/g, "\\$&"), supports: () => true },
    matchMedia: (media) => Object.assign(new Target(), { media, matches: /hover: hover|pointer: fine|min-width/.test(media), addListener: noop, removeListener: noop }), getComputedStyle: () => css(), getSelection: () => null, requestAnimationFrame: (f) => setTimeout(() => f(performance.now()), 0), cancelAnimationFrame: clearTimeout,
    EventSource: class extends Target { close() {} }, addEventListener: win.addEventListener.bind(win), removeEventListener: win.removeEventListener.bind(win), dispatchEvent: win.dispatchEvent.bind(win), KeyboardEvent: Key,
  })) put(k, v);
  // Les minuteries de la page ne retiennent pas l'essai une fois qu'il a fini.
  for (const k of ["setTimeout", "setInterval"]) {
    const real = globalThis[k];
    put(k, (...a) => real(...a).unref());
  }
  if (html) {
    const all = new Element("fragment");
    parse(readFileSync(html, "utf8"), all);
    for (const part of ["head", "body"]) {
      const from = all.querySelector(part);
      from.attributes.forEach((a) => document[part].setAttribute(a.name, a.value)), document[part].replaceChildren(...from.childNodes.slice());
    }
    for (const x of document.querySelectorAll("script")) if (!x.src && !/module|importmap/.test(x.type)) vm.runInThisContext(x.textContent);
  }
  return document;
}
class Key extends Event {
  constructor(type, { key = "", code = "", ctrlKey = false, metaKey = false, altKey = false, shiftKey = false, repeat = false, ...o } = {}) { super(type, o), Object.assign(this, { key, code, ctrlKey, metaKey, altKey, shiftKey, repeat }); }
}
/** Une touche, là où se trouve la main. */
export const press = (key, more = {}) => document.activeElement.dispatchEvent(new Key("keydown", { key, bubbles: true, cancelable: true, ...more }));
/** Écrire dans un champ, comme au clavier. */
export function write(field, text) {
  field.focus(), (field.value = text);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}
