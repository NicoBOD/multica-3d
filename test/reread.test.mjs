import assert from "node:assert/strict";
import test from "node:test";
import { every, put, syncRows } from "../public/reread.js";

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const page = () => ({ hidden: false, heard: new Set(), addEventListener(_t, f) { this.heard.add(f); }, removeEventListener(_t, f) { this.heard.delete(f); }, turn(hidden) { this.hidden = hidden; for (const f of this.heard) f(); } });

test("relire : une lecture à la fois, et la suivante après la réponse (#54)", async () => {
  let going = 0, most = 0, n = 0;
  const stop = every(5, async () => { n++, most = Math.max(most, ++going), await wait(30), going--; }, { doc: page() });
  await wait(120);
  stop();
  assert.equal(most, 1);
  assert.ok(n >= 2 && n <= 4, `${n} lectures`);
  const before = n;
  await wait(60);
  assert.equal(n, before, "arrêtée, elle ne lit plus");
});

test("relire : page cachée, rien ne part ; au retour, tout de suite (#54)", async () => {
  const doc = page();
  let n = 0;
  const stop = every(10, async () => void n++, { now: true, doc });
  assert.equal(n, 1);
  await wait(0);
  doc.turn(true);
  const before = n;
  await wait(60);
  assert.equal(n, before);
  doc.turn(false);
  assert.equal(n, before + 1);
  stop();
  assert.equal(doc.heard.size, 0);
});

test("relire : une lecture ratée ne coupe pas les suivantes", async () => {
  let n = 0;
  const stop = every(5, async () => { n++; throw new Error("réseau"); }, { doc: page() });
  await wait(60);
  stop();
  assert.ok(n > 1);
});

/** Une liste de poche : assez pour voir quels éléments bougent. */
function list() {
  const box = { kids: [], get children() { return this.kids; }, get childNodes() { return this.kids; }, insertBefore(el, at) { el.remove(); this.kids.splice(at ? this.kids.indexOf(at) : this.kids.length, 0, el), (el.home = this); } };
  const make = (html) => ({ html, dataset: {}, home: null, remove() { if (this.home) this.home.kids.splice(this.home.kids.indexOf(this), 1), (this.home = null); } });
  return { box, sync: (...rows) => syncRows(box, rows.map(([key, html]) => ({ key, html })), make), said: () => box.kids.map((k) => k.html) };
}

test("listes : seul ce qui a changé est refait, le reste garde sa sélection et ses blocs dépliés (#55)", () => {
  const l = list();
  assert.equal(l.sync([1, "un"], [2, "deux"]), true);
  const [un, deux] = l.box.kids;
  assert.equal(l.sync([1, "un"], [2, "deux"]), false, "rien n'a changé : rien ne bouge");
  l.sync([1, "un"], [2, "deux !"], [3, "trois"]);
  assert.deepEqual(l.said(), ["un", "deux !", "trois"]);
  assert.equal(l.box.kids[0], un);
  assert.notEqual(l.box.kids[1], deux);
  const trois = l.box.kids[2];
  l.sync([0, "zéro"], [3, "trois"], [1, "un"]);
  assert.deepEqual(l.said(), ["zéro", "trois", "un"]);
  assert.deepEqual([l.box.kids[1], l.box.kids[2]], [trois, un]);
});

test("listes : un cadre écrit d'un bloc s'efface devant les lignes, et deux clés égales ne se marchent pas dessus", () => {
  const l = list();
  l.box.insertBefore({ dataset: {}, html: "Chargement…", home: null, remove() { l.box.kids.splice(l.box.kids.indexOf(this), 1); } }, null);
  l.sync(["a", "1"], ["a", "2"]);
  assert.deepEqual(l.said(), ["1", "2"]);
  l.sync(["a", "1"], ["a", "2"]);
  assert.deepEqual(l.said(), ["1", "2"]);
});

test("écrire : seulement si le texte change", () => {
  let n = 0;
  const box = { set innerHTML(_v) { n++; } };
  assert.deepEqual([put(box, "a"), put(box, "a"), put(box, "b")], [true, false, true]);
  assert.equal(n, 2);
});
