// Vue « Multica » : tout ce que le bureau sait lire et faire dans Multica passe par ici.
//
// Rien n'est libre : chaque lecture et chaque action est une ligne d'une liste autorisée
// (catalog-reads.mjs, catalog-actions.mjs), avec une commande `multica` figée et des champs
// contrôlés un par un. Un texte tapé dans l'interface ne peut donc jamais devenir une option
// de la commande : il part en « --option=valeur », dans un fichier temporaire, ou après « -- ».

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ACTIONS } from "./catalog-actions.mjs";
import { ID, bad, buildArgs, checkParams } from "./catalog-fields.mjs";
import { sendKey, withExtras } from "./cli.mjs";
import { READS, SECTIONS, TERMINAL, WEB, folderPaths } from "./catalog-reads.mjs";
import { OLD_PAGE, explain } from "./health.mjs";
import { baseLabel } from "./public/statuses.js";
import { sameName } from "./public/typed.js";
import { createWakeups } from "./wakeups.mjs";

export const READ_ONLY = "Lecture seule : définis un mot de passe administrateur pour agir (la marche à suivre est dans les réglages, « Guide du bureau »)";

// ---------- service ----------

/** Retire partout les textes exacts des formulaires : seule une personne qui peut agir en a besoin. */
function withoutValues(v) {
  if (Array.isArray(v)) return v.map(withoutValues);
  if (!v || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== "values").map(([k, x]) => [k, withoutValues(x)]));
}

/**
 * Adresse de Multica, lue dans les réglages de la CLI pour le lien « Ouvrir Multica ». Ce fichier
 * contient aussi la clé du compte : seule l'adresse en sort, sans identifiant ni paramètre.
 */
export async function readAppUrl(file = join(homedir(), ".multica", "config.json")) {
  try {
    const u = new URL(JSON.parse(await readFile(file, "utf8")).app_url);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.origin + u.pathname.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

/** Phrase à recopier avant de supprimer plusieurs tickets : elle dit combien. */
const phraseOf = (typed, params) => {
  const n = params[typed.of].length;
  return typed.phrase[n > 1 ? 1 : 0].replace("{n}", n);
};
const OUTCOME = { updated: "updated", deleted: "updated", unchanged: "unchanged", skipped: "skipped" };
const MAX_FILE = 30 * 1024 * 1024;

/**
 * Le message d'une commande ratée contient toute sa ligne, donc parfois un réglage secret
 * (--runtime-config, --custom-args). On ne garde que ce que Multica a répondu.
 */
function quiet(e, args) {
  if (e?.cmd !== undefined || String(e?.message).includes(args.join(" "))) {
    e.message = String(e.stderr ?? "").trim() || (e.killed ? "Multica n’a pas répondu à temps." : e.cmd === undefined ? "Multica a donné une réponse illisible." : `La commande a échoué (code ${e.code ?? "inconnu"}).`);
    delete e.cmd;
  }
  return e;
}

/** Les listes de noms et de choix que change une famille d'actions : seules celles-là sont à relire. Absente d'ici : toutes. */
export const TOUCHES = {
  issue: [], issues: [], comment: [], wakeup: [], inbox: [], schedule: [], doc: [], view: [], repo: [], workspace: [],
  agent: ["agents"], squad: ["squads"], member: ["members"], profile: ["members"], project: ["projects"], label: ["labels", "skillLabels"], status: ["statuses"], workflow: ["workflows"], skill: ["skills"],
  runtime: ["runtimes", "agents"], property: ["properties"], mcp: ["mcp"], quick: ["quickActions"], folder: ["folders"],
};

export function createCatalog({ multica: cli, clean, footer = "", onChange = () => {}, files: joined = null, link = () => null, ttlMs = 30_000, now = () => Date.now(), appUrl = process.env.DEMO === "1" ? async () => null : readAppUrl }) {
  const multica = async (args, options) => {
    try {
      return await cli(args, options);
    } catch (e) {
      throw quiet(e, args);
    }
  };

  const post = withExtras(multica);
  /** Lance une commande de la liste. `json: false` = la commande n'a pas de sortie JSON. */
  async function run(template, params, files, { json = true, extras = [] } = {}) {
    const { args, last } = buildArgs(template, params, files);
    if (last === null) return extras.length ? post(args, extras) : multica(args, { json });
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
  const wakes = createWakeups({ multica, link, rows });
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

  /**
   * Traduit les identifiants en noms ; une liste illisible laisse simplement le nom générique. `lists` : celles déjà
   * lues ; `used` retient celles que la page demande : une rubrique qui ne montre personne ne lit pas les membres.
   */
  const NAMED = { agents: (a) => a.name, squads: (s) => s.name, members: (m) => m.name, projects: (p) => p.title, runtimes: (r) => r.custom_name || r.name };
  function names(lists, used) {
    const find = (kind, id) => {
      used.add(kind);
      const x = lists.get(kind)?.find((y) => y.id === id || (kind === "members" && y.user_id === id));
      return x && clean(NAMED[kind](x));
    };
    return {
      /** { agent, text } pour un agent (cliquable), { text } pour les autres. */
      who(type, id) {
        if (!id) return null;
        const kind = { agent: "agents", squad: "squads", member: "members", user: "members" }[type], text = kind && find(kind, id);
        if (type === "agent") return { agent: id, text: text ?? "agent retiré" };
        return { text: text ?? { squad: "équipe", system: "Multica" }[type] ?? "membre" };
      },
      project: (id) => (id ? { section: "projets", id, text: find("projects", id) ?? "projet" } : null),
      runtime: (id) => (id ? { section: "machines", id, text: find("runtimes", id) ?? "machine retirée" } : null),
    };
  }
  const wanted = new Map(); // lecture → listes de noms qu'elle a demandées la fois d'avant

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
  const NOBODY = [{ value: "none", label: "Personne" }, { value: "project_lead", label: "Responsable du projet" }, { value: "creator", label: "Créateur du ticket" }];
  const TYPE_OF = { Agents: "agent", Équipes: "squad", Membres: "member" };
  const actors = async (...types) => (await assignees()).map((x) => ({ ...x, value: `${TYPE_OF[x.group]}:${x.value}` })).filter((x) => types.includes(x.value.split(":")[0]));
  const OPTIONS = {
    agents: agentsOf,
    members: membersOf,
    squads: squadsOf,
    assignees,
    people: async () => (await assignees()).filter((x) => x.group !== "Équipes"),
    handlers: async () => [...NOBODY, ...(await assignees())],
    statuses: async () => choice(alive(await LISTS.statuses()), (s) => baseLabel(s.key) ?? s.name, (s) => s.key),
    labels: async () => choice(await LISTS.labels(), (l) => l.name).sort(byLabel),
    skillLabels: async () => choice(await LISTS.skillLabels(), (l) => l.name).sort(byLabel),
    // « type:identifiant », quand la commande veut savoir de qui il s'agit.
    actors: () => actors("agent", "squad", "member"),
    workers: () => actors("agent", "squad"),
    doers: () => actors("agent", "member"),
    stepHandlers: async () => [...NOBODY, ...(await actors("agent", "squad", "member"))],
    // Les ordinateurs : plusieurs moteurs peuvent tourner sur le même.
    computers: async () => {
      const by = new Map();
      for (const r of await LISTS.runtimes()) if (r.daemon_id) by.set(r.daemon_id, [...(by.get(r.daemon_id) ?? []), clean(r.custom_name || r.name)]);
      return [...by].map(([value, list]) => ({ value, label: list.slice(0, 3).join(", ") + (list.length > 3 ? "…" : "") })).sort(byLabel);
    },
    projects: async () => choice(await LISTS.projects(), (p) => p.title).sort(byLabel),
    workflows: async () => [{ value: "default", label: "Flux par défaut" }, ...choice(await LISTS.workflows(), (w) => w.name)],
    skills: async () => choice(await LISTS.skills(), (s) => s.name).sort(byLabel),
    runtimes: async () => choice(await LISTS.runtimes(), (r) => r.custom_name || r.name).sort(byLabel),
    folders: async () => [{ value: "root", label: "Racine" }, ...[...folderPaths(await LISTS.folders(), clean)].map(([value, label]) => ({ value, label }))],
    // Le type et les choix d'une propriété : la case de sa valeur s'y adapte.
    properties: async () => alive(await LISTS.properties()).map((p) => ({ value: p.id, label: clean(p.name), type: p.type, options: (p.config?.options ?? []).map((o) => ({ id: o.id ?? null, name: clean(o.name) })) })).sort(byLabel),
    mcp: async () => choice(await LISTS.mcp(), (s) => s.name).sort(byLabel),
    // Les boutons de la fiche d'un ticket : les plus utilisées d'abord, avec qui s'en charge et ce qui est demandé.
    quick: async () => {
      const list = alive(await LISTS.quickActions()).filter((q) => q.status !== "archived");
      const [agents, squads] = await Promise.all([list.some((q) => q.assignee_type === "agent") ? agentsOf() : [], list.some((q) => q.assignee_type === "squad") ? squadsOf().catch(() => []) : []]);
      const nameOf = (q) => (q.assignee_type === "squad" ? squads : agents).find((x) => x.value === q.assignee_id)?.label ?? (q.assignee_type === "squad" ? "L’équipe" : "L’agent choisi");
      const short = (v) => { const t = clean(v ?? "").replace(/\s+/g, " ").trim(); return t.length > 200 ? `${t.slice(0, 199)}…` : t; };
      return list.sort((a, b) => (b.use_count ?? 0) - (a.use_count ?? 0)).map((q) => ({
        value: q.id, label: clean(q.name), note: short(q.description || q.prompt), says: short(q.prompt),
        ...(q.assignee_id ? { target: { type: q.assignee_type, id: q.assignee_id }, who: nameOf(q) } : {}),
      }));
    },
  };

  // ---------- lectures et actions ----------

  async function read(name, input, { canAct = false } = {}) {
    const r = Object.hasOwn(READS, name) ? READS[name] : null;
    if (!r) throw Object.assign(new Error(OLD_PAGE), { status: 404 });
    const params = checkParams(r.params ?? [], input);
    const ask = async (calls) => Object.fromEntries(await Promise.all(Object.keys(calls).map(async (k) => {
      const p = run(calls[k], params, undefined, r).catch((e) => {
        if (!r.spare || !String(e.message).includes(`unknown flag: ${r.spare}`)) throw e;
        return run(calls[k].filter((x) => x !== r.spare), params, undefined, r);
      });
      return [k.replace("?", ""), await (k.endsWith("?") ? p.catch(() => null) : p)];
    })));
    const all = async () => {
      if (r.gather) return r.gather({ wakeups: wakes, canAct, params });
      let res = await ask(typeof r.calls === "function" ? r.calls(params) : r.calls);
      for (const next of [r.more, r.last]) if (next) res = { ...res, ...(await ask(next(res))) }; // des lectures qui dépendent des précédentes
      return res;
    };
    const lists = new Map(), fetchNames = (kinds) => Promise.all([...kinds].filter((k) => !lists.has(k)).map(async (k) => lists.set(k, await LISTS[k]().catch(() => []))));
    const [res] = await Promise.all([all(), fetchNames(wanted.get(name) ?? [])]);
    const used = new Set(), draw = () => r.view(res, {
      ...names(lists, used),
      params,
      rows,
      clean,
      text: (v, max = 400) => clean(v ?? "").slice(0, max),
      // Pour préremplir un formulaire il faut le texte exact : masqué, il écraserait l'original.
      raw: (v) => (canAct ? String(v ?? "") : undefined),
      masked: (v) => clean(String(v ?? "")) !== String(v ?? ""),
      // Empreinte à renvoyer avec l'action : elle dit au serveur ce qui était affiché.
      seen: (m) => (canAct ? m : undefined),
      canAct,
      linked: Boolean(link()), // les discussions sont activées
    });
    let view = draw();
    // Un premier dessin dit de quels noms la page a besoin ; les suivants les trouvent.
    if ([...used].some((k) => !lists.has(k))) await fetchNames(used), (view = draw());
    wanted.set(name, used);
    return canAct ? view : withoutValues(view);
  }

  /** Nom exact à recopier avant une suppression définitive. */
  async function expectedName(action, params) {
    if (action.typed.phrase) return phraseOf(action.typed, params);
    const got = await run(action.typed.args, params);
    return clean(action.typed.pick(got, params) ?? "").trim();
  }

  /**
   * Commande sur plusieurs tickets. Elle finit en erreur dès qu'un ticket est écarté, mais écrit
   * quand même le détail : on le lit dans les deux cas.
   */
  async function runBatch(template, params, kind) {
    let out, failed = null;
    try {
      out = await run(template, params);
    } catch (e) {
      failed = e;
      try {
        out = JSON.parse(e.stdout);
      } catch {
        throw e;
      }
    }
    if (kind === "delete" && !Array.isArray(out?.results)) {
      // « issue delete » ne dit que le nombre de tickets supprimés.
      const asked = params.ids?.length ?? 1;
      const updated = out?.deleted === true ? asked : Number(out?.deleted_count ?? NaN);
      if (!Number.isInteger(updated)) throw failed ?? new Error("Multica a donné une réponse illisible. Vérifie si c’est fait avant de recommencer.");
      return { updated, unchanged: 0, skipped: [], missing: asked - updated, results: [] };
    }
    if (!Array.isArray(out?.results)) throw failed ?? new Error("Multica a donné une réponse illisible. Vérifie si c’est fait avant de recommencer.");
    const results = out.results.map((r) => ({ id: r.issue_id ?? null, identifier: clean(r.identifier ?? r.issue_id ?? "ticket"), outcome: OUTCOME[r.outcome] ?? "skipped", reason: clean(r.message || r.code || "").slice(0, 300) || null }));
    const count = (o) => results.filter((r) => r.outcome === o);
    return { updated: count("updated").length, unchanged: count("unchanged").length, skipped: count("skipped").map(({ identifier, reason }) => ({ identifier, reason: reason ?? "Multica n’a pas dit pourquoi" })), results };
  }

  /** La commande écrit un fichier dans un dossier temporaire ; il est relu puis effacé. */
  const runDownload = (a, params, withTempFile) => withTempFile("", async (path) => {
    const out = join(dirname(path), a.download.name);
    await run([...a.args, `${a.download.flag}=${out}`], params);
    const data = await readFile(out);
    if (data.length > MAX_FILE) throw bad("Fichier trop gros pour passer par le bureau : exporte-le au terminal.");
    return { name: a.download.name, type: a.download.type, data: data.toString("base64") };
  });

  /** « ‹relecture› » dans un message d'erreur → « Relecture », le nom que la personne connaît. */
  async function inClear(e) {
    if (e.status !== 400 || !/‹[\w-]+›/.test(e.message)) return e;
    const list = await LISTS.statuses().catch(() => []);
    return bad(e.message.replace(/‹([\w-]+)›/g, (_, k) => `« ${clean(baseLabel(k) ?? list.find((s) => s.key === k)?.name ?? k)} »`));
  }

  async function act(name, body, withTempFile) {
    const a = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : null;
    if (!a) throw Object.assign(new Error(OLD_PAGE), { status: 404 });
    const { confirmed, typedName, params: input, again } = body ?? {};
    let params;
    try {
      params = checkParams(a.fields, input ?? {});
    } catch (e) {
      throw await inClear(e);
    }
    // Une case décochée n'est un changement que si la commande sait dire « non ».
    const says = (f) => (params[f.name] === false ? a.args.some((t) => t.field === f.name && !t.bare) : params[f.name] !== undefined);
    const changed = a.fields.filter((f) => !f.fixed && !f.aside && says(f)).map((f) => f.name);
    if (a.diff && !changed.length) throw bad("Rien à modifier.");
    a.check?.(params);
    if ((a.confirm || a.typed) && confirmed !== true) throw bad("Il faut confirmer avant de continuer. Recharge la page si aucune question ne s’affiche.");
    if (a.typed) {
      const want = await expectedName(a, params);
      if (!want || !sameName(typedName, want)) throw bad(`${a.typed.phrase ? "La phrase tapée" : "Le nom tapé"} ne correspond pas : rien n’a été supprimé.`);
    }
    // Relecture juste avant d'écrire : l'état a-t-il changé, faut-il une question de plus ?
    const now = await a.before?.(params, { read: (args) => multica(args), rows, clean, sure: confirmed === true });
    if (now?.ask) return { ok: false, ask: now.ask };
    Object.assign(params, now);
    const done = () => {
      const [family] = name.split("-"), lists = Object.hasOwn(TOUCHES, family) ? TOUCHES[family] : [...kept.keys()];
      for (const k of lists) kept.delete(k);
      if (family === "wakeup") wakes.forget(params.id);
      else if (family === "agent" || family === "runtime") wakes.forget(); // un agent rangé ne revient plus
      Promise.resolve(onChange(a.args?.[0])).catch(() => {}); // « issue », « autopilot »… : ce que la commande touche
    };
    if (a.download) return { ok: true, id: null, file: await runDownload(a, params, withTempFile) };
    if (a.batch) {
      try {
        return { ok: true, id: null, ...(await runBatch(a.args, params, a.batch)) };
      } finally {
        done(); // même en erreur : une partie des tickets a pu changer
      }
    }
    const blanks = (a.first?.fields ?? []).filter((f) => params[f] === "");
    if (blanks.length) {
      const { skipped } = await runBatch(a.first.args, params, a.first.batch);
      if (skipped.length) throw bad(`Multica a refusé : ${skipped[0].reason}`);
      done();
      if (changed.every((f) => blanks.includes(f))) return { ok: true, id: ID.test(params.id ?? "") ? params.id : null };
    }
    let out;
    try {
      const go = (p) => withFiles(a.args, p, withTempFile, (files) => run(a.args, p, files, a.keyed ? { extras: sendKey(again) } : a));
      // Fichiers joints : la page n'en connaît que le jeton, la commande reçoit le chemin.
      out = params.files?.length ? await joined.use(params.files, (paths) => go({ ...params, files: paths })) : await go(params);
    } catch (e) {
      const why = clean(String(e.stderr || e.message)).trim();
      if (a.stale && !e.status && /revision|conflict|changed|modified|export/i.test(why)) throw Object.assign(new Error(a.stale), { status: 409 });
      if (!blanks.length) throw e;
      // La première commande est passée : il faut dire ce qui est déjà fait.
      const labels = blanks.map((f) => `« ${a.fields.find((x) => x.name === f).label} »`);
      throw Object.assign(new Error(`${labels.join(" et ")} : c’est vidé. Le reste n’a pas été enregistré. ${explain(e, { clean, wrote: true }).error}`), { status: e.status ?? 502 });
    }
    // Jamais la réponse brute : elle peut contenir une adresse secrète ou un e-mail.
    const made = out?.id ? out : (out?.issue ?? out?.autopilot ?? null), id = ID.test(made?.id ?? "") ? made.id : null;
    let note;
    if (a.then && id && params[a.then.when] !== undefined) {
      try {
        await run(a.then.args, { ...params, id });
      } catch (e) {
        // La création est faite : une erreur ferait tout recommencer, et créer un double.
        note = `${a.then.fail}. ${explain(e, { clean, wrote: true }).error.slice(0, 300)}`;
      }
    }
    done(); // après la suite : relue avant, la tâche resterait affichée sans horaire
    return { ok: true, id, ...(name === "issue-create" && id && made.identifier ? { key: clean(made.identifier), ...(made.assignee_id ? { taken: true } : {}) } : {}), ...(note ? { note } : {}) };
  }

  /** Ce que l'interface doit connaître pour dessiner les menus et les formulaires. */
  function describe({ canRead, canAct, reason }, app = null) {
    const actions = Object.fromEntries(
      Object.entries(ACTIONS).map(([k, a]) => [k, {
        label: a.label, verb: a.verb, icon: a.icon, tone: a.tone, hint: a.hint, diff: a.diff, done: a.done, hidden: a.hidden, keyed: a.keyed, batch: Boolean(a.batch) || undefined,
        confirm: a.confirm, typed: a.typed?.what, phrase: a.typed?.phrase, phraseOf: a.typed?.of,
        fields: a.fields,
      }]),
    );
    return { canRead, canAct, reason: canAct ? null : reason, sections: SECTIONS, terminal: TERMINAL, web: WEB, appUrl: canRead ? app : null, actions };
  }

  /** Routes /api/catalog/*. `access` vient de actions.mjs : { canRead, canAct, reason }. */
  async function handle(req, res, path, url, { readJson, send, withTempFile, access }) {
    if (path !== "/api/catalog" && !path.startsWith("/api/catalog/")) return false;
    const GET = req.method === "GET";
    if (path === "/api/catalog" && GET) return send(res, 200, describe(access, access.canRead ? await appUrl() : null)), true;
    let m;
    if ((m = /^\/api\/catalog\/read\/([a-z-]+)$/.exec(path)) && GET) {
      return send(res, 200, await read(m[1], Object.fromEntries(url.searchParams), access)), true;
    }
    if ((m = /^\/api\/catalog\/options\/([A-Za-z]+)$/.exec(path)) && GET) {
      if (!Object.hasOwn(OPTIONS, m[1])) throw Object.assign(new Error(OLD_PAGE), { status: 404 });
      if (m[1] === "computers" && !access.canAct) throw Object.assign(new Error(`${READ_ONLY}.`), { status: 403 });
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
