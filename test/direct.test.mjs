import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { backoff, createDirect, createRelay, translate } from "../direct.mjs";
import { createApi, exposed, openLink, readConfig, readUrl } from "../multica-api.mjs";
import { createCli } from "../cli.mjs";
import { launch, until } from "./serveur.mjs";
import { TOKEN, WORKSPACE, fakeMultica } from "./faux-flux.mjs";

const native = { skip: !globalThis.WebSocket && "Node 22 ou plus récent" };
const A = "a0000000-0000-4000-8000-000000000101", I = "c0000000-0000-4000-8000-000000000201", R = "e0000000-0000-4000-8000-000000000301", S = "50000000-0000-4000-8000-000000000401";

test("adresse : http ou ws, avec ou sans /ws, jamais avec un mot de passe dedans", () => {
  assert.equal(readUrl("wss://multica.example/ws"), "https://multica.example");
  assert.equal(readUrl(" http://localhost:8080/ "), "http://localhost:8080");
  assert.equal(readUrl("https://exemple.fr/multica/ws/"), "https://exemple.fr/multica");
  for (const bad of ["", "multica.example", "ftp://x.fr", "file:///etc/passwd", "https://moi:secret@x.fr", undefined]) assert.equal(readUrl(bad), null, String(bad));
  assert.equal(exposed("http://multica.example"), true);
  for (const fine of ["https://multica.example", "http://localhost:8080", "http://192.168.1.4", "http://100.101.2.3:80", "http://serveur:8080"]) assert.equal(exposed(fine), false, fine);
  assert.deepEqual(readConfig(`Config file: /x\nserver_url:      https://api.multica.ai\nworkspace_id:    ${WORKSPACE}\n`), { url: "https://api.multica.ai", workspace: WORKSPACE });
  assert.deepEqual(readConfig("server_url:   (not set)\nworkspace_id:  (not set)"), { url: null, workspace: null });
});

test("traduction : des numéros, jamais de texte", () => {
  assert.deepEqual(translate({ type: "task:running", payload: { task_id: R, agent_id: A, issue_id: I, status: "running" } }), { type: "run", action: "running", issueId: I, runId: R, agentId: A, status: "running" });
  assert.deepEqual(translate({ type: "task:message", payload: { task_id: R, issue_id: "", seq: 4, content: "un secret" } }), { type: "steps", runId: R, seq: 4 });
  assert.deepEqual(translate({ type: "issue:updated", payload: { issue: { id: I, title: "privé", status: "done" } } }), { type: "issue", action: "updated", issueId: I, status: "done" });
  assert.deepEqual(translate({ type: "comment:created", payload: { comment: { id: S, issue_id: I, content: "privé" } } }), { type: "comment", action: "created", issueId: I, commentId: S });
  assert.deepEqual(translate({ type: "inbox:batch-read", payload: { recipient_id: A } }), { type: "inbox", action: "batch_read" });
  assert.deepEqual(translate({ type: "chat:done", payload: { chat_session_id: S, task_id: R, content: "privé" } }), { type: "chat", action: "done", runId: R, sessionId: S });
  assert.equal(translate({ type: "autopilot:run_done", payload: {} }).inner, true);
  for (const payload of [{ autopilot_id: I }, { autopilot: { id: I } }]) assert.equal(translate({ type: "autopilot:updated", payload }).scheduleId, I);
  for (const nothing of [null, {}, { type: 4 }, { type: "presence:update" }, { type: "task:usage", payload: { task_id: R } }, { type: "issue:updated", payload: { issue: { id: "<script>" } } }, { type: "chat:done", payload: "x" }]) assert.equal(translate(nothing), null);
});

test("étapes en rafale : la première tout de suite, puis la dernière au bout d'une seconde", () => {
  let t = 0, late = null;
  const sent = [], relay = createRelay({ send: (e) => sent.push(e.seq ?? e.type), now: () => t, setTimer: (fn) => (late = fn) });
  for (let seq = 1; seq <= 5; seq++) relay({ type: "steps", runId: R, seq });
  relay({ type: "run", runId: R });
  assert.deepEqual(sent, [1, "run"]);
  t = 1000, late();
  assert.deepEqual(sent, [1, "run", 5]);
});

test("attente croissante, plafonnée à une minute", () => {
  assert.deepEqual([0, 1, 2, 5, 6, 40].map((n) => backoff(n, () => 0.5)), [1000, 2000, 4000, 32_000, 60_000, 60_000]);
});

test("liaison : rien sans jeton, sinon une phrase simple pour chaque manque", async () => {
  const multica = async () => "server_url:  (not set)";
  assert.deepEqual(await openLink({ env: {}, multica }), { on: false, why: "off" });
  assert.match((await openLink({ env: { MULTICA_TOKEN: TOKEN }, multica })).why, /MULTICA_URL/);
  assert.match((await openLink({ env: { MULTICA_TOKEN: TOKEN, MULTICA_URL: "x" }, multica })).why, /pas valable/);
  assert.match((await openLink({ env: { MULTICA_TOKEN: "mul_\nx" }, multica })).why, /caractères/);
  const fake = await fakeMultica({ routes: ({ path, reply }) => (path === "/api/workspaces" ? (reply(200, [{ id: WORKSPACE }]), true) : false) });
  try {
    const link = await openLink({ env: { MULTICA_TOKEN: TOKEN, MULTICA_URL: fake.url }, multica });
    assert.deepEqual([link.on, link.workspace], [true, WORKSPACE]);
    assert.match((await openLink({ env: { MULTICA_TOKEN: "mul_faux", MULTICA_URL: fake.url }, multica })).why, /refuse le jeton/);
  } finally {
    await fake.stop();
  }
});

test("API : refus traduits, sans jeton ni adresse dans le message ; pas de renvoi vers ailleurs", async () => {
  const fake = await fakeMultica({ routes: ({ path, reply }) => (path === "/lent" ? (reply(429, { error: "slow" }, { "retry-after": "12" }), true) : path === "/ailleurs" ? (reply(302, null, { location: "/api/me" }), true) : path === "/html" ? (reply(200, "<html>"), true) : path === "/rien" ? (reply(204, null), true) : false) });
  try {
    const api = createApi({ url: fake.url, token: TOKEN, workspace: WORKSPACE });
    const said = async (p) => api(...p).then(() => "rien", (e) => `${e.status} ${e.message}`);
    assert.match(await said(["GET", "/lent"]), /^429 .*12 s/);
    assert.match(await said(["GET", "/ailleurs"]), /^502 .*injoignable/);
    assert.match(await said(["GET", "/html"]), /^502 .*illisible/);
    assert.match(await said(["GET", "/absent"]), /^404/);
    assert.equal(await api("POST", "/rien", { a: 1 }), null);
    assert.deepEqual(fake.asked.map((q) => q.workspace), Array(5).fill(WORKSPACE));
    assert.equal(fake.asked.length, 5, "le renvoi n'est pas suivi");
    const wrong = createApi({ url: fake.url, token: "mul_secret_expire", workspace: WORKSPACE });
    const e = await wrong("GET", "/api/me").catch((x) => x);
    assert.equal(e.status, 502);
    assert.doesNotMatch(`${e.message}${e.stack}`, /mul_secret/);
  } finally {
    await fake.stop();
  }
});

test("flux : jeton dans le premier message, message illisible ignoré, coupure puis retour", native, async () => {
  const fake = await fakeMultica(), got = [], states = [], logs = [];
  const direct = createDirect({ url: fake.url, token: TOKEN, workspace: WORKSPACE, onEvent: (e) => got.push(e), onState: (s) => states.push(s), log: (l) => logs.push(l), wait: () => 30 });
  try {
    direct.start();
    await until(() => direct.on);
    assert.match(fake.hello[0].url, new RegExp(`^/ws\\?workspace_id=${WORKSPACE}`));
    assert.doesNotMatch(fake.hello[0].url, /mul_/, "le jeton n'est jamais dans l'adresse");
    assert.equal(fake.hello[0].origin, undefined, "sinon le vrai serveur refuserait la connexion");
    fake.send("pas du json");
    fake.send("[");
    fake.send('"texte"');
    fake.send({ type: "issue:created", payload: { issue: { id: I } } });
    await until(() => got.length);
    assert.deepEqual([got[0].issueId, logs.length], [I, 1]);
    fake.cut();
    await until(() => fake.hello.length === 2 && direct.on);
    fake.send({ type: "task:completed", payload: { task_id: R, agent_id: A } });
    await until(() => got.length === 2);
    assert.deepEqual(states, ["on", "waiting", "on"]);
  } finally {
    direct.stop(), await fake.stop();
  }
});

test("flux : jeton refusé, on le dit et on n'insiste pas ; une panne de vérification se retente", native, async () => {
  const fake = await fakeMultica(), states = [];
  const direct = createDirect({ url: fake.url, token: "mul_autre", workspace: WORKSPACE, onEvent: () => {}, onState: (...s) => states.push(s), wait: () => 20, refusedMs: 60_000 });
  const other = createDirect({ url: fake.url, token: TOKEN, workspace: WORKSPACE, onEvent: () => {}, wait: () => 20 });
  try {
    direct.start();
    await until(() => states.length);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(fake.hello.length, 1);
    assert.equal(states[0][0], "refused");
    assert.match(states[0][1], /refuse le jeton/);
    fake.refuse('{"error":"membership lookup failed"}');
    other.start();
    await until(() => fake.hello.length >= 3);
    fake.refuse(null);
    await until(() => other.on);
  } finally {
    direct.stop(), other.stop(), await fake.stop();
  }
});

test("flux : une ligne muette est refaite", native, async () => {
  const fake = await fakeMultica({ mute: true });
  const direct = createDirect({ url: fake.url, token: TOKEN, workspace: WORKSPACE, onEvent: () => {}, wait: () => 20, pingMs: 40, muteMs: 100 });
  try {
    direct.start();
    await until(() => fake.hello.length >= 2);
  } finally {
    direct.stop(), await fake.stop();
  }
});

test("Node trop ancien : dit simplement, rien ne casse", () => {
  let said;
  const direct = createDirect({ url: "https://x.fr", token: "t", workspace: WORKSPACE, onEvent: () => {}, onState: (...s) => (said = s), Socket: undefined });
  // « undefined » reprend la valeur par défaut : on force l'absence.
  const without = createDirect({ url: "https://x.fr", token: "t", workspace: WORKSPACE, onEvent: () => {}, onState: (...s) => (said = s), Socket: null });
  without.start();
  assert.equal(said[0], "off");
  assert.match(said[1], /Node 22/);
  direct.stop();
});

test("vrai serveur : un événement fait relire aussitôt, les pages le reçoivent, le jeton reste chez lui", native, async () => {
  const fake = await fakeMultica(), s = await launch(0, { MULTICA_TOKEN: TOKEN, MULTICA_URL: fake.url, MULTICA_WORKSPACE_ID: WORKSPACE });
  try {
    const page = await s.page();
    await until(() => page.got.some((m) => m.data.direct === true));
    await new Promise((r) => setTimeout(r, 4000));
    let from = Date.now();
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(s.calls().filter((c) => c.at > from && c.args === "agent list").length, 0, "plus de lecture toutes les 2 secondes");
    from = Date.now();
    fake.send({ type: "task:running", payload: { task_id: R, agent_id: A, issue_id: I } });
    const told = await until(() => page.got.find((m) => m.name === "direct"));
    assert.deepEqual(told.data, { type: "run", action: "running", issueId: I, runId: R, agentId: A });
    await until(() => s.calls().some((c) => c.at >= from && c.args === "agent list"), 15_000);
    fake.send({ type: "inbox:new", payload: { item: { recipient_id: A } } });
    await until(() => s.calls().some((c) => c.at >= from && c.args.startsWith("inbox list")), 20_000);
    const office = (await s.text("/api/office")).body.toString();
    assert.doesNotMatch(office + JSON.stringify(page.got) + s.log(), /mul_essai/);
    assert.ok(!s.calls().some((c) => c.args.includes("[jeton]")), "la commande multica ne reçoit pas le jeton");
    fake.cut();
    await until(() => page.got.some((m) => m.data.link?.state === "waiting"));
    page.close();
  } finally {
    await s.stop(), await fake.stop();
  }
});

test("commande non connectée : elle emprunte alors le jeton", { skip: process.platform === "win32" }, async () => {
  const seen = [];
  const { mkdtempSync, rmSync, chmodSync } = await import("node:fs"), { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "bureau-essai-")), bin = join(dir, "multica");
  writeFileSync(bin, `#!/bin/sh\nif [ -z "$MULTICA_TOKEN" ]; then echo "not authenticated; run 'multica login'" >&2; exit 1; fi\necho '["ok"]'\n`);
  chmodSync(bin, 0o755);
  try {
    assert.deepEqual(await createCli({ bin, token: TOKEN, env: { PATH: process.env.PATH, MULTICA_TOKEN: TOKEN } })(["agent", "list"]), ["ok"]);
    await assert.rejects(createCli({ bin, env: { PATH: process.env.PATH, MULTICA_TOKEN: "x" } })(["agent", "list"]));
  } finally {
    rmSync(dir, { recursive: true });
  }
});
