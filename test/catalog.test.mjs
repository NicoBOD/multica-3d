import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashPassword, createActions } from "../actions.mjs";
import { createCatalog, readAppUrl } from "../catalog.mjs";
import { ACTIONS } from "../catalog-actions.mjs";
import { SAFE_POSITIONAL, buildArgs, checkField, checkParams, mark } from "../catalog-fields.mjs";
import { READS, SECTIONS, TERMINAL, WEB, safeUrl } from "../catalog-reads.mjs";
import { readOpenRead } from "../config.mjs";
import { createDemoCli } from "../demo.mjs";
import { markdown } from "../public/markdown.js";

const ID = "01a1622c-3a17-7af5-9556-c8ec07e77598";
const clean = (s) => String(s ?? "").replace(/\S+@\S+/g, "(email)");
const withTempFile = (text, fn) => fn(`/tmp/fichier-${text.length}`);

/** CLI factice : note les commandes et répond selon leurs deux premiers mots. */
function fakeCli(answers = {}) {
  const calls = [];
  const multica = async (args, options) => {
    calls.push(args);
    const r = answers[args.slice(0, 2).join(" ")];
    if (r instanceof Error) throw r;
    const out = typeof r === "function" ? r(args) : (r ?? {});
    return options?.json === false ? JSON.stringify(out) : out;
  };
  return { multica, calls };
}
const SAMPLE = {
  id: ID, issue: "ABC-12", slug: "todo", folder: "root", workflow: "default", handler: "none", limit: "3", day: "2026-12-24", color: "#2f7d50", email: "a@exemple.test", delay: "1h30m", cron: "0 9 * * 1-5", path: "references/a.md", url: "https://exemple.test/x", repo: "https://exemple.test/x", bool: true, int: 2, line: "choix",
  person: `agent:${ID}`, mark: mark([]), event: "comment.created", key: "machine-1", zone: "Europe/Paris", window: "23:00-08:00", actor: `agent:${ID}`, moment: "2026-12-24T09:00:00Z", emoji: "🌿", float: 1.5, folderPath: "/home/exemple/projet", definition: { display: { viewMode: "board" } }, config: "{\"cle\": 1}", upload: "0123456789abcdef0123456789abcdef",
};
// Les fichiers reçus : un jeton devient un chemin.
const STAGED = { use: (ids, fn) => fn(ids.map((t) => `/tmp/${t}/image.png`)) };
// Champs composés : le texte libre y a sa place, à l'intérieur du JSON ou après « identifiant= ».
const COMPOSED = {
  steps: (t) => [{ status_key: "todo", handler: `agent:${ID}`, instructions: t, next: "done" }], starters: (t) => [{ label: t.slice(0, 80), prompt: t }], args: (t) => [t], filters: (t) => [{ event: t, actions: t }],
  pairs: (t) => [{ property: ID, value: t }], mapping: () => [{ from: "todo", to: "done" }],
};
const valueOf = (f, free) => {
  if (COMPOSED[f.type]) return COMPOSED[f.type](free);
  const one = f.type === "enum" ? f.options[0][0] : ["text", "long", "line"].includes(f.type) ? free : f.name === "repo" && f.fixed ? mark(SAMPLE.repo) : SAMPLE[f.type];
  return f.list ? [one] : one;
};
/** Tous les remplissages utiles d'une action : un par choix qui fait apparaître d'autres champs. */
function paramSets(a, textOf) {
  const control = new Set(a.fields.map((f) => f.only?.field).filter(Boolean));
  const grow = (k, params) => {
    const f = a.fields[k];
    if (!f) return [params];
    if (f.only && !f.only.in.includes(params[f.only.field] ?? null)) return grow(k + 1, params);
    if (!control.has(f.name)) return grow(k + 1, { ...params, [f.name]: valueOf(f, textOf(f)) });
    const all = f.type === "bool" ? [true, false] : f.options.map(([v]) => v);
    return [...all, ...(f.required ? [] : [undefined])].flatMap((v) => grow(k + 1, v === undefined ? params : { ...params, [f.name]: v }));
  };
  // Deux champs qui s'excluent (« check ») : un essai avec chacun.
  return grow(0, {}).flatMap((p) => {
    const pair = [["assignee", "unassign"], ["expires", "expiresAt"]].find(([x, y]) => x in p && y in p);
    return pair ? pair.map((gone) => Object.fromEntries(Object.entries(p).filter(([k]) => k !== gone))) : [p];
  });
}
const flagsOf = (t) => (typeof t === "string" ? [t] : [t.flag, t.clear, ...(t.split ?? []), ...Object.values(t.byType ?? {}), ...Object.values(t.choose ?? {}).flat()]).filter((x) => String(x).startsWith("--")).map((x) => x.split("=")[0]);
// Ce que lisent les actions qui vérifient l'état juste avant d'écrire.
const BEFORE = { "property list": [{ id: ID, name: "P", config: { options: [] } }], "workflow get": { id: ID, steps: [] }, "repo list": [{ url: SAMPLE.repo }], "agent list": [{ id: ID, name: "Camille" }], "workspace member": [] };
const BATCH = { "issue batch": { updated: 1, results: [{ issue_id: ID, identifier: "ABC-12", outcome: "updated" }] }, "issue delete": { id: ID, deleted: true } };

test("menus : chaque lecture et chaque action citée existe", () => {
  const used = new Set();
  for (const s of SECTIONS) {
    assert.ok(s.label && s.icon && s.what && s.group, s.id);
    for (const r of [s.list, ...[...(s.tabs ?? []), ...(s.pages ?? [])].map((t) => t.read)].filter(Boolean)) {
      assert.ok(READS[r], `lecture ${r}`);
      used.add(r);
    }
    for (const a of s.create ?? []) assert.ok(ACTIONS[a] || a === "new-schedule", `action ${a}`);
  }
  assert.deepEqual(Object.keys(READS).filter((r) => !used.has(r)), ["issue-wakeup-runs", "doc-version"]); // ouvertes depuis une ligne
  assert.ok(TERMINAL.every((t) => t.commands.length && t.why));
  assert.ok(WEB.every((t) => t.label && t.what));
  for (const [name, a] of Object.entries(ACTIONS)) {
    for (const [k, f] of a.fields.entries()) {
      assert.ok(f.fixed || f.label, `${name} : ${f.name} sans nom`);
      if (f.only) assert.ok(a.fields.slice(0, k).some((x) => x.name === f.only.field), `${name} : ${f.name} dépend d'un champ placé après`);
    }
  }
});

test("liste autorisée : chaque modèle n'emploie que ses champs, sans texte libre sans protection", () => {
  const templates = [
    ...Object.entries(ACTIONS).flatMap(([k, a]) => [[k, a.args, a.fields], ...(a.first ? [[`${k} (avant)`, a.first.args, a.fields]] : []), ...(a.then ? [[`${k} (après)`, a.then.args, [...a.fields, { name: "id", type: "id" }]]] : []), ...(a.typed?.args ? [[`${k} (nom)`, a.typed.args, a.fields]] : [])]),
    ...Object.entries(READS).flatMap(([k, r]) => {
      if (r.more) assert.deepEqual(r.more({ issue: { parent_issue_id: "--all" } }), {}); // un identifiant venu de Multica est contrôlé aussi
      const full = Object.fromEntries((r.params ?? []).map((f) => [f.name, valueOf(f, "texte")]));
      const calls = typeof r.calls === "function" ? { ...r.calls(full), ...r.calls({}) } : r.calls;
      return Object.values(calls).map((t) => [k, t, r.params ?? []]);
    }),
  ];
  for (const [name, args, fields] of templates) {
    const byName = new Map(fields.map((f) => [f.name, f]));
    for (const t of args) {
      const field = typeof t === "string" ? /^\{(\w+)(?:\.\.\.)?\}$/.exec(t)?.[1] : (t.field ?? t.tail);
      if (!field) continue;
      assert.ok(byName.has(field), `${name} : champ ${field} non déclaré`);
      if (typeof t === "string") assert.ok(SAFE_POSITIONAL.has(byName.get(field).type), `${name} : ${field} en position libre`);
      if (t.value) assert.ok(byName.has(t.value), `${name} : champ ${t.value} non déclaré`);
      for (const flag of flagsOf(t)) assert.match(flag, /^--[a-z-]+$/);
    }
    assert.ok(!args.some((t) => typeof t === "string" && /env|show-secrets|daemon|login|token/.test(t)), name);
  }
});

test("injection : un texte tapé ne devient jamais une option ni une commande", async () => {
  const nasty = "--yes --custom-env={} ; $(id) `id` \u0000 --output=/etc/passwd";
  for (const [name, a] of Object.entries(ACTIONS)) {
    if (a.download) continue; // écrit un vrai fichier, testé plus bas
    const named = { id: ID, name: "Nom", title: "Nom", identifier: "Nom" };
    const key = a.typed?.args?.slice(0, 2).join(" ");
    const { multica, calls } = fakeCli({ ...BATCH, ...BEFORE, [key]: a.typed?.args?.at(-1) === "list" ? [named] : named });
    const c = createCatalog({ multica, clean, files: STAGED });
    for (const params of paramSets(a, (f) => (f.max && f.max < nasty.length ? "--yes" : nasty))) {
      await c.act(name, { params, confirmed: true, typedName: a.typed?.phrase ? "supprimer 1 ticket" : "Nom" }, withTempFile);
      const args = calls.at(-1);
      const flags = new Set(["--allow-external-file", "--output", ...a.args.flatMap(flagsOf)]);
      const end = args.indexOf("--") < 0 ? args.length : args.indexOf("--");
      for (const x of args.slice(0, end)) if (x.startsWith("-")) assert.ok(flags.has(x.split("=")[0]), `${name} : ${x}`);
      assert.ok(args.length - end <= 2, name);
      assert.ok(!args.some((x) => x.includes("\u0000")), name);
    }
  }
});

test("champs : identifiants, tickets, adresses et champs inconnus sont contrôlés", () => {
  const f = (type, more) => [{ name: "x", label: "X", type, ...more }];
  for (const [type, value] of [["id", "--all"], ["id", "-0000000"], ["issue", "ABC"], ["slug", "-x"], ["url", "javascript:alert(1)"], ["url", "https://moi:secret@exemple.test"], ["repo", "--upload-pack=x"], ["path", "../../etc/passwd"], ["path", "/etc/passwd"], ["cron", "0 9 * *"], ["delay", "2 lunes"], ["color", "rouge"], ["day", "2026-13-01"], ["email", "-a@b.fr"], ["limit", "-1"], ["bool", "peut-être"], ["person", "agent:--all"], ["actor", ID], ["actor", `robot:${ID}`], ["key", "--x"], ["zone", "--utc"], ["moment", "demain"], ["emoji", "abc"], ["emoji", "--x"], ["float", "1e99"], ["folderPath", "projet"], ["folderPath", "/home/../etc"], ["config", "[1]"], ["config", "{"], ["pairs", [{ property: "--x", value: "1" }]], ["mapping", [{ from: "a", to: "--b" }]]]) {
    assert.throws(() => checkParams(f(type), { x: value }), { status: 400 }, `${type} ${value}`);
  }
  assert.throws(() => checkParams(f("text", { required: true }), {}), /X : à remplir/);
  assert.throws(() => checkParams(f("text"), { x: "ok", y: "1" }), /champ inattendu/);
  assert.deepEqual(checkParams(f("issue"), { x: "abc-12" }), { x: "ABC-12" });
  assert.deepEqual(checkParams(f("text"), { x: "" }), {}); // vide = pas fourni
  assert.deepEqual(checkParams(f("text", { clearable: true }), { x: "" }), { x: "" });
  assert.deepEqual(buildArgs(["a", "{x}"], { x: "ABC-12" }).args, ["a", "ABC-12"]);
});

test("recherche : le texte part après « -- »", async () => {
  const { multica, calls } = fakeCli({ "issue search": { issues: [] } });
  await createCatalog({ multica, clean }).read("issues", { q: "--help" });
  const args = calls.find((a) => a[1] === "search");
  assert.deepEqual(args.slice(-3), ["--output=json", "--", "--help"]);
});

test("suppression définitive : confirmation et nom exact, vérifiés par le serveur", async () => {
  const { multica, calls } = fakeCli({ "label get": { id: ID, name: "Site web" } });
  const c = createCatalog({ multica, clean });
  const go = (body) => c.act("label-delete", { params: { id: ID }, ...body }, withTempFile);
  await assert.rejects(go({}), /Il faut confirmer/);
  await assert.rejects(go({ confirmed: true }), /nom tapé ne correspond pas/);
  await assert.rejects(go({ confirmed: true, typedName: "site" }), /nom tapé ne correspond pas/);
  assert.ok(!calls.some((a) => a[1] === "delete"));
  await go({ confirmed: true, typedName: " Site web " });
  assert.deepEqual(calls.at(-1), ["label", "delete", ID]);

  const m = fakeCli({ "runtime list": [{ id: ID, name: "Claude (PC)", custom_name: "Atelier" }] });
  const other = createCatalog({ multica: m.multica, clean });
  await assert.rejects(other.act("runtime-delete", { params: { id: ID }, confirmed: true, typedName: "Claude (PC)" }, withTempFile), /ne correspond pas/);
  await other.act("runtime-delete", { params: { id: ID }, confirmed: true, typedName: "Atelier" }, withTempFile);
  assert.deepEqual(m.calls.at(-1), ["runtime", "delete", ID]);
});

test("toute action destructrice demande une confirmation", () => {
  for (const [name, a] of Object.entries(ACTIONS)) {
    const words = a.args.filter((t) => typeof t === "string");
    if (words.some((w) => /^(delete|archive|trigger-delete|trigger-rotate-url|remove)$/.test(w)) && !/label-remove|subscriber-remove/.test(name)) assert.ok(a.confirm, name);
    if (words[1] === "delete" || words[0] === "autopilot" && words[1] === "delete") assert.ok(a.typed, name);
  }
});

test("modifier : au moins un champ, et la réponse brute n'est jamais renvoyée", async () => {
  const { multica } = fakeCli({ "autopilot trigger-rotate-url": { id: ID, webhook_url: "https://secret.exemple.test/abc" } });
  const c = createCatalog({ multica, clean });
  await assert.rejects(c.act("project-edit", { params: { id: ID } }, withTempFile), /Rien à modifier/);
  assert.deepEqual(await c.act("schedule-trigger-rotate", { params: { id: ID, trigger: ID }, confirmed: true }, withTempFile), { ok: true, id: ID });
});

test("secrets : ni variables, ni webhook, ni configuration MCP, ni e-mail, ni mot de passe d'adresse", async () => {
  const S = "SECRET-QUI-NE-SORT-PAS";
  const { multica } = fakeCli({
    "agent get": { id: ID, name: "A", description: `écrire à ${S}@exemple.test`, custom_env: { CLE: S }, custom_env_key_count: 1, mcp_config: { url: S }, custom_args: [S], runtime_config: { k: S } },
    "agent mcp": [{ id: ID, name: "outil", enabled: true, config: { token: S }, url: S }],
    "workspace mcp": [{ id: ID, name: "outil", config: S, url: S }],
    "autopilot trigger-list": { triggers: [{ id: ID, kind: "webhook", enabled: true, webhook_url: S, webhook_path: S, webhook_token: S, signing_secret_hint: S }] },
    "autopilot deliveries": { deliveries: [{ id: ID, event: "push", headers: { a: S }, payload: S, status: "ok" }] },
    "workspace member": [{ id: ID, user_id: ID, name: "Camille", email: `${S}@exemple.test`, role: "owner", created_at: "2026-01-01" }],
    "user profile": { id: ID, name: "Camille", email: `${S}@exemple.test`, git_email: `${S}@exemple.test` },
    "repo list": [{ url: `https://moi:${S}@exemple.test/a/b`, description: "" }],
    "project resource": [{ id: ID, resource_type: "github_repo", resource_ref: { url: `https://${S}@exemple.test/a/b` } }],
    "runtime list": [{ id: ID, name: "PC", daemon_id: S, device_info: S, launch_header: S, metadata: { version: "1", token: S } }],
  });
  const c = createCatalog({ multica, clean });
  for (const read of ["agent", "agent-mcp", "mcp-library", "schedule-triggers", "schedule-deliveries", "members", "profile", "repos", "project-resources", "machines", "machine"]) {
    const params = READS[read].params?.some((p) => p.name === "id") ? { id: ID } : {};
    for (const canAct of [false, true]) {
      const view = await c.read(read, params, { canAct });
      if (canAct) delete view.values; // le texte exact, réservé à la personne connectée qui le modifie
      assert.ok(!JSON.stringify(view).includes(S), `${read} (connecté : ${canAct})`);
    }
    assert.ok(!JSON.stringify(await c.read(read, params)).includes('"values"'), read);
  }
  assert.equal(safeUrl("https://a:b@x.test/r"), "https://x.test/r");
});

test("démonstration : chaque menu, chaque onglet et chaque choix a des données", async () => {
  const c = createCatalog({ multica: createDemoCli(), clean });
  const empty = new Set(["issue-questions", "schedule-deliveries", "skill-files", "skill-labels", "doc-comments"]);
  for (const s of SECTIONS.filter((x) => !x.terminal && !x.web)) {
    for (const p of s.pages ?? []) assert.ok((await c.read(p.read, {})).blocks.length, p.read);
    if (!s.list) continue;
    const { rows } = await c.read(s.list, {}, { canAct: true });
    assert.ok(rows.length, s.id);
    for (const r of rows) assert.ok(r.title && (r.inline || s.tabs), `${s.id} : ${r.title}`);
    for (const t of (s.tabs ?? []).filter((x) => x.read)) {
      const view = await c.read(t.read, { id: rows.find((r) => !r.inline).id }); // un dossier porte sa fiche dans la liste
      assert.ok(view.blocks.length, t.read);
      const items = view.blocks.flatMap((b) => b.items ?? []);
      if (!empty.has(t.read)) assert.ok(items.length || view.blocks.some((b) => b.text), `${t.read} vide`);
      for (const d of [...(view.do ?? []), ...items.flatMap((i) => i.do ?? [])]) {
        if (d.read) {
          assert.ok((await c.read(d.read.read, d.read.with)).blocks.length, d.read.read);
          continue;
        }
        const a = ACTIONS[d.action];
        assert.ok(a, d.action);
        for (const f of a.fields.filter((x) => x.fixed && x.required)) assert.ok(d.with?.[f.name] !== undefined, `${t.read} → ${d.action} : ${f.name}`);
      }
    }
  }
  const out = {};
  const send = (_r, status, body) => Object.assign(out, { status, body });
  const lists = new Set(Object.values(ACTIONS).flatMap((a) => a.fields.flatMap((f) => [f.ref, ...(f.cols ?? []).map((x) => x.ref)])).filter(Boolean));
  lists.delete("computers"); // testé avec une machine à deux moteurs, plus bas
  for (const kind of lists) {
    await c.handle({ method: "GET" }, {}, `/api/catalog/options/${kind}`, new URL("http://x"), { send, access: {} });
    assert.ok(out.body.options.length && out.body.options.every((o) => o.value && o.label), kind);
  }
});

test("démonstration : toutes les actions sont refusées", async () => {
  const c = createCatalog({ multica: createDemoCli(), clean, files: STAGED });
  for (const [name, a] of Object.entries(ACTIONS)) {
    if (a.typed || (a.before && !name.startsWith("project-"))) continue; // arrêtées avant : le nom ou l'état ne correspond pas
    for (const params of paramSets(a, () => "Texte")) {
      if (params.lead) params.lead = `agent:${(await createDemoCli()(["agent", "list"]))[0].id}`;
      await assert.rejects(c.act(name, { params, confirmed: true }, withTempFile), /Mode démonstration/, name);
    }
  }
  // Avec les empreintes de la fiche, on arrive bien jusqu'à la commande.
  const at = async (read, input, action) => {
    const v = await c.read(read, input, { canAct: true });
    return [...(v.do ?? []), ...(v.rows ?? []).flatMap((r) => r.inline?.do ?? [])].find((d) => d.action === action).with;
  };
  const flow = (await c.read("workflows", {})).rows[0].id;
  for (const [name, params] of [["property-edit", { ...(await at("properties", {}, "property-edit")), name: "Neuf" }], ["workflow-steps", { ...(await at("workflow", { id: flow }, "workflow-steps")), steps: [{ status_key: "todo" }] }], ["repo-paths", { ...(await at("repos", {}, "repo-paths")), paths: ["a"] }], ["repo-remove", await at("repos", {}, "repo-remove")]]) {
    await assert.rejects(c.act(name, { params, confirmed: true }, withTempFile), /Mode démonstration/, name);
  }
});

// ---------- champs composés, plusieurs tickets, fichiers ----------

/** Lance une action et rend sa commande. */
async function commandOf(name, params, answers = {}) {
  const { multica, calls } = fakeCli({ ...BATCH, ...answers });
  const files = [];
  const result = await createCatalog({ multica, clean }).act(name, { params, confirmed: true }, (text, fn) => (files.push(text), fn("/tmp/f")));
  return { args: calls.at(-1), calls, files, result };
}

test("champs liés : un champ sans son choix est refusé, les options suivent le choix", async () => {
  await assert.rejects(commandOf("agent-edit", { id: ID, people: [ID] }), /ne va pas avec le choix/);
  await assert.rejects(commandOf("agent-edit", { id: ID, access: "members" }), /Membres autorisés : à remplir/);
  assert.deepEqual((await commandOf("agent-edit", { id: ID, access: "members", people: [ID] })).args, ["agent", "update", ID, "--permission-mode=public_to", `--public-to-member=${ID}`]);
  assert.deepEqual((await commandOf("agent-edit", { id: ID, access: "workspace" })).args, ["agent", "update", ID, "--permission-mode=public_to", "--public-to-workspace"]);
  assert.deepEqual((await commandOf("quick-edit", { id: ID, target: `squad:${ID}` })).args, ["quick-action", "update", ID, `--squad=${ID}`]);
  const wake = { id: "ABC-1", kind: "until", agent: ID, instruction: "Va voir", condition: "property", untilProperty: ID, untilValue: "Site" };
  assert.deepEqual((await commandOf("wakeup-new", wake)).args, ["issue", "wakeup", "create", "ABC-1", "--kind=event", `--agent-id=${ID}`, `--until-property=${ID}=Site`, "--instruction=Va voir"]);
  await assert.rejects(commandOf("wakeup-new", { ...wake, at: "2026-12-24T09:00:00Z" }), /Le : ne va pas/);
  await assert.rejects(commandOf("wakeup-new", { ...wake, expires: "2h", expiresAt: "2026-12-24T09:00:00Z" }), /pas les deux/);
});

test("champs vidés : chaque commande reçoit l'option qui convient", async () => {
  assert.deepEqual((await commandOf("quick-edit", { id: ID, target: "" })).args.slice(3), ["--clear-target"]);
  assert.deepEqual((await commandOf("schedule-edit", { id: ID, subscribers: [], project: "" })).args.slice(3), ["--project=", "--clear-subscribers"]);
  assert.deepEqual((await commandOf("schedule-trigger-edit", { id: ID, trigger: ID, kind: "webhook", filters: [] })).args.slice(4), ["--clear-event-filters"]);
  assert.deepEqual((await commandOf("repo-paths", { repo: mark(SAMPLE.repo), paths: [] }, BEFORE)).args.slice(2), ["--url=https://exemple.test/x", "--clear-sparse-paths"]);
  assert.deepEqual((await commandOf("agent-edit", { id: ID, starters: [], extra: [], config: "" })).args.slice(3), ["--conversation-starters=[]", "--custom-args=[]", "--runtime-config={}"]);
  assert.deepEqual((await commandOf("view-edit", { id: ID, statuses: [], labels: [] })).args.slice(3), ["--status=", "--label="]);
  assert.deepEqual((await commandOf("workflow-handoff", { id: ID, status: "todo", route: false })).args.slice(5), ["--route-by-instructions=false"]);
});

test("ticket : vider le projet ou l'échéance passe par la commande groupée", async () => {
  const only = await commandOf("issue-edit", { id: ID, due: "" });
  assert.deepEqual([only.calls, only.result], [[["issue", "batch", "update", ID, "--due-date="]], { ok: true, id: ID }]);
  const both = await commandOf("issue-edit", { id: ID, project: "", title: "Neuf" });
  assert.deepEqual(both.calls, [["issue", "batch", "update", ID, "--project="], ["issue", "update", ID, "--title=Neuf"]]);
  const refused = { "issue batch": { updated: 0, results: [{ issue_id: ID, outcome: "skipped", code: "forbidden", message: "Projet archivé" }] } };
  await assert.rejects(commandOf("issue-edit", { id: ID, due: "", title: "Neuf" }, refused), /Projet archivé/);
});

test("plusieurs tickets : une valeur par ticket, et le détail même si la commande finit en erreur", async () => {
  const ids = ["ABC-1", "abc-1", "ABC-2"];
  const { args } = await commandOf("issues-batch-update", { ids, status: "todo", assignee: `agent:${ID}`, project: "", addLabels: [ID], noStart: true });
  assert.deepEqual(args, ["issue", "batch", "update", "ABC-1", "ABC-2", "--status=todo", `--assignee-id=${ID}`, "--project=", `--add-label=${ID}`, "--no-start"]);
  await assert.rejects(commandOf("issues-batch-update", { ids, noStart: true }), /Rien à modifier/);
  await assert.rejects(commandOf("issues-batch-update", { ids: [], status: "todo" }), /Tickets : à remplir/);
  await assert.rejects(commandOf("issues-batch-update", { ids: ["--all"], status: "todo" }), { status: 400 });
  await assert.rejects(commandOf("issues-batch-update", { ids: Array.from({ length: 201 }, (_, k) => `ABC-${k + 1}`), status: "todo" }), /200 éléments/);
  const stdout = JSON.stringify({ updated: 1, results: [{ issue_id: ID, identifier: "ABC-1", outcome: "updated" }, { issue_id: ID, identifier: "ABC-2", outcome: "skipped", message: "absent du flux, voir a@exemple.test" }] });
  const { result } = await commandOf("issues-batch-update", { ids, status: "todo" }, { "issue batch": Object.assign(new Error("exit 1"), { stdout }) });
  assert.deepEqual([result.updated, result.skipped], [1, [{ identifier: "ABC-2", reason: "absent du flux, voir (email)" }]]);
  await assert.rejects(commandOf("issues-batch-update", { ids, status: "todo" }, { "issue batch": new Error("réseau coupé") }), /réseau coupé/);
});

test("supprimer plusieurs tickets : la phrase dit combien", async () => {
  const { multica, calls } = fakeCli({ "issue delete": Object.assign(new Error("exit 1"), { stdout: JSON.stringify({ ids: ["ABC-1"], deleted: false, deleted_count: 1 }) }) });
  const go = (typedName) => createCatalog({ multica, clean }).act("issues-batch-delete", { params: { ids: ["ABC-1", "ABC-2"] }, confirmed: true, typedName }, withTempFile);
  await assert.rejects(go("supprimer 1 ticket"), /phrase tapée ne correspond pas/);
  assert.equal(calls.length, 0);
  const r = await go("supprimer 2 tickets");
  assert.deepEqual([calls[0], r.updated, r.missing], [["issue", "delete", "ABC-1", "ABC-2", "--yes"], 1, 1]);
});

test("flux, vues et filtres : le JSON est relu clé par clé", async () => {
  const steps = [{ status_key: "todo", handler: `agent:${ID}`, instructions: "Lis tout.", next: "relecture" }, { status_key: "relecture", handler: `squad:${ID}`, route: true }];
  const flow = await commandOf("workflow-steps", { id: ID, seen: mark([]), steps, map: [{ from: "ancien", to: "todo" }] }, BEFORE);
  assert.deepEqual(flow.args, ["workflow", "update", ID, "--steps-file=/tmp/f", "--map=ancien=todo"]);
  assert.deepEqual(JSON.parse(flow.files[0]), [{ status_key: "todo", handler: { type: "agent", id: ID }, instructions: "Lis tout.", next_status_key: "relecture" }, { status_key: "relecture", handler: { type: "squad", id: ID }, route_by_instructions: true }]);
  for (const [bad, why] of [[[steps[0], steps[0]], /déjà dans le flux/], [[{ ...steps[0], next: "ailleurs" }], /l’étape 1, « À faire », envoie ensuite vers « ailleurs », qui n’est pas une étape/], [[{ ...steps[0], secret: 1 }], /pas prévu/], [[{ status_key: "todo", handler: "none", route: true }], /choisir la suite/]]) {
    await assert.rejects(commandOf("workflow-steps", { id: ID, steps: bad }), why);
  }
  const definition = { query: { statusFilters: ["todo"], assigneeFilters: [{ type: "agent", id: ID }], projectFilters: [ID] }, display: { viewMode: "board", grouping: `property:${ID}`, cardProperties: { labels: true } } };
  const view = await commandOf("view-create", { name: "Mon tableau", definition });
  assert.deepEqual(view.args, ["view", "create", "--name=Mon tableau", "--definition-file=/tmp/f"]);
  assert.deepEqual(JSON.parse(view.files[0]), { definition_version: 1, ...definition });
  assert.deepEqual((await commandOf("view-definition", { id: ID, definition: { ...definition, revision: 3 } })).args, ["view", "update", ID, "--definition-file=/tmp/f"]);
  for (const bad of [{}, { query: { autre: 1 } }, { query: { statusFilters: ["--x"] } }, { display: { viewMode: "3d" } }, { definition_version: 9 }, { query: { assigneeFilters: [{ type: "agent", id: ID, secret: 1 }] } }, "texte"]) {
    await assert.rejects(commandOf("view-create", { name: "V", definition: bad }), { status: 400 }, JSON.stringify(bad));
  }
  const hook = await commandOf("schedule-trigger-edit", { id: ID, trigger: ID, kind: "webhook", filters: [{ event: "push", actions: "a, b", conditions: [{ path: "ref", op: "equals", value: "main" }] }] });
  assert.deepEqual(JSON.parse(hook.files[0]), [{ event: "push", actions: ["a", "b"], conditions: [{ path: "ref", op: "equals", value: "main" }] }]);
});

test("équipe exportée : le fichier est rendu au navigateur, puis effacé", async () => {
  const dir = await mkdtemp(join(tmpdir(), "essai-"));
  const multica = async (args) => writeFile(args.find((x) => x.startsWith("--out=")).slice(6), "paquet");
  const { file } = await createCatalog({ multica, clean }).act("squad-export", { params: { id: ID }, confirmed: true }, (_t, fn) => fn(join(dir, "f.md")));
  assert.deepEqual([file.name, Buffer.from(file.data, "base64").toString()], ["equipe.squad", "paquet"]);
  await rm(dir, { recursive: true });
});

test("ordinateurs : réservés à la personne connectée, un seul choix par machine", async () => {
  const runtimes = [{ id: ID, name: "Claude (PC)", daemon_id: "pc-1" }, { id: ID, name: "Codex (PC)", daemon_id: "pc-1" }, { id: ID, name: "Nuage" }];
  const c = createCatalog({ multica: fakeCli({ "runtime list": runtimes }).multica, clean });
  let body;
  const ask = (access) => c.handle({ method: "GET" }, {}, "/api/catalog/options/computers", new URL("http://x"), { send: (_r, _s, b) => (body = b), access });
  await assert.rejects(ask({ canRead: true, canAct: false }), { status: 403 });
  await ask({ canRead: true, canAct: true });
  assert.deepEqual(body.options, [{ value: "pc-1", label: "Claude (PC), Codex (PC)" }]);
});

test("texte masqué : le champ est verrouillé au lieu de renvoyer le texte masqué", async () => {
  const answers = { "agent get": { id: ID, name: "A", custom_args: ["--moi=a@exemple.test"], runtime_config: { mode: "simple" } } };
  const view = await createCatalog({ multica: fakeCli(answers).multica, clean }).read("agent", { id: ID }, { canAct: true });
  assert.deepEqual([Object.keys(view.locked), "extra" in view.values, JSON.parse(view.values.config)], [["extra"], false, { mode: "simple" }]);
});

// ---------- ce qu'un formulaire ne doit pas perdre ----------

const read = (name, params, answers) => createCatalog({ multica: fakeCli(answers).multica, clean }).read(name, params, { canAct: true });

test("propriété : un choix retiré ou renommé demande une confirmation qui le nomme", async () => {
  const property = { id: ID, name: "Niveau", type: "select", config: { options: [{ id: "a", name: "Urgent", color: "#b2432d" }, { id: "b", name: "Normal" }] } };
  const answers = { "property list": [property] };
  const [d] = (await read("properties", {}, answers)).rows[0].inline.do;
  const go = async (body, now = answers) => {
    const { multica, calls } = fakeCli(now);
    const r = await createCatalog({ multica, clean }).act("property-edit", { ...body, params: { ...d.with, ...body.params } }, withTempFile);
    return { r, wrote: calls.filter((a) => a[1] === "update") };
  };
  const renamed = await go({ params: { options: ["Très urgent:#b2432d", "Normal"] } });
  assert.equal(renamed.r.ok, false);
  assert.match(renamed.r.ask, /« Urgent » n’existera plus/);
  assert.deepEqual(renamed.wrote, []);
  assert.match((await go({ params: { options: ["Autre"] } })).r.ask, /« Urgent », « Normal »/);
  assert.equal((await go({ params: { options: ["Très urgent:#b2432d", "Normal"] }, confirmed: true })).wrote.length, 1);
  // Changer une couleur, l'ordre ou ajouter un choix ne perd rien.
  assert.deepEqual((await go({ params: { options: ["Normal", "Urgent:#000000", "Bas"] } })).wrote[0].slice(3), ["--option=Normal", "--option=Urgent:#000000", "--option=Bas"]);
  // Quelqu'un a ajouté un choix entre-temps : la liste d'ici l'effacerait.
  const later = { "property list": [{ ...property, config: { options: [...property.config.options, { id: "c", name: "Bas" }] } }] };
  await assert.rejects(go({ params: { options: ["Urgent:#b2432d", "Normal"] }, confirmed: true }, later), { status: 409 });
  assert.equal((await go({ params: { name: "Priorité" } }, later)).wrote.length, 1); // le nom seul ne touche pas aux choix
  const odd = { ...property, config: { options: [{ name: "Gris", color: "gray" }] } };
  assert.ok((await read("properties", {}, { "property list": [odd] })).rows[0].inline.locked.options);
});

test("flux : les étapes ne sont remplacées que si elles n'ont pas changé depuis", async () => {
  const flow = { id: ID, name: "F", steps: [{ status_key: "todo", handler: { type: "none" } }, { status_key: "done", handler: { type: "agent", id: ID } }] };
  const d = (await read("workflow", { id: ID }, { "workflow get": flow })).do.find((x) => x.action === "workflow-steps");
  const params = { ...d.with, steps: [{ status_key: "todo" }] };
  assert.equal((await commandOf("workflow-steps", params, { "workflow get": flow })).args[1], "update");
  const other = { ...flow, steps: [flow.steps[0], { ...flow.steps[1], instructions: "Nouvelle consigne" }] };
  await assert.rejects(commandOf("workflow-steps", params, { "workflow get": other }), /Les étapes de ce flux ont changé/);
  await assert.rejects(commandOf("workflow-steps", { id: ID, steps: [{ status_key: "todo" }] }, { "workflow get": flow }), { status: 409 });
  // Le message nomme l'étape et le statut comme à l'écran.
  const names = { "workflow get": flow, "issue-status list": [{ key: "todo", name: "À faire" }, { key: "relecture", name: "Relecture" }] };
  await assert.rejects(commandOf("workflow-steps", { ...params, steps: [{ status_key: "todo", next: "relecture" }] }, names), /l’étape 1, « À faire », envoie ensuite vers « Relecture », qui n’est pas une étape du flux/);
});

test("agent : des options que le champ changerait ne s'y modifient pas", async () => {
  const locked = async (custom_args) => (await read("agent", { id: ID }, { "agent get": { id: ID, name: "A", custom_args } }));
  for (const odd of [["--texte", "ligne 1\nligne 2"], ["--vide", ""], [" --espace"], ["fin "]]) {
    const v = await locked(odd);
    assert.ok(v.locked.extra && !("extra" in v.values), JSON.stringify(odd));
  }
  assert.deepEqual((await locked(["--modele", "a b"])).values.extra, ["--modele", "a b"]);
});

test("dépôts : l'adresse exacte est retrouvée par le serveur et ne sort pas", async () => {
  const urls = ["https://monorg@exemple.test/p/_git/site", "https://autre:MOT-DE-PASSE@exemple.test/p/_git/site", "ssh://git@exemple.test/a/b.git"];
  const answers = { "repo list": urls.map((url) => ({ url })) };
  const { rows } = await read("repos", {}, answers);
  assert.ok(!/monorg|MOT-DE-PASSE|git@/.test(JSON.stringify(rows)));
  assert.equal(new Set(rows.map((r) => r.id)).size, 3);
  for (const [k, url] of urls.entries()) {
    const { repo } = rows[k].inline.do[0].with;
    assert.deepEqual((await commandOf("repo-paths", { repo, paths: [".github", "@app/été"] }, answers)).args, ["repo", "add", `--url=${url}`, "--sparse-paths=.github,@app/été"]);
    assert.deepEqual((await commandOf("repo-remove", { repo }, answers)).args, ["repo", "remove", `--url=${url}`]);
  }
  await assert.rejects(commandOf("repo-remove", { repo: rows[0].inline.do[0].with.repo }, { "repo list": [] }), { status: 409 });
  assert.equal((await createCatalog({ multica: fakeCli(answers).multica, clean }).read("repos", {})).rows[0].inline.do[0].with.repo, undefined); // sans droit d'agir
});

test("vue : un filtre inversé s'écrit « Sauf » et se change depuis le tableau", async () => {
  const answers = (query) => ({ "view get": { id: ID, name: "Ouverts", query, display: { viewMode: "list" } }, "view issues": { issues: [] } });
  const v = await read("view", { id: ID }, answers({ statusFilters: ["done"], priorityFilters: ["high"], labelFilters: [ID], negatedFilters: ["status", "label", "dueDate"] }));
  const fact = (label) => v.blocks[0].items.find((x) => x.label === label).value;
  assert.deepEqual([fact("Statuts"), fact("Priorités")], [{ prefix: "Sauf : ", list: [{ status: "done" }] }, { list: [{ priority: "high" }] }]);
  assert.deepEqual([Object.keys(v.locked), "statuses" in v.values, v.values.priorities, v.values.due], [["statuses", "labels"], false, ["high"], []]);
  const plain = await read("view", { id: ID }, answers({ statusFilters: ["done"], negatedFilters: [] }));
  assert.deepEqual([plain.locked, plain.values.statuses], [{}, ["done"]]);
});

test("vue : combinaisons impossibles arrêtées en français, vue changée entre-temps expliquée", async () => {
  await assert.rejects(commandOf("view-create", { name: "V", scope: "my", relation: ["assigned"] }), /Seulement les tickets : ne va pas/);
  await assert.rejects(commandOf("view-create", { name: "V", scope: "my", variant: "agents" }), /Partie : ne va pas/);
  await assert.rejects(commandOf("view-create", { name: "V", scope: "workspace", mine: "created" }), /Partie : ne va pas/);
  await assert.rejects(commandOf("view-create", { name: "V", sort: "position", grouping: "assignee" }), /colonnes selon le statut/);
  assert.deepEqual((await commandOf("view-create", { name: "V", scope: "my", mine: "created", sort: "position" })).args.slice(3), ["--scope=my", "--sort=position", "--scope-variant=created"]);
  const refused = (stderr) => ({ "view update": Object.assign(new Error("exit 1"), { stderr }) });
  const params = { id: ID, definition: { display: { viewMode: "board" }, revision: 3 } };
  await assert.rejects(commandOf("view-definition", params, refused("Error: the view changed after the export")), { status: 409, message: /Cette vue a changé dans Multica entre-temps : recharge-la/ });
  await assert.rejects(commandOf("view-definition", params, refused("Error: forbidden")), { stderr: "Error: forbidden" });
});

test("réveil : enregistrer sans rien changer ne perd rien", async () => {
  const wake = { id: ID, agent_id: ID, instruction: "Va voir", enabled: true, mode: "continuous", max_fires: 7 };
  const again = async (w) => {
    const row = (await read("issue-wakeups", { id: ID }, { "issue wakeup": [{ ...wake, ...w }] })).blocks[0].items[0];
    const d = row.do.find((x) => x.action === "wakeup-edit"), kept = { ...d.with };
    for (const f of ACTIONS["wakeup-edit"].fields) {
      if (f.fixed || (f.only && !f.only.in.includes(kept[f.only.field] ?? null))) continue;
      const v = row.values[f.name];
      if (v !== undefined && v !== "" && !(Array.isArray(v) && !v.length)) kept[f.name] = v;
    }
    return (await commandOf("wakeup-edit", kept)).args;
  };
  const until = await again({ kind: "event", condition: { type: "children_done", stage: 2 }, expiry_seconds: 3690 });
  for (const x of ["--until-children-done", "--stage=2", "--max-fires=7", "--expires-in=1h1m30s"]) assert.ok(until.includes(x), x);
  assert.ok((await again({ kind: "every", interval_seconds: 90 })).includes("--every=1m30s"));
  assert.ok((await again({ kind: "event", event_types: ["comment.created", "project.updated"] })).includes("--event=comment.created,project.updated"));
  assert.ok((await again({ kind: "cron", cron_expression: "0 9 * JAN MON-FRI", timezone: "UTC" })).includes("--cron=0 9 * JAN MON-FRI"));
});

test("champs : espaces, chemins, horaires et numéros de ligne", async () => {
  await assert.rejects(commandOf("agent-edit", { id: ID, name: "  " }), /Rien à modifier/);
  assert.deepEqual((await commandOf("workspace-edit", { context: " \n " })).args, ["workspace", "update", "--context="]); // des espaces comptent comme vide, et ce champ se vide
  await assert.rejects(commandOf("label-create", { name: "\u0000", color: "#000000" }), /Nom : à remplir\.$/);
  assert.deepEqual((await commandOf("agent-edit", { id: ID, description: "  " })).args.slice(3), ["--description="]);
  assert.deepEqual((await commandOf("agent-edit", { id: ID, description: "Une\nDeux" })).args.slice(3), ["--description=Une\nDeux"]);
  const path = (x) => checkField({ name: "x", label: "Dossiers", type: "path", list: true, lines: true }, ["docs", x]);
  for (const ok of [".github", ".claude/skills", "@app", "été/à lire", "a (b)"]) assert.deepEqual(path(ok), ["docs", ok]);
  for (const bad of ["../x", "a/../b", "/x", "-x", "a,b", "a\"b", "a\nb"]) assert.throws(() => path(bad), /Dossiers : ligne 2, chemin invalide .*[^.]\.$/, bad);
  const cron = (x) => checkField({ name: "x", type: "cron" }, x);
  for (const ok of ["0 9 * * MON-FRI", "0 9 1 JAN,jul *", "*/5 0-6 ? * SUN"]) assert.equal(cron(ok), ok);
  for (const bad of ["0 9 * MON *", "0 MON * * *", "0 9 * * LUN", "@daily", "0 9 * *"]) assert.throws(() => cron(bad), { status: 400 }, bad);
  assert.deepEqual((await commandOf("runtime-limit", { id: ID, limit: "" })).args, ["runtime", "concurrency", ID, "none"]);
});

test("responsable d'un projet : son identifiant part du navigateur, son vrai nom vers la commande", async () => {
  const other = "02a1622c-3a17-7af5-9556-c8ec07e77598", third = "03a1622c-3a17-7af5-9556-c8ec07e77598";
  const answers = { "workspace member": [{ id: ID, user_id: other, name: "jeanne@exemple.test" }, { id: ID, user_id: third, name: "Redac" }], "agent list": [{ id: ID, name: "Redac" }] };
  assert.deepEqual((await commandOf("project-edit", { id: ID, lead: `member:${other}` }, answers)).args, ["project", "update", ID, "--lead=jeanne@exemple.test"]);
  await assert.rejects(commandOf("project-edit", { id: ID, lead: `agent:${ID}` }, answers), /plusieurs s’appellent « Redac »/);
  await assert.rejects(commandOf("project-create", { title: "P", lead: `agent:${other}` }, answers), /plus dans l’espace de travail/);
  await assert.rejects(commandOf("project-edit", { id: ID, lead: "j***@exemple.test" }, answers), { status: 400 });
  const { values } = await read("project", { id: ID }, { ...answers, "project overview": { project: { id: ID, title: "P", lead_type: "member", lead_id: other } } });
  assert.equal(values.lead, `member:${other}`);
});

test("ticket : parent prérempli par son numéro, réglage inconnu laissé vide", async () => {
  const answers = { "issue get": (a) => (a[2] === "ABC-1" ? { id: ID, identifier: "ABC-1", parent_issue_id: ID } : { id: ID, identifier: "ABC-9", title: "Grand chantier" }), "issue children": { issues: [] } };
  const v = await read("issue", { id: "ABC-1" }, answers);
  assert.deepEqual([v.values.parent, v.values.prAuto], ["ABC-9", ""]);
  assert.equal(v.blocks[0].items.find((x) => x.label === "Ticket parent").value.text, "ABC-9 Grand chantier");
  assert.equal((await read("issue", { id: "ABC-1" }, { "issue get": { id: ID, identifier: "ABC-1", pr_auto_complete: false } })).values.prAuto, "off");
  assert.equal((await read("issue-children", { id: ID }, answers)).do[0].with.parent, "ABC-9");
});

test("ticket : si la seconde commande échoue, le message dit ce qui est déjà fait", async () => {
  const failed = { "issue update": Object.assign(new Error("exit 1"), { stderr: "title too long" }) };
  await assert.rejects(commandOf("issue-edit", { id: ID, project: "", due: "", title: "Neuf" }, failed), /« Projet » et « Échéance » : c’est vidé\. Le reste n’a pas été enregistré\. Multica a refusé : Title too long\./);
  await assert.rejects(commandOf("issue-edit", { id: ID, title: "Neuf" }, failed), { stderr: "title too long" });
});

test("ticket créé avec des propriétés déjà choisies", async () => {
  const { args } = await commandOf("issue-create", { title: "T", properties: [{ property: ID, value: "Site" }] });
  assert.ok(args.includes(`--property=${ID}=Site`));
});

test("journal et réponses : jamais la ligne de commande, qui peut contenir un secret", async () => {
  const S = "SECRET-QUI-NE-SORT-PAS", log = [], error = console.error;
  console.error = (x) => log.push(x);
  try {
    for (const stderr of ["", "Error: refusé"]) {
      for (const [path, body] of [["/api/catalog/do/agent-edit", { params: { id: ID, config: `{"cle":"${S}"}`, extra: [`--jeton=${S}`] } }], [`/api/runs/${ID}/cancel`, {}]]) {
        const failing = async (args) => {
          throw Object.assign(new Error(`Command failed: multica ${args.join(" ")} ${S}`), { cmd: `multica ${args.join(" ")}`, code: 1, stderr, stdout: S });
        };
        const { call } = await server({ password: "essai-de-test", cli: failing });
        const cookie = (await call("POST", "/api/login", { body: { password: "essai-de-test" } })).headers["set-cookie"].split(";")[0];
        const r = await call("POST", path, { headers: { cookie, "x-painel": "1" }, body });
        assert.equal(r.status, 500);
        assert.match(r.body.error, stderr ? /refusé/ : /^Multica a refusé sans dire pourquoi\. Réessaie/);
        if (!stderr) assert.match(log.at(-1), /commande a échoué \(code 1\)/i, "le code reste dans le journal");
        assert.ok(!r.body.error.includes(S), path);
        assert.ok(log.at(-1).includes(path));
      }
    }
  } finally {
    console.error = error;
  }
  assert.equal(log.length, 4);
  // Une réponse illisible est rapportée par le serveur avec toute la commande : elle ne va pas plus loin.
  const unreadable = createCatalog({ clean, multica: async (args) => { throw new Error(`JSON invalide renvoyé par multica ${args.join(" ")}`); } });
  await assert.rejects(unreadable.act("agent-edit", { params: { id: ID, extra: [S] } }, withTempFile), { message: "Multica a donné une réponse illisible." });
  assert.ok(!log.join("\n").includes(S) && !log.join("\n").includes("--runtime-config"));
});

test("adresse de Multica : lue seule dans les réglages, jamais montrée sans droit de lecture", async () => {
  const dir = await mkdtemp(join(tmpdir(), "essai-")), file = join(dir, "config.json");
  const with_ = async (o) => (await writeFile(file, JSON.stringify(o)), readAppUrl(file));
  assert.equal(await with_({ app_url: "https://multica.exemple.test/", token: "SECRET" }), "https://multica.exemple.test");
  for (const app_url of ["javascript:alert(1)", "https://moi:mdp@exemple.test", "", undefined]) assert.equal(await with_({ app_url, token: "SECRET" }), null);
  assert.equal(await readAppUrl(join(dir, "absent.json")), null);
  await rm(dir, { recursive: true });
  const c = createCatalog({ multica: fakeCli().multica, clean, appUrl: async () => "https://multica.exemple.test" });
  for (const canRead of [false, true]) {
    let body;
    await c.handle({ method: "GET" }, {}, "/api/catalog", new URL("http://x"), { send: (_r, _s, b) => (body = b), access: { canRead, canAct: false } });
    assert.equal(body.appUrl, canRead ? "https://multica.exemple.test" : null);
  }
});

// ---------- couverture de Multica ----------

// Commandes que l'interface n'emploie pas parce qu'une autre fait le même travail.
const EQUIVALENT = {
  "issue edit-description": "« Modifier la description » d'un ticket", "project edit-description": "« Modifier » un projet, champ « Description »", "doc edit": "« Modifier » un document, champ « Contenu »",
  "issue metadata get": "liste complète des données du ticket", "issue wakeup get": "liste complète des réveils du ticket", "issue wakeup events": "la liste des événements est dans le formulaire",
  "issue-status get": "liste complète des statuts", "property get": "liste complète des propriétés", "inbox count": "le nombre se lit dans la liste", "version": "ne sert qu'aux mises à jour, faites au terminal", "workspace list": "le bureau montre l'espace de travail de la machine",
};

test("couverture : chaque commande de Multica est dans l'interface, au terminal ou a son équivalent", async () => {
  const read = (f) => readFile(new URL(f, import.meta.url), "utf8");
  const commands = (await read("./multica-0.17.4.txt")).split("\n").filter((l) => l && !l.startsWith("#"));
  const sources = ["catalog-reads", "catalog-actions", "catalog", "server", "actions", "admin", "manage", "ticket", "meetings", "history", "today", "context", "statuses", "board", "todo", "usage", "garden"];
  const text = (await Promise.all(sources.map((f) => read(`../${f}.mjs`).catch(() => "")))).join("\n");
  const used = [...text.matchAll(/\[\s*("[a-z][a-z-]*"(?:\s*,\s*"[a-z][a-z-]*")*)/g)].map((m) => m[1].replaceAll('"', "").split(/\s*,\s*/).join(" "));
  const terminal = TERMINAL.flatMap((t) => t.commands.map((c) => c.replace(/^multica | --.*$/g, "")));
  const under = (c, p) => c === p || c.startsWith(`${p} `);
  const missing = commands.filter((c) => !used.some((u) => under(u, c)) && !terminal.some((t) => under(c, t)) && !EQUIVALENT[c]);
  assert.deepEqual(missing, []);
  for (const c of Object.keys(EQUIVALENT)) assert.ok(commands.includes(c), `${c} n'existe pas`);
  for (const t of terminal) assert.ok(commands.some((c) => under(c, t)), `${t} n'existe pas`);
});

// ---------- droits ----------

test("OPEN_READ : seulement sur cet ordinateur et sans mot de passe", () => {
  const error = console.error;
  console.error = () => {};
  assert.equal(readOpenRead(undefined, "127.0.0.1"), false);
  assert.equal(readOpenRead("0", "127.0.0.1"), false);
  assert.equal(readOpenRead("1", "127.0.0.1"), true);
  assert.equal(readOpenRead("oui", "localhost"), true);
  assert.equal(readOpenRead("1", "::1"), true);
  assert.equal(readOpenRead("1", "0.0.0.0"), false);
  assert.equal(readOpenRead("1", "192.168.1.4"), false);
  assert.equal(readOpenRead("1", "127.0.0.1", "scrypt$a$b"), false);
  console.error = error;
});

async function server({ password, openRead = false, allowedHosts = null, cli = null } = {}) {
  const before = process.env.ADMIN_PASSWORD_HASH;
  if (password) process.env.ADMIN_PASSWORD_HASH = hashPassword(password);
  else delete process.env.ADMIN_PASSWORD_HASH;
  const { multica, calls } = fakeCli({ "label list": [{ id: ID, name: "Site", color: "#000000" }], "agent get": { id: ID, name: "A", instructions: "écrire à moi@exemple.test" }, "runtime list": [], "skill list": [], "agent tasks": [], "issue list": { issues: [] }, "issue get": { id: ID, identifier: "ABC-1" } });
  const handle = createActions({ multica: cli ?? multica, redact: clean, onChange: () => {}, openRead, allowedHosts });
  if (before === undefined) delete process.env.ADMIN_PASSWORD_HASH;
  else process.env.ADMIN_PASSWORD_HASH = before;
  const call = async (method, path, { headers = {}, body } = {}) => {
    const out = {};
    const res = { writeHead: (status, h) => Object.assign(out, { status, headers: h }), end: (t) => (out.body = JSON.parse(t)) };
    const req = { method, headers: { host: "localhost:3050", ...headers }, socket: {}, async *[Symbol.asyncIterator]() { if (body) yield Buffer.from(JSON.stringify(body)); } };
    await handle(req, res, new URL(path, "http://x"));
    return out;
  };
  return { call, calls };
}
const WRITE = { headers: { "x-painel": "1" }, body: { params: { id: ID, label: ID } } };
const POST = "/api/catalog/do/issue-label-add";

test("droits : sans mot de passe ni OPEN_READ, seuls les menus s'affichent", async () => {
  const { call, calls } = await server();
  const menus = await call("GET", "/api/catalog");
  assert.deepEqual([menus.status, menus.body.canRead, menus.body.canAct], [200, false, false]);
  assert.match(menus.body.reason, /définis un mot de passe/);
  for (const path of ["/api/catalog/read/labels", "/api/catalog/options/labels", `/api/agents/${ID}/activity`, `/api/schedules/${ID}`]) assert.equal((await call("GET", path)).status, 401, path);
  assert.equal((await call("POST", POST, WRITE)).status, 401);
  assert.equal(calls.length, 0);
});

test("droits : OPEN_READ ouvre les lectures, jamais les actions", async () => {
  const { call, calls } = await server({ openRead: true });
  assert.equal((await call("GET", "/api/me")).body.read, true);
  assert.equal((await call("GET", "/api/catalog/read/labels")).body.rows[0].title, "Site");
  assert.equal((await call("GET", `/api/agents/${ID}/activity`)).status, 200);
  assert.equal((await call("GET", `/api/agents/${ID}/details`)).body.agent.instructions, "écrire à (email)");
  const before = calls.length;
  const refused = await call("POST", POST, WRITE);
  assert.equal(refused.status, 401);
  assert.match(refused.body.error, /Lecture seule/);
  for (const path of [`/api/agents/${ID}/task`, `/api/issues/${ID}/status`, `/api/agents/${ID}/archive`, `/api/schedules/${ID}/delete`]) assert.equal((await call("POST", path, WRITE)).status, 401, path);
  assert.equal(calls.length, before);
});

test("droits : OPEN_READ refuse un proxy, un autre site et un nom inconnu", async () => {
  const { call } = await server({ openRead: true });
  const path = "/api/catalog/read/labels";
  for (const headers of [{ "x-forwarded-for": "10.0.0.4" }, { forwarded: "for=10.0.0.4" }, { "sec-fetch-site": "cross-site" }, { host: "piege.exemple.test" }]) {
    assert.equal((await call("GET", path, { headers })).status, 401, JSON.stringify(headers));
  }
  const named = await server({ openRead: true, allowedHosts: new Set(["bureau.test", "localhost"]) });
  assert.equal((await named.call("GET", path, { headers: { host: "bureau.test" } })).status, 200);
});

test("droits : avec un mot de passe, la connexion ouvre tout et OPEN_READ ne compte pas", async () => {
  const { call } = await server({ password: "essai-de-test", openRead: true });
  assert.equal((await call("GET", "/api/catalog/read/labels")).status, 401);
  const login = await call("POST", "/api/login", { body: { password: "essai-de-test" } });
  const cookie = login.headers["set-cookie"].split(";")[0];
  assert.equal((await call("GET", "/api/catalog", { headers: { cookie } })).body.canAct, true);
  assert.equal((await call("GET", "/api/catalog/read/labels", { headers: { cookie } })).status, 200);
  assert.equal((await call("POST", POST, { ...WRITE, headers: { cookie } })).status, 403); // sans l'en-tête X-Painel
  assert.equal((await call("POST", POST, { ...WRITE, headers: { cookie, "x-painel": "1" } })).status, 200);
});

// ---------- mise en forme ----------

test("textes : le HTML d'un ticket est affiché, jamais exécuté", () => {
  const html = markdown('<img src=x onerror=alert(1)>\n\n[clic](javascript:alert(1)) [ok](https://exemple.test/a"onmouseover="x)\n\n```\n<script>\n```\n\n| a | <b>b</b> |\n|---|---|\n| `<i>` | 2 |');
  assert.ok(!/<(img|script|i)\b/.test(html));
  assert.ok(!/javascript:/.test(html));
  assert.ok(!/"onmouseover/.test(html));
  assert.match(html, /<a href="https:\/\/exemple\.test\/a&quot;onmouseover=&quot;x" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.match(markdown("# Titre\n\n- un\n- [x] **deux**\n\n1. trois"), /<h4>Titre<\/h4><ul><li>un<\/li><li><input type="checkbox" disabled checked> <b>deux<\/b><\/li><\/ul><ol><li>trois<\/li><\/ol>/);
});
