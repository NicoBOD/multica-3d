import assert from "node:assert/strict";
import { test } from "node:test";
import { createTodo, readWaiting } from "../todo.mjs";
import { createNotifier, describe } from "../notify.mjs";

const T = "2026-12-24T10:00:00Z";
function world(over = {}) {
  const w = {
    inbox: [
      { id: "n1", type: "agent_question", issue_id: "i1", issue_identifier: "A-1", title: "Titre", summary: "Ancienne question", actor_type: "agent", actor_id: "ag1", read: false, created_at: "2026-12-20T10:00:00Z" },
      { id: "n2", type: "agent_question", issue_id: "i1", issue_identifier: "A-1", title: "Titre", summary: "Question récente", actor_type: "agent", actor_id: "ag1", read: false, created_at: T },
      { id: "n3", type: "agent_question", issue_id: "i9", issue_identifier: "A-9", title: "Fini", summary: "Plus utile", actor_type: "agent", actor_id: "ag1", read: false, created_at: T },
    ],
    issues: [
      { id: "i1", identifier: "A-1", title: "Titre", status: "decision_client", assignee_type: null, updated_at: T },
      { id: "i2", identifier: "A-2", title: "Sans agent", status: "decision_client", assignee_type: null, updated_at: T },
      { id: "i3", identifier: "A-3", title: "Bloqué", status: "blocked", assignee_type: "agent", assignee_id: "ag3", updated_at: T },
      { id: "i4", identifier: "A-4", title: "À relire", status: "in_review", assignee_type: "agent", assignee_id: "ag4", updated_at: T },
    ],
    calls: [], ...over,
  };
  const multica = async (args) => {
    w.calls.push(args.join(" "));
    if (args[0] === "inbox") return w.inbox;
    if (args[1] === "list") return { issues: w.issues.filter((i) => args[args.indexOf("--status") + 1].split(",").includes(i.status)) };
    if (args[1] === "get") return { id: args[2], status: "done" };
    if (args[1] === "runs") return [{ agent_id: "vieux", created_at: "2026-01-01" }, { agent_id: "ag2", created_at: "2026-02-01" }];
    throw new Error(args.join(" "));
  };
  const list = [["decision_client", "Décision du client"], ["code_review", "Revue"], ["validation", "Validation"], ["blocked", "Bloqué"]].map(([key, name]) => ({ key, name }));
  return { w, todo: createTodo({ multica, statuses: { list: () => list }, everyMs: 0, ...over.opts }) };
}

test("à toi de jouer : un ticket n'apparaît qu'une fois, avec sa question la plus récente", async () => {
  const { w, todo } = world();
  await todo.refresh();
  const items = todo.items();
  assert.deepEqual(items.map((i) => [i.kind, i.issue?.identifier, i.agentId]), [["question", "A-1", "ag1"], ["decision", "A-2", "ag2"], ["blocked", "A-3", "ag3"], ["review", "A-4", "ag4"]]);
  assert.equal(items[0].text, "Question récente");
  assert.deepEqual(items[0].inbox, ["n2", "n1"]);
  assert.equal(items[0].label, "Décision du client");
  assert.ok(w.calls.some((c) => c.includes("--status blocked,decision_client,validation ")), "les statuts d'agents (code_review) ne comptent pas");
  assert.equal(todo.summary().urgent, 3);
  assert.ok(!JSON.stringify(todo.summary()).includes("Question"), "le résumé public ne contient aucun texte");
});

test("à toi de jouer : la première lecture ne prévient pas, les nouveautés oui, une seule fois", async () => {
  const { w, todo } = world();
  assert.deepEqual(await todo.refresh(), []);
  w.issues.push({ id: "i5", identifier: "A-5", title: "Nouveau", status: "blocked", assignee_type: "agent", assignee_id: "ag5", updated_at: T }, { id: "i6", identifier: "A-6", title: "Relecture", status: "in_review", assignee_type: "agent", assignee_id: "ag5", updated_at: T });
  assert.deepEqual((await todo.refresh()).map((i) => i.issue.identifier), ["A-5"]);
  assert.deepEqual(await todo.refresh(), []);
  const [failed] = await todo.refresh({ schedules: [{ id: "s1", title: "Revue", agentId: "ag1", lastRun: { id: "r1", status: "failed", at: T } }] });
  assert.equal(failed.kind, "failed");
  await todo.refresh({ schedules: [{ id: "s1", title: "Revue", agentId: "ag1", lastRun: { id: "r1", status: "failed", at: T } }], isAcked: () => true });
  assert.ok(!todo.items().some((i) => i.kind === "failed"), "un échec archivé disparaît");
});

test("à toi de jouer : répondre ne redéclenche pas l'alerte, un nouveau blocage si", async () => {
  const { w, todo } = world();
  await todo.refresh();
  w.inbox = []; // question lue : la décision qu'elle recouvrait réapparaît, sans être annoncée
  assert.deepEqual(await todo.refresh(), []);
  assert.ok(todo.items().some((i) => i.kind === "decision" && i.issue.identifier === "A-1"));
  const blocked = w.issues.find((i) => i.id === "i3");
  blocked.status = "in_progress";
  assert.deepEqual(await todo.refresh(), []);
  blocked.status = "blocked";
  assert.deepEqual((await todo.refresh()).map((i) => i.issue.identifier), ["A-3"]);
});

test("à toi de jouer : une boîte de réception muette ne fait pas disparaître les questions", async () => {
  const { w, todo } = world();
  await todo.refresh();
  const inbox = w.inbox;
  Object.defineProperty(w, "inbox", { get: () => { throw new Error("panne"); }, configurable: true });
  assert.deepEqual(await todo.refresh(), []);
  assert.ok(todo.items().some((i) => i.kind === "question"));
  Object.defineProperty(w, "inbox", { value: inbox, writable: true });
  assert.deepEqual(await todo.refresh(), []);
});

test("WAITING_STATUSES remplace la règle, et refuse les clés douteuses", async () => {
  assert.deepEqual([...readWaiting("code_review, --help,validation")], ["code_review", "validation"]);
  assert.equal(readWaiting(""), null);
  const { w, todo } = world({ opts: { waiting: readWaiting("code_review") } });
  await todo.refresh();
  assert.ok(w.calls.some((c) => c.includes("--status blocked,code_review ")));
});

test("notifications : pas de texte privé, options jamais détournées, interrupteur respecté", async () => {
  const names = { a: "Relecteur" }, q = { kind: "question", agentId: "a", issue: { identifier: "A-1", title: "Secret" }, text: "Très privé" };
  const one = describe([q], (id) => names[id]);
  assert.equal(one.title, "Relecteur te pose une question");
  assert.ok(!JSON.stringify(one).includes("privé") && !JSON.stringify(one).includes("Secret"));
  assert.match(describe([q, { ...q, agentId: "b" }], (id) => names[id]).title, /^2 points/);
  const calls = [];
  const run = (cmd, args) => (calls.push([cmd, ...args]), { on() {}, stdout: { on() {} } });
  let t = 0;
  const off = createNotifier({ enabled: false, file: "/dev/null", run });
  assert.equal(off.tell([q], () => "x"), false);
  const on = createNotifier({ enabled: true, file: "/dev/null", run, now: () => t });
  assert.equal(on.tell([q], () => "--help"), true);
  assert.ok(calls[0].indexOf("--") < calls[0].findIndex((x) => x.startsWith("--help")), "le texte vient après « -- »");
  assert.equal(on.tell([q], () => "x"), false, "pas deux notifications en 5 s");
  t = 6000;
  assert.equal(on.tell([q], () => "x"), true);
  assert.ok(calls.at(-1).includes("2 points t’attendent"), "le point retenu part avec le suivant");
});
