import { test } from "node:test";
import assert from "node:assert/strict";
import { createHistory } from "../history.mjs";
import { createToday } from "../today.mjs";

const H = 3600_000, iso = (ms) => new Date(ms).toISOString();
const redact = (s) => String(s ?? "").replace(/\S+@\S+/g, "(e-mail)");
const val = (args, name) => args[args.indexOf(name) + 1];

/** Une commande simulée : `answers["issue list"](args)`, et la liste de ce qui a été demandé. */
function office(answers, { agents = [], schedules = [] } = {}) {
  const calls = [];
  const multica = async (args) => (calls.push(args.join(" ")), (answers[args.slice(0, 2).join(" ")] ?? (() => ({})))(args));
  const today = createToday({ multica }), known = agents.map((id) => ({ id }));
  const h = createHistory({ multica, redact, today, getSnapshot: () => ({ agents: known, schedules }) });
  const get = async (path) => {
    let out = null;
    const url = new URL(`http://x/api/history/${path}`);
    await h.handle({ method: "GET" }, {}, url.pathname, url, { send: (_r, _code, body) => (out = body) });
    return out;
  };
  return { calls, get, today, agents: known };
}
/** n tickets, du plus récent (rang 0) au plus ancien, un par heure ; triés et découpés comme Multica. */
function tickets(n, given = {}) {
  const now = Date.now(), all = Array.from({ length: n }, (_, k) => ({ id: `t${k}`, identifier: `TEST-${n - k}`, title: `Ticket ${k}`, status: "todo", created_at: iso(now - (k + 1) * H), updated_at: iso(now - (k + 1) * H), ...given[k] }));
  return (args) => {
    const since = args.includes("--updated-since") ? val(args, "--updated-since") : "", o = Number(val(args, "--offset")), l = Number(val(args, "--limit"));
    const found = all.filter((i) => i.updated_at >= since && (args.includes("--include-closed") || i.status !== "cancelled"));
    if (val(args, "--direction") === "asc") found.reverse();
    return { issues: found.slice(o, o + l), has_more: o + l < found.length };
  };
}

test("une relecture d'arrière-plan qui échoue laisse la liste d'avant et n'arrête pas le bureau (#26)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const said = t.mock.method(console, "error", () => {}), lost = [];
  const note = (e) => lost.push(e);
  process.on("unhandledRejection", note);
  let down = false;
  const list = tickets(3);
  const o = office({ "issue list": (args) => { if (down) throw new Error("connexion refusée pour camille@exemple.fr"); return list(args); } });
  assert.equal((await o.get("issues")).issues.length, 3);
  down = true;
  t.mock.timers.tick(61_000);
  assert.equal((await o.get("issues")).issues.length, 3);
  await new Promise((r) => setImmediate(r));
  process.off("unhandledRejection", note);
  assert.deepEqual(lost, []);
  assert.match(said.mock.calls[0].arguments[0], /connexion refusée pour \(e-mail\)/);
  await assert.rejects(o.get("issues?refresh=1"), /connexion refusée/); // demandé à la main : la page le dit
});

test("les exécutions et leurs chiffres viennent de la lecture du jour : 40 par agent, une commande par agent (#27)", async () => {
  const now = Date.now();
  const run = (id, k, x = {}) => ({ id: `${id}-${k}`, issue_id: "t0", kind: k % 10 ? "direct" : "chat", status: k === 30 ? "failed" : "completed", created_at: iso(now - (k + 1) * H / 4), started_at: iso(now - (k + 1) * H / 4), error: k === 30 ? { message: "refusé pour camille@exemple.fr" } : null, ...x });
  const o = office({ "agent tasks": ([, , id]) => Array.from({ length: 40 }, (_, k) => run(id, k)), "issue list": tickets(2) }, { agents: ["a", "b", "c"] });
  const r = await o.get("runs");
  assert.equal(r.runs.length, 120);
  assert.deepEqual(r.day, { runs: 120, ok: 117, bad: 3, live: 0 });
  assert.equal(r.runs[0].issue.identifier, "TEST-2");
  assert.equal(r.runs.find((x) => x.status === "failed").error, "refusé pour (e-mail)");
  assert.equal(o.calls.filter((c) => c.startsWith("agent tasks")).length, 3);
  const chats = await o.get("runs?kind=chat");
  assert.deepEqual([chats.runs.length, chats.day.runs], [12, 12]);
  assert.equal(o.calls.filter((c) => c.startsWith("agent tasks")).length, 3); // rien de plus à lire
});

test("un agent à sa limite de 200 dans la journée est signalé, et la page peut demander la suite", async () => {
  const now = Date.now(), many = (id, every) => Array.from({ length: 200 }, (_, k) => ({ id: `${id}${k}`, status: "completed", created_at: iso(now - (k + 1) * every) }));
  const o = office({ "agent tasks": ([, , id]) => many(id, id === "vite" ? 60_000 : 2 * H), "issue list": tickets(1) }, { agents: ["vite", "l1", "l2", "l3"] });
  const r = await o.get("runs");
  assert.deepEqual([r.cut, r.runs.length, r.total], [1, 500, 800]);
  assert.equal((await o.get("runs?count=1000")).runs.length, 800);
});

test("Multica muet : pas de liste vide à la place d'une panne", async () => {
  const o = office({ "agent tasks": () => { throw new Error("coupé"); }, "autopilot runs": () => { throw new Error("coupé"); } }, { agents: ["a"], schedules: [{ id: "s" }] });
  await assert.rejects(o.get("runs"), /Multica ne répond pas/);
  assert.equal(o.today.ready, false);
  await assert.rejects(o.get("schedules"), /coupé/);
});

test("une tâche toutes les 10 minutes montre ses 144 passages du jour, en une commande (#27)", async () => {
  const now = Date.now(), all = Array.from({ length: 300 }, (_, k) => ({ id: `r${k}`, status: "completed", triggered_at: iso(now - k * 600_000 - 1000) }));
  const o = office({ "autopilot runs": (args) => ({ runs: all.slice(0, Number(val(args, "--limit"))) }) }, { schedules: [{ id: "s", title: "Veille" }] });
  const r = await o.get("schedules");
  assert.deepEqual([r.day.runs, r.runs.length, r.cut, o.calls.length], [144, 200, 0, 1]);
});

test("une version de Multica qui refuse 200 passages est relue par 50", async () => {
  const o = office({ "autopilot runs": (args) => { if (val(args, "--limit") !== "50") throw new Error("limit must be at most 100"); return { runs: [{ id: "r", status: "completed", triggered_at: iso(Date.now()) }] }; } }, { schedules: [{ id: "s", title: "Veille" }] });
  assert.equal((await o.get("schedules")).runs.length, 1);
});

test("un lot entier refusé à 200 est relu par 50, sans tâche perdue ; un délai dépassé n'y change rien", async () => {
  const schedules = Array.from({ length: 8 }, (_, k) => ({ id: `s${k}`, title: `Veille ${k}` })), one = { runs: [{ id: "r", status: "completed", triggered_at: iso(Date.now()) }] };
  const strict = office({ "autopilot runs": async (args) => { await null; if (val(args, "--limit") !== "50") throw new Error("limit must be at most 100"); return one; } }, { schedules });
  const r = await strict.get("schedules");
  assert.deepEqual([r.runs.length, r.missed], [8, 0]);

  let slow = true;
  const late = office({ "autopilot runs": (args) => { if (slow) throw Object.assign(new Error(`Command failed: multica ${args.join(" ")}`), { cmd: "multica", stderr: "" }); return one; } }, { schedules: schedules.slice(0, 1) });
  await assert.rejects(late.get("schedules"));
  slow = false;
  await late.get("schedules");
  assert.deepEqual(late.calls.map((c) => c.split(" ").at(-1)), ["200", "200"]);
});

test("un ticket annulé est dans l'Historique (#130)", async () => {
  const o = office({ "issue list": tickets(4, { 2: { status: "cancelled" } }) });
  assert.deepEqual((await o.get("issues")).issues.map((i) => i.status), ["todo", "todo", "cancelled", "todo"]);
});

test("un vieux ticket repris aujourd'hui passe devant, pour une commande de plus (#131)", async () => {
  const o = office({ "issue list": tickets(320, { 310: { status: "done", updated_at: iso(Date.now() - 300_000) } }) });
  const r = await o.get("issues");
  assert.equal(r.issues[0].id, "t310");
  assert.deepEqual([r.issues.length, r.more, r.next, o.calls.length], [301, true, 300, 4]);
  assert.ok(r.since);
  assert.equal(r.from, r.issues.find((i) => i.id === "t299").createdAt);
  // La suite se lit à partir du 300e, sans relire le début.
  const next = await o.get(`issues?offset=${r.next}`);
  assert.deepEqual([next.issues.length, next.more, o.calls.length], [20, false, 5]);
});

test("un petit espace n'a rien à relire de plus", async () => {
  const o = office({ "issue list": tickets(120) });
  const r = await o.get("issues");
  assert.deepEqual([r.issues.length, r.more, r.since, o.calls.length], [120, false, null, 2]);
});

test("un travail parti depuis la dernière lecture compte « en cours », sans rien relire", async () => {
  const now = Date.now(), done = { id: "r1", kind: "direct", status: "completed", created_at: iso(now - H), started_at: iso(now - H), completed_at: iso(now - H / 2) };
  const o = office({ "agent tasks": () => [done, { id: "r2", kind: "direct", status: "queued", created_at: iso(now - 9000) }], "issue list": tickets(2) }, { agents: ["a"] });
  assert.equal((await o.get("runs")).day.live, 0);
  o.agents[0].work = [{ id: "r3", kind: "direct", startedAt: iso(now - 1000), by: "Camille", issue: { id: "t1" } }, { id: "r2", kind: "direct", startedAt: iso(now - 9000) }, { id: "r4", kind: "chat", startedAt: iso(now), queued: true }, { kind: "starting", startedAt: iso(now) }];
  const asked = o.calls.length, r = await o.get("runs");
  assert.deepEqual([r.day.live, r.runs.map((x) => [x.id, x.status])], [2, [["r3", "running"], ["r2", "running"], ["r1", "completed"]]]);
  assert.deepEqual([r.runs[0].issue?.identifier, r.runs[0].by, o.calls.length], ["TEST-1", "Camille", asked]);
});
