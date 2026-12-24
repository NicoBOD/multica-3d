import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, createActions } from "../actions.mjs";
import { createCatalog } from "../catalog.mjs";
import { ACTIONS } from "../catalog-actions.mjs";
import { SAFE_POSITIONAL, buildArgs, checkParams } from "../catalog-fields.mjs";
import { READS, SECTIONS, TERMINAL, safeUrl } from "../catalog-reads.mjs";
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
const SAMPLE = { id: ID, issue: "ABC-12", slug: "todo", folder: "root", workflow: "default", handler: "none", limit: "3", day: "2026-12-24", color: "#2f7d50", email: "a@exemple.test", delay: "1h30m", cron: "0 9 * * 1-5", path: "references/a.md", url: "https://exemple.test/x", repo: "https://exemple.test/x", bool: true, int: 2, line: "choix" };
const valueOf = (f, free) => {
  const one = f.type === "enum" ? f.options[0][0] : ["text", "long", "line"].includes(f.type) ? free : SAMPLE[f.type];
  return f.list ? [one] : one;
};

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
  assert.deepEqual(Object.keys(READS).filter((r) => !used.has(r)), ["doc-version"]); // ouverte depuis l'historique
  assert.ok(TERMINAL.every((t) => t.commands.length && t.why));
});

test("liste autorisée : chaque modèle n'emploie que ses champs, sans texte libre sans protection", () => {
  const templates = [
    ...Object.entries(ACTIONS).flatMap(([k, a]) => [[k, a.args, a.fields], ...(a.typed ? [[`${k} (nom)`, a.typed.args, a.fields]] : [])]),
    ...Object.entries(READS).flatMap(([k, r]) => {
      const full = Object.fromEntries((r.params ?? []).map((f) => [f.name, valueOf(f, "texte")]));
      const calls = typeof r.calls === "function" ? { ...r.calls(full), ...r.calls({}) } : r.calls;
      return Object.values(calls).map((t) => [k, t, r.params ?? []]);
    }),
  ];
  for (const [name, args, fields] of templates) {
    const byName = new Map(fields.map((f) => [f.name, f]));
    for (const t of args) {
      const field = typeof t === "string" ? /^\{(\w+)\}$/.exec(t)?.[1] : (t.field ?? t.tail);
      if (!field) continue;
      assert.ok(byName.has(field), `${name} : champ ${field} non déclaré`);
      if (typeof t === "string") assert.ok(SAFE_POSITIONAL.has(byName.get(field).type), `${name} : ${field} en position libre`);
      if (t.flag) assert.match(t.flag, /^--[a-z-]+$/);
    }
    assert.ok(!args.some((t) => typeof t === "string" && /env|show-secrets|daemon|login|token/.test(t)), name);
  }
});

test("injection : un texte tapé ne devient jamais une option ni une commande", async () => {
  const nasty = "--yes --custom-env={} ; $(id) `id` \u0000 --output=/etc/passwd";
  for (const [name, a] of Object.entries(ACTIONS)) {
    const { multica, calls } = fakeCli({ [a.typed?.args.slice(0, 2).join(" ")]: { id: ID, name: "Nom", title: "Nom", identifier: "Nom" } });
    if (name === "runtime-delete") continue; // lu dans la liste des machines, testé plus bas
    const params = Object.fromEntries(a.fields.map((f) => [f.name, valueOf(f, f.max && f.max < nasty.length ? "--yes" : nasty)]));
    await createCatalog({ multica, clean }).act(name, { params, confirmed: true, typedName: "Nom" }, withTempFile);
    const args = calls.at(-1);
    const flags = new Set(["--allow-external-file", "--output", ...a.args.map((t) => (typeof t === "string" ? t : t.flag)?.split("=")[0]).filter(Boolean)]);
    const end = args.indexOf("--") < 0 ? args.length : args.indexOf("--");
    for (const x of args.slice(0, end)) if (x.startsWith("-")) assert.ok(flags.has(x.split("=")[0]), `${name} : ${x}`);
    assert.ok(args.length - end <= 2, name);
    assert.ok(!args.some((x) => x.includes("\u0000")), name);
  }
});

test("champs : identifiants, tickets, adresses et champs inconnus sont contrôlés", () => {
  const f = (type, more) => [{ name: "x", label: "X", type, ...more }];
  for (const [type, value] of [["id", "--all"], ["id", "-0000000"], ["issue", "ABC"], ["slug", "-x"], ["url", "javascript:alert(1)"], ["url", "https://moi:secret@exemple.test"], ["repo", "--upload-pack=x"], ["path", "../../etc/passwd"], ["path", "/etc/passwd"], ["cron", "0 9 * *"], ["delay", "2 jours"], ["color", "rouge"], ["day", "2026-13-01"], ["email", "-a@b.fr"], ["limit", "-1"], ["bool", "peut-être"]]) {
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
  await assert.rejects(go({}), /Confirmation manquante/);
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
  for (const s of SECTIONS.filter((x) => !x.terminal)) {
    for (const p of s.pages ?? []) assert.ok((await c.read(p.read, {})).blocks.length, p.read);
    if (!s.list) continue;
    const { rows } = await c.read(s.list, {});
    assert.ok(rows.length, s.id);
    for (const r of rows) assert.ok(r.title && (r.inline || s.tabs), `${s.id} : ${r.title}`);
    for (const t of (s.tabs ?? []).filter((x) => x.read)) {
      const view = await c.read(t.read, { id: rows[0].id });
      assert.ok(view.blocks.length, t.read);
      const items = view.blocks.flatMap((b) => b.items ?? []);
      if (!empty.has(t.read)) assert.ok(items.length || view.blocks.some((b) => b.text), `${t.read} vide`);
      for (const d of [...(view.do ?? []), ...items.flatMap((i) => i.do ?? [])]) {
        const a = ACTIONS[d.action];
        assert.ok(a, d.action);
        for (const f of a.fields.filter((x) => x.fixed && x.required)) assert.ok(d.with?.[f.name] !== undefined, `${t.read} → ${d.action} : ${f.name}`);
      }
    }
  }
  const out = {};
  const send = (_r, status, body) => Object.assign(out, { status, body });
  const lists = new Set(Object.values(ACTIONS).flatMap((a) => a.fields.map((f) => f.ref)).filter(Boolean));
  for (const kind of lists) {
    await c.handle({ method: "GET" }, {}, `/api/catalog/options/${kind}`, new URL("http://x"), { send, access: {} });
    assert.ok(out.body.options.length && out.body.options.every((o) => o.value && o.label), kind);
  }
});

test("démonstration : toutes les actions sont refusées", async () => {
  const c = createCatalog({ multica: createDemoCli(), clean });
  for (const [name, a] of Object.entries(ACTIONS)) {
    if (a.typed) continue; // arrêtées avant : le nom ne correspond pas
    const params = Object.fromEntries(a.fields.map((f) => [f.name, valueOf(f, "Texte")]));
    await assert.rejects(c.act(name, { params, confirmed: true }, withTempFile), /Mode démonstration/, name);
  }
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

async function server({ password, openRead = false, allowedHosts = null } = {}) {
  const before = process.env.ADMIN_PASSWORD_HASH;
  if (password) process.env.ADMIN_PASSWORD_HASH = hashPassword(password);
  else delete process.env.ADMIN_PASSWORD_HASH;
  const { multica, calls } = fakeCli({ "label list": [{ id: ID, name: "Site", color: "#000000" }], "agent get": { id: ID, name: "A", instructions: "écrire à moi@exemple.test" }, "runtime list": [], "skill list": [], "agent tasks": [], "issue list": { issues: [] }, "issue get": { id: ID, identifier: "ABC-1" } });
  const handle = createActions({ multica, redact: clean, onChange: () => {}, openRead, allowedHosts });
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
