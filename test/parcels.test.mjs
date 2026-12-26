import assert from "node:assert/strict";
import { test } from "node:test";
import { createParcels, worksOf } from "../public/parcels.js";

const issue = (n) => ({ id: `r${n}`, kind: "direct", issue: { id: `i${n}`, identifier: `DEMO-${n}` } });
const agent = (id, ...work) => ({ id, state: work.length ? "working" : "idle", work });
const setup = (max) => {
  const s = { t: 0 };
  s.p = createParcels({ max, now: () => s.t });
  return s;
};
const any = () => true;

test("un colis par travail en cours, sans la file d'attente ni les doublons", () => {
  assert.deepEqual(worksOf(agent("a", issue(1), { ...issue(2), queued: true }, { ...issue(1), id: "r9" }, { id: "c", kind: "chat" })), [{ key: "i1", ref: "DEMO-1" }, { key: "c", ref: null }]);
  assert.deepEqual(worksOf({ id: "a", state: "working", work: [{ kind: "starting", label: "DEMO-12 Écrire la lettre" }] }), [{ key: "debut", ref: "DEMO-12" }]);
  assert.deepEqual(worksOf(agent("a")), []);
});

test("à l'ouverture, les colis sont déjà là ; ensuite, chaque nouveau travail est livré une fois", () => {
  const { p } = setup();
  p.sync([agent("a", issue(1)), agent("b")]);
  assert.equal(p.on("a").length, 1);
  assert.deepEqual(p.next(any), []);
  p.sync([agent("a", issue(1)), agent("b", issue(2))]);
  assert.deepEqual(p.next(any), [{ id: "b", key: "i2", ref: "DEMO-2" }]);
  p.sync([agent("a", issue(1)), agent("b", issue(2))]);
  assert.deepEqual(p.next(any), [], "pas deux fois");
  assert.equal(p.on("b").length, 0, "pas encore posé");
  assert.equal(p.drop("b", "i2"), true);
  assert.equal(p.on("b")[0].ref, "DEMO-2");
  assert.deepEqual(p.sync([agent("a"), agent("b", issue(2))]).map((o) => o.ref), ["DEMO-1"], "travail fini : le colis s'en va");
});

test("trois livraisons à la fois au plus, les autres attendent, puis sont posées sans livreur", () => {
  const s = setup(3), ids = ["a", "b", "c", "d", "e"];
  s.p.sync(ids.map((id) => agent(id)));
  s.p.sync(ids.map((id, i) => agent(id, issue(i))));
  assert.equal(s.p.next(any).length, 3);
  assert.equal(s.p.next(any).length, 0);
  s.p.drop("a", "i0");
  assert.deepEqual(s.p.next((id) => id !== "d").map((d) => d.id), ["e"], "« d » n'est pas joignable : on passe au suivant");
  s.t = 60;
  s.p.next(any);
  assert.equal(s.p.on("d").length, 1);
});

test("le départ annoncé et le vrai travail sont le même colis", () => {
  const { p } = setup();
  p.sync([agent("a")]);
  p.sync([{ id: "a", state: "working", work: [{ kind: "starting", label: "DEMO-7 Titre" }] }]);
  assert.deepEqual(p.next(any), [{ id: "a", key: "debut", ref: "DEMO-7" }]);
  p.sync([{ id: "a", state: "working", work: [] }]);
  assert.ok(p.due("a", "debut"), "lecture encore incomplète : rien ne change");
  p.sync([agent("a", issue(7))]);
  assert.deepEqual(p.next(any), []);
  assert.equal(p.due("a", "debut").key, "i7");
  p.drop("a", "debut");
  assert.equal(p.on("a").length, 1);
});

test("un état qui clignote ne relance pas une livraison ; journée revue : rien n'est livré", () => {
  const s = setup();
  s.p.sync([agent("a")]);
  s.p.sync([agent("a", issue(1))]);
  s.p.next(any), s.p.drop("a", "i1");
  s.p.sync([agent("a")]);
  s.t = 20;
  s.p.sync([agent("a", issue(1))]);
  assert.equal(s.p.on("a").length, 1);
  assert.deepEqual(s.p.next(any), []);
  s.p.sync([agent("a", issue(1)), agent("b", issue(2))], { quiet: true });
  assert.deepEqual(s.p.next(any), []);
  s.p.sync([]);
  assert.deepEqual(s.p.owners(), []);
  assert.equal(s.p.due("a", "i1"), null);
});
