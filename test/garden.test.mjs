import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createGarden } from "../garden.mjs";
import { createToday } from "../today.mjs";
import { createUsage } from "../usage.mjs";
import { BED, PLANTS, SLOTS, bedAt, dayAt, daysIn, onPath, plantsOf, summary } from "../public/beds.js";
import { GARDEN } from "../public/lots.js";

const at = (s) => Date.parse(s);
const run = (id, status, end, issue = null) => ({ id, status, issue_id: issue, agent_id: "a", created_at: end, started_at: end, completed_at: end });

test("chaque plante vaut plus que toutes les places de la suivante, sans rien perdre", () => {
  for (const n of [0, 1, 9, 10, 49, 50, 99, 249, 250, 777, 1499]) {
    const p = plantsOf(n);
    assert.equal(PLANTS.reduce((s, k) => s + p[k.kind] * k.n, 0), n, `${n} tâches`);
    for (const k of PLANTS) assert.ok(p[k.kind] <= k.max);
  }
  assert.equal(plantsOf(1e6).palm, 5);
  assert.deepEqual(plantsOf(undefined), { palm: 0, orange: 0, rose: 0, flower: 0 });
});

test("31 plates-bandes tiennent dans le jardin, séparées, et on se promène entre elles", () => {
  assert.ok(SLOTS >= 31);
  for (let d = 1; d <= 31; d++) {
    const b = bedAt(d);
    assert.equal(dayAt(b.x, b.z), d);
    assert.ok(Math.abs(b.x) + BED.w / 2 < GARDEN.w / 2 - 2.5 && Math.abs(b.z) + BED.d / 2 < GARDEN.d / 2 - 1.2);
    assert.equal(onPath(b.x, b.z), false);
  }
  assert.equal(dayAt(0, 0), null);
  assert.equal(onPath(0, 0), false, "on contourne la fontaine");
  assert.equal(onPath(16.3, 10), false, "la haie arrête");
  for (let z = 24.5; z > 3; z -= 0.5) assert.ok(onPath(1, z), "l'entrée mène à la fontaine");
  assert.equal(daysIn("2026-02"), 28);
  assert.equal(daysIn("2028-02"), 29);
});

test("le bilan du mois", () => {
  assert.deepEqual(summary({ month: "2026-12", today: "2026-12-25", days: { 3: 12, 9: 40, 25: 5 } }), { total: 57, now: 5, best: { day: 9, n: 40 } });
  assert.deepEqual(summary({ month: "2026-11", today: "2026-12-25", days: {} }), { total: 0, now: null, best: null });
});

test("le jardin compte les réussites, garde le plus grand nombre et survit à un redémarrage", async () => {
  let clock = at("2026-12-25T10:00:00Z"), rows = [run("1", "completed", "2026-12-25T08:00:00Z"), run("2", "failed", "2026-12-25T08:30:00Z"), run("3", "completed", "2026-12-24T12:00:00Z")];
  const file = join(await mkdtemp(join(tmpdir(), "jardin-")), "garden.json");
  const today = createToday({ multica: async () => rows, now: () => clock }), make = (successes = {}) => createGarden({ today, usage: { successes: () => successes }, file, now: () => clock });
  const g = make({ "2026-12-02": 31, "2026-12-24": 9 });
  await today.refresh(["a"]);
  assert.equal(g.gather(), true);
  assert.equal(g.gather(), false, "rien de neuf");
  assert.deepEqual(g.of().days, { 2: 31, 24: 9, 25: 1 });
  rows = [...rows, run("4", "completed", "2026-12-25T09:59:00Z")];
  await today.reread("a");
  assert.equal(g.gather(), true);
  assert.equal(g.of().days[25], 2);
  assert.equal(today.of("a").runs, 3);
  await g.saved();
  // Un mois plus tard, les anciennes exécutions ont disparu : le jardin s'en souvient.
  (rows = []), (clock = at("2027-01-03T10:00:00Z"));
  await today.refresh(["a"]);
  const again = make();
  await again.load();
  again.gather();
  assert.deepEqual(again.of("2026-12").days, { 2: 31, 24: 9, 25: 2 });
  assert.deepEqual(again.of().months, ["2026-12", "2027-01"]);
  assert.deepEqual(again.of().days, {});
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, "utf8"))), ["months"], "que des nombres");
});

test("une journée finit à l'heure du bureau, pas à minuit UTC", async () => {
  const today = createToday({ multica: async () => [run("1", "completed", "2026-12-24T23:30:00Z")], now: () => at("2026-12-25T10:00:00Z") });
  await today.refresh(["a"]);
  const g = createGarden({ today, now: () => at("2026-12-25T10:00:00Z") });
  g.gather();
  assert.deepEqual(g.of().days, { 25: 1 });
});

test("la consommation dit quelles exécutions ont réussi, et relit les anciens fichiers", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "conso-")), "usage.json"), day = "2026-12-05T10:00:00Z";
  await writeFile(file, JSON.stringify({ month: "2026-12", readAt: day, issues: { t1: { at: "2026-12-06T00:00:00Z", rows: [{ a: "a", d: "2026-12-05", u: [] }] } } }));
  let read = 0;
  const multica = async (args) => {
    if (args[0] === "issue" && args[1] === "list") return { issues: [{ id: "t1", updated_at: "2026-12-06T00:00:00Z" }] };
    if (args[1] === "runs") return ++read, [run("1", "completed", day, "t1"), run("2", "failed", day, "t1")];
    return [];
  };
  const u = createUsage({ multica, file, now: () => at("2026-12-25T10:00:00Z"), pauseMs: 0 });
  await u.load();
  assert.equal(u.report().all.month.runs, 1, "les coûts connus restent affichés");
  assert.deepEqual(u.successes(), {});
  await u.refresh(["a"]);
  assert.equal(read, 1, "le ticket est relu une fois");
  assert.deepEqual(u.successes(), { "2026-12-05": 1 });
  const v = createUsage({ multica, file, now: () => at("2026-12-25T10:00:00Z"), pauseMs: 0 });
  await v.load();
  await v.refresh(["a"]);
  assert.equal(read, 1, "puis plus du tout");
});

test("une fin de mois n'est pas perdue quand le bureau rouvre bien plus tard", async () => {
  const today = createToday({ multica: async () => ["29", "30", "31"].map((d) => run(d, "completed", `2026-12-${d}T10:00:00Z`)), now: () => at("2027-01-09T10:00:00Z") });
  await today.refresh(["a"]);
  const g = createGarden({ today, now: () => at("2027-01-09T10:00:00Z") });
  g.gather();
  assert.deepEqual(g.of("2026-12").days, { 29: 1, 30: 1, 31: 1 });
});

test("un fichier abîmé est mis de côté, jamais remplacé en silence", async () => {
  const dir = await mkdtemp(join(tmpdir(), "jardin-")), file = join(dir, "garden.json"), broken = '{"months":{"2026-10":{"1":12},"2026-1';
  await writeFile(file, broken);
  const today = createToday({ multica: async () => [run("1", "completed", "2026-12-25T08:00:00Z")], now: () => at("2026-12-25T10:00:00Z") });
  await today.refresh(["a"]);
  const g = createGarden({ today, file, now: () => at("2026-12-25T10:00:00Z") }), log = console.error;
  console.error = () => {};
  await g.load();
  console.error = log;
  g.gather();
  await g.saved();
  const names = (await readdir(dir)).sort();
  assert.equal(names.length, 2, "le nouveau fichier et la copie, sans fichier provisoire");
  assert.equal(await readFile(join(dir, names[1]), "utf8"), broken);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { months: { "2026-12": { 25: 1 } } });
});

test("compter des milliers d'exécutions ne bloque pas le serveur", async () => {
  const rows = Array.from({ length: 200 }, (_, i) => run(String(i), "completed", new Date(at("2026-12-25T09:00:00Z") - i * 3_600_000).toISOString()));
  const today = createToday({ multica: async () => rows, now: () => at("2026-12-25T10:00:00Z") });
  await today.refresh(Array.from({ length: 25 }, (_, i) => `a${i}`));
  const g = createGarden({ today, now: () => at("2026-12-25T10:00:00Z") }), from = performance.now();
  g.gather();
  assert.ok(performance.now() - from < 400, "5 000 exécutions en bien moins d'une seconde");
  assert.equal(g.of().days[25], 25 * 11);
});

test("la fiche ne lit qu'un mois bien écrit", () => {
  const g = createGarden({ today: createToday({ multica: async () => [], now: () => at("2026-12-25T10:00:00Z") }), now: () => at("2026-12-25T10:00:00Z"), initial: { "2026-11": { 3: 4 } } });
  assert.deepEqual(g.answer("2026-11"), [200, { month: "2026-11", today: "2026-12-25", days: { 3: 4 }, months: ["2026-11", "2026-12"] }]);
  assert.equal(g.answer(null)[1].month, "2026-12");
  for (const m of ["2026-13", "../../x", "2026-1"]) assert.equal(g.answer(m)[0], 400);
});
