import { test } from "node:test";
import assert from "node:assert/strict";
import { createActions, hashPassword } from "../actions.mjs";
import { cronOfPick, cronOk, cronText, occurrences, pickOf, sameCron } from "../public/cron.js";
import "./three.mjs";
import { launch, until } from "./serveur.mjs";

const { renderAgenda, renderScheduleList, tracks } = await import("../public/schedules.js");

const iso = (list) => list.map((t) => new Date(t).toISOString());

test("fréquences lisibles en français", () => {
  assert.equal(cronText("0 9 * * 1-5"), "Du lundi au vendredi à 09:00");
  assert.equal(cronText("*/30 * * * *"), "Toutes les 30 min");
  assert.equal(cronText("0 8 1 * *"), "Le 1 de chaque mois à 08:00");
  assert.equal(cronText("0 9,18 * * *"), "Tous les jours à 09:00 et 18:00");
  assert.equal(cronText("15 9 * * 1,4"), "Lun, jeu à 09:15");
});

test("fréquences : jours, mois et noms anglais sont lus, rien n'est oublié", () => {
  for (const [cron, text] of Object.entries({
    "0 9 1 1 *": "Le 1er janvier à 09:00",
    "0 9 * 6 *": "Tous les jours à 09:00, en juin",
    "0 9 * 4-9 *": "Tous les jours à 09:00, d’avril à septembre",
    "0 9 1 1,7 *": "Le 1 du mois à 09:00, en janvier et juillet",
    "*/15 * * * 1-5": "Toutes les 15 min, du lundi au vendredi",
    "0 */2 * * 1-5": "Toutes les 2 h, du lundi au vendredi",
    "30 */2 * * *": "Toutes les 2 h (à la minute 30)",
    "*/10 9,18 * * *": "Toutes les 10 min, seulement à 09 h et 18 h",
    "*/30 7-23 * * *": "Toutes les 30 min, de 07:00 à 23:30",
    "0 9 1 * 1": "Le 1 de chaque mois et chaque lundi à 09:00",
    "0 9 * * MON-FRI": "Du lundi au vendredi à 09:00",
    "0 9 * jan sun": "Dim à 09:00, en janvier",
    "* * * * *": "Chaque minute",
    "*/45 * * * *": "Toutes les heures (aux minutes 00 et 45)",
    "0 9-17 * * *": "Tous les jours entre 09 h et 17 h (9×)",
    "0 8,9,10,11,16 * * *": "Tous les jours à 08:00, 09:00, 10:00, 11:00 et 16:00",
    "0 22,23,0-6 * * *": "Horaire particulier (0 22,23,0-6 * * *)",
    "*/7 * * * *": "Horaire particulier (*/7 * * * *)",
  })) assert.equal(cronText(cron), text, cron);
});

test("un horaire incomplet ou hors limites est refusé sans tourner en rond", () => {
  for (const bad of ["*/ 7-23 * * *", "*/0 * * * *", "0/0 * * * *", "99 99 * * *", "0 25 * * *", "0 9 0 * *", "0 9 * 13 *", "0 9 * * 8", "0 9 * * FRI-MON", "0 9 * * LUN", "1-2-3 9 * * *", "1- 9 * * *", ", 9 * * *", "0 9 * *", ""]) {
    assert.equal(cronOk(bad), false, bad);
    assert.equal(cronText(bad), bad);
    assert.deepEqual(occurrences(bad, "UTC", 0, 24), []);
  }
  for (const ok of ["0 9 * * 0", "0 9 * * 7", "*/5 0-6 ? * SUN", "5/15 * 1-31 JAN,dec *", "TZ=Asia/Tokyo 0 9 * * *"]) assert.ok(cronOk(ok), ok);
});

test("deux horaires sont les mêmes quand ils partent aux mêmes moments", () => {
  assert.ok(sameCron("0 9 * * 1-5", "0 9 * * MON-FRI") && sameCron("TZ=UTC 0 9 * * *", "0  9 * * 0-6"));
  for (const [a, b] of [["0,3,7 8-12 * * *", "0,5,7 8-12 * * *"], ["0 9 1 * *", "0 9 1 * 1"], ["*/", "*/"]]) assert.ok(!sameCron(a, b), a);
});

test("agenda : toutes les exécutions sont comptées, et des départs serrés font une bande", () => {
  const from = Date.parse("2026-01-15T00:00:00Z"), all = (cron) => occurrences(cron, "UTC", from, 24);
  assert.equal(all("*/5 * * * *").length, 288);
  assert.equal(all("* * * * *").length, 1440);
  assert.deepEqual(tracks(all("0 */6 * * *"), from, 24).map((x) => x.left), [0, 25, 50, 75]);
  const [band, ...rest] = tracks(all("*/5 * * * *"), from, 24);
  assert.ok(!rest.length && band.left === 0 && band.width > 99);
  assert.equal(tracks([...all("* 0-1 * * *"), ...all("* 12 * * *")], from, 24).length, 2);
});

test("prochaines exécutions : 9 h à Paris, en hiver comme en été", () => {
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-01-15T00:00:00Z"), 24)), ["2026-01-15T08:00:00.000Z"]);
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-07-15T00:00:00Z"), 24)), ["2026-07-15T07:00:00.000Z"]);
  // Nuit du passage à l'heure d'été.
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-03-28T10:00:00Z"), 24)), ["2026-03-29T07:00:00.000Z"]);
});

test("le fuseau de la tâche l'emporte, et TZ= dans le cron aussi", () => {
  const from = Date.parse("2026-01-15T00:00:00Z");
  assert.deepEqual(iso(occurrences("0 9 * * *", "UTC", from, 24)), ["2026-01-15T09:00:00.000Z"]);
  assert.deepEqual(iso(occurrences("TZ=Asia/Tokyo 0 9 * * *", "UTC", from, 24)), ["2026-01-15T00:00:00.000Z"]);
});

test("choisir le jour et l'heure écrit le cron, et un horaire connu se relit en choix", () => {
  for (const [cron, pick] of Object.entries({
    "0 9 * * *": { every: "day", time: "09:00" }, "30 7 * * 1-5": { every: "work", time: "07:30" }, "5 18 * * 1,4,0": { every: "days", time: "18:05", days: [1, 4, 0] }, "0 8 31 * *": { every: "month", time: "08:00", dom: 31 },
  })) {
    const got = pickOf(cron);
    for (const k of Object.keys(pick)) assert.deepEqual(got[k], pick[k], `${cron} : ${k}`);
    assert.equal(cronOfPick(got), cron);
  }
  assert.equal(pickOf("0 9 * * MON-FRI").every, "work");
  for (const hard of ["*/30 7-23 * * *", "0 9 1 1 *", "0 9 1 * 1", "0 9,18 * * *", "TZ=Asia/Tokyo 0 9 * * *", "", "*/"]) assert.equal(pickOf(hard).every, "cron", hard);
  assert.equal(cronOfPick({ every: "days", time: "09:00", days: [] }), "");
  assert.equal(cronOfPick({ every: "day", time: "" }), "");
  assert.equal(cronOfPick({ every: "month", time: "09:00", dom: "40" }), "");
});

// ---------- le serveur, avec une commande simulée ----------

const ID = "11111111-2222-4333-8444-555555555555", TRIG = "aaaaaaaa-2222-4333-8444-555555555555";
const LONG = { title: "Relance de contact@exemple.test", issue_title_template: "Appel au 06 12 34 56 78, {{date}}", description: `\nÉcris à contact@exemple.test ou appelle le 06 12 34 56 78.\n${"Une consigne assez longue. ".repeat(1200)}\nFin.` };
async function desk({ password = "secret", openRead = false, answers = {}, onChange } = {}) {
  const keep = process.env.ADMIN_PASSWORD_HASH;
  if (password) process.env.ADMIN_PASSWORD_HASH = hashPassword(password);
  else delete process.env.ADMIN_PASSWORD_HASH;
  const calls = [];
  const multica = async (args) => {
    calls.push(args);
    const r = { "autopilot get": { autopilot: { id: ID, ...LONG } }, "autopilot runs": { runs: [] }, "autopilot create": { id: ID }, ...answers }[args.slice(0, 2).join(" ")];
    if (r instanceof Error) throw r;
    return r ?? {};
  };
  const mask = (t) => String(t ?? "").replace(/\S+@\S+/g, "(e-mail)").replace(/0\d( \d\d){4}/g, "(téléphone)");
  const handle = createActions({ multica, redact: mask, openRead, onChange });
  if (keep === undefined) delete process.env.ADMIN_PASSWORD_HASH;
  else process.env.ADMIN_PASSWORD_HASH = keep;
  let cookie = "";
  const call = async (path, body) => {
    const out = {};
    const res = { writeHead: (status, h) => Object.assign(out, { status, headers: h }), end: (t) => (out.body = JSON.parse(t)) };
    const req = { method: body ? "POST" : "GET", headers: { host: "localhost:3050", "x-painel": "1", cookie }, socket: {}, async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(JSON.stringify(body)); } };
    await handle(req, res, new URL(path, "http://x"));
    return out;
  };
  if (password) cookie = (await call("/api/login", { password })).headers["set-cookie"].split(";")[0];
  return { call, calls };
}
const after = (args, flag) => args[args.indexOf(flag) + 1];
const refusal = (text) => Object.assign(new Error("Command failed: multica autopilot …"), { cmd: "multica", stderr: text });

test("modifier une tâche planifiée : ce qui revient du formulaire est l'original, mot pour mot", async () => {
  const { call, calls } = await desk();
  const { body } = await call(`/api/schedules/${ID}`);
  assert.deepEqual(body.raw, { title: LONG.title, description: LONG.description, titleTemplate: LONG.issue_title_template });
  assert.match(body.description, /\(e-mail\).*\(téléphone\)/, "l'affichage reste masqué");
  assert.ok(body.description.length > 30_000, "l'affichage n'est plus coupé à 3 000 signes");
  const next = { title: `${body.raw.title} (bis)`, description: body.raw.description.replace("Fin.", "Fini."), titleTemplate: `${body.raw.titleTemplate} !` };
  assert.equal((await call(`/api/schedules/${ID}/update`, next)).status, 200);
  const args = calls.at(-1);
  assert.equal(after(args, "--description"), LONG.description.replace("Fin.", "Fini."));
  assert.equal(after(args, "--title"), `${LONG.title} (bis)`);
  assert.equal(after(args, "--issue-title-template"), `${LONG.issue_title_template} !`);
});

test("modifier une tâche planifiée : un texte trop long est refusé, jamais coupé", async () => {
  const { call, calls } = await desk();
  for (const body of [{ description: "x".repeat(60_001) }, { title: "x".repeat(201) }, { titleTemplate: "x".repeat(201) }]) assert.equal((await call(`/api/schedules/${ID}/update`, body)).status, 400);
  assert.equal(calls.length, 0);
});

test("le texte exact d'une tâche planifiée ne va qu'aux personnes qui peuvent agir", async () => {
  const { call } = await desk({ password: null, openRead: true });
  const { status, body } = await call(`/api/schedules/${ID}`);
  assert.equal(status, 200);
  assert.equal(body.raw, undefined);
  assert.doesNotMatch(JSON.stringify(body), /contact@exemple|06 12/);
});

test("un horaire : seul ce qui change part, et le fuseau n'est jamais ajouté d'office", async () => {
  const { call, calls } = await desk(), path = `/api/schedules/${ID}/triggers/${TRIG}`;
  await call(path, { enabled: false });
  assert.deepEqual(calls.at(-1), ["autopilot", "trigger-update", ID, TRIG, "--enabled=false"]);
  await call(path, { cron: "0 9 * * MON-FRI" });
  assert.deepEqual(calls.at(-1).slice(4), ["--cron", "0 9 * * MON-FRI"]);
  await call(path, { tz: "Africa/Casablanca" });
  assert.deepEqual(calls.at(-1).slice(4), ["--timezone", "Africa/Casablanca"]);
  await call(path, { cron: "TZ=Asia/Tokyo 0 10 * * *" });
  assert.deepEqual(calls.at(-1).slice(4), ["--cron", "0 10 * * *", "--timezone", "Asia/Tokyo"]);
  const n = calls.length;
  for (const bad of [{}, { cron: "0 25 * * *" }, { cron: "" }, { tz: "Mars/Olympus" }, { tz: "--yes" }]) assert.equal((await call(path, bad)).status, 400, JSON.stringify(bad));
  assert.equal(calls.length, n);
});

test("créer une tâche planifiée : l'horaire est contrôlé avant, et un refus ne pousse pas à en créer deux", async () => {
  const task = { title: "Veille", agentId: ID, mode: "create_issue", description: "Lis.", tz: "Europe/Paris" };
  const { call, calls } = await desk({ answers: { "autopilot trigger-add": refusal("Error: schedule rejected") } });
  assert.equal((await call("/api/schedules", { ...task, cron: "0 25 * * *" })).status, 400);
  assert.equal((await call("/api/schedules", { ...task, cron: "0 9 * * *", tz: "Nulle/Part" })).status, 400);
  assert.equal(calls.length, 0, "rien n'est créé");
  const out = await call("/api/schedules", { ...task, cron: "0 9 * * *" });
  assert.equal(out.status, 200);
  assert.equal(out.body.id, ID);
  assert.match(out.body.missing, /créée, mais pas son horaire\. Multica a refusé : Schedule rejected\./);
});

test("lancer une tâche en pause : le refus de Multica se lit en français", async () => {
  const { call } = await desk({ answers: { "autopilot trigger": refusal("Error: autopilot is not active") } });
  const { status, body } = await call(`/api/schedules/${ID}/trigger`, {});
  assert.equal(status, 409);
  assert.match(body.error, /en pause/);
});

test("créer une tâche planifiée : équipe, projet, membres prévenus et fuseau partent avec elle (#118)", async () => {
  const P = "22222222-2222-4333-8444-555555555555", M = "33333333-2222-4333-8444-555555555555";
  const task = { title: "Veille", worker: `squad:${ID}`, mode: "create_issue", description: "Lis.", cron: "0 9 * * *", tz: "Africa/Casablanca" };
  const seen = [], { call, calls } = await desk({ onChange: () => seen.push(calls.at(-1)[1]) });
  assert.equal((await call("/api/schedules", { ...task, project: P, subscribers: [M] })).body.id, ID);
  const [made, timed] = calls.slice(-2);
  assert.equal(after(made, "--squad-id"), ID);
  assert.ok(made.includes(`--project=${P}`) && made.includes(`--subscriber=${M}`) && !made.includes("--agent"));
  assert.equal(after(timed, "--timezone"), "Africa/Casablanca");
  assert.deepEqual(seen, ["trigger-add"], "le bureau ne relit qu'une fois l'horaire posé");
  await call("/api/schedules", { ...task, cron: "", project: "", subscribers: [] });
  assert.equal(calls.at(-1).some((x) => /project|subscriber/.test(x)), false, "rien à vider dans une tâche neuve");
  const n = calls.length;
  for (const bad of [{ worker: `member:${ID}` }, { worker: "" }, { worker: "agent:--yes" }, { project: "../x" }, { subscribers: ["--yes"] }, { subscribers: ID }]) assert.equal((await call("/api/schedules", { ...task, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal(calls.length, n);
});

test("modifier une tâche planifiée : ce qui est vidé se vide, le reste ne bouge pas (#118)", async () => {
  const { call, calls } = await desk(), path = `/api/schedules/${ID}/update`;
  await call(path, { project: "", subscribers: [] });
  assert.deepEqual(calls.at(-1), ["autopilot", "update", ID, "--project=", "--clear-subscribers"]);
  await call(path, { titleTemplate: "" });
  assert.deepEqual(calls.at(-1), ["autopilot", "update", ID, "--issue-title-template", ""]);
  await call(path, { worker: `agent:${TRIG}` });
  assert.deepEqual(calls.at(-1), ["autopilot", "update", ID, "--agent", TRIG]);
});

test("fiche d'une tâche planifiée : projet, membres, et tous les départs sans lire tous leurs tickets (#118)", async () => {
  const runs = Array.from({ length: 30 }, (_, k) => ({ id: `r${k}`, status: "completed", issue_id: `i${k}` }));
  const { call, calls } = await desk({ answers: { "autopilot get": { autopilot: { id: ID, title: "T", assignee_type: "squad", assignee_id: TRIG, project_id: "p1", subscribers: [{ user_id: "m1" }], pause_reason: "Trop d’échecs" } }, "autopilot runs": { runs }, "issue get": { id: "i", identifier: "ABC-1", title: "X", status: "done" } } });
  const some = (await call(`/api/schedules/${ID}`)).body;
  assert.deepEqual([some.worker, some.project, some.subscribers, some.pauseReason, some.runs.length, some.more], [`squad:${TRIG}`, "p1", ["m1"], "Trop d’échecs", 12, true]);
  calls.length = 0;
  const every = (await call(`/api/schedules/${ID}?all`)).body;
  assert.deepEqual([every.runs.length, every.more, every.runs[29].issueId, every.runs[29].issue], [30, false, "i29", null]);
  assert.equal(calls.filter((c) => c[0] === "issue").length, 12);
});

test("appels extérieurs : leur adresse et leur secret ne sortent jamais, leurs filtres se lisent (#118)", async () => {
  const S = "SECRET-QUI-NE-SORT-PAS", hook = { id: TRIG, kind: "webhook", label: "contact@exemple.test", enabled: true, webhook_url: S, webhook_path: S, webhook_token: S, signing_secret_hint: S, event_filters: [{ event: "push", actions: ["a", "b"], conditions: [{ path: "ref", op: "equals", value: "main" }] }] };
  const answers = { "autopilot trigger-list": { triggers: [hook] } };
  for (const open of [false, true]) {
    const { call } = await desk(open ? { password: null, openRead: true, answers } : { answers });
    const { body } = await call(`/api/schedules/${ID}/triggers`), [t] = body.triggers;
    assert.doesNotMatch(JSON.stringify(body), new RegExp(S));
    assert.equal(t.only, "push (a, b)");
    assert.deepEqual([t.label, t.filters?.[0].actions], open ? ["(e-mail)", undefined] : ["contact@exemple.test", "a, b"], "le texte exact ne va qu'à qui peut le modifier");
  }
});

test("le bureau : une équipe responsable garde son nom, un agent éteint ne « commence » pas", { skip: process.platform === "win32" }, async (t) => {
  const s = await launch(0, { DEMO: "1", DEMO_WRITE: "1" });
  t.after(() => s.stop());
  const office = async () => (await s.json("/api/office")).json;
  const data = await until(async () => { const o = await office(); return o.agents?.length && o; });
  const held = data.schedules.find((x) => x.squadId);
  assert.equal(held.agentId, null);
  assert.equal(held.squad, "Rédaction");
  const down = data.agents.find((a) => a.state === "offline"), up = data.agents.find((a) => a.state === "idle");
  assert.ok(down.off && !up.off);
  const give = (a) => s.json(`/api/agents/${a.id}/task`, { method: "POST", headers: { "x-painel": "1" }, body: JSON.stringify({ title: "Essai", prompt: "Essai" }) });
  for (const a of [down, up]) assert.equal((await give(a)).status, 200);
  const now = await office(), workOf = (a) => now.agents.find((x) => x.id === a.id).work.map((w) => w.kind);
  assert.deepEqual(workOf(down), []);
  assert.ok(workOf(up).length);
});

test("un échec est écrit en toutes lettres, dans la liste comme dans l'agenda", () => {
  const one = (id, lastRun) => ({ id, title: `Tâche ${id}`, status: "active", triggers: [], lastRun }), data = { agents: [], schedules: [one("a", { status: "failed" }), one("b", { status: "failed", acked: true }), one("c", { status: "completed" })] };
  for (const render of [renderScheduleList, renderAgenda]) {
    const el = {};
    render(el, { data, query: "", filter: "all" });
    const row = (id) => el.innerHTML.split(`data-sched="${id}"`)[1].split("data-sched=")[0];
    assert.match(row("a"), /<\/svg> Échec</), assert.doesNotMatch(row("b"), /Échec</), assert.doesNotMatch(row("c"), /Échec</);
  }
});
