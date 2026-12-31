import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PRICES, estimate } from "../prices.mjs";
import { createUsage } from "../usage.mjs";
import { createToday } from "../today.mjs";
import { createWeather, skyOf } from "../weather.mjs";
import { minutes, plain } from "../meetings.mjs";

const NOW = Date.parse("2026-12-24T12:00:00Z");
const use = (model, input, out, read = 0, write = 0, ticks = 0) => ({ model, input_tokens: input, output_tokens: out, cache_read_tokens: read, cache_write_tokens: write, cost_usd_ticks: ticks });

test("coût : tarif du modèle, avec ou sans date, et rien pour un modèle inconnu", () => {
  const u = { model: "claude-opus-5-6", in: 1e6, out: 1e6, read: 1e6, write: 1e6 };
  assert.equal(Math.round(estimate(PRICES, u) * 100) / 100, 4 + 20 + 0.2 + 5);
  assert.equal(estimate(PRICES, { ...u, model: "claude-haiku-4-5-20260101" }), estimate(PRICES, { ...u, model: "claude-haiku-4-5" }));
  assert.equal(estimate(PRICES, { ...u, model: "claude-opus-5-6-inconnu" }), null);
});

test("coût : le contexte 1M, un fournisseur devant le nom ou un point donnent le même tarif (#144)", () => {
  const cost = (model, prices = PRICES) => estimate(prices, { model, in: 1e6, out: 0, read: 0, write: 0 });
  for (const name of ["claude-opus-5[1m]", "anthropic/claude-opus-5", "anthropic/claude-opus-5[1m]", "claude-opus-4.8", "claude-opus-5-20260301[1m]", "claude-opus-4-5"]) assert.equal(cost(name), 5, name);
  assert.equal(cost("claude-sonnet-4.5"), 3);
  for (const name of ["claude-sonnet-4-5[1m]", "claude-haiku-5-5[1m]", "claude-opus-5[fast]", "autre/claude-opus-9", "", "constructor"]) assert.equal(cost(name), null, name || "sans nom");
  assert.equal(cost("mon/modele[1m]", { "mon/modele[1m]": { in: 7, out: 0, read: 0, write: 0 } }), 7, "PRICES_FILE garde le dernier mot");
});

test("consommation : aujourd'hui, ce mois-ci, sans relire ce qui n'a pas changé", async () => {
  const calls = [];
  const list = [{ id: "i1", updated_at: "2026-12-24T09:00:00Z" }, { id: "i2", updated_at: "2026-12-10T09:00:00Z" }];
  const runs = {
    i1: [
      { agent_id: "a", status: "completed", completed_at: "2026-12-24T09:00:00Z", usage: [use("claude-opus-5-6", 1e6, 0)] },
      { agent_id: "a", status: "running", created_at: "2026-12-24T11:00:00Z" },
      { agent_id: "a", status: "completed", completed_at: "2026-11-30T09:00:00Z", usage: [use("claude-opus-5-6", 9e9, 0)] },
      { agent_id: "b", status: "completed", completed_at: "2026-12-23T23:30:00Z", usage: [use("autre", 500, 0, 0, 0, 25e8)] },
    ],
    i2: [{ agent_id: "a", status: "failed", completed_at: "2026-12-10T09:00:00Z", usage: [] }, { agent_id: "b", status: "completed", completed_at: "2026-12-10T09:00:00Z", usage: [use("inconnu", 70, 30)] }],
  };
  const multica = async (args) => {
    calls.push(args.slice(0, 3).join(" "));
    if (args[0] === "agent") return args[2] === "a" ? [{ issue_id: "i1", completed_at: "2026-12-24T09:00:00Z" }] : [];
    if (args[1] === "list") return { issues: list, has_more: false };
    return runs[args[2]];
  };
  const file = join(await mkdtemp(join(tmpdir(), "conso-")), "usage.json");
  const u = createUsage({ multica, file, prices: PRICES, now: () => NOW, pauseMs: 0 });
  await u.refresh(["a", "b"]);
  const r = u.report();
  assert.equal(r.agents.a.day.tokens, 1e6);
  assert.equal(r.agents.a.day.cost, 4);
  assert.deepEqual([r.agents.a.month.runs, r.agents.a.month.unmetered], [2, 1], "novembre et l'exécution en cours ne comptent pas");
  assert.equal(r.agents.b.day.cost, 0.25, "coût donné par le fournisseur ; 23 h 30 UTC, c'est déjà le 24 à Paris");
  assert.equal(r.agents.b.month.priced, 500, "le modèle inconnu reste sans estimation");
  const before = calls.filter((c) => c.startsWith("issue runs")).length;
  await u.refresh(["a", "b"]);
  assert.equal(calls.filter((c) => c.startsWith("issue runs")).length, before);
  assert.ok(!/title|Secret/.test(await readFile(file, "utf8")));
  const again = createUsage({ multica, file, prices: PRICES, now: () => NOW });
  await again.load();
  assert.equal(again.report().all.month.runs, r.all.month.runs, "relu depuis le fichier");
  const next = createUsage({ multica, file, prices: PRICES, now: () => Date.parse("2027-01-02T12:00:00Z") });
  await next.load();
  assert.equal(next.report().all.month.runs, 0, "un nouveau mois repart de zéro");
});

test("journée à revoir : dans l'ordre, y compris ce qui déborde de minuit, et l'heure à partir de laquelle c'est complet", async () => {
  const rows = [
    { id: "3", status: "completed", created_at: "2026-12-24T10:00:00Z", started_at: "2026-12-24T10:00:00Z", completed_at: "2026-12-24T10:20:00Z", issue_id: "i" },
    { id: "2", status: "completed", created_at: "2026-12-24T08:00:00Z", dispatched_at: "2026-12-24T08:00:00Z", completed_at: "2026-12-24T08:10:00Z" },
    { id: "1", status: "completed", created_at: "2026-12-23T22:50:00Z", started_at: "2026-12-23T22:50:00Z", completed_at: "2026-12-23T23:10:00Z" },
    { id: "0", status: "completed", created_at: "2026-12-22T10:00:00Z", started_at: "2026-12-22T10:00:00Z", completed_at: "2026-12-22T10:10:00Z" },
    { id: "q", status: "queued", created_at: "2026-12-24T11:00:00Z" },
  ];
  const t = createToday({ multica: async () => rows, now: () => NOW });
  await t.refresh(["a"]);
  assert.deepEqual(t.dayRuns("2026-12-24").runs.map((r) => r.id), ["1", "2", "3"]);
  assert.equal(t.dayRuns("2026-12-24").from, null);
  const short = createToday({ multica: async () => rows.slice(0, 2), now: () => NOW, limit: 2 });
  await short.refresh(["a"]);
  assert.equal(short.dayRuns("2026-12-24").from, "2026-12-24T08:00:00Z");
});

test("météo : codes, arrondi des coordonnées, une seule demande par demi-heure", async () => {
  assert.deepEqual([skyOf(0, 0), skyOf(2, 50), skyOf(3, 90), skyOf(45), skyOf(61), skyOf(82), skyOf(73), skyOf(95)], ["soleil", "eclaircies", "nuages", "brume", "pluie", "averse", "pluie", "orage"]);
  const urls = [];
  const w = createWeather({ get: async (u) => (urls.push(u), { ok: true, json: async () => ({ current: { temperature_2m: 17.6, weather_code: 61, cloud_cover: 90, wind_speed_10m: 11 } }) }), now: () => NOW });
  const ask = async (q) => {
    let out;
    await w.handle({ method: "GET" }, null, "/api/weather", new URL(`http://x/api/weather${q}`), { send: (_r, code, body) => (out = [code, body]) });
    return out;
  };
  assert.equal((await ask("?lat=48.8566&lon=2.3522"))[1].sky, "pluie");
  await ask("?lat=48.8512&lon=2.3601");
  assert.equal(urls.length, 1);
  assert.ok(urls[0].includes("latitude=48.9&longitude=2.4"));
  for (const bad of ["", "?lat=abc&lon=2", "?lat=95&lon=2", "?lat=&lon="]) assert.equal((await ask(bad))[0], 400);
});

test("compte rendu : échanges dans l'ordre, conclusion seulement si le coordinateur a répondu aux autres", () => {
  const meeting = { title: "Été", identifier: "A-1", agents: ["a", "b"], coordinator: "a", createdAt: "2026-12-24T08:00:00Z" };
  const names = { a: "Alma", b: "Bilal" }, nameOf = (id) => names[id];
  const msg = (agentId, text, at) => ({ agentId, name: names[agentId], text, at });
  const first = [msg("a", "On commence", "2026-12-24T08:01:00Z")];
  assert.match(minutes({ meeting, messages: first, nameOf }), /Pas encore de conclusion écrite par Alma/);
  const text = minutes({ meeting, messages: [...first, msg("b", "# Titre\nMon avis", "2026-12-24T08:02:00Z"), msg("a", "On retient l'avis de Bilal", "2026-12-24T08:03:00Z")], nameOf });
  assert.match(text, /## Conclusion\n\nOn retient l'avis de Bilal/);
  assert.match(text, /#### Titre/);
  assert.equal(plain("[@Alma](mention://agent/123) bonjour\n\n---\n_Envoyé depuis le panneau Bureau des agents._"), "@Alma bonjour");
});

test("consommation : les exécutions sans ticket comptent, une seule fois, sans relire les agents (#143, #263)", async () => {
  const calls = [], chat = (id, input) => ({ id, agent_id: "a", kind: "chat", status: "completed", created_at: "2026-12-24T09:00:00Z", completed_at: "2026-12-24T09:05:00Z", usage: [use("claude-opus-5-6", input, 0)] });
  let tasks = [chat("r1", 1e6), { ...chat("r2", 2e6), kind: "autopilot" }, { ...chat("r3", 9e6), issue_id: "i1" }, { ...chat("r4", 5e6), completed_at: null, status: "running" }];
  const multica = async (args) => {
    calls.push(args.slice(0, 2).join(" "));
    if (args[0] === "agent") return tasks;
    return args[1] === "list" ? { issues: [{ id: "i1", updated_at: "2026-12-24T09:05:00Z" }] } : [tasks.find((r) => r.issue_id) ?? { ...chat("r3", 9e6), issue_id: "i1" }];
  };
  const today = createToday({ multica, now: () => NOW }), file = join(await mkdtemp(join(tmpdir(), "conso-")), "usage.json");
  const u = createUsage({ multica, file, prices: PRICES, now: () => NOW, pauseMs: 0, endings: today.endings });
  await today.refresh(["a"]);
  await u.refresh(["a"]);
  assert.deepEqual([u.report().all.month.runs, u.report().agents.a.day.tokens], [3, 12e6]);
  assert.equal(calls.filter((c) => c === "agent tasks").length, 1, "la lecture du jour ressert");
  assert.equal(u.successes()["2026-12-24"], 3);
  tasks = [chat("r9", 1e6)]; // Multica ne rend plus les anciennes
  await today.refresh(["a"]), await u.refresh(["a"]);
  assert.equal(u.report().all.month.runs, 4);
  const again = createUsage({ multica, file, prices: PRICES, now: () => NOW });
  await again.load();
  assert.equal(again.report().all.month.tokens, 13e6);
});
