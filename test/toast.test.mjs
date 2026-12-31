import assert from "node:assert/strict";
import { test } from "node:test";
import "./three.mjs";

/** Un élément de poche, avec ce qu'il faut pour y poser et en retirer d'autres. */
function node(tag = "div") {
  const el = {
    tag, children: [], parentElement: null, attrs: {}, heard: {}, textContent: "", className: "",
    append(...kids) { for (const k of kids) k.remove(), el.children.push(k), (k.parentElement = el); },
    remove() { if (el.parentElement) el.parentElement.children = el.parentElement.children.filter((x) => x !== el), (el.parentElement = null); },
    setAttribute(k, v) { el.attrs[k] = v; }, addEventListener(t, f) { const was = el.heard[t]; el.heard[t] = was ? (e) => (was(e), f(e)) : f; }, click: () => el.heard.click({ stopPropagation() {} }),
    contains: (x) => { for (; x; x = x.parentElement) if (x === el) return true; return false; }, isConnected: true, focus() {}, over: false, matches: () => el.over,
  };
  return el;
}
let small = false;
const observed = [];
Object.assign(globalThis, {
  matchMedia: () => ({ matches: small }),
  MutationObserver: class { constructor(f) { this.f = f; } observe(at) { observed.push({ at, f: this.f }); } disconnect() { observed.length = 0; } },
});
globalThis.document ??= { activeElement: null };
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { createToast, overflow, readingTime } = await import("../public/toast.js");
const { createFeed } = await import("../public/extras.js");

function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const heard = {}, page = { body: node(), open: [], createElement: node, querySelectorAll: () => page.open, addEventListener: (type, f) => (heard[type] = f) };
  const toast = createToast(page), box = page.body.children[0], list = () => box.children.filter((x) => x.className.startsWith("toast"));
  return { page, toast, box, heard, list, texts: () => list().map((x) => x.textContent) };
}

test("messages : ils entrent dans la fenêtre ouverte, et en sortent quand elle se ferme (#147)", (t) => {
  const { page, toast, box, heard, texts } = setup(t), dlg = node("dialog");
  toast("Avant.");
  page.open = [dlg], heard.toggle();
  assert.equal(box.parentElement, dlg, "la fenêtre qui s'ouvre l'emmène");
  toast("Message non envoyé.", false);
  dlg.children = [], (box.parentElement = null); // la fenêtre se redessine
  observed[0].f();
  assert.equal(box.parentElement, dlg);
  page.open = [], heard.close();
  assert.equal(box.parentElement, page.body);
  assert.deepEqual(texts(), ["Avant.", "Message non envoyé."]);
  page.open = [dlg], heard.toggle();
  for (const x of [...box.children]) x.heard.click?.({ stopPropagation() {} });
  page.open = [], heard.close();
  assert.equal(box.parentElement, page.body, "vide aussi, elle quitte la fenêtre fermée : rouverte, celle-ci la couvrirait");
});

test("messages : ils vont dans la dernière fenêtre ouverte, même créée avant l'autre (Ctrl+K par-dessus une réunion, #147)", (t) => {
  const { page, toast, box, heard } = setup(t), [palette, meeting] = [0, 0].map(() => Object.assign(node("dialog"), { tagName: "DIALOG", open: true }));
  page.open = [meeting], heard.toggle({ target: meeting }), toast("Message non envoyé.", false);
  page.open = [palette, meeting], heard.toggle({ target: palette });
  assert.equal(box.parentElement, palette);
  page.open = [meeting], (palette.open = false), heard.close({ target: palette });
  assert.equal(box.parentElement, meeting);
});

test("messages : une rafale d'annonces ne chasse ni un échec, ni un « Annuler », ni la réponse à un geste (#148)", (t) => {
  const { toast, texts } = setup(t);
  small = true;
  toast("Message non envoyé.", false), toast("Ticket fermé.", true, { action: { label: "Annuler", run() {} } });
  for (const x of "abcdef") toast(`${x} a commencé.`, true, { news: true });
  assert.deepEqual(texts(), ["Message non envoyé.", "Ticket fermé.", "f a commencé."]);
  toast("Réunion close.");
  assert.deepEqual(texts(), ["Message non envoyé.", "Ticket fermé.", "Réunion close."]);
  toast("Autre échec.", false), toast("g a commencé.", true, { news: true });
  assert.ok(!texts().includes("g a commencé.") && texts().includes("Autre échec."));
  small = false;
  assert.deepEqual(overflow([{ ok: false }, { ok: false }, { ok: false }, { ok: false }, { ok: true }], 4), [], "la réponse au dernier geste se voit toujours");
});

test("messages : un échec reste le temps d'être lu, un appui le ferme, le même ne s'empile pas (#148)", (t) => {
  const { toast, list, texts } = setup(t), long = "mot ".repeat(50);
  assert.ok(readingTime("Échec.", false) >= 8000 && readingTime(long, false) >= 12_000 && readingTime("Fait.") === 4000);
  toast("Échec.", false), toast("Échec.", false), toast("Fait.");
  assert.deepEqual(texts(), ["Échec.", "Fait."]);
  t.mock.timers.tick(4100);
  assert.deepEqual(texts(), ["Échec."]);
  list()[0].click();
  assert.deepEqual(texts(), []);
});

test("messages : le compte s'arrête sous la souris, et la main revient où elle était (#39)", (t) => {
  const { page, toast, box, texts } = setup(t), before = Object.assign(node("button"), { focus: () => (page.activeElement = before) });
  let undone = 0;
  const close = toast("Ticket fermé.", true, { action: { label: "Annuler", key: "Z", run: () => undone++ }, ms: 8000 }), el = box.children.at(-1), [button] = el.children;
  assert.deepEqual([button.attrs["aria-keyshortcuts"], button.children[0].textContent], ["Z", "Z"], "sa touche se lit");
  el.over = true, el.heard.pointerenter();
  t.mock.timers.tick(60_000);
  assert.ok(close.shown(), "on le lit encore");
  el.heard.focusin({ relatedTarget: before }), (page.activeElement = button);
  button.click();
  assert.deepEqual([undone, close.shown(), page.activeElement === before, texts()], [1, false, true, []]);
  const again = toast("Fait."), one = box.children.at(-1);
  one.over = true, one.heard.pointerenter(), (one.over = false), one.heard.pointerleave();
  t.mock.timers.tick(1), t.mock.timers.tick(60_000);
  assert.equal(again.shown(), false, "la souris partie, il s'en va");
});

const agent = (id, state, today = { runs: 0, ok: 0, failed: 0, lastAt: null }, work = []) => ({ id, name: id.toUpperCase(), state, machine: "poste", provider: "essai", work, blocked: [], today });
function feed() {
  const list = { contains: () => false }, close = {}, el = { hidden: true, querySelector: (s) => (s === ".feed-list" ? list : close) }, says = [], badge = [];
  list.addEventListener = () => {};
  const f = createFeed(el, { toast: (text, ok, o) => says.push([text, ok, o.news]), onUnread: (n) => badge.push(n) });
  return { el, f, says, badge, html: () => list.innerHTML, read: (agents, silent) => f.onData({ agents, schedules: [] }, silent) };
}

test("fil : une relève d'agents fait une seule annonce (#148)", () => {
  const { read, says } = feed(), all = (state) => ["a", "b", "c"].map((id) => agent(id, state));
  read(all("idle")), read(all("working"));
  assert.deepEqual(says, [["3 agents ont commencé.", true, true]]);
  read(all("blocked"), true);
  assert.equal(says.length, 1, "après une journée revue : on note sans annoncer");
});

test("fil : le compteur ne compte que ce qui arrive fil fermé (#213)", () => {
  const { el, f, read, badge } = feed();
  read([agent("a", "idle")]), read([agent("a", "offline")]);
  assert.equal(badge.at(-1), 1);
  f.open();
  assert.equal(badge.at(-1), 0, "remis à zéro par toutes les façons d'ouvrir");
  read([agent("a", "idle")]), (el.hidden = true), read([agent("a", "idle")]);
  assert.equal(badge.at(-1), 0);
});

test("fil : il dit comment le travail s'est fini, une fois que Multica l'a dit (#214)", () => {
  const work = [{ id: "w", issue: { id: "i", identifier: "T-1", title: "Un" } }], before = { runs: 1, ok: 1, failed: 0, last: "ok" }, ending = { ...before, runs: 2, last: null };
  for (const [after, says] of [[{ ...ending, ok: 2 }, /A a terminé T-1 et part/], [{ ...ending, failed: 1 }, /A n’a pas réussi T-1/], [{ ...ending, last: "stopped" }, /A s’est arrêté/]]) {
    const { read, html } = feed();
    read([agent("a", "working", before, work)]), read([agent("a", "idle", ending)]);
    assert.doesNotMatch(html(), /terminé|réussi|arrêté/, "le résultat n'est pas encore connu");
    read([agent("a", "idle", after)]);
    assert.match(html(), says);
    assert.equal(html().match(/class="ev/g).length, 1);
  }
});
