import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
const { merge, olderThan, scopeOf } = await import("../public/history.js");
import { keepFocus, keyOf } from "../public/keep-focus.js";

test("tickets : la lecture la plus fraîche a raison, l'ordre suit l'activité", () => {
  const i = (id, day, status) => ({ id, status, activityAt: `2026-12-${day}T08:00:00Z` });
  assert.deepEqual(merge([i("a", 30, "done")], [i("a", 10, "todo"), i("b", 20, "todo")]).map((x) => x.id + x.status), ["adone", "btodo"]);
});

test("actualiser garde les tickets plus anciens déjà lus, pas ceux que Multica n'a plus", () => {
  const i = (id, day) => ({ id, createdAt: `2026-12-${day}T08:00:00Z` }), old = [i("supprimé", 30), i("limite", 20), i("vieux", 10)];
  assert.deepEqual(olderThan("2026-12-20T08:00:00Z", old).map((x) => x.id), ["vieux"]);
  assert.deepEqual(olderThan(null, old), []); // tout est relu
});

test("l'écran dit sur quoi portent les chiffres (#27, #131)", () => {
  const items = [{ createdAt: "2026-12-30T08:00:00Z" }, { createdAt: "2026-12-29T08:00:00Z" }];
  assert.match(scopeOf("runs", { items, total: 800, cut: 0 }), /24 h\. Liste des 2 exécutions les plus récentes, sur 800, depuis le 29\/12\/2026/);
  assert.match(scopeOf("runs", { items, total: 2, cut: 1 }), /au minimum : .*200 exécutions par agent, et 1 agent les a dépassées/);
  assert.match(scopeOf("schedules", { items, total: 2, cut: 0, missed: 2 }), /2 tâches n’ont pas pu être lues/);
  assert.equal(scopeOf("issues", { items, more: false }), "");
  assert.match(scopeOf("issues", { items, more: true, since: "x" }), /sur les 2 tickets lus.*sept jours/);
});

/** Une page de poche : des éléments repérés par leur clé, redessinés à neuf. */
function page(keys) {
  const make = (key) => ({ key, dataset: { act: key }, isConnected: true, matches: () => false, focus() { globalThis.document.activeElement = this; } });
  const root = { list: keys.map(make), contains: (x) => root.list.includes(x), querySelector: (s) => root.list.find((x) => s.includes(`"${x.key}"`)) ?? null };
  const draw = (next) => () => (root.list.forEach((x) => (x.isConnected = false)), (root.list = next.map(make)));
  return { root, draw, at: (k) => root.list.find((x) => x.key === k) };
}
test("redessiner rend la main au bouton équivalent, sinon à celui prévu (#32)", (t) => {
  t.after(() => delete globalThis.document);
  const { root, draw, at } = page(["un", "deux"]);
  globalThis.document = { activeElement: at("deux") };
  keepFocus(root, draw(["un", "deux"]));
  assert.equal(document.activeElement, at("deux"));
  keepFocus(root, draw(["un"]), '[data-act="un"]');
  assert.equal(document.activeElement, at("un"));
  const elsewhere = (document.activeElement = {});
  keepFocus(root, draw(["un"]));
  assert.equal(document.activeElement, elsewhere); // on ne prend pas la main à un autre écran
});
test("un élément se retrouve par ses données, son nom, puis sa classe", () => {
  assert.equal(keyOf({ dataset: { openIssue: 'a"b' } }), '[data-open-issue="a\\"b"]');
  assert.equal(keyOf({ dataset: { rm: "x", said: "Retirer" } }), '[data-rm="x"]'); // posé après coup par les explications
  assert.equal(keyOf({ name: "bulk", className: "x" }), '[name="bulk"]');
  assert.equal(keyOf({ className: "h-search big" }), ".h-search.big");
});
