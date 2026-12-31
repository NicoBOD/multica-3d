import test from "node:test";
import assert from "node:assert/strict";
import { arrivals, lateness, merge } from "../public/ticket-read.js";
import { createTray, pasted } from "../public/attach.js";
import { setStatuses } from "../public/statuses.js";
import { starterOf } from "../public/mentions.js";
import { createView, patch, still } from "../public/ticket-view.js";

import "./three.mjs";
const { createEditor, dateOnce } = await import("../public/ticket-edit.js"); // passe par faces.js, qui demande three.js

const agent = { type: "agent", id: "a" }, me = { type: "member", id: "m" };
const said = (id, at, who = agent) => ({ id, at, who });

test("une lecture ratée en partie garde la discussion et les exécutions affichées", () => {
  const was = { issue: {}, comments: [said("1", "2026-01-01")], runs: [{ id: "r" }], more: true };
  const half = merge(was, { issue: { n: 2 }, comments: [], commentsError: true, runs: [], runsError: true, more: false });
  assert.deepEqual([half.comments, half.runs, half.more, half.issue.n], [was.comments, was.runs, true, 2]);
  assert.deepEqual(merge(was, { comments: [], runs: [], more: false }).comments, []); // vide pour de vrai
  assert.deepEqual(merge(null, { comments: [], commentsError: true, runs: [], more: false }).comments, []);
});

test("nouveaux messages : lesquels, du plus ancien au plus récent, jamais les siens ni ceux d'une lecture ratée", () => {
  const was = { comments: [said("1", "2026-01-01"), said("2", "2026-01-03")] };
  assert.deepEqual(arrivals(was, { comments: [...was.comments, said("4", "2026-01-05"), said("3", "2026-01-04"), said("0", "2025-12-01"), said("5", "2026-01-06", me)] }, "m"), ["3", "4"]);
  assert.deepEqual(arrivals(was, { comments: [], commentsError: true }, "m"), []);
  assert.deepEqual(arrivals({ comments: [], commentsError: true }, was, "m"), []);
  assert.deepEqual(arrivals({ comments: [] }, was, "m"), ["1", "2"]);
  assert.deepEqual(arrivals(null, was, "m"), []);
});

test("une lecture ratée se dit, et un ticket supprimé aussi", () => {
  const e = (message, status) => Object.assign(new Error(message), { status });
  assert.match(lateness(e("Failed to fetch"), "à 9:10").text, /^Le bureau ne répond pas\. Fiche lue à 9:10\.$/);
  assert.match(lateness(e("Échec : délai dépassé", 500), "à 9:10").text, /^Multica ne répond pas/);
  assert.equal(lateness(e("Échec : Error: get issue: issue not found", 500), "").gone, true);
  assert.ok(!lateness(e("Échec : multica: command not found", 500), "").gone);
  assert.match(lateness(e("x", 403), "").text, /^Connecte-toi/);
});

test("une durée qui avance ne redessine rien, et un détail ouvert le reste", () => {
  assert.equal(still('<small title="t" data-ago="x">il y a 1 min</small><b>1 min</b>'), '<small title="t" data-ago="x"></small><b>1 min</b>');
  let made = 0;
  globalThis.document = { createElement: () => ({ dataset: {}, remove() {}, set innerHTML(h) { made++, (this.html = h), (this.firstElementChild = { open: false }); } }) };
  const box = { children: [], get firstChild() { return this.children[0] ?? null; }, insertBefore(el) { this.children.push(el); } };
  const item = (min, more = "") => [{ key: 1, html: `<small data-since="x">${min} min</small>${more}` }];
  patch(box, item(1)), patch(box, item(2));
  assert.equal(made, 1);
  box.children[0].firstElementChild.open = true;
  patch(box, item(3, "<pre>résultat</pre>"));
  assert.deepEqual([made, box.children[0].firstElementChild.open], [2, true]);
  delete globalThis.document;
});

test("un statut final ajouté dans Multica compte comme fini", () => {
  setStatuses([{ key: "livre", name: "Livré", category: "done" }, { key: "sans_suite", name: "Sans suite", category: "cancelled" }]);
  const view = createView({ nameOf: () => "Rédacteur", portrait: () => "" });
  const issue = (status) => ({ status, title: "T", due: "2020-01-01", labels: [], waits: [], blocks: [], props: {}, priority: "none" });
  assert.doesNotMatch(view.head({ issue: issue("livre") }), /data-k="done"/);
  assert.doesNotMatch(view.head({ issue: issue("sans_suite") }), /data-k="cancel"/);
  assert.doesNotMatch(view.side({ issue: issue("livre") }), /dépassée/);
  assert.match(view.side({ issue: issue("todo") }), /dépassée/);
  assert.match(view.kids({ around: { children: ["livre", "sans_suite"].map((status, id) => ({ id, status })) } }), /2 sur 2/);
  assert.equal(starterOf({ from: "backlog", to: "sans_suite", owner: agent }), null);
  // « Terminer » n'est pas mis en avant tant qu'un agent travaille
  assert.match(view.head({ issue: issue("todo") }), /class="primary" data-k="done"/);
  assert.doesNotMatch(view.head({ issue: issue("todo"), live: true }), /class="primary"/);
  setStatuses([]);
});

test("ce qui est coupé est dit, et un doublon se lit en français", () => {
  const view = createView({ nameOf: () => "Rédacteur", portrait: () => "" }), list = [{ at: "2026-01-01T10:00:00Z", action: "duplicate_added", who: agent }];
  assert.match(view.timeline(list, true), /a reçu un doublon.*Le début n’est pas affiché/s);
  assert.doesNotMatch(view.timeline(list), /début/);
});

test("changer de statut : on n'attend que si un agent peut démarrer, et le dernier choix compte", async () => {
  const sent = [], real = globalThis.fetch;
  globalThis.fetch = async (_url, o) => (sent.push(JSON.parse(o.body).params.status), { ok: true, json: async () => ({}) });
  let arrive;
  const data = { issue: { id: "i", identifier: "ABC-1", status: "blocked", who: agent, projectId: "p" }, runs: [], around: null, aroundReady: new Promise((ok) => (arrive = ok)) };
  const calm = () => {}, editor = createEditor({ get: () => data, render: calm, nameOf: () => "", portrait: () => "", people: () => [], toast: calm, undo: { offer: calm }, onChanged: calm, reload: { during: (p) => p, soon: calm } });
  editor.setStatus("done");
  assert.deepEqual([sent, data.issue.status], [["done"], "done"]);
  await new Promise(setImmediate);
  const all = [editor.setStatus("todo"), editor.setStatus("in_progress"), editor.setStatus("in_progress")];
  assert.equal(sent.length, 1);
  arrive({ parked: ["backlog"], flow: [] });
  await Promise.all(all);
  assert.deepEqual(sent, ["done", "in_progress"]);
  // un choix fait sur un autre ticket ne retire pas celui qui attend encore
  const wait = (id) => Object.assign(data, { issue: { id, identifier: id, status: "blocked", who: agent, projectId: "p" }, around: null, aroundReady: new Promise((ok) => (arrive = ok)) });
  sent.length = 0, wait("un");
  const first = editor.setStatus("in_progress"), go = arrive;
  wait("deux"), editor.setStatus("done"), go({ parked: ["backlog"], flow: [] });
  await first;
  assert.deepEqual(sent, ["done", "in_progress"]);
  globalThis.fetch = real;
});

test("une date tapée chiffre par chiffre ne compte qu'une fois, et Échap n'enregistre rien", async () => {
  const field = (value) => Object.assign(new EventTarget(), { value }), key = (k) => Object.assign(new Event("keydown", { cancelable: true }), { key: k });
  const type = (input, ...dates) => dates.forEach((d) => (input.dispatchEvent(key("2")), (input.value = d), input.dispatchEvent(new Event("change"))));
  const run = (value, act) => new Promise((ok) => { const got = [], input = field(value); dateOnce(input, (d) => got.push(d), { wait: 5 }), act(input), setTimeout(() => ok(got), 25); });
  assert.deepEqual(await run("2026-12-01", (i) => (type(i, "0002-12-03", "0020-12-03", "2027-12-03"), i.dispatchEvent(key("Enter")), i.dispatchEvent(new Event("blur")))), ["2027-12-03"]);
  assert.deepEqual(await run("2026-12-01", (i) => type(i, "0002-12-03", "0020-12-03")), []);
  assert.deepEqual(await run("2026-12-01", (i) => (type(i, "2027-12-03"), i.dispatchEvent(new Event("blur")))), ["2027-12-03"]);
  assert.deepEqual(await run("2026-12-01", (i) => (type(i, "2027-12-03"), i.dispatchEvent(key("Escape")))), [null]);
  assert.deepEqual(await run("2026-12-01", (i) => i.dispatchEvent(new Event("blur"))), [null]);
  assert.deepEqual(await run("2026-12-01", (i) => ((i.value = "2026-12-24"), i.dispatchEvent(new Event("change")))), ["2026-12-24"]); // choisi dans le calendrier
});

test("coller : le texte d'un tableur l'emporte sur son image, pas sur un fichier", () => {
  const f = (name) => ({ name });
  assert.equal(pasted([f("image.png")], "12\t14"), null);
  assert.equal(pasted([f("image.png")], "").length, 1); // une capture d'écran
  assert.equal(pasted([f("rapport.pdf")], "rapport.pdf").length, 1); // un fichier copié, avec son nom
  assert.equal(pasted([], "texte"), null);
});

test("un fichier déposé va à la zone la plus proche, et une réserve arrêtée n'écoute plus", () => {
  const node = () => Object.assign(new EventTarget(), { classList: { toggle() {}, remove() {} }, after() {}, innerHTML: "" });
  globalThis.document = { createElement: node };
  const drop = node(), got = [], tray = createTray({ tray: node(), field: null, drop, toast: () => got.push("avis") });
  const lay = () => {
    const e = Object.assign(new Event("drop", { cancelable: true }), { dataTransfer: { types: ["Files"], files: [{ name: "vide.txt", size: 0 }] }, stopPropagation: () => got.push("arrêté") });
    drop.dispatchEvent(e);
  };
  lay(), tray.stop(), lay();
  assert.deepEqual(got, ["arrêté", "avis"]);
  delete globalThis.document;
});
