import assert from "node:assert/strict";
import { test } from "node:test";
globalThis.localStorage ??= { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
const { createEndings, createVisits, finished, phrase } = await import("../public/visits.js");
const { muralOf } = await import("../public/mural-data.js");

const setup = (over = {}) => {
  const s = { real: 0, changes: 0 };
  s.v = createVisits({ canCome: () => true, changed: () => s.changes++, mode: () => "tout", now: () => s.real, ...over });
  return s;
};
test("trois visiteurs au plus, et une demande passe devant une bonne nouvelle", () => {
  const { v } = setup();
  for (const id of ["a", "b", "c"]) v.add({ agentId: id, kind: "done" });
  v.add({ agentId: "d", kind: "question" });
  v.tick(1);
  assert.equal(v.size, 3);
  assert.ok(v.get("d"));
  assert.deepEqual(v.active().map((x) => x.slot).sort(), [0, 1, 2]);
});
test("l'agent parle, puis repart ; bloqué en route, il ne reste pas là", () => {
  const { v } = setup();
  v.add({ agentId: "a", kind: "done" });
  v.tick(1);
  v.arrived("a");
  v.tick(10);
  assert.ok(v.get("a"));
  v.tick(16);
  assert.equal(v.get("a"), null);
  v.add({ agentId: "b", kind: "blocked" });
  v.tick(20);
  v.tick(90);
  assert.equal(v.get("b"), null);
});
test("onglet caché : une demande récente attend ton retour, une vieille nouvelle non", () => {
  const s = setup();
  s.v.tick(1);
  s.real = 3000; // la scène est restée à l'arrêt
  s.v.add({ agentId: "a", kind: "question" });
  s.v.add({ agentId: "b", kind: "done" });
  s.real = 3120;
  s.v.tick(3121);
  assert.ok(s.v.get("a"));
  assert.equal(s.v.get("b"), null);
});
test("les réglages « seulement s'il attend » et « jamais »", () => {
  const some = setup({ mode: () => "attente" }).v, none = setup({ mode: () => "jamais" }).v;
  assert.equal(some.add({ agentId: "a", kind: "done" }), false);
  assert.equal(some.add({ agentId: "a", kind: "decision" }), true);
  assert.equal(none.add({ agentId: "a", kind: "question" }), false);
});
test("fin d'une tâche : annoncée une fois, avec son ticket", () => {
  const issue = { id: "i", identifier: "T-1", title: "Un" };
  const before = { agents: [{ id: "a", state: "working", work: [{ id: "w", issue }], today: { runs: 1, ok: 1, failed: 0 } }] };
  const after = { agents: [{ id: "a", state: "idle", work: [], today: { runs: 2, ok: 2, failed: 0 } }] };
  const [v] = finished(before.agents, after.agents);
  assert.equal(v.agentId, "a");
  assert.equal(v.kind, "done");
  assert.match(phrase(v, false), /T-1/);
  assert.match(phrase(v, true), /Alhamdoulillah/);
  assert.deepEqual(finished(after.agents, after.agents), []);
});
test("tableau mural : objectifs, réponses attendues, travaux en cours", () => {
  const m = muralOf({
    agents: [{ id: "a", name: "Ana", state: "working", work: [{ id: "w", issue: { id: "i", identifier: "T-1", title: "Un" } }] }], goals: [{ id: "g", title: "But", done: 1, total: 4 }],
    todo: { items: [{ key: "k", kind: "blocked", agentId: "a", ref: "T-2", at: "2026-01-01" }, { key: "r", kind: "review", agentId: "a", ref: "T-3", at: "2026-01-01" }] },
  });
  assert.equal(m.goals.length, 1);
  assert.equal(m.waits.length, 1);
  assert.equal(m.doing.length, 1);
  assert.deepEqual(muralOf({ agents: [] }), { goals: [], waits: [], doing: [] });
});
test("fin d'une tâche : sans résultat connu, elle attend, puis se dit arrêtée (#214)", () => {
  let t = 0;
  const endings = createEndings(() => t), at = (state, today) => [{ id: "a", state, work: [], today }], one = { runs: 1, ok: 1, failed: 0, lastAt: "x" }, two = { ...one, runs: 2, lastAt: "y" };
  assert.deepEqual(endings(at("working", one), at("idle", two)), []);
  assert.deepEqual(endings(at("idle", two), at("idle", two)), []);
  t = 21_000;
  assert.equal(endings(at("idle", two), at("idle", two))[0].kind, "stopped");
  assert.deepEqual(endings(at("idle", two), at("idle", two)), []);
  assert.equal(endings(at("working", two), at("idle", { ...two, failed: 1 }))[0].kind, "missed");
});
