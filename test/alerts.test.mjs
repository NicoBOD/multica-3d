// « À toi de jouer » côté serveur : ce qui revient, ce qui s'annonce, et ce qui se passe quand tout ne va pas bien.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createAside } from "../aside.mjs";
import { createBoard } from "../board.mjs";
import { createNotifier } from "../notify.mjs";
import { readJson, written } from "../store.mjs";
import { createTodo } from "../todo.mjs";
import { clear } from "./serveur.mjs";

const T = Date.parse("2026-12-24T10:00:00Z"), MIN = 60_000, HOUR = 60 * MIN, iso = (t) => new Date(t).toISOString();
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const issue = (n, status, over = {}) => ({ id: uid(n), identifier: `A-${n}`, title: `Ticket ${n}`, status, assignee_type: "agent", assignee_id: "ag1", updated_at: iso(T), ...over });
/** Ce qui suit une lecture sans la retenir, fichiers compris : sur une machine occupée, l'écriture dure plus que l'attente. */
const settled = async () => (await new Promise((r) => setTimeout(r, 20)), await written());

function office({ issues = [], file = null, asideFile = null, ...opts } = {}) {
  const w = { t: T, issues, calls: [], live: 0, most: 0, lists: 0, wait: null };
  const multica = async (args) => {
    w.calls.push(args.join(" "));
    if (args[0] === "inbox") return [];
    if (args[1] === "list") {
      const keys = args[args.indexOf("--status") + 1].split(","), found = structuredClone(w.issues.filter((i) => keys.includes(i.status)));
      await w.wait?.();
      return { issues: found };
    }
    if (args[1] === "runs") {
      w.most = Math.max(w.most, ++w.live);
      await new Promise((r) => setTimeout(r, 1));
      w.live--;
      return [{ agent_id: uid(900), created_at: iso(T) }];
    }
    return {};
  };
  w.aside = createAside({ now: () => w.t, file: asideFile });
  w.todo = createTodo({ multica, aside: w.aside, now: () => w.t, everyMs: 0, file, onList: () => w.lists++, ...opts });
  w.act = async (key, act, until) => {
    let out;
    await w.todo.handle({ method: "POST" }, {}, "/api/todo/act", null, { send: (_r, _s, b) => (out = b), readJson: async () => ({ key, act, until }) });
    return out;
  };
  w.keys = () => w.todo.items().map((i) => i.key);
  w.runs = () => w.calls.filter((c) => c.startsWith("issue runs")).length;
  return w;
}
const quiet = (t) => {
  const error = console.error, said = [];
  console.error = (m) => said.push(m);
  t.after(() => (console.error = error));
  return said;
};
const folder = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "m3d-"));
  t.after(() => clear(dir));
  return dir;
};

for (const act of ["done", "answered"]) test(`un ticket débloqué puis de nouveau bloqué revient et s'annonce, même peu après « ${act} » (#127)`, async () => {
  const w = office({ issues: [issue(1, "blocked")] }), key = `blocked:${uid(1)}:blocked`;
  await w.todo.refresh();
  await w.act(key, act);
  w.t += MIN, await w.todo.refresh();
  assert.deepEqual(w.keys(), [], "toujours bloqué : il reste de côté");
  w.t += MIN, w.issues[0].status = "in_progress", await w.todo.refresh();
  assert.equal((await w.todo.handle({ method: "GET" }, {}, "/api/todo", null, { send: (_r, _s, b) => (w.seen = b) }), w.seen.later.length), 0);
  w.t += 8 * MIN, w.issues[0].status = "blocked";
  assert.deepEqual((await w.todo.refresh()).map((i) => i.key), [key]);
  assert.deepEqual(w.keys(), [key]);
});

test("un ticket terminé d'ici peut encore revenir par « Annuler », même après une lecture (#127)", async () => {
  const w = office({ issues: [issue(1, "in_review")] }), key = `review:${uid(1)}:in_review`;
  await w.todo.refresh();
  w.issues[0].status = "done";
  await w.act(key, "done");
  w.t += MIN, await w.todo.refresh();
  await w.act(key, "back");
  assert.deepEqual(w.keys(), [key]);
});

test("un disque en panne n'arrête pas le bureau, et un point dont le report a raté reste dans la liste (#165)", async (t) => {
  const dir = await folder(t), file = join(dir, "todo.json"), said = quiet(t);
  const w = office({ issues: [issue(1, "blocked"), issue(2, "blocked")], asideFile: file }), [one, two] = [1, 2].map((n) => `blocked:${uid(n)}:blocked`);
  await w.todo.refresh();
  await w.act(one, "later", iso(T + 3 * MIN));
  await rm(file), await mkdir(file);
  await assert.rejects(w.act(two, "done"));
  assert.deepEqual(w.keys(), [two]);
  w.t += 5 * MIN;
  await w.todo.refresh(); // l'échéance est passée : le fichier devrait changer
  await settled();
  assert.deepEqual(w.keys().sort(), [one, two]);
  assert.match(said.join(), /points mis de côté/);
});

test("les agents des relectures se cherchent après coup, quatre à la fois, sans retenir la liste (#145)", async (t) => {
  const file = join(await folder(t), "vus.json"), nobody = { assignee_type: "member", assignee_id: "m1" };
  const w = office({ file, issues: [issue(1, "blocked"), ...Array.from({ length: 80 }, (_, n) => issue(100 + n, "in_review", nobody))] });
  await w.todo.refresh();
  assert.deepEqual([w.keys().length, w.todo.items().filter((i) => i.agentId).length], [81, 1]);
  for (let n = 0; n < 50 && w.live; n++) await settled();
  await settled();
  assert.deepEqual([w.runs(), w.most, w.lists, w.todo.items().filter((i) => i.agentId).length], [40, 4, 1, 41]);
  await w.todo.refresh();
  for (let n = 0; n < 50 && w.live; n++) await settled();
  await settled();
  assert.deepEqual([w.runs(), w.todo.items().every((i) => i.agentId)], [80, true]);
  // Le bureau s'éteint et se rallume : rien n'est relu.
  const again = office({ file, issues: w.issues });
  await again.todo.load(), await again.todo.refresh();
  assert.deepEqual([again.runs(), again.todo.items().every((i) => i.agentId)], [0, true]);
});

test("une lecture dépassée ne remet pas l'ancienne liste (#261)", async () => {
  const w = office({ issues: [issue(1, "blocked")] });
  let free;
  const slow = new Promise((r) => (free = r));
  w.wait = () => slow;
  const first = w.todo.refresh({ force: true });
  w.wait = null, w.issues = [];
  await w.todo.refresh({ force: true });
  free();
  assert.deepEqual([await first, w.keys()], [[], []]);
});

test("redémarrage : ce qui est arrivé pendant l'arrêt s'annonce, le reste non ; un premier démarrage se tait (#168)", async (t) => {
  const file = join(await folder(t), "vus.json"), a = office({ file, issues: [issue(1, "blocked")] });
  await a.todo.load();
  assert.deepEqual(await a.todo.refresh(), []);
  await settled();
  const b = office({ file, issues: [issue(1, "blocked"), issue(2, "blocked"), issue(3, "in_review")] });
  await b.todo.load();
  assert.deepEqual((await b.todo.refresh()).map((i) => i.issue.identifier), ["A-2"]);
  await settled();
  assert.deepEqual(Object.keys(await readJson(file)), ["known", "agents"]);
  const c = office({ file, issues: b.issues });
  await c.todo.load();
  assert.deepEqual(await c.todo.refresh(), []);
});

test("redémarrage pendant une panne de la boîte de réception : rien n'est annoncé deux fois, et un report tient", async (t) => {
  const dir = await folder(t), said = quiet(t), ask = (n) => ({ id: uid(50 + n), type: "agent_question", issue_id: uid(n), title: `Ticket ${n}`, summary: "?", created_at: iso(T), actor_type: "agent", actor_id: "ag1" });
  let down = false;
  const multica = async (args) => {
    if (args[1] === "snooze" || (down && args[0] === "inbox")) throw new Error("panne");
    return args[0] === "inbox" ? (args.includes("--snoozed") ? [] : [ask(1), ask(2)]) : { issues: [], status: "in_progress" };
  };
  const start = async () => {
    const todo = createTodo({ multica, now: () => T, everyMs: 0, file: join(dir, "vus.json"), aside: createAside({ now: () => T, file: join(dir, "todo.json") }) });
    return await todo.load(), todo;
  };
  const a = await start();
  await a.refresh();
  await a.handle({ method: "POST" }, {}, "/api/todo/act", null, { send() {}, readJson: async () => ({ key: `question:${uid(52)}`, act: "later", until: iso(T + 5 * HOUR) }) });
  await a.refresh(), await settled();
  down = true;
  const b = await start();
  assert.deepEqual(await b.refresh(), []);
  down = false;
  assert.deepEqual([await b.refresh(), b.items().map((i) => i.key)], [[], [`question:${uid(51)}`]]);
  assert.match(said.join(), /report dans Multica/);
});

test("une tâche planifiée en échec dit pourquoi, sans que le résumé public le dise (#112)", async () => {
  const w = office({ whyOf: (run) => (run === "r1" ? "boîte pleine, clé sk-secret" : null), clean: (s) => String(s ?? "").replace("sk-secret", "[masqué]") });
  await w.todo.refresh({ schedules: [{ id: "s1", title: "Lettre", agentId: "a", lastRun: { id: "r1", status: "failed", at: iso(T) } }, { id: "s2", title: "Autre", agentId: "a", lastRun: { id: "r2", status: "failed", at: iso(T) } }] });
  assert.deepEqual(w.todo.items().map((i) => i.text), ["boîte pleine, clé [masqué]", ""]);
  assert.ok(!JSON.stringify(w.todo.summary()).includes("pleine"));
});

test("l'horloge de l'ordinateur recule d'une heure : la liste, le tableau et les notifications continuent (#258)", async () => {
  const w = office({ everyMs: 20_000 }), reads = () => w.calls.filter((c) => c.startsWith("inbox list --unread")).length;
  await w.todo.refresh();
  w.t -= HOUR, await w.todo.refresh();
  assert.equal(reads(), 2);
  w.t += 5000, await w.todo.refresh();
  assert.equal(reads(), 2, "le délai habituel reprend");
  let t = T, lists = 0, shown = 0;
  const board = createBoard({ now: () => t, multica: async (args) => (args[0] === "issue" && args[1] === "list" && lists++, []) }), ask = () => board.handle({ method: "GET" }, {}, "/api/board", new URL("http://x/api/board"), { send() {} });
  await ask();
  const before = lists;
  t -= HOUR, await ask();
  assert.ok(lists > before);
  const n = createNotifier({ enabled: true, now: () => t, run: () => (shown++, { on() {}, stdout: { on() {} } }) }), q = [{ kind: "question" }];
  n.tell(q, () => null), (t -= HOUR), n.tell(q, () => null);
  assert.equal(shown, 2);
});

/** Un faux notify-send : `help` = ce que dit --help (null : programme absent), `code(args)` = son code de sortie. */
const sender = ({ help = "--action", code = () => 0 } = {}) => {
  const calls = [];
  return { calls, run: (cmd, args) => {
    const on = {}, out = {};
    if (args[0] !== "--help") calls.push(args);
    setTimeout(() => {
      if (help === null) return on.error?.forEach((f) => f(new Error("spawn notify-send ENOENT")));
      if (args[0] === "--help") out.data?.(help);
      on.close?.forEach((f) => f(args[0] === "--help" ? 0 : code(args)));
    });
    return { on: (k, f) => (on[k] ??= []).push(f), stdout: { on: (k, f) => (out[k] = f) }, stderr: { on() {} }, kill() {} };
  } };
};
const ask = async (n, method, body) => {
  let out;
  await n.handle({ method }, {}, "/api/notify", null, { send: (_r, code, x) => (out = { code, ...x }), readJson: async () => body });
  return out;
};

test("notifications de l'ordinateur : sans notify-send, indisponibles, et la page prend le relais (#105)", async (t) => {
  const said = quiet(t), n = createNotifier({ enabled: true, file: join(await folder(t), "n.json"), run: sender({ help: null }).run });
  await n.load();
  assert.deepEqual([await ask(n, "GET"), n.enabled, n.tell([{ kind: "question" }], () => null)], [{ code: 200, available: false, on: false }, false, false]);
  assert.match(said.join(), /notify-send/);
  assert.equal((await ask(n, "POST", { on: true, test: true })).code, 409);
});

test("notifications de l'ordinateur : une version ancienne reçoit la demande sans « --action » (#105)", async (t) => {
  const file = join(await folder(t), "n.json"), old = sender({ help: "Usage" }), n = createNotifier({ enabled: true, file, run: old.run });
  await n.load();
  assert.deepEqual(await ask(n, "POST", { on: true, test: true }), { code: 200, available: true, on: true });
  assert.ok(old.calls.length === 1 && !old.calls[0].some((x) => x.startsWith("--action")));
  // --help l'annonce, mais l'envoi le refuse : un second essai sans lui, puis plus jamais avec.
  const odd = sender({ code: (args) => Number(args.some((x) => x.startsWith("--action"))) }), m = createNotifier({ enabled: true, file, run: odd.run });
  quiet(t);
  await m.load();
  for (let k = 0; k < 2; k++) assert.equal((await ask(m, "POST", { on: true, test: true })).code, 200);
  assert.deepEqual(odd.calls.map((a) => a.some((x) => x.startsWith("--action"))), [true, false, false]);
});

test("notifications de l'ordinateur : l'essai raté le dit, et l'ordinateur ne se dit plus capable (#105)", async (t) => {
  let broken = true;
  const said = quiet(t), s = sender({ code: () => Number(broken) }), n = createNotifier({ enabled: true, file: join(await folder(t), "n.json"), run: s.run });
  await n.load();
  const got = await ask(n, "POST", { on: true, test: true });
  assert.equal(got.code, 502);
  assert.match(got.error, /pas partie/);
  assert.equal((await ask(n, "GET")).available, false);
  assert.match(said.join(), /notification/);
  broken = false;
  assert.deepEqual(await ask(n, "POST", { on: true, test: true }), { code: 200, available: true, on: true });
});
