import { test } from "node:test";
import assert from "node:assert/strict";
import { createToday } from "../today.mjs";

const RIO = "America/Sao_Paulo";

// 22/10/2026 15:00 no Rio (18:00 UTC).
const NOW = Date.parse("2026-10-22T18:00:00Z");

test("conta só as execuções de hoje no fuso do Rio, separando concluídas e falhas", async () => {
  const runs = {
    a: [
      { status: "completed", created_at: "2026-10-22T12:00:00Z", completed_at: "2026-10-22T12:05:00Z" },
      { status: "failed", created_at: "2026-10-22T03:30:00Z" }, // 00:30 no Rio: hoje
      { status: "completed", created_at: "2026-10-22T02:30:00Z" }, // 23:30 do dia 21 no Rio: ontem
      { status: "running", created_at: "2026-10-22T17:59:00Z" },
    ],
    b: [{ status: "completed", created_at: "2026-10-20T12:00:00Z" }],
  };
  const t = createToday({ multica: async (args) => runs[args[2]] ?? [], now: () => NOW, tz: RIO });
  await t.refresh(["a", "b", "c"]);
  assert.deepEqual(t.of("a"), { runs: 3, ok: 1, failed: 1, lastAt: "2026-10-22T17:59:00Z" });
  assert.deepEqual(t.of("b"), { runs: 0, ok: 0, failed: 0, lastAt: null });
});

test("terminar uma tarefa soma na hora; falha de leitura mantém o que já sabia", async () => {
  let fail = false;
  const t = createToday({
    multica: async () => {
      if (fail) throw new Error("cli fora");
      return [{ status: "completed", created_at: "2026-10-22T12:00:00Z" }];
    },
    now: () => NOW,
    tz: RIO,
  });
  await t.refresh(["a"]);
  t.finished("a");
  t.finished("z");
  assert.equal(t.of("a").runs, 2);
  assert.equal(t.of("z").runs, 1);
  fail = true;
  await t.refresh(["a"]);
  assert.equal(t.of("a").runs, 2);
});

test("vira o dia: zera", async () => {
  let now = NOW;
  const t = createToday({ multica: async () => [{ status: "completed", created_at: "2026-10-22T12:00:00Z" }], now: () => now, tz: RIO });
  await t.refresh(["a"]);
  assert.equal(t.of("a").runs, 1);
  now = Date.parse("2026-10-23T04:00:00Z"); // 01:00 do dia 23 no Rio
  assert.equal(t.of("a").runs, 0);
});

test("journée à l'heure de Paris par défaut, heure d'été comprise", async () => {
  const runs = [
    { status: "completed", created_at: "2026-10-21T22:30:00Z" }, // 00 h 30 le 22 à Paris : aujourd'hui
    { status: "completed", created_at: "2026-10-21T21:30:00Z" }, // 23 h 30 le 21 à Paris : hier
  ];
  const t = createToday({ multica: async () => runs, now: () => NOW });
  await t.refresh(["a"]);
  assert.equal(t.of("a").runs, 1);
});

test("compte au-delà de 30 exécutions par jour", async () => {
  let asked = 0;
  const all = Array.from({ length: 120 }, () => ({ status: "completed", created_at: "2026-10-22T12:00:00Z" }));
  const t = createToday({ multica: async (args) => all.slice(0, (asked = Number(args[args.indexOf("--limit") + 1]))), now: () => NOW });
  await t.refresh(["a"]);
  assert.equal(asked, 200); // le maximum accepté par la CLI
  assert.equal(t.of("a").runs, 120);
});

test("une tâche de nuit compte le jour où elle finit, comme au jardin ; une tâche en file, le jour où elle part (#264)", async () => {
  const runs = [
    { id: "1", status: "completed", created_at: "2026-10-21T21:50:00Z", started_at: "2026-10-21T21:51:00Z", completed_at: "2026-10-21T23:10:00Z" }, // 23 h 50 → 1 h 10 à Paris
    { id: "2", status: "running", created_at: "2026-10-21T20:00:00Z", started_at: "2026-10-22T06:00:00Z" },
    { id: "3", status: "completed", created_at: "2026-10-21T09:00:00Z", started_at: "2026-10-21T09:00:00Z", completed_at: "2026-10-21T10:00:00Z" },
  ];
  const t = createToday({ multica: async () => runs, now: () => NOW });
  await t.refresh(["a"]);
  assert.deepEqual([t.of("a").runs, t.of("a").ok], [2, 1]);
  assert.equal(t.successes()["2026-10-22"], 1);
});

test("la dernière exécution dit comment elle s'est finie, une fois relue (#214)", async () => {
  const at = (h) => `2026-10-22T${h}:00:00Z`, runs = [{ id: "1", status: "completed", started_at: at("10"), completed_at: at("11") }];
  const t = createToday({ multica: async () => runs, now: () => NOW });
  assert.equal(t.lastOf("a"), null);
  await t.refresh(["a"]);
  assert.equal(t.lastOf("a"), "ok");
  for (const [status, last, end] of [["failed", "failed", "13"], ["cancelled", "stopped", null], ["completed", "ok", "17"]]) {
    runs.unshift({ id: String(runs.length + 1), status, started_at: at(String(11 + runs.length)), completed_at: end && at(end) }, { id: "file", status: "running", started_at: at("18") });
    t.finished("a");
    assert.equal(t.lastOf("a"), null, "pas encore relu");
    await t.reread("a");
    assert.equal(t.lastOf("a"), last);
  }
});
