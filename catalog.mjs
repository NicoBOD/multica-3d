// Vue « Multica » : tout ce que le bureau sait lire et faire dans Multica passe par ici.
//
// Rien n'est libre : chaque lecture et chaque action est une ligne d'une liste autorisée
// (catalog-reads.mjs, catalog-actions.mjs), avec une commande `multica` figée et des champs
// contrôlés un par un. Un texte tapé dans l'interface ne peut donc jamais devenir une option
// de la commande : il part en « --option=valeur », dans un fichier temporaire, ou après « -- ».

import { ACTIONS } from "./catalog-actions.mjs";
import { ID, bad, buildArgs, checkParams } from "./catalog-fields.mjs";
import { READS, SECTIONS, TERMINAL } from "./catalog-reads.mjs";

export const READ_ONLY = "Lecture seule : définis un mot de passe administrateur pour agir (voir le README)";

// ---------- service ----------

/** Retire partout les textes exacts des formulaires : seule une personne qui peut agir en a besoin. */
function withoutValues(v) {
  if (Array.isArray(v)) return v.map(withoutValues);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "values").map(([k, x]) => [k, withoutValues(x)]));
}

export function createCatalog({ multica, clean, footer = "", onChange = () => {}, ttlMs = 30_000, now = () => Date.now() }) {
  /** Lance une commande de la liste. `json: false` = la commande n'a pas de sortie JSON. */
  async function run(template, params, files, { json = true } = {}) {
    const { args, last } = buildArgs(template, params, files);
    if (last === null) return multica(args, { json });
    const out = await multica([...args, ...(json ? ["--output=json"] : []), "--", String(last)], { json: false });
    return json && typeof out === "string" ? JSON.parse(out) : out;
  }

  /** Écrit les textes longs dans des fichiers temporaires, le temps de la commande. */
  async function withFiles(template, params, withTempFile, fn) {
    const files = new Map();
    const todo = template.filter((t) => t.file && params[t.field] !== undefined && params[t.field] !== "");
    const step = (i) => (i === todo.length
      ? fn(files)
      : withTempFile(params[todo[i].field] + (todo[i].footer ? footer : ""), (path) => (files.set(todo[i].field, path), step(i + 1))));
    return step(0);
  }

  // Les listes qui servent à afficher des noms ou à remplir les choix, gardées 30 s.
  const kept = new Map();
  function lookup(key, args) {
    const hit = kept.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = Promise.resolve(multica(args)).catch((e) => {
      kept.delete(key);
      throw e;
    });
    kept.set(key, { at: now(), value });
    return value;
  }
  const rows = (res, ...keys) => (Array.isArray(res) ? res : (keys.map((k) => res?.[k]).find(Array.isArray) ?? []));
  const LISTS = {
    agents: async () => rows(await lookup("agents", ["agent", "list", "--include-archived"]), "agents"),
    squads: async () => rows(await lookup("squads", ["squad", "list"]), "squads"),
    members: async () => rows(await lookup("members", ["workspace", "member", "list"]), "members"),
    projects: async () => rows(await lookup("projects", ["project", "list"]), "projects"),
    labels: async () => rows(await lookup("labels", ["label", "list"]), "labels"),
    skillLabels: async () => rows(await lookup("skillLabels", ["label", "list", "--resource-type=skill"]), "labels"),
    statuses: async () => rows(await lookup("statuses", ["issue-status", "list"]), "statuses"),
    workflows: async () => rows(await lookup("workflows", ["workflow", "list"]), "workflows"),
    skills: async () => rows(await lookup("skills", ["skill", "list"]), "skills"),
    runtimes: async () => rows(await lookup("runtimes", ["runtime", "list"]), "runtimes"),
    folders: async () => rows(await lookup("folders", ["doc", "folder", "list"]), "folders"),
    properties: async () => rows(await lookup("properties", ["property", "list"]), "properties"),
    mcp: async () => rows(await lookup("mcp", ["workspace", "mcp", "list"]), "servers", "mcp_servers"),
    quickActions: async () => rows(await lookup("quickActions", ["quick-action", "list"]), "quick_actions", "actions"),
  };

  /** Traduit les identifiants en noms ; une liste illisible laisse simplement le nom générique. */
  async function names() {
    const [agents, squads, members, projects, runtimes] = await Promise.all(
      ["agents", "squads", "members", "projects", "runtimes"].map((k) => LISTS[k]().catch(() => [])),
    );
    const map = (list, name) => new Map(list.map((x) => [x.id, clean(name(x))]));
    const people = new Map(members.flatMap((m) => [[m.user_id, clean(m.name)], [m.id, clean(m.name)]]));
    const of = { agent: map(agents, (a) => a.name), squad: map(squads, (s) => s.name), member: people, user: people };
    const project = map(projects, (p) => p.title);
    const runtime = map(runtimes, (r) => r.custom_name || r.name);
    return {
      /** { agent, text } pour un agent (cliquable), { text } pour les autres. */
      who(type, id) {
        if (!id) return null;
        const text = of[type]?.get(id);
        if (type === "agent") return { agent: id, text: text ?? "agent retiré" };
        return { text: text ?? { squad: "équipe", system: "Multica" }[type] ?? "membre" };
      },
      project: (id) => (id ? { section: "projets", id, text: project.get(id) ?? "projet" } : null),
      runtime: (id) => (id ? { section: "machines", id, text: runtime.get(id) ?? "machine retirée" } : null),
    };
  }

  // ---------- choix des listes déroulantes ----------

  const byLabel = (a, b) => a.label.localeCompare(b.label, "fr");
  const choice = (list, label, value = (x) => x.id) => list.map((x) => ({ value: value(x), label: clean(label(x)) }));
  const alive = (list) => list.filter((x) => !x.archived_at && x.archived !== true);
  const agentsOf = async () => choice(alive(await LISTS.agents()), (a) => a.name).sort(byLabel);
  const membersOf = async () => choice(await LISTS.members(), (m) => m.name, (m) => m.user_id).sort(byLabel);
  const squadsOf = async () => choice(alive(await LISTS.squads()), (s) => s.name).sort(byLabel);
  const group = (name, list) => list.map((x) => ({ ...x, group: name }));
  const assignees = async () => {
    const [a, s, m] = await Promise.all([agentsOf(), squadsOf().catch(() => []), membersOf().catch(() => [])]);
    return [...group("Agents", a), ...group("Équipes", s), ...group("Membres", m)];
  };
  const OPTIONS = {
    agents: agentsOf,
    members: membersOf,
    squads: squadsOf,
    assignees,
    people: async () => (await assignees()).filter((x) => x.group !== "Équipes"),
    // « --lead » attend un nom.
    leads: async () => (await assignees()).filter((x) => x.group !== "Équipes").map((x) => ({ ...x, value: x.label })),
    handlers: async () => [
      { value: "none", label: "Personne" },
      { value: "project_lead", label: "Responsable du projet" },
      { value: "creator", label: "Créateur du ticket" },
      ...(await assignees()),
    ],
    statuses: async () => choice(alive(await LISTS.statuses()), (s) => s.name, (s) => s.key),
    labels: async () => choice(await LISTS.labels(), (l) => l.name).sort(byLabel),
    skillLabels: async () => choice(await LISTS.skillLabels(), (l) => l.name).sort(byLabel),
    projects: async () => choice(await LISTS.projects(), (p) => p.title).sort(byLabel),
    workflows: async () => [{ value: "default", label: "Flux par défaut" }, ...choice(await LISTS.workflows(), (w) => w.name)],
    skills: async () => choice(await LISTS.skills(), (s) => s.name).sort(byLabel),
    runtimes: async () => choice(await LISTS.runtimes(), (r) => r.custom_name || r.name).sort(byLabel),
    folders: async () => [{ value: "root", label: "Racine" }, ...choice(await LISTS.folders(), (f) => f.title)],
    properties: async () => choice(alive(await LISTS.properties()), (p) => p.name).sort(byLabel),
    mcp: async () => choice(await LISTS.mcp(), (s) => s.name).sort(byLabel),
  };

  // ---------- lectures et actions ----------

  async function read(name, input, { canAct = false } = {}) {
    const r = Object.hasOwn(READS, name) ? READS[name] : null;
    if (!r) throw Object.assign(new Error("lecture inconnue"), { status: 404 });
    const params = checkParams(r.params ?? [], input);
    const calls = typeof r.calls === "function" ? r.calls(params) : r.calls;
    const keys = Object.keys(calls);
    const [who, ...got] = await Promise.all([
      names(),
      ...keys.map((k) => {
        const soft = k.endsWith("?");
        const p = run(calls[k], params, undefined, r);
        return soft ? p.catch(() => null) : p;
      }),
    ]);
    const res = Object.fromEntries(keys.map((k, i) => [k.replace("?", ""), got[i]]));
    const view = r.view(res, {
      ...who,
      params,
      rows,
      clean,
      text: (v, max = 400) => clean(v ?? "").slice(0, max),
      // Pour préremplir un formulaire il faut le texte exact : masqué, il écraserait l'original.
      raw: (v) => (canAct ? String(v ?? "") : undefined),
    });
    return canAct ? view : withoutValues(view);
  }

  /** Nom exact à recopier avant une suppression définitive. */
  async function expectedName(action, params) {
    const got = await run(action.typed.args, params);
    return clean(action.typed.pick(got, params) ?? "").trim();
  }

  async function act(name, body, withTempFile) {
    const a = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
    if (!a) throw Object.assign(new Error("action inconnue"), { status: 404 });
    const { confirmed, typedName, params: input } = body ?? {};
    const params = checkParams(a.fields, input ?? {});
    if (a.diff && !a.fields.some((f) => !f.fixed && params[f.name] !== undefined)) throw bad("Rien à modifier.");
    if ((a.confirm || a.typed) && confirmed !== true) throw bad("Confirmation manquante.");
    if (a.typed) {
      const want = await expectedName(a, params);
      if (!want || String(typedName ?? "").trim() !== want) throw bad("Le nom tapé ne correspond pas : rien n’a été supprimé.");
    }
    const out = await withFiles(a.args, params, withTempFile, (files) => run(a.args, params, files, a));
    kept.clear();
    Promise.resolve(onChange()).catch(() => {});
    // Jamais la réponse brute : elle peut contenir une adresse secrète ou un e-mail.
    const made = out?.id ? out : (out?.issue ?? out?.autopilot ?? null);
    return { ok: true, id: ID.test(made?.id ?? "") ? made.id : null };
  }

  /** Ce que l'interface doit connaître pour dessiner les menus et les formulaires. */
  function describe({ canRead, canAct, reason }) {
    const actions = Object.fromEntries(
      Object.entries(ACTIONS).map(([k, a]) => [k, {
        label: a.label, icon: a.icon, tone: a.tone, hint: a.hint, diff: a.diff, done: a.done,
        confirm: a.confirm, typed: a.typed?.what,
        fields: a.fields,
      }]),
    );
    return { canRead, canAct, reason: canAct ? null : reason, sections: SECTIONS, terminal: TERMINAL, actions };
  }

  /** Routes /api/catalog/*. `access` vient de actions.mjs : { canRead, canAct, reason }. */
  async function handle(req, res, path, url, { readJson, send, withTempFile, access }) {
    if (path !== "/api/catalog" && !path.startsWith("/api/catalog/")) return false;
    const GET = req.method === "GET";
    if (path === "/api/catalog" && GET) return send(res, 200, describe(access)), true;
    let m;
    if ((m = /^\/api\/catalog\/read\/([a-z-]+)$/.exec(path)) && GET) {
      return send(res, 200, await read(m[1], Object.fromEntries(url.searchParams), access)), true;
    }
    if ((m = /^\/api\/catalog\/options\/([A-Za-z]+)$/.exec(path)) && GET) {
      if (!Object.hasOwn(OPTIONS, m[1])) throw Object.assign(new Error("liste inconnue"), { status: 404 });
      return send(res, 200, { options: await OPTIONS[m[1]]() }), true;
    }
    if ((m = /^\/api\/catalog\/do\/([a-z-]+)$/.exec(path)) && req.method === "POST") {
      if (!access.canAct) throw Object.assign(new Error(`${READ_ONLY}.`), { status: 403 });
      return send(res, 200, await act(m[1], await readJson(req), withTempFile)), true;
    }
    return false;
  }

  return { handle, read, act, describe };
}
