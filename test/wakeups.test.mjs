import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createCatalog } from "../catalog.mjs";
import { createDemoCli } from "../demo.mjs";
import { MOST, createWakeups, scopeOf } from "../wakeups.mjs";

const uid = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AGENT = uid(1), rows = (r, k) => (Array.isArray(r) ? r : (r?.[k] ?? []));
const wake = (n, more) => ({ id: uid(100 + n), agent_id: AGENT, agent_name: "Alix", kind: "at", enabled: true, next_fire_at: "2027-01-02T09:00:00Z", instruction: "Relis.", ...more });
const clean = (s) => String(s ?? "");

/** CLI de poche : `issues` tickets ouverts, leurs réveils selon `list`. */
function cli({ issues = 3, list = () => [], more = false } = {}) {
  const calls = [];
  let live = 0, top = 0;
  const multica = async (args) => {
    calls.push(args);
    const key = args.slice(0, 3).join(" ");
    if (key.startsWith("issue-status")) return [{ key: "todo", category: "unstarted" }, { key: "qa", category: "started" }, { key: "vieux", category: "started", archived_at: "2026-01-01" }, { key: "done", category: "done" }, { key: "cancelled", category: "closed" }];
    if (key.startsWith("issue list")) return { issues: Array.from({ length: issues }, (_, i) => ({ id: uid(i + 10), identifier: `ABC-${i}`, title: `Ticket ${i}` })), has_more: more };
    if (key === "issue wakeup list") {
      top = Math.max(top, ++live);
      await new Promise((r) => setTimeout(r, 1));
      live--;
      return list(args[3]);
    }
    if (key.startsWith("agent list")) return [{ id: AGENT, name: "Alix" }];
    return [];
  };
  return { multica, calls, wakes: () => calls.filter((a) => a[1] === "wakeup").length, top: () => top };
}

test("réveils : l'état se lit comme chez Multica", () => {
  assert.equal(scopeOf({ enabled: true }), "active");
  assert.equal(scopeOf({ enabled: false, paused_reason: "loop", disabled_at: "x" }), "paused");
  assert.equal(scopeOf({ enabled: false, disabled_at: "x" }), "disabled");
  assert.equal(scopeOf({ enabled: false }), "ended");
});

test("réveils sans jeton : les tickets ouverts seulement, quelques-uns à la fois, sans relire aussitôt", async () => {
  let t = 0;
  const c = cli({ issues: 12, list: (id) => (id === uid(10) ? [wake(1), wake(2, { enabled: false, paused_reason: "rate" }), wake(3, { enabled: false })] : { wakeups: [] }) });
  const w = createWakeups({ multica: c.multica, rows, now: () => t });
  const got = await w.all();
  const list = c.calls.find((a) => a[1] === "list" && a[0] === "issue");
  assert.ok(list.includes("--status=todo,qa") && list.includes(`--limit=${MOST}`));
  assert.deepEqual([got.items.length, got.looked, got.items[0].issue_identifier], [1, 12, "ABC-0"]);
  assert.ok(c.top() <= 4, `${c.top()} commandes à la fois`);
  assert.equal((await w.all({ stopped: true })).items.length, 1, "un réveil fini de lui-même ne se montre pas");
  assert.equal(c.wakes(), 12, "la deuxième page ne relit rien");
  w.forget();
  await w.all();
  assert.equal(c.wakes(), 24, "une action fait relire");
  t = 60_000;
  await w.all();
  assert.equal(c.wakes(), 36);
  await w.all({ fresh: true });
  assert.equal(c.wakes(), 48, "« Actualiser » relit tout");
});

test("réveils sans jeton : une action ne fait relire que le ticket qu’elle change (#79)", async () => {
  const c = cli({ issues: 12, list: () => [wake(1)] }), catalog = createCatalog({ multica: c.multica, clean }), page = () => catalog.read("wakeups-active", {}, { canAct: true });
  const act = (name, params) => catalog.act(name, { params, confirmed: true }, (_, fn) => fn("/tmp/x")), more = async (fn) => { const n = c.wakes(); await fn(), await page(); return c.wakes() - n; };
  await page();
  assert.equal(await more(() => act("inbox-read", { id: uid(5) })), 0);
  assert.equal(await more(() => act("wakeup-disable", { id: uid(10), wakeup: uid(101) })), 1 + 1); // la commande elle-même, puis ce ticket
  assert.equal(await more(() => act("wakeup-disable", { id: "ABC-3", wakeup: uid(101) })), 1 + 1);
  assert.equal(await more(() => act("agent-archive", { id: AGENT })), 12);
});

test("réveils sans jeton : un ticket illisible se dit, tous illisibles est une erreur", async () => {
  const bad = (n) => (id) => { if (Number(id.slice(-2)) - 10 < n) throw new Error("non"); return [wake(1)]; };
  const got = await createWakeups({ multica: cli({ list: bad(1) }).multica, rows }).all();
  assert.deepEqual([got.unread, got.items.length], [1, 2]);
  await assert.rejects(createWakeups({ multica: cli({ list: bad(9) }).multica, rows }).all(), /pas pu être lus/);
});

test("réveils avec jeton : une lecture, les discussions seulement pour la personne connectée", async () => {
  const asked = [], c = cli();
  const api = async (m, path) => (asked.push(`${m} ${path}`), path.startsWith("/api/chat") ? [{ id: uid(5), agent_id: AGENT, title: "Rappel", status: "active", fire_at: "2027-01-03T09:00:00Z" }, { status: "ended" }] : { items: [wake(1, { issue_id: uid(10), issue_identifier: "ABC-1", issue_title: "Un" })], total: 130 });
  const w = createWakeups({ multica: c.multica, link: () => ({ api }), rows });
  const got = await w.all({ mine: true });
  assert.deepEqual([got.items.length, got.chats.length, got.more, c.calls.length], [1, 1, 129, 0]);
  await w.all();
  assert.equal(asked.filter((x) => x.includes("/api/chat")).length, 1);
  await w.all({ stopped: true });
  assert.ok(asked.some((x) => x.includes("scope=paused")) && asked.some((x) => x.includes("scope=disabled")));
  assert.ok(asked.every((x) => x.startsWith("GET ")));
});

test("réveils : jeton refusé ou serveur plus ancien, la commande prend le relais", async () => {
  for (const api of [async () => { throw new Error("401"); }, async () => ({ autre: 1 })]) {
    const got = await createWakeups({ multica: cli({ list: () => [wake(1)] }).multica, link: () => ({ api }), rows }).all();
    assert.deepEqual([got.direct, got.items.length], [false, 3]);
  }
});

test("page des réveils : par heure, puis les événements, et chaque ligne mène à son ticket", async () => {
  const list = (id) => ({ [uid(10)]: [wake(1, { next_fire_at: "2027-01-05T09:00:00Z" })], [uid(11)]: [wake(2), wake(3, { kind: "event", event_types: ["comment.created"], next_fire_at: "2027-01-01T00:00:00Z" })], [uid(12)]: [wake(4, { enabled: false, paused_reason: "loop" })] })[id] ?? [];
  const c = createCatalog({ multica: cli({ list, more: true }).multica, clean });
  const { blocks } = await c.read("wakeups-active", {}, { canAct: true });
  assert.deepEqual(blocks.map((b) => b.items.map((i) => i.id)), [[uid(102), uid(101)], [uid(103)]]);
  assert.ok(blocks[0].items[0].sub[0].date && !blocks[1].items[0].sub.some((x) => x.date), "l'heure de contrôle d'un événement n'est pas un retour prévu");
  assert.deepEqual(blocks[0].items[0].open, { section: "tickets", id: `${uid(11)}/reveils` });
  assert.deepEqual(blocks[0].items[0].do.map((d) => d.action), ["wakeup-trigger", "wakeup-disable", "wakeup-delete"]);
  assert.match(blocks[1].note, /3 tickets ouverts les plus récents/);
  const off = (await c.read("wakeups-stopped", {})).blocks[0];
  assert.match(off.items[0].sub.join(" "), /tournait en boucle/);
  assert.ok(!off.items[0].do.some((d) => d.action === "wakeup-disable"));
});

test("page des réveils : une règle de Multica se montre sans bouton", async () => {
  const api = async (m, path) => (path.startsWith("/api/chat") ? [] : { items: [wake(1, { issue_id: uid(10), source: "system", rule: "child_done", kind: "event", agent_id: null, agent_name: "", can_manage: false })], total: 1 });
  const { blocks } = await createCatalog({ multica: cli().multica, clean, link: () => ({ api }) }).read("wakeups-active", {}, { canAct: true });
  const [row] = blocks[1].items;
  assert.deepEqual([row.do, row.title], [[], "Le responsable du ticket"]);
  assert.ok(row.sub.includes("quand les sous-tickets sont finis"));
});

// ---------- agent chef de projet ----------

const P = uid(50);
async function lead(project, { flags = { multica_v1: true }, now = { status: "silent" }, canAct = true, link } = {}) {
  const calls = [];
  const multica = async (args) => {
    calls.push(args.join(" "));
    if (args[0] === "workspace" && args[1] === "get") { if (flags === "panne") throw new Error("non"); return { feature_flags: flags }; }
    if (args[1] === "get") return { id: P, title: "Projet", ...project };
    if (args[1] === "checkin") { if (!now) throw new Error("non"); return now; }
    return args[0] === "agent" ? [{ id: AGENT, name: "Alix" }] : [];
  };
  const view = await createCatalog({ multica, clean, link }).read("project-lead", { id: P }, { canAct });
  return { view, calls, text: JSON.stringify(view), acts: (view.do ?? []).map((d) => d.action ?? "discuter") };
}
const LED = { lead_agent_id: AGENT, chat_session_id: uid(60), checkin_enabled: true, checkin_interval_seconds: 3600, checkin_quiet_hours: { enabled: true, start: "22:00", end: "07:00", timezone: "Africa/Casablanca" }, checkin_last_note: "note privée" };

test("chef de projet : ancien Multica, fonction éteinte ou pas de chef, la fiche le dit", async () => {
  const old = await lead({});
  assert.match(old.text, /0\.17\.2/);
  const off = await lead({ lead_agent_id: null }, { flags: { multica_v1: false } });
  assert.match(off.text, /essaie encore cette fonction/);
  assert.deepEqual([...old.acts, ...off.acts], [], "aucun bouton que Multica refuserait");
  assert.deepEqual((await lead({ lead_agent_id: null })).acts, ["project-lead-set"]);
  assert.deepEqual((await lead({ lead_agent_id: null }, { flags: "panne" })).acts, ["project-lead-set"], "sans réponse, on n'interdit rien");
  assert.deepEqual((await lead({ lead_agent_id: null, archived_at: "2026-01-01" })).acts, []);
});

test("chef de projet : son rythme, son dernier point, et ce qu'on peut faire", async () => {
  const { view, acts, calls, text } = await lead(LED);
  assert.match(text, /toutes les heures/);
  assert.match(text, /de 22:00 à 07:00 \(Africa\/Casablanca\)/);
  assert.match(text, /note privée/);
  assert.match(text, /active les discussions/);
  assert.deepEqual(acts, ["project-checkin-run", "project-checkin-on", "project-checkin-off", "project-lead-set", "project-lead-clear"]);
  assert.deepEqual(view.values, { every: "1h", silence: "keep", quiet: "22:00-07:00", tz: "Africa/Casablanca" });
  assert.ok(calls.includes(`project checkin get ${P}`));
  const talk = await lead(LED, { link: () => ({ api: async () => null }) });
  assert.deepEqual(talk.view.do[0].chat, { agent: AGENT, session: uid(60) });
  const seen = await lead(LED, { canAct: false, now: { brief: "secret", status: "reported" } });
  assert.doesNotMatch(seen.text, /note privée|secret/, "le compte rendu est réservé à la personne connectée");
  assert.match((await lead({ ...LED, checkin_enabled: false, checkin_paused_reason: "idle_paused" }, { now: null })).text, /en pause/);
});

test("chef de projet : les commandes envoyées", async () => {
  const sent = async (name, params) => {
    let out;
    await createCatalog({ multica: async (a) => ((out ??= a), {}), clean }).act(name, { params: { id: P, ...params }, confirmed: true }, (_t, fn) => fn("/tmp/x"));
    return out.join(" ");
  };
  assert.equal(await sent("project-lead-set", { agent: AGENT }), `project update ${P} --lead-agent=${AGENT}`);
  assert.equal(await sent("project-lead-set", { agent: AGENT, kickoff: true }), `project update ${P} --lead-agent=${AGENT} --kickoff`);
  assert.equal(await sent("project-lead-clear"), `project update ${P} --clear-lead-agent`);
  const on = `project checkin set ${P} --enabled`;
  assert.equal(await sent("project-checkin-on", { every: "1d", silence: "keep" }), `${on} --every=1d`);
  assert.equal(await sent("project-checkin-on", { every: "4h", silence: "none" }), `${on} --every=4h --no-quiet-hours`);
  assert.equal(await sent("project-checkin-on", { every: "4h", silence: "set", quiet: "23:00 - 08:00", tz: "Africa/Casablanca" }), `${on} --every=4h --quiet-hours=23:00-08:00 --timezone=Africa/Casablanca`);
  for (const quiet of ["23h-8h", "08:00-08:00", "25:00-08:00", "--enabled"]) await assert.rejects(sent("project-checkin-on", { every: "4h", silence: "set", quiet }), /plage invalide/);
  assert.equal(await sent("project-checkin-off"), `project checkin set ${P} --disabled`);
  assert.equal(await sent("project-checkin-run"), `project checkin run ${P}`);
});

test("démonstration : des réveils à venir et arrêtés, et un projet mené par un agent", async () => {
  const c = createCatalog({ multica: createDemoCli(), clean });
  const on = await c.read("wakeups-active", {}, { canAct: true }), off = await c.read("wakeups-stopped", {}, { canAct: true });
  assert.ok(on.blocks.every((b) => b.items.length) && off.blocks[0].items.length === 2);
  const { rows: projects } = await c.read("projects", {}), first = projects.find((p) => p.title === "Refonte du site");
  assert.match(JSON.stringify(await c.read("project-lead", { id: first.id }, { canAct: true })), /T’a écrit/);
});

test("discussion du chef : la démonstration l'ouvre, la liste ordinaire ne la mélange pas", async () => {
  const [catalog, chats] = await Promise.all(["demo-catalog.mjs", "demo-chats.mjs"].map((f) => readFile(new URL(`../${f}`, import.meta.url), "utf8")));
  assert.match(catalog, /chat_session_id: LEAD_TALK/);
  assert.match(chats, /is_project_main: true/);
});
