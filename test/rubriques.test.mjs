// Les rubriques de Multica : tris, recherche, noms affichés et nombre de commandes lancées.
import assert from "node:assert/strict";
import test from "node:test";
import { TOUCHES, createCatalog } from "../catalog.mjs";
import { ACTIONS } from "../catalog-actions.mjs";
import { checkField } from "../catalog-fields.mjs";
import { SECTIONS } from "../catalog-reads.mjs";
import { createDemoCli } from "../demo.mjs";
import { REF } from "../public/ref.js";
import { sameName, toCopy } from "../public/typed.js";
import { createStatuses } from "../statuses.mjs";

const uid = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = uid(1);
const clean = (s) => String(s ?? "").replace(/\S+@\S+/g, "(email)");
const withTempFile = (text, fn) => fn(`/tmp/fichier-${text.length}`);

/** CLI factice : note les commandes et répond selon leurs deux premiers mots. */
function office(answers = {}, options = {}) {
  const calls = [];
  const multica = async (args, o) => {
    calls.push(args);
    const r = answers[args.slice(0, 2).join(" ")], out = typeof r === "function" ? r(args) : (r ?? {});
    if (out instanceof Error) throw out;
    return o?.json === false ? JSON.stringify(out) : out;
  };
  const c = createCatalog({ multica, clean, ...options });
  return { calls, read: (name, params, more = { canAct: true }) => c.read(name, params, more), act: (name, params, more) => c.act(name, { params, confirmed: true, ...more }, withTempFile), c };
}

test("tickets : les urgents et les échéances les plus proches d’abord (#23)", async () => {
  const { read, calls } = office({ "issue list": { issues: [] } });
  const want = { "": ["created_at", "desc"], priority: ["priority", "asc"], due_date: ["due_date", "asc"], title: ["title", "asc"] };
  const menu = SECTIONS.find((s) => s.id === "tickets").filters.find((f) => f.name === "sort").options.map(([k]) => k);
  assert.deepEqual(menu, Object.keys(want));
  for (const sort of menu) {
    await read("issues", { sort });
    const args = calls.findLast((a) => a[1] === "list" && a[0] === "issue");
    assert.deepEqual([args.filter((x) => x.startsWith("--sort=")), args.filter((x) => x.startsWith("--direction="))], [[`--sort=${want[sort][0]}`], [`--direction=${want[sort][1]}`]], sort);
  }
  // La démonstration trie comme Multica.
  const { rows } = await createCatalog({ multica: createDemoCli(), clean }).read("issues", { sort: "priority" });
  const rank = (r) => ["urgent", "high", "medium", "low"].indexOf(r.sub.find((x) => x?.priority)?.priority ?? "none"), at = rows.map(rank).map((n) => (n < 0 ? 9 : n));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

test("tickets : une relecture peut demander jusqu’à cent lignes d’un coup (#77)", async () => {
  const { read, calls } = office({ "issue list": { issues: [{ id: ID, identifier: "ABC-1", title: "T", status: "todo" }], has_more: true } });
  assert.deepEqual((await read("issues", { count: "100", offset: "100" })).next, { offset: 101 });
  assert.ok(calls.find((a) => a[1] === "list" && a.includes("--fields=id,identifier,title,status,priority,assignee_type,assignee_id,project_id,updated_at,last_activity_at,due_date")).includes("--limit=100"));
  await assert.rejects(read("issues", { count: "101" }), { status: 400 });
});

test("champs vidés : ce que Multica sait vider se vide d’ici (#81)", async () => {
  const sent = async (name, params) => {
    const { act, calls } = office();
    await act(name, params);
    return calls.at(-1);
  };
  assert.deepEqual(await sent("squad-edit", { id: ID, description: "", instructions: "" }), ["squad", "update", ID, "--description=", "--instructions="]);
  assert.deepEqual(await sent("squad-edit", { id: ID, instructions: "Suivre" }), ["squad", "update", ID, "--instructions-file=/tmp/fichier-6"]);
  assert.deepEqual(await sent("schedule-edit", { id: ID, template: "" }), ["autopilot", "update", ID, "--issue-title-template="]);
  assert.deepEqual(await sent("schedule-trigger-edit", { id: ID, trigger: ID, kind: "schedule", label: "" }), ["autopilot", "trigger-update", ID, ID, "--label="]);
  assert.deepEqual(await sent("skill-edit", { id: ID, revision: 2, description: "" }), ["skill", "update", ID, "--base-revision=2", "--description="]);
  assert.deepEqual(await sent("workspace-edit", { description: "", context: "" }), ["workspace", "update", "--description=", "--context="]);
  assert.deepEqual(await sent("issue-describe", { id: ID, revision: 3, description: "" }), ["issue", "update", ID, "--description=", "--description-base-revision=3"]);
  await assert.rejects(sent("issue-describe", { id: ID, revision: 3 }), /à remplir/); // rien d'écrit : pas de commande vide
});

test("recherche de tickets : les filtres et le tri comptent, et la limite se dit (#67)", async () => {
  const issue = (n, more) => ({ id: uid(n), identifier: `ABC-${n}`, title: `Ticket ${n}`, status: "todo", priority: "none", ...more });
  const found = [issue(1, { status: "done" }), issue(2, { status: "done", priority: "urgent" }), issue(3), issue(4, { status: "cancelled" }), issue(5, { assignee_type: "agent", assignee_id: ID, status: "done", priority: "high" })];
  const { read, calls } = office({ "issue search": { issues: found } }), keys = (v) => v.rows.map((r) => r.key);
  const done = await read("issues", { q: "a", status: "done", sort: "priority", project: ID });
  assert.deepEqual(keys(done), ["ABC-2", "ABC-5", "ABC-1"]);
  assert.match(done.note, /^2 résultats masqués par les filtres, tickets annulés compris\.$/);
  assert.ok(calls.find((a) => a[1] === "search").includes(`--project=${ID}`));
  assert.deepEqual(keys(await read("issues", { q: "a", assignee: ID })), ["ABC-5"]);
  const all = await read("issues", { q: "a", closed: "true" });
  assert.deepEqual([keys(all).length, all.note], [5, null]);
  const many = await office({ "issue search": { issues: Array.from({ length: 50 }, (_, k) => issue(k + 1)) } }).read("issues", { q: "a" });
  assert.match(many.note, /au plus 50 résultats/);
});

test("rappels : quand ils reviennent, sans « undefined » ni filtre que Multica refuse (#68)", async () => {
  const { read, calls } = office({ "inbox list": [{ id: ID, issue_id: ID, issue_identifier: "ABC-1", title: "Relire", snoozed_until: "2027-01-02T09:00:00Z", updates: 2 }] });
  const { rows: [r] } = await read("inbox", { box: "snoozed", kind: "mentioned", since: "1d", project: ID });
  assert.deepEqual(calls.filter((a) => a[0] === "inbox"), [["inbox", "list", "--snoozed"]]);
  assert.deepEqual([r.sub, r.badge], [[{ prefix: "retour : ", date: "2027-01-02T09:00:00Z" }, "2 nouveautés depuis"], undefined]);
  assert.doesNotMatch(JSON.stringify(r), /undefined|Non lu/);
  assert.deepEqual(r.inline.do.map((d) => d.action), ["comment-add", "inbox-unsnooze", "inbox-discard", "inbox-archive"]);
  assert.equal(SECTIONS.find((s) => s.id === "reception").filters.filter((f) => f.off).length, 3);
});

test("commentaires : discussions dépliées, et les plus anciennes à un clic (#82)", async () => {
  const say = (n, more) => ({ id: uid(n), author_type: "member", author_id: ID, content: `Mot ${n}`, created_at: "2026-01-01", ...more });
  const old = Array.from({ length: 30 }, (_, k) => say(k + 1)), listed = (o) => o.calls.filter((a) => a[1] === "comment");
  const full = office({ "issue comment": [...old, say(90, { parent_id: uid(1) })] }), first = await full.read("issue-comments", { id: "ABC-1" });
  assert.deepEqual(listed(full)[0], ["issue", "comment", "list", "ABC-1", "--recent=30", "--full"]);
  assert.deepEqual([first.next, first.blocks[0].note], [{ recent: 60 }, "Les 30 discussions les plus récentes."]);
  assert.equal((await full.read("issue-comments", { id: "ABC-1", recent: "60" })).next, undefined);
  // Un message de Multica ouvre aussi une discussion : il n'est pas montré, mais il compte dans les trente.
  assert.deepEqual((await office({ "issue comment": [...old.slice(1), say(91, { type: "system" })] }).read("issue-comments", { id: "ABC-1" })).next, { recent: 60 });
  // Une version qui ne connaît pas « --full » : on lit quand même, et ce qui manque se voit.
  const before = office({ "issue comment": (a) => (a.includes("--full") ? Object.assign(new Error("exit 1"), { cmd: "multica", stderr: "Error: unknown flag: --full" }) : [say(1, { resolved_at: "2026-01-02", folded_count: 4 })]) });
  const view = await before.read("issue-comments", { id: "ABC-1" });
  assert.ok(view.blocks[0].items[0].tags.some((t) => t.tag === "4 réponses repliées par Multica"));
});

test("exécutions d’un agent : chaque ligne dit sur quoi il a travaillé (#83)", async () => {
  const run = (n, more) => ({ id: uid(n), agent_id: ID, status: "completed", created_at: "2026-01-01", ...more });
  const o = office({ "agent tasks": [run(1, { kind: "direct", issue_id: uid(11), trigger_summary: "Corrige le titre" }), run(2, { kind: "direct", issue_id: uid(12) }), run(3, { kind: "doc_comment" }), run(4, { kind: "quick_create" }), run(5, { kind: "direct", issue_id: uid(12) }), run(6, { kind: "direct", issue_id: uid(13) })], "issue get": (a) => (a[2] === uid(12) ? { id: uid(12), identifier: "ABC-3", title: "Vieux ticket" } : new Error("not found")), "issue list": (a) => ({ issues: a.includes(`--assignee-id=${ID}`) ? [] : [{ id: uid(11), identifier: "ABC-11", title: "Page d’accueil" }] }) });
  const { blocks: [{ items }] } = await o.read("agent-runs", { id: ID });
  assert.deepEqual(items.map((r) => [r.key, r.title]), [["ABC-11", "Page d’accueil"], ["ABC-3", "Vieux ticket"], [null, "Réponse dans un document"], [null, "Création d’un ticket"], ["ABC-3", "Vieux ticket"], [null, "Travail sur un ticket"]]);
  assert.deepEqual([items[0].sub[0], items[5].sub[0]], ["demande : Corrige le titre", { section: "tickets", id: uid(13), text: "voir le ticket" }]);
  // Deux listes, puis une lecture par ticket resté sans nom : jamais une par ligne, et huit au plus.
  assert.deepEqual(o.calls.filter((a) => a[0] === "issue").map((a) => a[1]), ["list", "list", "get", "get"]);
  const many = office({ "agent tasks": Array.from({ length: 50 }, (_, k) => run(100 + k, { kind: "direct", issue_id: uid(200 + k) })), "issue list": { issues: [] } });
  await many.read("agent-runs", { id: ID });
  assert.equal(many.calls.filter((a) => a[1] === "get").length, 8);
});

test("numéro de ticket : tous les préfixes que Multica accepte (#85)", async () => {
  const issue = (x) => checkField({ name: "x", label: "Ticket parent", type: "issue" }, x);
  for (const ok of ["ABC-1", "3D-12", "A-4", "2026-7", "ABCDEFGHIJ-1"]) assert.equal(issue(ok), ok);
  assert.deepEqual([issue("3d-12"), issue(ID)], ["3D-12", ID]);
  for (const bad of ["-1", "ABC", "ABC-", "ABCDEFGHIJK-1", "A B-1", "--all", "ÉTÉ-1"]) assert.throws(() => issue(bad), { status: 400 }, bad);
  assert.equal(REF.test(ID), false); // un identifiant complet n'est pas un numéro
  const { act, calls } = office();
  await act("issue-create", { title: "T", parent: "3D-12" });
  assert.ok(calls.at(-1).includes("--parent=3D-12"));
});

test("noms : une rubrique ne lit que les listes dont elle montre un nom (#78)", async () => {
  const names = { "agent list": [{ id: ID, name: "Alix" }], "workspace member": [{ id: uid(2), user_id: uid(3), name: "Camille" }], "project list": [{ id: ID, title: "Site" }], "runtime list": [{ id: ID, name: "PC" }] };
  const o = office({ ...names, "label list": [{ id: ID, name: "Web" }], "repo list": [], "issue list": { issues: [{ id: ID, identifier: "ABC-1", title: "T", status: "todo", assignee_type: "agent", assignee_id: ID, project_id: ID }] } });
  const run = async (fn) => ((o.calls.length = 0), await fn(), o.calls.map((a) => a.slice(0, 2).join(" ")));
  assert.deepEqual(await run(() => o.read("labels", {})), ["label list"]);
  assert.deepEqual(await run(() => o.read("repos", {})), ["repo list"]);
  assert.deepEqual(await run(async () => {
    const { rows: [r] } = await o.read("issues", {});
    assert.deepEqual(r.sub, [{ agent: ID, text: "Alix" }, { section: "projets", id: ID, text: "Site" }]);
  }), ["issue list", "agent list", "project list"]);
  // Marquer un message comme lu ne fait relire aucun nom ; archiver un agent, seulement les agents.
  await o.act("inbox-read", { id: ID });
  assert.deepEqual(await run(() => o.read("issues", {})), ["issue list"]);
  await o.act("agent-archive", { id: ID });
  assert.deepEqual((await run(() => o.read("issues", {}))).sort(), ["agent list", "issue list"]);
  for (const k of Object.keys(ACTIONS)) assert.ok(TOUCHES[k.split("-")[0]], `${k} : quelles listes change-t-il ?`);
});

test("ticket créé : son numéro revient, pour pouvoir l’ouvrir (#151)", async () => {
  const { act } = office({ "issue create": { id: ID, identifier: "ABC-7", title: "secret" } });
  assert.deepEqual(await act("issue-create", { title: "T" }), { ok: true, id: ID, key: "ABC-7" });
  assert.equal((await office({ "issue create": { id: ID, identifier: "ABC-7", assignee_id: uid(2) } }).act("issue-create", { title: "T" })).taken, true); // donné par le flux du projet
  assert.ok(ACTIONS["issue-create"].fields.find((f) => f.name === "assignee").alone);
});

test("supprimer : un nom se recopie au clavier, même avec une apostrophe, deux espaces ou deux cents lettres (#224)", async () => {
  const long = `Rapport ${"très ".repeat(50)}long`;
  for (const [title, typed] of [["L’équipe du matin", "L'équipe du matin"], ["Plan  de  site", "Plan de site"], [long, toCopy(long.slice(0, 200))]]) {
    const { act, calls } = office({ "project get": { id: ID, title } });
    await act("project-delete", { id: ID }, { typedName: typed });
    assert.equal(calls.at(-1)[1], "delete", title);
    await assert.rejects(act("project-delete", { id: ID }, { typedName: typed.slice(0, 9) }), /ne correspond pas/);
  }
  assert.equal(sameName("", ""), false);
  assert.equal(sameName("site web", "Site web"), false);
  assert.equal(toCopy("L’équipe  du matin"), "L’équipe du matin");
});

test("propriétés : le type et les choix arrivent dans le formulaire, et « Modifier » part de la valeur en place (#225)", async () => {
  const o = office({ "property list": [{ id: ID, name: "Canal", type: "select", config: { options: [{ id: "a", name: "Site" }] } }], "issue property": [{ property_id: ID, name: "Canal", type: "select", value: "a", display: "Site" }, { property_id: uid(2), name: "Relu par", type: "multi_actor", value: [{ type: "member", id: uid(3) }] }, { property_id: uid(4), name: "Liens", type: "multi_url", value: ["https://a.test"] }], "issue metadata": { origine: "formulaire" } });
  let got;
  await o.c.handle({ method: "GET" }, {}, "/api/catalog/options/properties", new URL("http://x"), { send: (_, _s, body) => (got = body), access: {} });
  assert.deepEqual(got.options, [{ value: ID, label: "Canal", type: "select", options: [{ id: "a", name: "Site" }] }]);
  const { blocks: [props, meta] } = await o.read("issue-properties", { id: "ABC-1" });
  assert.deepEqual(props.items.map((i) => i.do[0].with.value), ["a", `member:${uid(3)}`, "[\"https://a.test\"]"]);
  assert.deepEqual([meta.items[0].do[0].action, meta.items[0].do[0].with.value], ["issue-metadata-set", "formulaire"]);
  assert.equal((await o.read("issue-properties", { id: "ABC-1" }, {})).blocks[0].items[0].do[0].with.value, undefined, "le texte exact reste réservé à qui peut agir");
  for (const [name, field] of [["issue-property-set", "value"], ["wakeup-new", "untilValue"]]) assert.ok(ACTIONS[name].fields.find((f) => f.name === field).by, name);
});

test("mots de Multica : messages, événements, horaires et livraisons en français (#227)", async () => {
  const types = ["issue_assigned", "issue_subscribed", "issue_snoozed", "issue_created", "unassigned", "assignee_changed", "status_changed", "priority_changed", "start_date_changed", "due_date_changed", "new_comment", "mentioned", "doc_comment", "doc_mentioned", "task_failed", "reaction_added", "review_requested", "task_completed", "agent_blocked", "agent_completed", "quick_create_done", "quick_create_failed", "quick_create_unconfirmed", "autopilot_paused", "autopilot_quota_exceeded", "app_tool_calls_quota_exceeded", "children_done", "blockers_done", "project_owner_joined", "app_action_requested", "agent_question", "question_follow_up", "app_action_reminder", "app_connect_requested", "app_action_result"]; // packages/core/types/inbox.ts, 0.17.4
  const { rows } = await office({ "inbox list": types.map((type, k) => ({ id: uid(k + 1), type, title: "T", read: true })) }).read("inbox", {});
  rows.forEach((r, k) => assert.notEqual(r.sub[0], types[k].replaceAll("_", " "), types[k]));
  assert.equal(new Set(rows.map((r) => r.sub[0])).size, types.length);
  const { blocks: [wakes] } = await office({ "issue wakeup": [{ id: ID, agent_id: ID, kind: "event", enabled: true, event_types: ["attachment.attached", "task.completed"] }] }).read("issue-wakeups", { id: "ABC-1" });
  assert.equal(wakes.items[0].sub[0], "sur un événement : un fichier est joint, une exécution se termine");
  const plan = { "autopilot trigger-list": { triggers: [{ id: ID, kind: "schedule", enabled: true, cron_expression: "0 9 * * 1-5", timezone: "Europe/Paris" }, { id: uid(2), kind: "schedule", label: "Matin", enabled: true, cron_expression: "0 9 * * 1-5" }] }, "autopilot deliveries": { deliveries: [{ id: ID, event: "push", status: "ignored" }] } };
  const { blocks: [triggers] } = await office(plan).read("schedule-triggers", { id: ID });
  assert.deepEqual(triggers.items.map((t) => [t.title, t.sub[0]]), [["Du lundi au vendredi à 09:00", "fuseau Europe/Paris"], ["Matin", "du lundi au vendredi à 09:00, fuseau UTC"]]);
  assert.equal((await office(plan).read("schedule-deliveries", { id: ID })).blocks[0].items[0].badge.tag, "Ignorée");
});

test("documents : chaque dossier dit où il est et ce qu’il contient (#228)", async () => {
  const dir = (n, title, parent_id = null) => ({ id: uid(n), title, parent_id });
  const folders = [dir(1, "2026"), dir(2, "Factures", uid(1)), dir(3, "2025"), dir(4, "Factures", uid(3))];
  const o = office({ "doc list": { docs: [{ id: uid(9), title: "Janvier", folder_id: uid(2) }], folders }, "doc folder": { folders } });
  const { rows } = await o.read("docs", {});
  assert.deepEqual(rows.map((r) => r.title), ["2025", "2025 / Factures", "2026", "2026 / Factures", "Janvier"]);
  assert.deepEqual([rows[0].sub, rows[1].sub, rows[4].sub[0]], [["Dossier", "1 sous-dossier"], ["Dossier", "vide"], "2026 / Factures"]);
  assert.deepEqual(rows[0].inline.blocks.map((b) => [b.label, b.items.length, b.empty]), [["Sous-dossiers", 1, undefined], ["Documents du dossier", 0, "Aucun document directement dans ce dossier."]]);
  assert.equal(rows[1].inline.blocks[0].items[0].value.text, "2025");
  let got;
  await o.c.handle({ method: "GET" }, {}, "/api/catalog/options/folders", new URL("http://x"), { send: (_, _s, body) => (got = body), access: {} });
  assert.deepEqual(got.options.map((x) => x.label), ["Racine", "2025", "2025 / Factures", "2026", "2026 / Factures"]);
  // Deux dossiers rangés l'un dans l'autre par erreur ne bouclent pas.
  assert.equal((await office({ "doc list": { docs: [], folders: [dir(1, "A", uid(2)), dir(2, "B", uid(1))] } }).read("docs", {})).rows.length, 2);
});

test("durées : comme on les écrit en français (#316)", async () => {
  const delay = (x) => checkField({ name: "x", label: "Dans combien de temps", type: "delay" }, x);
  for (const [said, sent] of [["2h", "2h"], ["2 h", "2h"], ["2H", "2h"], ["1h30", "1h30m"], ["1 h 30 min", "1h30m"], ["30 min", "30m"], ["30min", "30m"], ["30m", "30m"], ["90 s", "90s"], ["7 jours", "168h"], ["7j", "168h"], ["1 jour 2 h", "26h"], ["2 semaines", "336h"], ["1h30m", "1h30m"], ["72h", "72h"]]) assert.equal(delay(said), sent, said);
  for (const bad of ["30", "h", "2 h trente", "-2h", "1,5 h", "2 jours et demi", "--yes", "0 jour", "0 h"]) assert.throws(() => delay(bad), /durée invalide/, bad);
  // Un réveil relu puis enregistré sans rien changer garde sa durée exacte.
  const wake = (interval_seconds) => ({ id: ID, agent_id: ID, kind: "every", enabled: true, interval_seconds, expiry_seconds: 259_200 });
  for (const [seconds, shown, sent] of [[5400, "1 h 30 min", "1h30m"], [86_400, "1 jour", "24h"], [90, "1 min 30 s", "1m30s"]]) {
    const { values } = (await office({ "issue wakeup": [wake(seconds)] }).read("issue-wakeups", { id: "ABC-1" })).blocks[0].items[0];
    assert.deepEqual([values.every, values.expires, delay(values.every), delay(values.expires)], [shown, "3 jours", sent, "72h"]);
  }
});

test("statuts de base : leur nom français partout, jamais celui que Multica garde en anglais (#181)", async () => {
  const list = [{ id: uid(1), key: "in_progress", name: "In Progress", category: "started", is_system: true }, { id: uid(2), key: "relecture", name: "Relecture", category: "started" }];
  const { read, c } = office({ "issue-status list": list });
  const { rows } = await read("statuses", {});
  assert.deepEqual(rows.map((r) => [r.title, r.inline.title]), [["En cours", "En cours"], ["Relecture", "Relecture"]]);
  const got = await new Promise((ok) => c.handle({ method: "GET" }, null, "/api/catalog/options/statuses", new URL("http://x/"), { send: (_, __, body) => ok(body), access: { canRead: true, canAct: true } }));
  assert.deepEqual(got.options, [{ value: "in_progress", label: "En cours" }, { value: "relecture", label: "Relecture" }]);
  const known = createStatuses({ multica: async () => list });
  assert.deepEqual((await known.refresh()).map((s) => s.name), ["En cours", "Relecture"]);
});

test("commenter depuis une rubrique : la clé d’envoi part avec le message, sauf si la commande ne la connaît pas (#269)", async () => {
  const again = "0123456789abcdef0123456789abcdef", flag = `--idempotency-key=${again}`, sent = (o) => o.calls.filter((a) => a[2] === "add");
  const o = office();
  await o.act("comment-add", { id: ID, content: "Bonjour" }, { again });
  await o.act("comment-add", { id: ID, content: "Bonjour" }, { again: "x --help" });
  await o.act("issue-top", { id: ID }, { again });
  assert.deepEqual(sent(o).map((a) => a.at(-1) === flag), [true, false]);
  assert.ok(!o.calls.at(-1).includes(flag));
  const old = office({ "issue comment": (a) => (a.includes(flag) ? Object.assign(new Error("x"), { cmd: "multica", stderr: "unknown flag: --idempotency-key" }) : {}) });
  assert.equal((await old.act("comment-add", { id: ID, content: "Bonjour" }, { again })).ok, true);
  assert.equal(sent(old).length, 2);
});
