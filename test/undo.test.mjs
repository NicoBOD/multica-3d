import test from "node:test";
import assert from "node:assert/strict";
import { UNDO_MS, createUndo } from "../public/undo.js";
import { quickDays, readDay } from "../public/when.js";
import { filterOptions } from "../public/pick.js";
import { starterOf } from "../public/mentions.js";
import { patch, threadsOf } from "../public/ticket-view.js";

test("annuler : la dernière action d'abord, par le bouton ou par Z, pendant huit secondes", () => {
  let t = 0;
  const done = [], shown = [];
  const u = createUndo({ now: () => t, toast: (text, _ok, o) => (shown.push({ text, o }), () => done.push(`fermé ${text}`)) });
  u.offer("statut", () => done.push("statut"));
  u.offer("priorité", () => done.push("priorité"));
  assert.equal(shown[0].o.ms, UNDO_MS);
  assert.equal(u.last(), true);
  assert.deepEqual(done.slice(-2), ["fermé priorité", "priorité"]);
  shown[0].o.action.run(); // le bouton de l'autre message
  assert.equal(done.at(-1), "statut");
  assert.equal(u.last(), false); // déjà défait : pas deux fois
  u.offer("titre", () => done.push("titre"));
  t = UNDO_MS + 1;
  assert.equal(u.last(), false);
});

test("un agent ne se lance que si le ticket quitte l'attente ou passe la main dans le flux", () => {
  const owner = { type: "agent", id: "a" }, flow = [{ status: "relecture", handler: { type: "agent", id: "b" } }, { status: "todo", handler: null }];
  assert.equal(starterOf({ from: "backlog", to: "todo", owner }), owner);
  assert.equal(starterOf({ from: "todo", to: "in_progress", owner }), null);
  assert.equal(starterOf({ from: "backlog", to: "done", owner }), null);
  assert.equal(starterOf({ from: "backlog", to: "cancelled", owner }), null);
  assert.equal(starterOf({ from: "backlog", to: "todo", owner: { type: "member", id: "m" } }), null);
  assert.equal(starterOf({ from: "todo", to: "relecture", owner, flow }).id, "b");
  assert.equal(starterOf({ from: "todo", to: "relecture", owner: { type: "agent", id: "b" }, flow }), null);
  assert.equal(starterOf({ from: "backlog", to: "todo", owner, live: ["a"] }), null); // déjà au travail
});

test("dates tapées comme on les dit", () => {
  const today = "2026-12-26"; // un samedi
  assert.equal(readDay("13/7", today), "2027-07-13");
  assert.equal(readDay("31/12", today), "2026-12-31");
  assert.equal(readDay("14 juillet", today), "2027-07-14");
  assert.equal(readDay("1er août 2028", today), "2028-08-01");
  assert.equal(readDay("2027-02-30", today), null);
  assert.equal(readDay("bientôt", today), null);
  assert.deepEqual(quickDays(today).map(([d]) => d), ["2026-12-26", "2026-12-27", "2027-01-01", "2026-12-28", "2027-01-09"]);
  assert.equal(quickDays("2026-12-25").find(([, l]) => l === "Vendredi")[0], "2027-01-01"); // jamais aujourd'hui
});

test("filtrer un choix : début du nom, puis début d'un mot, sans accents", () => {
  const o = ["Assistant personnel", "Résumé des mails", "Rédacteur"].map((label) => ({ label }));
  assert.deepEqual(filterOptions(o, "re").map((x) => x.label), ["Résumé des mails", "Rédacteur"]);
  assert.deepEqual(filterOptions(o, "mails").map((x) => x.label), ["Résumé des mails"]);
  assert.equal(filterOptions(o, "").length, 3);
});

test("fils de discussion : réponses imbriquées sous leur premier message, boucle et parent absent sans dommage", () => {
  const c = (id, at, parent = null) => ({ id, at, parent });
  assert.deepEqual(threadsOf([c("b", 2), c("c", 3, "a"), c("a", 1), c("d", 4, "c")]).map((t) => t.list.map((x) => x.id)), [["a", "c", "d"], ["b"]]);
  assert.deepEqual(threadsOf([c("x", 1, "parti")]).map((t) => t.id), ["x"]);
  assert.equal(threadsOf([c("x", 1, "y"), c("y", 2, "x")]).flatMap((t) => t.list).length, 2);
});

test("la relecture ne remplace que ce qui a changé", () => {
  globalThis.document = { createElement: () => ({ dataset: {}, innerHTML: "", remove() { box.children.splice(box.children.indexOf(this), 1); } }) };
  const box = { children: [], get firstChild() { return this.children[0] ?? null; }, insertBefore(el, ref) {
    const at = this.children.indexOf(el);
    if (at >= 0) this.children.splice(at, 1);
    this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, el);
    this.children.forEach((x, k) => Object.defineProperty(x, "nextSibling", { configurable: true, get: () => this.children[this.children.indexOf(x) + 1] ?? null }));
  } };
  patch(box, [{ key: 1, html: "a" }, { key: 2, html: "b" }]);
  const [one, two] = box.children;
  patch(box, [{ key: 0, html: "z" }, { key: 1, html: "a" }, { key: 2, html: "B" }]);
  assert.deepEqual(box.children.map((x) => x.innerHTML), ["z", "a", "B"]);
  assert.ok(box.children[1] === one && box.children[2] === two);
  patch(box, [{ key: 2, html: "B" }]);
  assert.deepEqual(box.children, [two]);
  delete globalThis.document;
});

test("annuler : la touche Z vaut tant que le message est là, même au-delà de huit secondes (#39)", () => {
  let now = 0, shown = true, back = 0;
  const undo = createUndo({ now: () => now, toast: (_t, _ok, { action }) => (assert.equal(action.key, "Z"), Object.assign(() => (shown = false), { shown: () => shown })) });
  undo.offer("Fait.", () => back++);
  now = 60_000; // la souris est restée dessus
  assert.ok(undo.last());
  assert.equal(back, 1);
  undo.offer("Encore.", () => back++);
  now += 60_000, shown = false;
  assert.equal(undo.last(), false);
});
