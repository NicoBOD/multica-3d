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
test("un clic sur la notification ouvre une adresse lisible, même si PUBLIC_URL finit par une barre", () => {
  const calls = [], heard = {};
  const run = (cmd, args) => (calls.push([cmd, ...args]), { on: (name, fn) => ((heard[name] ??= []).push(fn), { unref() {} }), stdout: { on: (_, fn) => fn("default\n") } });
  const on = createNotifier({ enabled: true, file: "/dev/null", run, url: "https://bureau.example/" });
  on.tell([{ key: "k1", kind: "question", agentId: "a", issue: { identifier: "A-1", title: "Titre" }, text: "?" }], () => "Relecteur");
  for (const fn of heard.close) fn();
  assert.equal(calls.at(-1)[0], "xdg-open");
  assert.match(calls.at(-1)[1], /^https:\/\/bureau\.example\/(#|$)/);
});

// ---------- répondre, terminer, reporter ----------
import { createAside, readUntil } from "../aside.mjs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const NOW = Date.parse(T);
async function box(over = {}) {
  const w = {
    t: NOW, calls: [], acks: [], fail: null, asleep: [],
    inbox: [
      { id: "q1", type: "agent_question", issue_id: "i1", issue_identifier: "A-1", title: "Choix", summary: "Bleu ou vert ?", actor_type: "agent", actor_id: "ag1", read: false, created_at: "2026-12-24T09:00:00Z" },
      { id: "m1", type: "mentioned", issue_id: "i7", issue_identifier: "A-7", title: "Affiche", summary: "Tu valides ?", actor_type: "member", actor: "member:Zoé", read: false, created_at: "2026-12-24T08:00:00Z" },
      { id: "m2", type: "new_comment", issue_id: "i3", issue_identifier: "A-3", title: "Clé", summary: "Il me manque la clé.", actor_type: "agent", actor_id: "ag3", read: false, created_at: "2026-12-24T07:00:00Z" },
    ],
    issues: [
      { id: "i1", identifier: "A-1", title: "Choix", status: "decision", assignee_type: "agent", assignee_id: "ag1", updated_at: T },
      { id: "i3", identifier: "A-3", title: "Clé", status: "blocked", assignee_type: "agent", assignee_id: "ag3", updated_at: T },
      { id: "i4", identifier: "A-4", title: "Texte", status: "in_review", assignee_type: "agent", assignee_id: "ag4", updated_at: T },
    ], ...over,
  };
  const multica = async (args) => {
    w.calls.push(args.join(" "));
    if (w.fail?.test(args.join(" "))) throw new Error("non");
    if (args[0] === "inbox" && args[1] === "list") return args.includes("--snoozed") ? w.asleep : w.inbox;
    if (args[0] === "inbox") return { count: 1 };
    if (args[1] === "comment") return [{ type: "comment", author_type: "agent", author_id: "ag4", content: "Relis-moi", created_at: T }, { type: "comment", author_type: "member", author_id: "x", content: "Avant", created_at: "2026-01-01T00:00:00Z" }, { type: "system", content: "bruit", created_at: "2027-01-01T00:00:00Z" }];
    if (args[1] === "list") return { issues: w.issues.filter((i) => args[args.indexOf("--status") + 1].split(",").includes(i.status)) };
    return { id: args[2], status: "todo" };
  };
  const aside = createAside({ now: () => w.t, file: over.file ?? null });
  await aside.load();
  const todo = createTodo({ multica, aside, now: () => w.t, everyMs: 0, statuses: { list: () => [{ key: "decision", name: "Décision" }] }, ack: (id, on) => w.acks.push([id, on]) });
  const failed = [{ id: "s1", title: "Revue", agentId: "ag9", lastRun: { id: "r1", status: "failed", at: T } }];
  const read = () => todo.refresh({ schedules: failed, isAcked: (id) => w.acks.findLast((a) => a[0] === id)?.[1] ?? false });
  const go = async (method, path, body) => {
    let out;
    await todo.handle({ method }, {}, path.split("?")[0], new URL(path, "http://x"), { send: (_r, status, b) => (out = { status, ...b }), readJson: async () => body });
    return out;
  };
  const act = (key, act, until) => go("POST", "/api/todo/act", { key, act, until });
  const keys = () => todo.items().map((i) => i.key);
  await read();
  return { w, todo, aside, read, go, act, keys };
}
const LATER = "2026-12-24T18:00:00Z";

test("boîte de réception : un message non lu complète le point de son ticket, ou en fait un nouveau", async () => {
  const { todo, w } = await box();
  const items = todo.items();
  assert.deepEqual(items.map((i) => [i.kind, i.issue?.identifier]), [["question", "A-1"], ["blocked", "A-3"], ["failed", undefined], ["message", "A-7"], ["review", "A-4"]]);
  assert.deepEqual([items[1].text, items[1].inbox], ["Il me manque la clé.", ["m2"]]);
  assert.deepEqual([items[3].from, items[3].label, items[3].agentId], ["Zoé", "te cite", null]);
  assert.ok(!JSON.stringify(todo.summary()).match(/Zoé|valides|clé/), "le résumé public ne dit ni qui ni quoi");
  assert.equal(todo.summary().urgent, 3);
  assert.ok(w.calls.includes("inbox list --unread"));
});

test("reporter : dans Multica quand le point y est, sinon dans le bureau ; il revient à l'heure et s'annonce", async () => {
  const { w, act, keys, read, todo } = await box();
  const a = await act("question:q1", "later", LATER);
  assert.deepEqual(a.done, { act: "later", where: "multica", until: LATER, refused: false });
  assert.ok(w.calls.includes(`inbox snooze q1 --until=${LATER}`));
  const b = await act("review:i4:in_review", "later", LATER);
  assert.equal(b.done.where, "bureau");
  assert.ok(!w.calls.some((c) => c.includes("i4") && c.startsWith("inbox")));
  assert.deepEqual(b.later.map((i) => [i.issue.identifier, i.later.where]), [["A-1", "multica"], ["A-4", "bureau"]]);
  // Multica ne montre plus la question ; la décision qu'elle recouvrait reste cachée elle aussi.
  w.inbox = w.inbox.filter((n) => n.id !== "q1");
  w.asleep = [{ id: "q1", issue_id: "i1", issue_identifier: "A-1", title: "Choix", snoozed_until: LATER }];
  w.t += 60_000;
  await read();
  assert.ok(!keys().some((k) => k.includes("i1")));
  w.t = Date.parse(LATER) + 1000, w.asleep = [];
  const fresh = await read();
  assert.ok(keys().includes("decision:i1:decision") && keys().includes("review:i4:in_review"));
  assert.deepEqual(fresh.map((i) => i.key), ["decision:i1:decision"]);
  assert.equal(todo.summary().count, 5);
});

test("reporter : si Multica refuse, le report reste dans le bureau et le dit", async () => {
  const error = console.error;
  console.error = () => {};
  const { act, keys } = await box({ fail: /^inbox snooze/ });
  const r = await act("question:q1", "later", LATER);
  console.error = error;
  assert.deepEqual([r.done.where, r.done.refused], ["bureau", true]);
  assert.ok(!keys().some((k) => k.includes("q1") || k.includes("i1")));
});

test("un ticket mis en attente dans Multica se cache ici, et revient quand Multica le réveille", async () => {
  const { w, read, keys, go, act } = await box({ asleep: [{ id: "z", issue_id: "i3", issue_identifier: "A-3", title: "Clé", snoozed_until: LATER }] });
  assert.ok(!keys().includes("blocked:i3:blocked"));
  assert.equal((await go("GET", "/api/todo")).later[0].key, "asleep:i3");
  w.asleep = [], w.t += 5 * 60_000;
  await read();
  assert.ok(keys().includes("blocked:i3:blocked"));
  await act("question:q1", "later", LATER);
  w.t += 5 * 60_000; // Multica l'a déjà réveillé : le report d'ici ne le cache plus
  await read();
  assert.ok(keys().includes("question:q1"));
});

test("terminer : archivé dans Multica, un échec est classé, et tout s'annule", async () => {
  const { w, act, keys, read } = await box();
  const r = await act("question:q1", "done");
  assert.deepEqual([r.done.where, r.done.stays], ["multica", true]);
  assert.ok(w.calls.includes("inbox archive q1"));
  w.inbox = w.inbox.filter((n) => n.id !== "q1");
  await read();
  assert.ok(!keys().some((k) => /q1|i1/.test(k)));
  await act("question:q1", "back");
  assert.ok(w.calls.includes("inbox unarchive q1"));
  assert.ok(keys().includes("question:q1") && !keys().includes("decision:i1:decision"));
  await act("failed:r1", "done");
  await read();
  assert.ok(!keys().includes("failed:r1"));
  await act("failed:r1", "back");
  await read();
  assert.ok(keys().includes("failed:r1"));
  await assert.rejects(act("failed:r1", "back"), { status: 409 });
});

test("répondre : le ticket bloqué revient le lendemain, ou dès qu'un message arrive", async () => {
  const { w, act, keys, read } = await box();
  const r = await act("blocked:i3:blocked", "answered");
  assert.ok(w.calls.includes("inbox read m2"));
  assert.equal(r.later[0].later.answered, true);
  w.inbox = w.inbox.filter((n) => n.id !== "m2"), w.t += 3600_000;
  await read();
  assert.ok(!keys().includes("blocked:i3:blocked"));
  w.inbox.push({ id: "m9", type: "new_comment", issue_id: "i3", issue_identifier: "A-3", title: "Clé", summary: "Et le mot de passe ?", actor_type: "agent", actor_id: "ag3", read: false, created_at: new Date(w.t - 1000).toISOString() });
  await read();
  assert.ok(keys().includes("blocked:i3:blocked"));
  await act("message:m1", "answered"); // un simple message : répondu, il ne revient pas
  w.t += 30 * 3600_000;
  assert.ok(!keys().includes("message:m1"));
});

test("mises de côté : relues après un redémarrage, dates et actions douteuses refusées", async () => {
  const dir = await mkdtemp(join(tmpdir(), "todo-")), file = join(dir, "todo.json");
  const { act, aside, go } = await box({ file });
  await act("review:i4:in_review", "later", LATER);
  await aside.saved();
  assert.ok((await readFile(file, "utf8")).includes(LATER));
  const again = await box({ file });
  assert.ok(!again.keys().includes("review:i4:in_review"));
  await rm(dir, { recursive: true });
  for (const [k, a, u] of [["x", "done"], ["blocked:i3:blocked", "later", "2020-01-01T00:00:00Z"], ["blocked:i3:blocked", "later", "tomorrow; rm"], ["blocked:i3:blocked", "danser"], [{}, "done"]]) await assert.rejects(act(k, a, u));
  assert.equal(readUntil("2028-12-24T18:00:00Z", NOW), null);
  assert.equal(readUntil("2026-12-24T18:00+01:00", NOW), "2026-12-24T17:00:00Z");
  assert.deepEqual((await go("GET", "/api/todo/last?key=blocked:i3:blocked")).last, { at: T, agentId: "ag4", text: "Relis-moi" });
  await assert.rejects(go("GET", "/api/todo/last?key=nul"), { status: 404 });
});

test("une question à choix : la liste donne ses réponses, relues une seule fois", async () => {
  const COMMENT = "c0000000-0000-4000-8000-000000000001", calls = [];
  const multica = async (args) => {
    calls.push(args);
    if (args[0] === "inbox" && args.includes("--unread")) return [{ id: "n1", type: "agent_question", issue_id: "i1", issue_identifier: "A-1", title: "Choix", summary: "Bleu ? - Other (write your own answer)", comment_id: COMMENT, actor_type: "agent", actor_id: "ag1", read: false, created_at: "2026-12-24T09:00:00Z" }];
    if (args[1] === "comment") return [{ id: "autre" }, { id: COMMENT, question: { text: "Bonjour", questions: [{ id: "c", title: "Bleu ?", options: [{ id: "o", label: "Oui" }, { id: "n", label: "Non" }] }] } }];
    return args[1] === "get" ? { id: "i1", status: "todo" } : [];
  };
  const todo = createTodo({ multica, linked: () => true });
  await todo.refresh();
  assert.equal(todo.items()[0].text, "Bleu ?");
  const go = async () => {
    let out;
    await todo.handle({ method: "GET" }, {}, "/api/todo/last", new URL("http://x/api/todo/last?key=question:n1"), { send: (_r, _s, b) => (out = b) });
    return out;
  };
  const got = await go();
  assert.deepEqual([got.linked, got.ask.text, got.ask.items[0].options.map((o) => o.label)], [true, "Bonjour", ["Oui", "Non"]]);
  await go();
  assert.equal(calls.filter((c) => c[1] === "comment").length, 1);
  assert.deepEqual(calls.find((c) => c[1] === "comment"), ["issue", "comment", "list", "i1", `--thread=${COMMENT}`]);
});

test("une liste coupée le dit, compteur compris (#262)", async () => {
  const box = Array.from({ length: 43 }, (_, n) => ({ id: `n${n}`, type: "mentioned", title: "Message", created_at: `2026-12-24T10:${String(n).padStart(2, "0")}:00Z` }));
  let more = true;
  const t = createTodo({ multica: async (args) => (args[0] === "inbox" ? (args.includes("--unread") ? box : []) : { issues: [], has_more: more }) });
  const get = async () => { let out; await t.handle({ method: "GET" }, {}, "/api/todo", null, { send: (_r, _s, b) => (out = b) }); return out; };
  await t.refresh();
  assert.deepEqual([t.summary().count, t.summary().more, (await get()).rest], [40, true, { messages: 3, tickets: true }]);
  box.length = 5, more = false;
  await t.refresh({ force: true });
  assert.deepEqual([t.summary().count, t.summary().more, (await get()).rest], [5, undefined, undefined]);
});
