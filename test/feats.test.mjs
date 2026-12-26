import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFeats } from "../feats.mjs";
import { createToday, dayIn } from "../today.mjs";
import { createUsage } from "../usage.mjs";

const at = (s) => Date.parse(s), dayOf = dayIn("Europe/Paris");
const setup = (over = {}) => {
  const s = { now: at("2026-12-26T10:00:00Z"), a: {}, b: {} };
  s.f = createFeats({ sources: [{ successesBy: () => s.a }, { successesBy: () => s.b }], now: () => s.now, dayOf, ...over });
  return s;
};

test("le compteur d'un agent garde le plus grand nombre de chaque jour, et ne redescend jamais", () => {
  const s = setup();
  s.a = { x: { "2026-12-25": 4, "2026-12-26": 2 } }, s.b = { x: { "2026-12-25": 6 }, y: { "2026-12-01": 3 } };
  assert.equal(s.f.gather(), true);
  assert.deepEqual([s.f.of("x"), s.f.of("y"), s.f.of("inconnu"), s.f.team()], [8, 3, 0, 11]);
  s.a = { x: { "2026-12-26": 1 } }, s.b = {};
  assert.equal(s.f.gather(), false);
  assert.equal(s.f.of("x"), 8);
});

test("il survit à un redémarrage, et les vieux jours rejoignent le total sans être recomptés", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "feats-")), "feats.json"), s = setup({ file });
  await s.f.load();
  s.a = { x: { "2026-12-25": 5 } };
  s.f.gather();
  s.now = at("2027-04-01T10:00:00Z");
  s.a = { x: { "2026-12-25": 5, "2027-04-01": 1 } };
  s.f.gather();
  await s.f.saved();
  const raw = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(raw.agents.x, { base: 5, days: { "2027-04-01": 1 }, until: "2026-12-25" });
  const again = setup({ file });
  again.now = s.now, (again.a = s.a);
  await again.f.load();
  again.f.gather();
  assert.equal(again.f.of("x"), 6);
});

test("la centième tâche se fête une fois ; le passé découvert d'un coup, non", () => {
  const s = setup();
  s.a = { x: { "2026-12-26": 98 } };
  s.f.gather({ complete: false }), s.f.gather();
  assert.equal(s.f.party(), null, "98 au premier jour : rien à fêter");
  s.a = { x: { "2026-12-26": 101 } };
  s.f.gather();
  assert.deepEqual([s.f.party().kind, s.f.party().n, s.f.party().id], ["equipe", 100, "equipe:100"]);
  s.a = { x: { "2026-12-26": 150 } };
  s.f.gather();
  assert.equal(s.f.party().n, 100);
  s.b = { x: { "2026-12-10": 900 } };
  s.f.gather();
  assert.equal(s.f.party().n, 100, "900 tâches retrouvées dans le passé ne sont pas une étape");
  s.now += 25 * 3600_000;
  assert.equal(s.f.party(), null, "après une journée, c'est trop tard");
});

test("un projet qui se termine se fête ; ceux qui l'étaient déjà, non", () => {
  const s = setup(), p = (id, status) => ({ id, status, title: `Projet ${id}` });
  assert.equal(s.f.projects([p("1", "completed"), p("2", "in_progress")]), false);
  assert.equal(s.f.party(), null);
  assert.equal(s.f.projects([p("1", "completed"), p("2", "completed")]), true);
  assert.deepEqual([s.f.party().kind, s.f.party().title, s.f.party().id], ["projet", "Projet 2", "projet:2"]);
  assert.equal(s.f.projects([p("2", "completed"), p("2", "completed")]), false);
});

test("les deux lectures existantes donnent le détail par agent", async () => {
  const run = (id, agent, status, end) => ({ id, status, agent_id: agent, created_at: end, started_at: end, completed_at: end });
  const runs = { a: [run("1", "a", "completed", "2026-12-26T09:00:00Z"), run("2", "a", "failed", "2026-12-26T09:10:00Z")], b: [run("3", "b", "completed", "2026-12-25T23:30:00Z")] };
  const today = createToday({ multica: async (args) => runs[args[2]], now: () => at("2026-12-26T10:00:00Z") });
  assert.equal(today.ready, false);
  await today.refresh(["a", "b"]);
  assert.equal(today.ready, true);
  assert.deepEqual(today.successesBy(), { a: { "2026-12-26": 1 }, b: { "2026-12-26": 1 } });
  const usage = createUsage({ multica: async (args) => (args[0] === "agent" ? [] : args[1] === "list" ? { issues: [{ id: "i", updated_at: "2026-12-26T09:10:00Z" }] } : [...runs.a, ...runs.b]), now: () => at("2026-12-26T10:00:00Z"), pauseMs: 0 });
  await usage.refresh([]);
  assert.deepEqual(usage.successesBy(), today.successesBy());
  assert.equal(usage.ready, true);
});
