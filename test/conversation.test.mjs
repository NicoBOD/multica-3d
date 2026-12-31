import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createActions } from "../actions.mjs";
import { createNotes } from "../store.mjs";

const A = "a0000000-0000-4000-8000-000000000101", T = "c0000000-0000-4000-8000-000000000201", R = "e0000000-0000-4000-8000-000000000301";
const TITLE = "💬 Conversation depuis le panneau — Essai";
/** Les adresses du bureau, sans serveur, devant une commande simulée. `answers(args)` peut lire le fichier passé. */
function desk(answers, options = {}) {
  const calls = [];
  const handle = createActions({ multica: async (args) => (calls.push(args), answers(args)), redact: String, onChange: () => {}, demo: true, ...options });
  const ask = async (path, body) => {
    let out = null;
    const req = { method: body ? "POST" : "GET", headers: { "x-painel": "1" }, async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(JSON.stringify(body)); } };
    await handle(req, { setHeader() {}, writeHead(status) { out = { status }; return this; }, end(text) { out.body = JSON.parse(text); } }, new URL(path, "http://x"));
    return out;
  };
  return { ask, calls, count: (...start) => calls.filter((c) => start.every((x, k) => c[k] === x)).length };
}
const fileOf = (args, flag) => readFile(args[args.indexOf(flag) + 1], "utf8");
const talk = (o = {}) => ({ id: T, identifier: "ESSAI-1", title: TITLE, status: "in_progress", assignee_id: A, description: "Bonjour", created_at: "2026-12-01T08:00:00Z", ...o });

test("conversation : retrouvée même derrière 50 tickets plus récents, puis notée (#140)", async () => {
  const many = Array.from({ length: 50 }, (_, k) => ({ id: `b${k}`, title: `Rapport ${k}`, status: "todo" }));
  const talks = createNotes(), d = desk(([a, b, c]) => {
    if (b === "list") return { issues: many };
    if (b === "search") return { issues: [talk({ id: "autre", assignee_id: "quelqu-un" }), talk()] };
    if (b === "get") return talk();
    return a === "issue" && b === "comment" && c === "list" ? [{ id: "m1", type: "comment", author_type: "agent", content: "Oui", created_at: "2026-12-02T08:00:00Z" }] : [];
  }, { talks });
  const first = (await d.ask(`/api/agents/${A}/conversation`)).body;
  assert.equal(first.issue.identifier, "ESSAI-1");
  assert.deepEqual(first.messages.map((m) => [m.id, m.role, m.text]), [["debut", "user", "Bonjour"], ["m1", "agent", "Oui"]]);
  assert.equal(await talks.get(A), T);
  d.calls.length = 0;
  await d.ask(`/api/agents/${A}/conversation`);
  assert.equal(d.count("issue", "list") + d.count("issue", "search"), 0, "le ticket est connu : plus rien à chercher");
  await d.ask(`/api/agents/${A}/conversation`, { text: "Et après ?", agentName: "Essai" });
  assert.equal(d.count("issue", "create"), 0, "pas de seconde conversation");
  assert.equal(d.count("issue", "comment", "add"), 1);
});

test("conversation : le ticket peut avoir changé de mains ; annulé, un autre prend sa place (#140)", async () => {
  let kept = talk({ assignee_id: "quelqu-un" });
  const talks = createNotes(), d = desk(([, b]) => (b === "get" ? kept : b === "create" ? { id: "nouveau", title: TITLE } : b === "list" || b === "search" ? { issues: [] } : []), { talks });
  await talks.set(A, T);
  assert.equal((await d.ask(`/api/agents/${A}/conversation`)).body.issue.id, T);
  kept = talk({ status: "cancelled" });
  assert.equal((await d.ask(`/api/agents/${A}/conversation`, { text: "On reprend ?", agentName: "Essai" })).body.issue.id, "nouveau");
  assert.equal(await talks.get(A), "nouveau");
});

test("conversation : le ticket d'un agent, confié à un autre, ne devient pas la conversation de l'autre (#140)", async () => {
  const B = "a0000000-0000-4000-8000-000000000102", talks = createNotes();
  const d = desk((args) => (args[1] === "list" || args[1] === "search" ? { issues: [talk({ assignee_id: B })] } : args[1] === "get" ? talk({ assignee_id: B }) : args[1] === "create" ? { id: "nouveau", title: TITLE } : []), { talks });
  await talks.set(A, T);
  assert.equal((await d.ask(`/api/agents/${B}/conversation`)).body.issue, null);
  assert.equal((await d.ask(`/api/agents/${B}/conversation`, { text: "Bonjour", agentName: "Autre" })).body.issue.id, "nouveau");
  assert.deepEqual([await talks.get(A), await talks.get(B)], [T, "nouveau"]);
});

test("conversation : sans conversation, la recherche ne se refait pas à chaque relecture ; en panne, on n'en ouvre pas une seconde", async () => {
  const none = desk(([, b]) => (b === "list" || b === "search" ? { issues: [] } : []));
  for (let k = 0; k < 3; k++) assert.equal((await none.ask(`/api/agents/${A}/conversation`)).body.issue, null);
  assert.equal(none.count("issue", "search"), 1);
  const talks = createNotes(), down = desk(([, b]) => {
    if (b === "list") return { issues: [] };
    throw new Error("Multica ne répond pas");
  }, { talks });
  await talks.set(A, T);
  assert.equal((await down.ask(`/api/agents/${A}/conversation`, { text: "Coucou" })).status, 500);
  assert.equal(down.count("issue", "create"), 0);
});

test("premier message : la création arrivée malgré la coupure n'est pas suivie d'un commentaire identique (#269)", async () => {
  let made = null;
  const again = "0123456789abcdef0123456789abcdef", d = desk(async (args) => {
    if (args[1] === "create") {
      made = talk({ description: await fileOf(args, "--description-file") });
      throw Object.assign(new Error("arrêtée"), { cmd: "multica", killed: true });
    }
    return args[1] === "get" ? made : args[1] === "list" || args[1] === "search" ? { issues: made ? [made] : [] } : { id: "m1" };
  });
  const say = (text, key) => d.ask(`/api/agents/${A}/conversation`, { text, agentName: "Essai", again: key });
  assert.equal((await say("Bonjour, peux-tu m’aider ?", again)).status, 500);
  const second = await say("Bonjour, peux-tu m’aider ?", again);
  assert.deepEqual([second.status, second.body.issue.id, d.count("issue", "create"), d.count("issue", "comment", "add")], [200, T, 1, 0]);
  // La création a réussi, mais c'est la page qui n'a pas reçu la réponse : le même envoi revient, sans double.
  await say("Bonjour, peux-tu m’aider ?", again);
  assert.equal(d.count("issue", "comment", "add"), 0);
  await say("Bonjour, peux-tu m’aider ?", "f".repeat(32)); // redit exprès plus tard : c'est un nouveau message
  assert.equal(d.count("issue", "comment", "add"), 1);
});

test("message trop long : refusé avec la limite, jamais coupé (#141)", async () => {
  let sent = "";
  const d = desk(async (args) => {
    if (args[1] === "create") sent = await fileOf(args, "--description-file");
    return args[1] === "list" || args[1] === "search" ? { issues: [] } : args[1] === "create" ? { id: T } : [];
  });
  const long = `${"a".repeat(59_990)} Alors ?`;
  assert.equal((await d.ask(`/api/agents/${A}/conversation`, { text: long, agentName: "Essai" })).status, 200);
  assert.ok(sent.startsWith(long), "la question, à la fin, est bien partie");
  const no = await d.ask(`/api/agents/${A}/conversation`, { text: "a".repeat(60_001), agentName: "Essai" });
  assert.equal(no.status, 400);
  assert.match(no.body.error, /60000 caractères au plus/);
});

test("un message affiché en partie le dit (#141)", async () => {
  const d = desk(([, b]) => (b === "list" ? { issues: [talk()] } : b === "get" ? talk({ description: "a".repeat(9000) }) : []));
  const [m] = (await d.ask(`/api/agents/${A}/conversation`)).body.messages;
  assert.deepEqual([m.text.length, m.cut], [8000, true]);
});

test("consignes d'un agent : par un fichier, quelle que soit leur longueur ; les vider reste possible (#278)", async () => {
  let read = "";
  const d = desk(async (args) => {
    if (args.includes("--instructions-file")) read = await fileOf(args, "--instructions-file");
    return {};
  });
  const long = "é".repeat(100_000);
  assert.equal((await d.ask(`/api/agents/${A}/update`, { instructions: long, name: "Essai" })).status, 200);
  assert.equal(read, long);
  assert.ok(d.calls[0].every((x) => x.length < 1000), "rien de long sur la ligne de commande");
  await d.ask(`/api/agents/${A}/update`, { instructions: "" });
  assert.deepEqual(d.calls[1], ["agent", "update", A, "--instructions", ""]);
  const no = await d.ask(`/api/agents/${A}/update`, { instructions: "a".repeat(120_001) });
  assert.deepEqual([no.status, /Consignes : 120000/.test(no.body.error)], [400, true]);
  assert.equal((await d.ask(`/api/agents/${A}/update`, {})).status, 400);
});

test("qui peut lancer l'agent : quelques personnes choisies ne sont pas tout l'espace (#268)", async () => {
  const guestsOf = async (agent) => (await desk(([, b]) => (b === "get" ? { id: A, name: "Essai", ...agent } : [])).ask(`/api/agents/${A}/details`)).body.agent.guests;
  assert.equal(await guestsOf({ permission_mode: "public_to", invocation_targets: [{ target_type: "member" }, { target_type: "member" }] }), 2);
  assert.equal(await guestsOf({ permission_mode: "public_to", invocation_targets: [{ target_type: "workspace" }] }), undefined);
  assert.equal(await guestsOf({ permission_mode: "public_to" }), undefined);
  assert.equal(await guestsOf({ permission_mode: "private", invocation_targets: [] }), undefined);
});

test("relancer une exécution : celle-là, par l'agent qui l'a faite (#133)", async () => {
  const d = desk(() => ({}));
  assert.equal((await d.ask(`/api/runs/${R}/rerun`, {})).status, 200);
  assert.deepEqual(d.calls, [["issue", "rerun-task", R]]);
  assert.equal((await d.ask("/api/runs/--tout/rerun", {})).status, 400);
  assert.equal(d.calls.length, 1);
});

test("notes : gardées dans leur fichier, et relues", async () => {
  const dir = await mkdtemp(join(tmpdir(), "notes-")), file = join(dir, "talks.json");
  try {
    await createNotes(file).set(A, T);
    assert.equal(await createNotes(file).get(A), T);
    assert.equal(await createNotes(file).get("inconnu"), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
