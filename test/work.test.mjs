import { test } from "node:test";
import assert from "node:assert/strict";
import { busyOn, workSummary, workTitle, workIcon } from "../public/work.js";

test("uma execução só: sem resumo", () => {
  assert.deepEqual(workSummary({ work: [{ kind: "direct", issue: { identifier: "T-1", title: "a" } }] }), { n: 1, queued: 0, text: "" });
});

test("várias ao mesmo tempo: conta por tipo e a fila à parte", () => {
  const a = { work: [{ kind: "chat", label: "Chat com Ana" }, { kind: "chat" }, { kind: "direct", issue: { identifier: "T-2", title: "b" } }, { kind: "autopilot" }, { kind: "direct", queued: true }] };
  assert.deepEqual(workSummary(a), { n: 4, queued: 1, text: "2 discussions · 1 ticket · 1 planifiée · 1 en file" });
});

test("títulos e ícones", () => {
  assert.equal(workTitle({ issue: { identifier: "T-3", title: "Relatório" } }), "T-3 · Relatório");
  assert.equal(workTitle({ kind: "chat", label: "Chat com Ana" }), "Chat com Ana");
  assert.match(workIcon({ kind: "chat" }), /^<svg /);
  assert.notEqual(workIcon({ kind: "direct", queued: true }), workIcon({ kind: "direct" }));
  assert.deepEqual(workSummary({}), { n: 0, queued: 0, text: "" });
});

test("changer le statut d'un ticket : on sait si un agent est en plein dedans, quel qu'il soit", () => {
  const agents = [{ id: "a", work: [{ issue: { id: "t1" }, queued: true }, { issue: null }] }, { id: "b", work: [{ issue: { id: "t2" } }] }, { id: "c" }];
  assert.equal(busyOn(agents, "t1"), undefined);
  assert.equal(busyOn(agents, "t2").id, "b");
});
