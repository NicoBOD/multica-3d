import { test } from "node:test";
import assert from "node:assert/strict";
import { createDemoCli, demoMeetings } from "../demo.mjs";
import { occurrences } from "../public/cron.js";

const HOUR = 3_600_000;

test("demonstração: lista agentes, máquinas e agendadas; alguns trabalham", async () => {
  const cli = createDemoCli();
  const agents = await cli(["agent", "list"]);
  assert.ok(agents.length >= 20);
  assert.ok(agents.some((a) => a.status === "working"));
  assert.ok((await cli(["runtime", "list"])).some((r) => r.status === "offline"));
  assert.ok((await cli(["autopilot", "list"])).autopilots.length > 0);
});

test("demonstração: ids passam na validação do painel (hexadecimais)", async () => {
  const cli = createDemoCli();
  const ID = /^[0-9a-f-]{8,40}$/i;
  for (const a of await cli(["agent", "list"])) assert.match(a.id, ID);
  for (const i of (await cli(["issue", "list"])).issues) assert.match(i.id, ID);
  for (const m of demoMeetings()) for (const id of [m.id, ...m.agents]) assert.match(id, ID);
});

test("demonstração: qualquer escrita é recusada", async () => {
  const cli = createDemoCli();
  for (const args of [["issue", "status", "x", "done"], ["issue", "create", "--title", "x"], ["agent", "update", "x"], ["autopilot", "trigger", "x"]]) {
    await assert.rejects(cli(args), /Mode démonstration/);
  }
});

const all = async (cli) => structuredClone((await cli(["issue", "list", "--include-closed", "--offset", "0", "--limit", "200"])).issues);

test("démonstration : un ticket inconnu est introuvable, et tout ce qu'elle montre s'ouvre (#241)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() }); // la relève des agents se fait à la minute
  const cli = createDemoCli(), tickets = await all(cli);
  for (const id of ["ZZZ-999", "DEMO-90"]) await assert.rejects(cli(["issue", "get", id]), (e) => e.status === 404 && /Introuvable/.test(e.message));
  for (const m of demoMeetings()) assert.equal((await cli(["issue", "get", m.id])).title, m.title, "le ticket d'une réunion est le sien");
  const blocked = (await cli(["issue", "list", "--status", "blocked"])).issues;
  assert.ok(blocked.length >= 2 && blocked.every((i) => tickets.some((x) => x.id === i.id)));
  const open = new Set(tickets.filter((i) => !["done", "cancelled"].includes(i.status)).map((i) => i.id));
  for (const a of (await cli(["agent", "list"])).filter((x) => x.status === "working"))
    for (const r of (await cli(["agent", "tasks", a.id])).filter((x) => ["running", "queued"].includes(x.status) && x.issue_id)) {
      assert.ok(open.has(r.issue_id), "un agent au travail n'est pas sur un ticket terminé");
      if (r.status === "running" && r.kind === "direct") assert.ok((await cli(["issue", "runs", r.issue_id])).some((x) => x.id === r.id), "et la fiche du ticket le montre");
    }
});

test("démonstration laissée allumée : les prochains départs sont à venir, les horaires vont avec leur nom (#242)", async () => {
  for (const hours of [0, 14, 72]) {
    const now = Date.now(), cli = createDemoCli({ start: now - hours * HOUR }), { autopilots } = await cli(["autopilot", "list"]);
    for (const p of autopilots) {
      const { cron_expression, next_run_at } = (await cli(["autopilot", "trigger-list", p.id])).triggers[0], { runs } = await cli(["autopilot", "runs", p.id]);
      if (p.status === "active") assert.ok(Date.parse(p.next_run_at) > now, p.title);
      assert.ok(occurrences(cron_expression, "Europe/Paris", Date.parse(next_run_at) - 60_000, 0.05).includes(Date.parse(next_run_at)), `${p.title} : ${cron_expression}`);
      assert.equal(runs[0].triggered_at, p.last_run_at), assert.ok(Date.parse(p.last_run_at) <= Date.now()), assert.equal(new Set(runs.map((r) => r.id)).size, 4);
      if (/matin/.test(p.title)) assert.match(cron_expression, /^\d+ [6-9] /);
      if (/hebdomadaire/.test(p.title)) assert.match(cron_expression, / \d$/, "une fois par semaine");
    }
    const [lead] = await cli(["project", "list"]), wakes = await cli(["issue", "wakeup", "list", (await cli(["issue", "list"])).issues[1].id]);
    for (const at of [lead.checkin_next_at, ...wakes.map((w) => w.next_fire_at)]) assert.ok(Date.parse(at) > now, at);
  }
});

test("démonstration laissée allumée : le tableau et les discussions avancent d'un jour par jour (#242)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-10T10:00:00Z") });
  const cli = createDemoCli({ writable: true }), days = 3, before = await all(cli), home = before.find((i) => i.title === "Refaire la page d’accueil");
  const said = async () => (await cli(["issue", "comment", "list", home.id])).map((c) => c.created_at), told = await said(), run = async () => (await cli(["issue", "runs", home.id])).find((r) => r.status === "running" && /^Alice/.test(r.trigger_summary));
  const first = await run(), free = before.find((i) => i.status === "backlog" && !i.assignee_id);
  t.mock.timers.setTime(Date.parse("2026-12-10T20:00:00Z"));
  await cli(["issue", "update", free.id, "--priority", "high"]); // écrit dix heures après le départ
  t.mock.timers.setTime(Date.parse("2026-12-13T11:00:00Z"));
  const after = await all(cli), move = (v, n = days) => (v ? new Date(Date.parse(v) + n * 86_400_000).toISOString().slice(0, v.length) : v);
  for (const [k, i] of before.entries()) if (i.id !== free.id) assert.deepEqual([after[k].updated_at, after[k].due_date, after[k].start_date], [i.updated_at, i.due_date, i.start_date].map((v) => move(v)), i.title);
  assert.ok(after.every((i) => Date.parse(i.updated_at) <= Date.now()), "jamais dans le futur");
  assert.deepEqual(await said(), told.map((v) => move(v)));
  const last = await run();
  assert.ok(Date.now() - Date.parse(last.started_at) < HOUR / 2 && last.id !== first.id, "l'exécution en cours n'a pas trois jours");
  assert.ok((await cli(["inbox", "list"])).every((n) => Date.now() - Date.parse(n.created_at) < 48 * HOUR));
});
