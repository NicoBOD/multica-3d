// Vrai serveur, fausse commande « multica » : ce que l'écran montre après une écriture, et ce que cela coûte en lectures.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { createDemoCli } from "../demo.mjs";
import { hashPassword } from "../login.mjs";
import { launch, until } from "./serveur.mjs";
import { TOKEN, WORKSPACE, fakeMultica } from "./faux-flux.mjs";

const SLOW = { POLL_SECONDS: "3600", FAST_SECONDS: "3600", REST_SECONDS: "3600" }; // seules les relectures demandées comptent
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Le bureau, une page connectée, et la première lecture finie. */
async function desk(env = {}) {
  const s = await launch(0, { ...SLOW, ADMIN_PASSWORD_HASH: hashPassword("essai"), SESSION_SECRET: "essai", ...env });
  const head = { "content-type": "application/json", "x-painel": "1" };
  const login = await s.text("/api/login", { method: "POST", headers: head, body: JSON.stringify({ password: "essai" }) });
  const cookie = String(login.headers["set-cookie"]).split(";")[0];
  const get = async (path) => (await s.json(path, { headers: { cookie } })).json;
  const quiet = async (ms = 1500) => { // plus aucune commande depuis `ms`
    await until(async () => Date.now() - (s.calls().at(-1)?.at ?? 0) > ms, 60_000);
    return s.calls().length;
  };
  await until(async () => (await s.text("/api/office", { headers: { cookie } })).status === 200, 20_000);
  return {
    s, get, quiet, rule: (o) => writeFileSync(join(s.dir, "regle.json"), JSON.stringify(o)),
    post: async (path, body) => (await s.json(path, { method: "POST", headers: { ...head, cookie }, body: JSON.stringify(body) })).json,
    since: (n) => s.calls().slice(n).map((c) => c.args),
  };
}
const count = (list, start) => list.filter((a) => a.startsWith(start)).length;

// Deux bureaux à la fois : chaque essai attend surtout que le sien se calme.
describe("écrire puis relire", { concurrency: 2 }, () => {
test("une écriture faite pendant une lecture se voit dès la réponse, sans attendre la lecture suivante (#160, #134)", async () => {
  const d = await desk();
  try {
    await d.quiet();
    const [plan] = (await d.get("/api/office")).schedules;
    d.rule({ lent: { "runtime list": 2500 } });
    const reading = d.get("/api/office?now=1"); // la lecture lente a déjà lu l'ancien titre
    await until(() => count(d.s.calls().map((c) => c.args), "runtime list") >= 2);
    await wait(700);
    await d.post(`/api/schedules/${plan.id}/update`, { title: "Nouveau nom" });
    const after = await d.get("/api/office?after=1");
    assert.equal(after.schedules.find((x) => x.id === plan.id).title, "Nouveau nom");
    await reading;
    assert.equal((await d.get("/api/office")).schedules.find((x) => x.id === plan.id).title, "Nouveau nom");
    assert.equal(count(d.s.calls().map((c) => c.args), "runtime list"), 3, "une seule lecture de plus");
  } finally {
    await d.s.stop();
  }
});

test("une fin de travail vue par la lecture complète relit l'agent : l'Historique ne le dit plus « en cours »", async () => {
  const d = await desk(), list = await createDemoCli()(["agent", "list"]), who = list[0].id, as = (status) => list.map((a) => ({ ...a, status: a.id === who ? status : "idle" }));
  const run = (status) => [{ id: "aaaa0000-0000-4000-8000-000000000001", agent_id: who, kind: "direct", status, created_at: new Date(Date.now() - 60_000).toISOString(), completed_at: status === "running" ? null : new Date().toISOString() }];
  try {
    await d.quiet();
    d.rule({ rend: { "agent list": as("working"), [`agent tasks ${who}`]: run("running"), "agent tasks": [] } });
    await d.get("/api/office?now=1");
    assert.equal((await d.get("/api/history/runs?refresh=1")).day.live, 1);
    d.rule({ rend: { "agent list": as("idle"), [`agent tasks ${who}`]: run("completed"), "agent tasks": [] } });
    const from = await d.quiet(3500); // « now » : une lecture au plus toutes les 3 secondes
    await d.get("/api/office?now=1");
    await until(async () => (await d.get("/api/history/runs")).day.live === 0, 10_000);
    assert.equal(count(d.since(from), "agent tasks"), 1, "un seul agent relu");
  } finally {
    await d.s.stop();
  }
});

test("mettre en pause, changer un statut, archiver des échecs : l'état demandé après est le bon, au plus petit prix (#134, #135)", async () => {
  const d = await desk();
  try {
    let from = await d.quiet();
    const office = await d.get("/api/office"), [plan] = office.schedules.filter((s) => s.status === "active");
    await d.post(`/api/schedules/${plan.id}/status`, { status: "paused" });
    assert.equal((await d.get("/api/office?after=1")).schedules.find((x) => x.id === plan.id).status, "paused");
    let calls = d.since(from);
    assert.deepEqual([count(calls, "runtime list"), count(calls, "autopilot runs"), count(calls, "autopilot trigger-list")], [1, 0, 0]);
    // Plusieurs tickets d'un coup : une seule relecture, après le dernier.
    from = await d.quiet();
    d.rule({ rend: { "issue status": {} } });
    const id = "abcd0000-0000-4000-8000-000000000001";
    await Promise.all([1, 2, 3].map(() => d.post(`/api/issues/${id}/status`, { status: "done" })));
    await d.get("/api/office?after=1");
    assert.equal(count(d.since(from), "runtime list"), 1);
    // Archiver ne regarde que le bureau : aucune commande, et la réponse le montre aussitôt.
    from = await d.quiet();
    const failed = office.schedules.filter((s) => s.lastRun).slice(0, 8);
    assert.deepEqual(await d.post("/api/acks", { ids: failed.map((s) => s.lastRun.id), ack: true }), { ok: true });
    const seen = await d.get("/api/office?after=1");
    assert.ok(failed.every((s) => seen.schedules.find((x) => x.id === s.id).lastRun.acked));
    assert.ok(!seen.todo.items.some((i) => i.kind === "failed" && failed.some((s) => i.key === `failed:${s.lastRun.id}`)));
    await d.post(`/api/agents/${office.agents[0].id}/look`, { outfit: "terno" });
    assert.equal((await d.get("/api/office")).agents[0].look.outfit, "terno");
    await wait(1500);
    const usage = /^issue (list --include-closed --updated-since|runs) /; // la consommation se lit toute seule, vingt secondes après le départ
    assert.deepEqual(d.since(from).filter((c) => !usage.test(c)), [], "rien n'est relu dans Multica");
    assert.equal((await d.s.text("/api/acks", { method: "POST" })).status, 401);
  } finally {
    await d.s.stop();
  }
});

test("lecture secondaire ratée : équipes, relectures et horaires gardent leur dernière valeur (#167)", async () => {
  const d = await desk();
  try {
    await d.quiet();
    const before = await d.get("/api/office");
    d.rule({ rate: ["squad", "issue list --status in_review", "autopilot trigger-list", "autopilot runs"] });
    await d.post("/api/catalog/do/squad-create", { params: {} }).catch(() => {}); // refusée : rien n'est oublié
    const [plan] = before.schedules;
    await d.post(`/api/schedules/${plan.id}/update`, { title: "Autre" }); // oublie les horaires de cette tâche
    const after = await d.get("/api/office?after=1"), pick = (o) => o.agents.map((a) => [a.id, a.squad, a.review]);
    assert.ok(before.agents.some((a) => a.squad) && before.agents.some((a) => a.review));
    assert.deepEqual(pick(after), pick(before));
    const was = before.schedules.find((x) => x.id === plan.id), now = after.schedules.find((x) => x.id === plan.id);
    assert.deepEqual([now.title, now.triggers, now.lastRun], ["Autre", was.triggers, was.lastRun]);
  } finally {
    await d.s.stop();
  }
});

test("journée à revoir : six minutes plus tard, une page de titres et aucun ticket relu un par un (#166)", async () => {
  // L'horloge du bureau avance de ce que dit le fichier « avance ».
  const clock = `import{readFileSync}from"node:fs";const n=Date.now;Date.now=()=>{try{return n()+Number(readFileSync(process.env.FAUX_DIR+"/avance"))}catch{return n()}}`;
  const d = await desk({ NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(clock)}` });
  try {
    await until(async () => (await d.get("/api/office")).agents.some((a) => a.today?.runs), 30_000); // les exécutions du jour sont lues à part
    await d.quiet();
    let from = d.s.calls().length;
    const first = await d.get("/api/day");
    assert.ok(Object.keys(first.issues).length > 3);
    assert.ok(count(d.since(from), "issue list --include-closed --updated-since") <= 2);
    from = d.s.calls().length;
    assert.deepEqual((await d.get("/api/day")).issues, first.issues);
    assert.deepEqual(d.since(from), []);
    writeFileSync(join(d.s.dir, "avance"), String(6 * 60_000));
    assert.deepEqual((await d.get("/api/day")).issues, first.issues);
    await d.get("/api/day");
    const calls = d.since(from);
    assert.deepEqual([count(calls, "issue get"), count(calls, "issue list --include-closed --updated-since")], [0, 1]);
  } finally {
    await d.s.stop();
  }
});

const native = { skip: globalThis.WebSocket ? false : "WebSocket absent de ce Node" };
test("en direct : une tâche planifiée qui finit ne fait pas relire les autres, un nouveau statut arrive aussitôt (#128, #257)", native, async () => {
  const fake = await fakeMultica(), d = await desk({ MULTICA_TOKEN: TOKEN, MULTICA_URL: fake.url, MULTICA_WORKSPACE_ID: WORKSPACE });
  try {
    const office = await d.get("/api/office");
    await until(async () => (await d.get("/api/office?watch=1")).direct, 15_000);
    const from = await d.quiet(2500), over = office.schedules.find((s) => s.lastRun?.status === "completed");
    d.rule({ rend: { "issue-status list": [{ key: "arbitrage_neuf", name: "Arbitrage", category: "blocked" }] } });
    await d.get("/api/office?watch=1");
    fake.send({ type: "autopilot:run_done", payload: { autopilot_id: over.id } });
    fake.send({ type: "issue_status:created", payload: {} });
    await until(async () => (await d.get("/api/office")).statuses.some((s) => s.key === "arbitrage_neuf"), 30_000);
    await d.quiet();
    const calls = d.since(from).filter((c) => !c.includes("--limit")); // l'Historique, lu d'avance à la première page, demande ses propres listes
    assert.deepEqual(["autopilot trigger-list", "autopilot runs", `autopilot runs ${over.id}`, "issue-status list", "runtime list"].map((c) => count(calls, c)), [0, 1, 1, 1, 1]);
  } finally {
    await d.s.stop(), await fake.stop();
  }
});

test("en direct, sans page ouverte : un nouveau statut est là dès la première page (#257)", native, async () => {
  const fake = await fakeMultica(), d = await desk({ MULTICA_TOKEN: TOKEN, MULTICA_URL: fake.url, MULTICA_WORKSPACE_ID: WORKSPACE });
  try {
    await until(async () => (await d.get("/api/office")).direct, 15_000);
    await d.quiet();
    d.rule({ rend: { "issue-status list": [{ key: "arbitrage_neuf", name: "Arbitrage", category: "blocked" }] } });
    fake.send({ type: "issue_status:created", payload: {} });
    await wait(500);
    await d.get("/api/office?watch=1");
    await until(async () => (await d.get("/api/office")).statuses.some((s) => s.key === "arbitrage_neuf"), 15_000);
  } finally {
    await d.s.stop(), await fake.stop();
  }
});

test("arrêt demandé : l'action en cours finit et reçoit sa réponse, une nouvelle est refusée avec une phrase (#129)", async () => {
  const d = await desk();
  try {
    await d.quiet();
    const agent = (await d.get("/api/office")).agents[0].id, id = "abcd0000-0000-4000-8000-000000000001";
    d.rule({ rend: { "issue create": { id, identifier: "TASK-1", title: "Essai", status: "todo" } }, lent: { "issue create": 2000 } });
    const sent = d.post(`/api/agents/${agent}/task`, { title: "Essai", prompt: "Fais-le." });
    await until(() => count(d.s.calls().map((c) => c.args), "issue create"));
    const ended = new Promise((ok) => d.s.child.once("exit", ok)), from = Date.now();
    d.s.child.kill("SIGTERM");
    await wait(300);
    assert.match((await d.post(`/api/agents/${agent}/task`, { title: "Autre", prompt: "Aussi." })).error, /redémarre/);
    assert.equal((await sent).issue.identifier, "TASK-1");
    assert.equal(await ended, 0);
    assert.ok(Date.now() - from < 9000);
    assert.equal(count(d.s.calls().map((c) => c.args), "issue create"), 1);
  } finally {
    await d.s.stop();
  }
});
});
