import test from "node:test";
import assert from "node:assert/strict";
import { FOOTER, createTicket, localLinks, mentioned, unsigned } from "../ticket.mjs";
import { createDemoCli } from "../demo.mjs";

const ID = "01a1622c-3a17-7af5-9556-c8ec07e77598", RUN = "e0000000-0000-4000-8000-000000000001", FILE = "f0000000-0000-4000-8000-000000009900", BOT = "a0000000-0000-4000-8000-000000000116";
const clean = (s) => String(s ?? "").replace(/\S+@\S+\.\S+/g, "(email)");
function fake(answers = {}) {
  const calls = [];
  const multica = async (args) => {
    calls.push(args);
    const r = answers[args.slice(0, 3).join(" ")] ?? answers[args.slice(0, 2).join(" ")];
    if (r instanceof Error) throw r;
    return typeof r === "function" ? r(args) : (r ?? {});
  };
  return { multica, calls };
}
async function call(t, method, path, body, access = { canAct: true, canRead: true }) {
  const out = {}, url = new URL(`http://x${path}`), wrote = [];
  const handled = await t.handle({ method }, {}, url.pathname, url, { access, readJson: async () => body ?? {}, send: (_r, code, b) => Object.assign(out, { code, body: b }), withTempFile: (text, fn) => (wrote.push(text), fn("/tmp/x/texte.md")) });
  return { handled, wrote, ...out };
}
const ISSUE = { id: ID, identifier: "ABC-1", title: "Écrire à zoe@exemple.test", description: `![vue](https://cdn.exemple.test/abc.png)\n${"long ".repeat(3000)}`, status: "todo", assignee_type: "agent", assignee_id: BOT, labels: [], attachments: [{ id: FILE, filename: "vue.png", content_type: "image/png", size_bytes: 12, url: "https://cdn.exemple.test/abc.png", download_url: "https://cdn.exemple.test/abc.png?signature=secret" }] };

test("la fiche rend le texte entier, les noms à part, et jamais une adresse signée", async () => {
  const comments = [{ id: "c0000001", type: "comment", author_type: "member", author_id: "u1", content: `Bonjour${FOOTER}`, created_at: "2026-12-01T10:00:00Z" }, { id: "c0000002", type: "comment", parent_id: "c0000001", author_type: "agent", author_id: BOT, content: "/note écrit à zoe@exemple.test", created_at: "2026-12-01T11:00:00Z" }, { id: "s", type: "system", content: "x" }];
  const { multica, calls } = fake({ "issue get": ISSUE, "issue comment": comments, "issue runs": [{ id: RUN, agent_id: BOT, status: "running", can_supplement: true }], "user profile": { user_id: "u1" } });
  const r = (await call(createTicket({ multica, clean }), "GET", "/api/ticket/ABC-1?recent=40")).body;
  assert.ok(r.issue.description.length > 14_000);
  assert.ok(r.issue.description.startsWith(`![vue](/api/attachments/${FILE}/download)`));
  assert.equal(r.issue.title, "Écrire à (email)");
  assert.equal(r.issue.raw.title, "Écrire à zoe@exemple.test"); // le texte exact, pour qui peut le modifier
  assert.doesNotMatch(JSON.stringify(r), /signature|cdn\.exemple\.test\/abc\.png\?/);
  assert.deepEqual(r.comments.map((c) => [c.text, c.parent, c.here ?? false, c.note ?? false]), [["Bonjour", null, true, false], ["écrit à (email)", "c0000001", false, true]]);
  assert.equal(r.runs[0].canGuide, true);
  assert.ok(calls.some((c) => c.join(" ") === `issue comment list ABC-1 --recent=40 --full`));
  const reader = (await call(createTicket({ multica, clean }), "GET", "/api/ticket/ABC-1", null, { canAct: false, canRead: true })).body;
  assert.equal(reader.issue.raw, undefined);
  assert.equal(reader.comments[0].raw, undefined);
});

test("une option récente que la CLI ne connaît pas est retirée une fois pour toutes", async () => {
  const { multica, calls } = fake({ "issue get": ISSUE, "issue comment list": (args) => {
    if (args.includes("--full")) throw Object.assign(new Error("échec"), { stderr: "Error: unknown flag: --full" });
    return [];
  } });
  const t = createTicket({ multica, clean });
  assert.equal((await call(t, "GET", "/api/ticket/ABC-1")).body.commentsError, false);
  await call(t, "GET", "/api/ticket/ABC-1");
  assert.equal(calls.filter((c) => c.includes("--full")).length, 1);
});

test("répondre : mention, fil, consigne glissée, note, fichiers et clé d'envoi", async () => {
  const started = [], used = [];
  const { multica, calls } = fake({ "issue comment add": { id: "c0000009", trigger_outcomes: [] } });
  const files = { use: async (ids, fn) => (used.push(ids), fn(["/tmp/a/vue.png"])) };
  const t = createTicket({ multica, clean, files, onStart: (id) => started.push(id) });
  const again = "0123456789abcdef0123456789abcdef", text = `[@Designer](mention://agent/${BOT}) regarde`;
  const r = await call(t, "POST", `/api/ticket/${ID}/comment`, { text, parent: "c0000001", files: [again], again });
  assert.deepEqual(calls[0], ["issue", "comment", "add", ID, "--content-file=/tmp/x/texte.md", "--allow-external-file", "--parent=c0000001", "--attachment=/tmp/a/vue.png", `--idempotency-key=${again}`]);
  assert.deepEqual([r.wrote, started, used], [[text + FOOTER], [BOT], [[again]]]);
  await call(t, "POST", `/api/ticket/${ID}/comment`, { text: "Pense au phare", steer: true, note: true });
  assert.ok(calls[1].includes("--steer-active") && !calls[1].some((x) => x.startsWith("--idem")));
  const quiet = await call(t, "POST", `/api/ticket/${ID}/comment`, { text, note: true });
  assert.ok(quiet.wrote[0].startsWith("/note "));
  assert.deepEqual(started, [BOT]); // une note ne met personne au travail
});

test("ce qui vient du navigateur est contrôlé avant toute commande", async () => {
  const { multica, calls } = fake();
  const t = createTicket({ multica, clean });
  const no = (path, body, status = 400, access) => assert.rejects(call(t, body ? "POST" : "GET", path, body, access), { status });
  await no("/api/ticket/--help"), await no("/api/ticket/run/--all"), await no("/api/ticket/ABC-1%20x/timeline");
  await no(`/api/ticket/${ID}/comment`, { text: "  " });
  await no(`/api/ticket/${ID}/comment`, { text: "x", parent: "--steer-active" });
  await no(`/api/ticket/${ID}/comment`, { text: "x".repeat(60_001) });
  await no(`/api/ticket/${ID}/comment`, { text: "x" }, 403, { canAct: false, canRead: true });
  assert.equal(calls.length, 0);
  assert.equal((await call(t, "GET", `/api/ticket/${ID}/autre`)).handled, false);
});

test("les étapes n'arrivent qu'une fois : seulement après la dernière lue", async () => {
  const { multica, calls } = fake({ "issue run-messages": [{ seq: 3, type: "text", content: "c" }, { seq: 1, type: "text", content: "a" }, { seq: 2, type: "tool_use", tool: "Bash", input: { command: "ls", description: "Voir" } }] });
  const t = createTicket({ multica, clean });
  const all = (await call(t, "GET", `/api/ticket/run/${RUN}`)).body;
  assert.deepEqual([all.steps.map((s) => s.seq), all.last, all.steps[1].what, all.steps[1].text], [[1, 2, 3], 3, "Voir", "ls"]);
  const next = (await call(t, "GET", `/api/ticket/run/${RUN}?since=2`)).body;
  assert.deepEqual([next.steps.map((s) => s.seq), calls[1].at(-1)], [[3], "--since=2"]);
});

test("une exécution sans ticket : son état vient de la liste de son agent", async () => {
  const { multica, calls } = fake({ "issue run-messages": [], "agent tasks": [{ id: RUN, agent_id: BOT, status: "completed", completed_at: "2026-12-01T10:00:00Z" }] });
  const t = createTicket({ multica, clean });
  const r = (await call(t, "GET", `/api/ticket/run/${RUN}?since=4&agent=${BOT}`)).body;
  assert.deepEqual([r.run.live, r.run.status, r.last], [false, "completed", 4]);
  assert.equal((await call(t, "GET", `/api/ticket/run/${ID}?agent=${BOT}`)).body.run, null); // sortie de la liste
  assert.equal("run" in (await call(t, "GET", `/api/ticket/run/${RUN}`)).body, false);
  assert.equal(calls.filter((c) => c[0] === "agent").length, 2);
  await assert.rejects(call(t, "GET", `/api/ticket/run/${RUN}?agent=--help`), { status: 400 });
  const broken = createTicket({ multica: fake({ "issue run-messages": [], "agent tasks": new Error("panne") }).multica, clean });
  assert.equal((await call(broken, "GET", `/api/ticket/run/${RUN}?agent=${BOT}`)).body.run, undefined); // on ne sait pas : rien de dit
});

test("ce qui n'a pas pu être lu est dit : messages, exécutions, début de la chronologie", async () => {
  const { multica } = fake({ "issue get": ISSUE, "issue comment": new Error("panne"), "issue runs": new Error("panne"), "issue timeline": Array.from({ length: 201 }, (_, k) => ({ type: "activity", action: "created", created_at: `${k}` })) });
  const t = createTicket({ multica, clean }), r = (await call(t, "GET", "/api/ticket/ABC-1")).body, l = (await call(t, "GET", "/api/ticket/ABC-1/timeline")).body;
  assert.deepEqual([r.commentsError, r.runsError, r.runs, r.comments], [true, true, [], []]);
  assert.deepEqual([l.timeline.length, l.timeline[0].at, l.cut], [200, "1", true]);
});

test("statuts permis : ceux du flux du projet, sinon ceux du flux par défaut", async () => {
  const flow = (...keys) => ({ is_default: true, steps: keys.map((status_key) => ({ status_key })) }), of = async (project_id, answers) => (await call(createTicket({ multica: fake({ "issue get": { id: ID, project_id }, ...answers }).multica, clean }), "GET", "/api/ticket/ABC-1/around")).body.allowed;
  assert.deepEqual(await of(ID, { "project workflow": { workflow: flow("todo", "done") } }), ["todo", "done"]);
  assert.deepEqual(await of(null, { "workflow list": [{ steps: [] }, flow("backlog")] }), ["backlog"]);
  assert.equal(await of(ID, { "project workflow": new Error("panne"), "workflow list": [flow("backlog")] }), null); // flux illisible : rien n'est caché
});

test("petits outils : signature retirée, liens des fichiers, mentions lues", () => {
  assert.deepEqual(unsigned("Oui"), { text: "Oui", here: false });
  assert.deepEqual(unsigned(`Oui${FOOTER}\n`), { text: "Oui", here: true });
  assert.equal(localLinks("a https://x/1 b", [{ id: "../x", url: "https://x/1" }]), "a https://x/1 b");
  assert.deepEqual(mentioned(`[@A](mention://agent/${BOT}) [B](mention://issue/${ID})`), [{ type: "agent", id: BOT }]);
});

test("démonstration : fils, image, sous-tickets, étapes qui avancent ; avec DEMO_WRITE, les réponses s'ajoutent", async () => {
  const cli = createDemoCli({ writable: true }), t = createTicket({ multica: cli, clean });
  const home = (await cli(["issue", "list", "--offset", "0", "--limit", "200"])).issues.find((i) => i.title === "Refaire la page d’accueil");
  const r = (await call(t, "GET", `/api/ticket/${home.identifier}`)).body, a = (await call(t, "GET", `/api/ticket/${home.id}/around`)).body;
  assert.ok(r.comments.some((c) => c.parent) && r.issue.files.length === 1 && a.children.length === 4 && a.flow.length);
  assert.ok(r.runs.find((x) => x.live)?.canGuide);
  assert.ok((await call(t, "GET", `/api/ticket/run/${r.runs[0].id}`)).body.steps.length > 10);
  await cli(["issue", "status", home.id, "done", "--no-start"]);
  assert.equal((await cli(["issue", "get", home.id])).status, "done");
  await assert.rejects(createDemoCli()(["issue", "status", home.id, "done"]), /Mode démonstration/);
});

test("démonstration avec écriture : ordre, propriété, lot, et une lecture qui ne change rien (#190)", async () => {
  const cli = createDemoCli({ writable: true }), all = async () => (await cli(["issue", "list", "--include-closed", "--offset", "0", "--limit", "200"])).issues;
  const get = (id) => cli(["issue", "get", id]), column = async (s) => (await all()).filter((i) => i.status === s).sort((a, b) => a.position - b.position).map((i) => i.id);
  const [a, b, c, d] = await column("backlog");
  await cli(["issue", "reorder", a, "--after", c]);
  assert.deepEqual((await column("backlog")).slice(0, 4), [b, c, a, d]);
  await cli(["issue", "reorder", d, "--before", b]);
  await cli(["issue", "reorder", c, "--top"]);
  assert.deepEqual((await column("backlog")).slice(0, 4), [c, d, b, a]);
  const canal = (await cli(["property", "list"])).find((p) => p.type === "select"), before = (await get(a)).updated_at;
  assert.ok(Array.isArray(await cli(["issue", "label", "list", a])) && Array.isArray(await cli(["issue", "property", "list", a])));
  assert.equal((await get(a)).updated_at, before, "lire ne change pas la date");
  await cli(["issue", "property", "set", a, `--name=${canal.id}`, "--value=b"]);
  assert.deepEqual((await cli(["issue", "property", "list", a])).map((p) => p.display), ["Lettre"], "l'identifiant du choix convient");
  await cli(["issue", "property", "set", a, `--name=${canal.id}`, "--value=Site"]);
  assert.equal((await get(a)).properties[canal.id], "a", "son nom aussi");
  const [label] = await cli(["label", "list"]), agent = (await cli(["agent", "list"]))[0].id;
  const r = await cli(["issue", "batch", "update", a, b, "--status", "todo", "--assignee-id", agent, "--priority", "urgent", "--add-label", label.id, "--no-start"]);
  assert.deepEqual(r.results.map((x) => x.outcome), ["updated", "updated"]);
  for (const id of [a, b]) {
    const i = await get(id);
    assert.deepEqual([i.status, i.assignee_id, i.priority, i.labels.filter((l) => l.id === label.id).length], ["todo", agent, "urgent", 1]);
  }
  assert.deepEqual((await column("todo")).slice(0, 2), [b, a], "arrivé en haut de sa colonne");
});
