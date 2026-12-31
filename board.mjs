// Tableau Kanban : tous les tickets en version courte, et le déplacement d'une carte.
//
// Les tickets sont lus une fois en entier, puis tenus à jour par de petites lectures (seulement
// ce qui a changé), et seulement quand un navigateur regarde le tableau. Le navigateur reçoit
// lui aussi ce qui a changé depuis sa dernière demande.
//   GET  /api/board?epoch=&since=&force=1   → tickets, colonnes, flux, projets, étiquettes…
//   GET  /api/board/view/<id>               → tickets d'une vue enregistrée, triés par Multica
//   POST /api/board/move { id, set, before, after, place, noStart }

import { within } from "./rhythm.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f-]{20,30}$/i;
const KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const OWNER = /^(agent|member|squad):([0-9a-f-]{20,40})$/i;
const PRIORITIES = new Set(["none", "low", "medium", "high", "urgent"]);
const FINISHED = new Set(["done", "completed", "cancelled", "canceled", "closed"]);
const FIELDS = "id,identifier,title,status,priority,assignee_type,assignee_id,creator_type,creator_id,project_id,parent_issue_id,position,stage,start_date,due_date,created_at,updated_at,labels,properties,blocked_count";
const PAGE = 100, LANES = 4; // tickets par lecture, lectures en même temps
const MAX_OPEN = 4000, MAX_DONE = 1000;
const FRESH = 8_000, SOON = 1_000, META = 5 * 60_000, FULL = 10 * 60_000;
const COUNT = 60_000; // recompter les tickets, pour voir ceux qui ont disparu
const RETRY = 30_000; // une liste (flux, projets…) n'a pas pu être lue : on la redemande bientôt
const LISTS = new Set(["project", "label", "squad", "view", "workflow", "property", "issue-status"]); // ce que readMeta relit
const CHECK = 40; // tickets vérifiés un par un avant de les dire supprimés

const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const listOf = (res, key) => (Array.isArray(res) ? res : (res?.[key] ?? []));
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
const who = (type, id) => (id ? `${type ?? "agent"}:${id}` : null);
/** Une étape confie le ticket à quelqu'un, ou à un rôle : le créateur du ticket, le responsable du projet. */
const handler = (h) => (!h?.type || h.type === "none" ? null : h.id ? who(h.type, h.id) : h.type);
/** Une étape finale n'attend plus rien : ni ordre à la main, ni agent à lancer. */
export const isFinished = (category) => FINISHED.has(category);

export function createBoard({ multica, clean = String, onChange = () => {}, now = () => Date.now() }) {
  const epoch = Math.random().toString(36).slice(2, 10);
  const text = (s, n) => clean(String(s ?? "")).slice(0, n);
  let issues = new Map(); // id → { v, t: ticket court }
  let gone = []; // tickets supprimés : [version, id]
  let seq = 0, readAt = 0, fullAt = 0, countAt = 0, over = null;
  let gap = 0; // écart admis entre le compte de Multica et le nôtre, après une lecture complète
  let meta = null, metaAt = 0, metaSeq = 0;
  let news = 0; // actions du bureau sur une liste : une lecture déjà partie peut les avoir manquées
  const absent = new Set(); // cherchés sans succès : un projet archivé ne doit pas tout faire relire à chaque fois
  let busy = null;

  // ---------- lecture ----------

  const value = (v) => (typeof v === "string" ? text(v, 300) : Array.isArray(v) ? v.slice(0, 20).map(value) : v && typeof v === "object" ? null : v);
  /** Le ticket tel que le navigateur le reçoit : court, et sans les cases vides. */
  function short(i) {
    const props = Object.fromEntries(Object.entries(i.properties ?? {}).map(([k, v]) => [k, value(v)]).filter(([, v]) => v !== null && v !== ""));
    const all = {
      id: i.id, key: text(i.identifier, 40), title: text(i.title, 300), status: String(i.status ?? ""), position: Number(i.position) || 0,
      priority: i.priority !== "none" && PRIORITIES.has(i.priority) ? i.priority : null,
      owner: who(i.assignee_type, i.assignee_id), by: who(i.creator_type, i.creator_id),
      project: i.project_id, parent: UUID.test(i.parent_issue_id ?? "") ? i.parent_issue_id : null, stage: i.stage, blocked: Number(i.blocked_count ?? i.blocked_by?.filter((b) => !isFinished(b.status_category ?? b.status)).length) || null,
      start: i.start_date?.slice(0, 10), due: i.due_date?.slice(0, 10), created: i.created_at, updated: i.updated_at,
      labels: i.labels?.length ? i.labels.map((l) => l.id ?? l) : null, props: Object.keys(props).length ? props : null,
    };
    return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null && v !== undefined && v !== ""));
  }

  /** Toutes les pages d'une liste, quelques-unes à la fois. */
  async function pages(args, cap) {
    const page = (offset) => multica(["issue", "list", ...args, "--limit", String(PAGE), "--offset", String(offset), "--fields", FIELDS]);
    const first = await page(0);
    const out = [...listOf(first, "issues")];
    const total = Number(first?.total ?? 0);
    if (!total) {
      // Une CLI sans total : page après page.
      let more = first?.has_more;
      while (more && out.length < cap) {
        const next = await page(out.length);
        out.push(...listOf(next, "issues"));
        more = next?.has_more && listOf(next, "issues").length > 0;
      }
      return { list: out, over: Boolean(more) };
    }
    const offsets = [];
    for (let o = PAGE; o < Math.min(total, cap); o += PAGE) offsets.push(o);
    const rest = [];
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (let o; (o = offsets.shift()) !== undefined; ) rest.push(...listOf(await page(o), "issues"));
    }));
    return { list: [...out, ...rest], over: total > cap };
  }

  /**
   * Ce qui entoure les tickets. Une liste qui n'a pas pu être lue garde sa valeur d'avant : sans les
   * flux, le tableau ne saurait plus prévenir qu'un agent va démarrer.
   */
  async function readMeta() {
    let missed = false;
    const before = news;
    const quiet = (p) => p.catch(() => ((missed = true), null));
    const kept = (res, key, make) => (res === null ? meta?.[key] ?? [] : make(listOf(res, key)));
    const [statuses, workflows, projects, labels, properties, members, squads, views, me] = await Promise.all([
      multica(["issue-status", "list", "--include-archived"]).catch(() => multica(["issue-status", "list"])),
      quiet(multica(["workflow", "list"])), quiet(multica(["project", "list"])), quiet(multica(["label", "list"])),
      quiet(multica(["property", "list"])), quiet(multica(["workspace", "member", "list"])), quiet(multica(["squad", "list"])),
      quiet(multica(["view", "list"])), multica(["user", "profile", "get"]).catch(() => null),
    ]);
    const next = {
      blind: workflows === null && !meta?.workflows.length, // les flux n'ont jamais pu être lus
      statuses: listOf(statuses, "statuses").filter((s) => KEY.test(s.key ?? "")).map((s) => ({
        key: s.key, name: text(s.name, 60), category: s.category, color: s.color, archived: Boolean(s.archived_at),
        // Un statut « garé » ne lance pas d'agent. Sans réponse du serveur, seul le backlog l'est.
        parked: s.parks_agent ?? s.key === "backlog",
      })),
      workflows: kept(workflows, "workflows", (l) => l.map((w) => ({
        id: w.id, name: text(w.name, 80), isDefault: Boolean(w.is_default), steps: (w.steps ?? []).map((s) => ({ key: s.status_key, to: handler(s.handler) })),
      }))),
      projects: kept(projects, "projects", (l) => l.map((p) => ({ id: p.id, name: text(p.title ?? p.name, 100), status: p.status, workflow: p.workflow_id ?? null, lead: who(p.lead_type, p.lead_id) }))),
      labels: kept(labels, "labels", (l) => l.map((x) => ({ id: x.id, name: text(x.name, 60), color: x.color }))),
      properties: kept(properties, "properties", (l) => l.filter((p) => !p.archived).map((p) => ({
        id: p.id, name: text(p.name, 60), type: p.type, options: (p.config?.options ?? []).map((o) => ({ id: o.id, name: text(o.name, 60), color: o.color })),
      }))),
      members: kept(members, "members", (l) => l.map((m) => ({ id: m.user_id ?? m.id, name: text(m.name, 80) }))),
      squads: kept(squads, "squads", (l) => l.filter((s) => !s.archived_at).map((s) => ({ id: s.id, name: text(s.name, 80) }))),
      views: kept(views, "views", (l) => l.map((v) => ({
        id: v.id, name: text(v.name, 80), query: v.query ?? {}, display: v.display ?? {}, scope: v.scope_type, project: v.scope_type === "project" ? v.scope_id : null,
        variant: v.scope_variant ?? null, shared: v.visibility === "workspace", revision: Number(v.revision) || null,
      }))),
      me: me?.user_id ?? me?.id ?? meta?.me ?? null,
    };
    metaAt = before !== news ? 0 : missed ? now() - META + RETRY : now();
    if (JSON.stringify(next) === JSON.stringify(meta)) return;
    meta = next;
    metaSeq = ++seq;
  }

  function put(list) {
    const v = seq + 1;
    let changed = false;
    for (const raw of list) {
      if (!UUID.test(raw?.id ?? "")) continue;
      const t = short(raw), old = issues.get(t.id);
      // Une lecture partie avant un déplacement ne doit pas remettre la carte à son ancienne place.
      if (old && String(t.updated ?? "") < String(old.t.updated ?? "")) continue;
      if (old && JSON.stringify(old.t) === JSON.stringify(t)) continue;
      issues.set(t.id, { v, t });
      changed = true;
    }
    if (changed) seq = v;
  }

  /** Ce que ces tickets citent et que nos listes n'ont pas : un statut, un projet, une étiquette, une équipe. */
  function strangers(list) {
    const known = new Set([...absent, ...meta.statuses.map((s) => s.key), ...[...meta.projects, ...meta.labels, ...meta.squads].map((x) => x.id)]);
    const cited = list.flatMap((i) => [KEY.test(i?.status ?? "") && i.status, i?.project_id, i?.assignee_type === "squad" && i.assignee_id, ...(i?.labels ?? []).map((l) => l.id ?? l)]);
    return [...new Set(cited)].filter((x) => x && !known.has(x));
  }
  /** Relit les listes si l'heure est venue (due), ou si un ticket cite quelque chose créé il y a peu. */
  async function relist(list, due = false) {
    if (!due && !strangers(list).length) return;
    await readMeta();
    for (const x of strangers(list)) absent.add(x);
  }

  /**
   * Des tickets connus manquent dans une lecture complète. Supprimés, ou passés entre deux pages parce
   * qu'un autre a changé de statut pendant la lecture ? On les relit avant de les effacer.
   */
  async function reallyGone(ids) {
    const lost = [], back = [], queue = [...ids];
    await Promise.all(Array.from({ length: LANES }, async () => {
      for (let id; (id = queue.shift()); ) {
        const raw = await multica(["issue", "get", id]).catch(() => null);
        raw?.id ? back.push(raw) : lost.push(id);
      }
    }));
    return { lost, back };
  }

  async function readAll(again = false) {
    const start = now();
    const due = !meta || start - metaAt > META || !fullAt;
    if (due) await readMeta();
    const keys = (done) => meta.statuses.filter((s) => isFinished(s.category) === done).map((s) => s.key).join(",");
    const [open, done] = await Promise.all([
      pages(["--status", keys(false)], MAX_OPEN),
      keys(true) ? pages(["--status", keys(true), "--sort", "created_at", "--direction", "desc"], MAX_DONE) : { list: [], over: false },
    ]);
    const list = [...open.list, ...done.list], seen = new Set(list.map((i) => i.id));
    over = open.over ? "open" : done.over ? "done" : null;
    let lost = [...issues.keys()].filter((id) => !seen.has(id));
    put(list);
    if (due) for (const x of strangers(list)) absent.add(x); // les listes viennent d'être lues
    else await relist(list);
    // Au-delà de la limite, un vieux ticket terminé sort simplement de la liste.
    const category = (id) => meta.statuses.find((s) => s.key === issues.get(id).t.status)?.category;
    const old = done.over ? lost.filter((id) => isFinished(category(id))) : [];
    lost = lost.filter((id) => !old.includes(id));
    if (lost.length > CHECK && !again) return readAll(true);
    if (lost.length && lost.length <= CHECK) {
      const got = await reallyGone(lost);
      lost = got.lost;
      put(got.back);
      await relist(got.back);
    }
    lost = [...lost, ...old];
    if (lost.length) {
      seq++;
      for (const id of lost) issues.delete(id), gone.push([seq, id]);
      gone = gone.slice(-2000);
    }
    readAt = fullAt = countAt = start;
  }

  /** Ce qui a bougé depuis la dernière lecture, avec une marge pour les horloges qui diffèrent. */
  async function readNew() {
    const start = now();
    const got = await pages(["--include-closed", "--updated-since", iso(readAt - 90_000), "--updated-until", iso(start + 90_000)], 600);
    if (got.over) return readAll();
    await relist(got.list, start - metaAt > META);
    const ended = got.list.some((i) => finished(i.status) !== finished(issues.get(i.id)?.t.status ?? i.status));
    put(got.list);
    readAt = start;
    if (ended) await unblock();
    // Un ticket supprimé ailleurs ne figure dans aucune lecture partielle : seul le compte le trahit.
    if (over || within(countAt, COUNT, start)) return;
    countAt = start;
    const count = async () => Number((await multica(["issue", "list", "--include-closed", "--limit", "1", "--fields", "id"]))?.total);
    const all = await count();
    if (!Number.isFinite(all) || all - issues.size === gap) return;
    await readAll();
    gap = all - issues.size; // un écart qui reste après une lecture complète n'en déclenche pas une autre chaque minute
  }

  const finished = (key) => isFinished(meta.statuses.find((s) => s.key === key)?.category ?? key);
  /** Un ticket vient de finir ou de rouvrir : ceux qu'il bloquait changent, sans que Multica les dise modifiés. */
  async function unblock() {
    const { list, over: more } = await pages(["--blocked"], 300).catch(() => ({ list: [], over: true }));
    if (more) return;
    const still = new Map(list.map((i) => [i.id, i])), v = seq + 1;
    let changed = false;
    for (const [id, x] of issues) {
      const blocked = Number(still.get(id)?.blocked_count) || undefined;
      if (x.t.blocked === blocked) continue;
      const { blocked: _, ...t } = x.t;
      issues.set(id, { v, t: blocked ? { ...t, blocked } : t });
      changed = true;
    }
    if (changed) seq = v;
  }

  /** Une seule lecture à la fois, partagée par tous ceux qui la demandent. */
  function refresh(force = false, soon = false) {
    if (!force) {
      if (busy && !soon) return busy;
      if (fullAt && metaAt && within(readAt, soon ? SOON : FRESH, now())) return Promise.resolve();
    }
    const before = busy;
    const job = (async () => {
      await before?.catch(() => {});
      if (force) metaAt = 0;
      await (force || !fullAt || !within(fullAt, FULL, now()) ? readAll() : readNew());
    })();
    busy = job;
    const free = () => { if (busy === job) busy = null; };
    job.then(free, free);
    return job;
  }

  function answer(since) {
    const all = !since;
    return {
      epoch, seq, over, readAt: iso(readAt),
      ...(all || metaSeq > since ? { meta } : {}),
      full: all,
      issues: [...issues.values()].filter((x) => all || x.v > since).map((x) => x.t),
      gone: all ? [] : gone.filter(([v, id]) => v > since && !issues.has(id)).map(([, id]) => id),
    };
  }

  // ---------- vues enregistrées ----------

  /** Les tickets que Multica range dans une vue : pour les filtres que le tableau ne sait pas refaire. */
  async function viewIds(id) {
    const ids = [];
    let cursor = null;
    for (let n = 0; n < 20; n++) {
      const got = await multica(["view", "issues", id, "--limit", "100", "--fields", "id", ...(cursor ? ["--cursor", cursor] : [])]);
      ids.push(...listOf(got, "issues").map((i) => i.id));
      cursor = got?.next_cursor;
      if (!cursor || !/^[\w+/=.:-]{1,2000}$/.test(cursor)) break;
    }
    return { ids, over: Boolean(cursor) };
  }

  // ---------- déplacer une carte ----------

  const reason = (e) => {
    try {
      const skipped = JSON.parse(e.stdout ?? "").results?.find((r) => r.outcome === "skipped");
      return skipped ? text(skipped.message ?? skipped.code, 300) : null;
    } catch {
      return null;
    }
  };

  /** Contrôle la demande et la traduit en commandes, dans l'ordre où elles partiront. */
  function plan({ id, set = {}, before, after, place, noStart }) {
    if (!UUID.test(id ?? "")) throw bad("Ce ticket n’a pas pu être modifié. Actualise le tableau.");
    if (!set || typeof set !== "object" || Array.isArray(set)) throw bad("Ce ticket n’a pas pu être modifié. Actualise le tableau.");
    const batch = [], extra = [];
    // Projet, puis statut, puis responsable : chacune peut lancer un agent. Seule la dernière en a le
    // droit, sinon celui qu'on quitte partirait au travail juste avant celui qu'on a choisi.
    const main = [];
    const known = new Set(["status", "owner", "project", "priority", "start", "due", "property"]);
    for (const k of Object.keys(set)) if (!known.has(k)) throw bad(`Cette page est trop ancienne : recharge-la (champ inattendu : ${k.slice(0, 30)}).`);
    if ("project" in set) {
      if (set.project !== null && !UUID.test(set.project)) throw bad("Ce projet n’existe plus. Actualise le tableau.");
      batch.push(`--project=${set.project ?? ""}`);
    }
    if ("priority" in set) {
      if (!PRIORITIES.has(set.priority)) throw bad("Cette priorité n’existe pas. Actualise le tableau.");
      batch.push("--priority", set.priority);
    }
    for (const [k, flag] of [["start", "--start-date"], ["due", "--due-date"]]) {
      if (!(k in set)) continue;
      if (set[k] !== null && (!DAY.test(set[k]) || Number.isNaN(Date.parse(set[k])))) throw bad("Cette date n’existe pas. Choisis-la dans le calendrier.");
      batch.push(`${flag}=${set[k] ?? ""}`);
    }
    if (batch.length) main.push(["issue", "batch", "update", id, ...batch]);
    if ("property" in set) {
      const p = meta?.properties.find((x) => x.id === set.property?.id), v = set.property?.value;
      if (!p) throw bad("Cette propriété n’existe plus. Actualise le tableau.");
      if (v !== null && (typeof v !== "string" || !v || v.length > 500)) throw bad("Écris une valeur de 500 caractères au plus.");
      if (v !== null && p.options.length && !p.options.some((o) => o.id === v)) throw bad("Cette valeur n’est plus proposée. Actualise le tableau et choisis-en une autre.");
      extra.push(v === null ? ["issue", "property", "unset", id, `--name=${p.id}`] : ["issue", "property", "set", id, `--name=${p.id}`, `--value=${v}`]);
    }
    if ("status" in set) {
      if (!meta?.statuses.some((s) => s.key === set.status && !s.archived)) throw bad("Ce statut n’existe plus. Actualise le tableau.");
      main.push(["issue", "status", id, set.status]);
    }
    if ("owner" in set) {
      const m = set.owner === null ? null : OWNER.exec(set.owner ?? "");
      if (set.owner !== null && !m) throw bad("Ce responsable n’existe plus. Actualise le tableau.");
      main.push(m ? ["issue", "assign", id, "--to-id", m[2]] : ["issue", "assign", id, "--unassign"]);
    }
    const steps = [...main.map((a, i) => (!a.includes("--unassign") && (noStart === true || i < main.length - 1) ? [...a, "--no-start"] : a)), ...extra];
    for (const x of [before, after]) if (x !== undefined && x !== null && (!UUID.test(x) || x === id)) throw bad("Cette place n’existe plus. Actualise le tableau.");
    if (place !== undefined && !["top", "bottom"].includes(place)) throw bad("Cette place n’existe plus. Actualise le tableau.");
    const order = before ? ["--before", before] : after ? ["--after", after] : place ? [`--${place}`] : null;
    // Changer de colonne pose déjà le ticket tout en haut : rien de plus à demander.
    if (order && !("status" in set && place === "top")) steps.push(["issue", "reorder", id, ...order]);
    if (!steps.length) throw bad("Rien n’a changé.");
    return steps;
  }

  async function move(body) {
    if (!meta) await readMeta();
    const steps = plan(body ?? {});
    let warning = null, done = 0;
    for (const args of steps) {
      try {
        await multica(args);
        done++;
      } catch (e) {
        const why = reason(e);
        if (!done) throw why ? bad(`Multica a refusé : ${why}`, 409) : e;
        // Le début a déjà changé dans Multica : on le dit, au lieu de faire croire à un échec complet.
        warning = args[1] === "reorder" ? "Le ticket a changé de colonne, mais Multica n’a pas gardé la place choisie." : `Une partie du changement n’est pas passée${why ? ` : ${why}` : ". Actualise le tableau pour voir où il en est."}`;
        break;
      }
    }
    const fresh = await multica(["issue", "get", body.id]).catch(() => null);
    if (fresh?.id) put([fresh]);
    else readAt = Math.min(readAt, now() - FRESH);
    // Un simple changement d'ordre ne regarde que le tableau.
    if (steps.some((a) => ["status", "assign"].includes(a[1]) || a.some((x) => x.startsWith("--project=")))) onChange();
    return { issue: issues.get(body.id)?.t ?? null, warning };
  }

  // ---------- adresses ----------

  /** Les droits sont déjà vérifiés par actions.mjs : une écriture demande une session. */
  async function handle(req, res, path, url, { readJson, send }) {
    if (path === "/api/board" && req.method === "GET") {
      const q = url.searchParams;
      await refresh(q.get("force") === "1", q.get("soon") === "1");
      const since = q.get("epoch") === epoch ? Number(q.get("since")) || 0 : 0;
      return send(res, 200, answer(since)), true;
    }
    // Statuts, flux et projets seuls : de quoi prévenir qu'un agent va démarrer, sans lire les tickets.
    if (path === "/api/board/meta" && req.method === "GET") {
      if (!meta || !within(metaAt, META, now())) await readMeta();
      return send(res, 200, { meta }), true;
    }
    const v = /^\/api\/board\/view\/([^/]+)$/.exec(path);
    if (v && req.method === "GET") {
      if (!UUID.test(v[1])) throw bad("Cette vue n’existe plus. Actualise le tableau.");
      return send(res, 200, await viewIds(v[1])), true;
    }
    if (path === "/api/board/move" && req.method === "POST") return send(res, 200, await move(await readJson(req))), true;
    return false;
  }

  /** Une commande du bureau vient de passer : si elle touche une liste (projet, vue…), la prochaine lecture la relira. */
  const heard = (args) => { if (Array.isArray(args) && LISTS.has(args[0])) news++, (metaAt = 0); };

  return { handle, refresh, answer, move, plan, viewIds, heard };
}
