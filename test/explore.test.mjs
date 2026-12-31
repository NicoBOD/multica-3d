// La page des rubriques (public/explore.js), avec un document de poche et un serveur dont on tient les réponses.
import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
import { createCatalog } from "../catalog.mjs";

/** Un élément de poche : il retient ce qu'on y écrit, et rend toujours le même enfant pour un même sélecteur. */
function node() {
  const kids = new Map(), heard = {}, attrs = new Map();
  const el = {
    dataset: {}, style: {}, hidden: false, disabled: false, value: "", innerHTML: "", textContent: "", isConnected: true, offsetParent: {}, children: [], heard, attrs,
    classList: { add() {}, remove() {}, toggle() {} },
    addEventListener(t, f) { (heard[t] ??= []).push(f); },
    fire(t, e = {}) { return Promise.all((heard[t] ?? []).map((f) => f({ preventDefault() {}, stopPropagation() {}, target: el, ...e }))); },
    querySelector(s) { return this.miss?.includes(s) ? null : kids.get(s) ?? (kids.set(s, node()), kids.get(s)); },
    querySelectorAll: () => [], contains: () => false, closest: () => null, matches: () => false, focus() {}, scrollIntoView() {}, appendChild() {}, insertAdjacentHTML() {}, remove() {},
    setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), hasAttribute: (k) => attrs.has(k), getAttribute: (k) => attrs.get(k) ?? null, toggleAttribute() {},
    showModal() { this.open = true; }, close() { this.open = false; return this.fire("close"); },
  };
  return el;
}
const made = [], doc = { ...node(), body: node(), activeElement: null, hidden: false, createElement: () => (made.push(node()), made.at(-1)) };
Object.assign(globalThis, { document: doc, window: globalThis, addEventListener() {}, MutationObserver: class { observe() {} }, location: { hash: "", pathname: "/", search: "" }, history: { replaceState() {} } });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { createExplore } = await import("../public/explore.js");
const MENUS = createCatalog({ multica: async () => ({}), clean: String }).describe({ canRead: true, canAct: true });
const tick = () => new Promise((r) => setTimeout(r, 5));

/** `answers` : début d'adresse → corps, ou fonction de l'adresse. Une erreur s'écrit { error }. */
async function page(t, place, answers) {
  const asked = [], says = [], done = [];
  t.mock.method(globalThis, "fetch", async (url, o) => {
    const path = url.replace("/api/catalog", ""), key = Object.keys(answers).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    asked.push(path);
    const a = path === "" ? MENUS : answers[key], body = await (typeof a === "function" ? a(path, o) : a) ?? (path.startsWith("/options") ? { options: [] } : { ok: true });
    return { ok: !body.error, status: body.error ? 502 : 200, json: async () => body };
  });
  const el = node();
  el.children = [node(), node(), node()];
  for (const x of el.children) x.miss = ["[data-ask]", ".x-more"];
  const explore = createExplore(el, { getData: () => ({ agents: [], schedules: [] }), getAuth: () => ({ enabled: true, auth: true }), login() {}, toast: (m, good = true, o) => says.push([m, good, o]), onChanged: () => done.push(1) });
  const dlg = made.at(-1), [list, detail, say] = el.children;
  dlg.miss = ["[data-ask]"];
  await explore.show(place), await tick();
  const click = async (dataset, extra = {}) => {
    const b = Object.assign(node(), { dataset, ...extra });
    el.fire("click", { target: { closest: () => b } });
    await tick();
    return b;
  };
  /** Le numéro du bouton d'une action, tel qu'il est écrit dans la fiche ou la liste. */
  const doing = (action, box = detail) => ({ do: new RegExp(`data-do="(\\d+)" data-tip="do:${action}"`).exec(box.innerHTML)?.[1] });
  return { explore, el, list, detail, say, dlg, asked, says, click, doing, rows: () => list.querySelector(".x-rows").innerHTML, count: () => (list.querySelector(".x-rows").innerHTML.match(/data-item=/g) ?? []).length };
}
const ticket = (n) => ({ id: `t${n}`, key: `ABC-${n}`, title: `Ticket ${n}`, sub: [] });
/** 180 tickets, servis comme le fait le serveur : 50 à la fois, ou le nombre demandé. */
const pager = (state = {}) => (path) => {
  const q = new URL(`http://x${path}`).searchParams, from = Number(q.get("offset") ?? 0), n = Number(q.get("count") ?? 50);
  if (state.down) return { error: "Réseau coupé" };
  return { rows: Array.from({ length: Math.min(n, 180 - from) }, (_, k) => ticket(from + k + 1)), total: 180, next: from + n < 180 ? { offset: from + n } : null };
};

test("liste : une suite qui échoue garde ce qui est déjà chargé (#72)", async (t) => {
  const net = {}, p = await page(t, "tickets", { "/read/issues": pager(net) });
  assert.equal(p.count(), 50);
  net.down = true;
  await p.click({ more: "" });
  assert.equal(p.count(), 50);
  assert.match(p.rows(), /data-more[\s\S]*La suite n’a pas pu être lue : Réseau coupé/);
  net.down = false;
  await p.click({ more: "" });
  assert.equal(p.count(), 100);
  assert.doesNotMatch(p.rows(), /pas pu être lue/);
  net.down = true;
  await p.click({ reload: "" });
  assert.deepEqual([p.count(), p.says.at(-1).slice(0, 2)], [100, ["Réseau coupé", false]]);
});

test("liste : une relecture rend autant de lignes qu’avant, en peu de lectures (#77)", async (t) => {
  const p = await page(t, "tickets", { "/read/issues": pager() });
  await p.click({ more: "" }), await p.click({ more: "" });
  assert.equal(p.count(), 150);
  p.asked.length = 0;
  await p.click({ reload: "" });
  assert.equal(p.count(), 150);
  assert.deepEqual(p.asked.filter((x) => x.startsWith("/read")), ["/read/issues?count=100", "/read/issues?offset=100"]);
});

test("après une action, la fiche ouverte reste affichée pendant sa relecture (#77)", async (t) => {
  let hold = null;
  const one = () => ({ id: "t1", key: "ABC-1", title: "Ticket 1", blocks: [], do: [{ action: "issue-top", with: { id: "t1" } }] });
  const p = await page(t, "tickets/t1", { "/read/issues": pager(), "/read/issue?": () => (hold ? hold.then(one) : one()) });
  assert.match(p.detail.innerHTML, /Ticket 1/);
  let go;
  hold = new Promise((r) => (go = r));
  p.asked.length = 0;
  await p.click(p.doing("issue-top"));
  assert.ok(p.asked.some((x) => x.startsWith("/read/issue?")));
  assert.match(p.detail.innerHTML, /Ticket 1/);
  go(), await tick();
  assert.match(p.detail.innerHTML, /Ticket 1/);
});

const mail = (n) => ({ id: `m${n}`, title: `Message ${n}`, sub: [], inline: { id: `m${n}`, title: `Message ${n}`, blocks: [], do: [{ action: "inbox-unarchive", with: { id: `m${n}` } }, { action: "inbox-read", with: { id: `m${n}` } }] } });

test("boîte de réception : un message rangé laisse la place au suivant, sans erreur (#69)", async (t) => {
  let box = [mail(1), mail(2), mail(3)];
  const p = await page(t, "reception/m2", { "/read/inbox": () => ({ rows: box }), "/do/inbox-unarchive": () => ((box = box.filter((x) => x.id !== p.gone)), { ok: true }) });
  assert.match(p.detail.innerHTML, /Message 2/);
  p.gone = "m2", await p.click(p.doing("inbox-unarchive"));
  assert.match(p.detail.innerHTML, /<h2>Message 3/);
  p.gone = "m3", await p.click(p.doing("inbox-unarchive"));
  assert.match(p.detail.innerHTML, /<h2>Message 1/);
  p.gone = "m1", await p.click(p.doing("inbox-unarchive"));
  assert.match(p.detail.innerHTML, /Choisis un élément/);
  // Un lien vers un élément absent, lui, le dit toujours.
  await p.explore.show("reception/ailleurs"), await tick();
  assert.match(p.detail.innerHTML, /n’est plus dans la liste/);
});

test("un bouton qui agit tout de suite montre qu’il travaille et ne part qu’une fois (#226)", async (t) => {
  let go;
  const p = await page(t, "reception/m1", { "/read/inbox": { rows: [mail(1)] }, "/do/inbox-read": () => new Promise((r) => (go = () => r({ ok: true }))) });
  const at = p.doing("inbox-read"), b = await p.click(at);
  assert.equal(b.attrs.get("aria-busy"), "true");
  await p.click(at), await p.click(at);
  assert.equal(p.asked.filter((x) => x === "/do/inbox-read").length, 1);
  go(), await tick();
  assert.equal(b.attrs.has("aria-busy"), false);
  await p.click(p.doing("inbox-read"));
  assert.equal(p.asked.filter((x) => x === "/do/inbox-read").length, 2);
});

test("les choix des formulaires et la liste se relisent, mais pas à chaque passage (#73, #74)", async (t) => {
  const p = await page(t, "tickets", { "/read/issues": pager() }), n = (part) => p.asked.filter((x) => x.startsWith(part)).length;
  assert.deepEqual([n("/options/projects"), n("/read/issues")], [1, 1]);
  await p.explore.choices("projects"), await p.explore.show("tickets"), await tick();
  assert.deepEqual([n("/options/projects"), n("/read/issues")], [1, 1]);
  await p.click({ reload: "" });
  assert.equal(n("/options/projects"), 2);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 61_000);
  await p.explore.choices("projects"), await p.explore.show("tickets"), await tick();
  assert.deepEqual([n("/options/projects"), n("/read/issues")], [3, 3]);
  assert.match(p.list.querySelector("[data-at]").textContent, /^ Lu à \d\d:\d\d\.$/);
});

/** Le formulaire « Nouveau dossier », avec un titre déjà écrit. */
async function folder(t, answer) {
  const p = await page(t, "documents", { "/read/docs": { rows: [] }, "/do/folder-create": answer });
  const form = p.dlg.querySelector("form");
  form.elements = { title: { value: "" }, parent: { value: "" , dataset: {} }, visibility: { value: "", dataset: {} }, folder: { value: "", dataset: {} } };
  form.elements.title.dataset = {}, (form.querySelector("[type=submit]").lastChild = {});
  await p.click(p.doing("folder-create", p.list));
  form.elements.title.value = "Archives";
  return { ...p, form, submit: form.querySelector("[type=submit]"), said: form.querySelector("footer > [role=alert]") };
}
test("formulaire : « Annuler » et la croix posent la même question qu’Échap (#70)", async (t) => {
  const p = await folder(t, {});
  assert.equal(p.dlg.attrs.get("aria-label"), "Nouveau dossier"); // #86
  let asked = 0;
  p.form.querySelector("footer").insertAdjacentHTML = (_, html) => (asked += /Fermer sans enregistrer/.test(html));
  p.dlg.miss = [], (p.dlg.querySelector = (s) => (s === "[data-ask]" ? null : p.form));
  p.form.children = [];
  p.dlg.fire("click", { target: { closest: (s) => (s === "[data-close]" ? {} : null) } });
  await tick();
  assert.deepEqual([asked, p.dlg.open], [1, true]);
});

test("formulaire : pendant l’envoi il reste ouvert, et un échec se lit au-dessus des boutons (#71, #146)", async (t) => {
  let end;
  const p = await folder(t, () => new Promise((r) => (end = r)));
  assert.match(p.dlg.innerHTML, /<footer><p class="error" hidden role="alert"><\/p><button/);
  p.form.fire("submit"), await tick();
  assert.deepEqual([p.submit.disabled, p.submit.lastChild.textContent], [true, " Envoi…"]);
  p.dlg.querySelector("footer > [role=alert]");
  p.dlg.fire("click", { target: { closest: (s) => (s === "[data-close]" ? {} : null) } });
  assert.equal(p.dlg.open, true);
  end({ error: "Multica est coupé." }), await tick();
  assert.deepEqual([p.dlg.open, p.submit.disabled, p.said.hidden, p.said.textContent], [true, false, false, "Multica est coupé."]);
  p.form.fire("submit"), await tick();
  end({ ok: true }), await tick();
  assert.equal(p.dlg.open, false);
});

test("formulaire : un texte trop long est annoncé, jamais coupé (#76)", async (t) => {
  const p = await folder(t, { ok: true });
  assert.doesNotMatch(p.dlg.innerHTML, /maxlength/);
  p.form.elements.title.value = "x".repeat(201);
  p.form.fire("submit"), await tick();
  assert.match(p.said.textContent, /Titre : 200 caractères au maximum, et ce texte en compte 201/);
  assert.ok(!p.asked.includes("/do/folder-create"));
});

test("ticket confié à personne : on le dit, et un agent se choisit d’un clic (#151)", async (t) => {
  const p = await page(t, "tickets", { "/read/issues": pager(), "/do/issue-create": { ok: true, id: "t9", key: "ABC-9" }, "/do/issue-assign": { ok: true, id: "t9" } });
  const form = p.dlg.querySelector("form");
  form.elements = new Proxy({}, { get: (o, k) => (o[k] ??= { value: "", dataset: {} }) });
  form.querySelector("[type=submit]").lastChild = {};
  p.dlg.querySelector = (s) => (s === "form" ? form : null);
  const make = form.querySelector.bind(form);
  form.querySelector = (s) => Object.assign(make(s), { children: [], querySelectorAll: () => [] });
  const done = [];
  await p.explore.act({ action: "issue-create", with: { title: "Écrire l’accueil" } }, { onDone: () => done.push(1) });
  form.elements.title.value = "Écrire l’accueil";
  form.fire("submit"), await tick();
  const [said, , { action }] = p.says.at(-1);
  assert.deepEqual([said, action.label, done.length], ["ABC-9 créé, mais personne ne s’en charge.", "Choisir un agent", 1]);
  action.run(), await tick();
  assert.match(p.dlg.innerHTML, /Attribuer/);
});

test("changer de rubrique : une réponse en retard ne remplace pas la nouvelle page, et on relit en revenant (#74)", async (t) => {
  let late = null;
  const wake = (n) => ({ title: "Réveils", blocks: [{ type: "text", label: "", text: `Lecture ${n}` }] });
  const p = await page(t, "projets", { "/read/projects": { rows: [] }, "/read/issues": () => new Promise((r) => (late = () => r({ rows: [ticket(1)], total: 1, next: null }))), "/read/wakeups-active": () => wake(p2.asked.filter((x) => x.startsWith("/read/wakeups")).length) }), p2 = p;
  await p.explore.show("tickets"), await tick();
  await p.explore.show("reveils/avenir"), await tick();
  late(), await tick();
  assert.doesNotMatch(p.rows(), /ABC-1/);
  assert.match(p.detail.innerHTML, /Lecture 1/);
  await p.explore.show("projets"), await tick();
  await p.explore.show("reveils/avenir"), await tick();
  assert.match(p.detail.innerHTML, /Lecture 2/);
});

test("commentaires : une suite arrivée après un changement de ticket ne s’y colle pas (#82)", async (t) => {
  let late;
  const talk = (who, next) => ({ blocks: [{ type: "comments", label: "Commentaires", empty: "", items: [{ id: "c", who: { text: who }, at: null, text: `Mot de ${who}`, tags: [] }] }], whole: true, ...(next ? { next: { recent: 60 }, more: "Plus" } : {}) });
  const p = await page(t, "tickets/t1/commentaires", {
    "/read/issues": pager(), "/read/issue?": (x) => ({ id: "t", title: x, blocks: [], do: [] }), "/read/issue-comments": (x) => (x.includes("recent") ? new Promise((r) => (late = () => r(talk("un")))) : talk(x.includes("t1") ? "un" : "deux", x.includes("t1"))),
  });
  assert.match(p.detail.innerHTML, /Mot de un/);
  await p.click({ next: "" });
  await p.click({ go: "tickets/t2/commentaires" });
  assert.match(p.detail.innerHTML, /Mot de deux/);
  late(), await tick();
  assert.match(p.detail.innerHTML, /Mot de deux/);
});

test("ticket créé sans responsable : le flux du projet a pu le donner à quelqu’un (#151)", async (t) => {
  const p = await page(t, "tickets", { "/read/issues": pager(), "/do/issue-create": { ok: true, id: "t9", key: "ABC-9", taken: true } }), form = p.dlg.querySelector("form");
  form.elements = new Proxy({}, { get: (o, k) => (o[k] ??= { value: "", dataset: {} }) });
  form.querySelector("[type=submit]").lastChild = {};
  const make = form.querySelector.bind(form);
  form.querySelector = (s) => Object.assign(make(s), { children: [], querySelectorAll: () => [] });
  await p.explore.act({ action: "issue-create" });
  form.elements.title.value = "Écrire";
  form.fire("submit"), await tick();
  assert.equal(p.says.at(-1)[0], "ABC-9 créé.");
});

test("menu illisible : la lecture le dit, et la suivante réussit (#251)", async (t) => {
  const explore = createExplore(Object.assign(node(), { children: [node(), node(), node()] }), { getData: () => null, getAuth: () => ({ enabled: true, auth: true }), login() {}, toast() {} });
  let down = true;
  t.mock.method(globalThis, "fetch", async () => ({ ok: !down, status: down ? 502 : 200, json: async () => (down ? { error: "panne" } : MENUS) }));
  assert.equal(await explore.load(), null);
  assert.deepEqual(explore.commands(() => {}), []);
  down = false;
  assert.ok(await explore.load());
  assert.ok(explore.commands(() => {}).length > 5);
});

test("commenter : renvoyé après un échec, le même texte garde sa clé d’envoi (#269)", async (t) => {
  const bodies = [], p = await page(t, "tickets", { "/read/issues": pager(), "/do/comment-add": (_, o) => (bodies.push(JSON.parse(o.body)), bodies.length === 1 ? { error: "Multica n’a pas répondu à temps." } : { ok: true }) });
  const form = p.dlg.querySelector("form");
  form.elements = new Proxy({}, { get: (o, k) => (o[k] ??= { value: "", dataset: {} }) });
  form.querySelector("[type=submit]").lastChild = {};
  await p.explore.act({ action: "comment-add", with: { id: "t1" } });
  form.elements.content.value = "Bonjour";
  form.fire("submit"), await tick();
  form.fire("submit"), await tick();
  assert.match(bodies[0].again, /^[0-9a-f]{32}$/);
  assert.deepEqual(bodies.map((b) => [b.params.content, b.again]), [["Bonjour", bodies[0].again], ["Bonjour", bodies[0].again]]);
  form.fire("submit"), await tick(); // arrivé : le même texte redit est un nouveau message
  assert.notEqual(bodies[2].again, bodies[0].again);
});
