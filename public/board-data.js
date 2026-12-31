// Tableau des tickets : les règles seules, sans affichage. Mêmes règles que Multica pour les
// colonnes, les déplacements permis et les vues enregistrées.
import { finder } from "./find.js";
import { baseLabel } from "./statuses.js";

export const LAYOUTS = [["board", "Tableau", "columns-3"], ["swimlane", "Couloirs", "rows-3"], ["list", "Liste", "list"], ["table", "Grille", "table-2"], ["gantt", "Planning", "chart-gantt"]];
export const PRIORITIES = [["urgent", "Urgente"], ["high", "Haute"], ["medium", "Moyenne"], ["low", "Basse"], ["none", "Sans priorité"]];
export const SORTS = [["position", "Ordre à la main"], ["status", "Statut"], ["priority", "Priorité"], ["start_date", "Date de début"], ["due_date", "Échéance"], ["created_at", "Création"], ["updated_at", "Dernier changement"], ["title", "Titre"]];
export const DUES = [["overdue", "En retard"], ["today", "Aujourd’hui"], ["this_week", "Cette semaine"], ["next_7_days", "Dans les 7 jours"], ["none", "Sans échéance"]];
export const PROJECT_STATES = [["planned", "Prévu"], ["in_progress", "En cours"], ["paused", "En pause"], ["completed", "Terminé"], ["cancelled", "Annulé"]];
export const PRESETS = [["today", "Aujourd’hui", 1], ["last_3_days", "3 derniers jours", 3], ["last_7_days", "7 derniers jours", 7]];
/** Ce qu'une carte peut montrer (les noms sont ceux de Multica). */
export const CARD = [["priority", "Priorité"], ["assignee", "Responsable"], ["project", "Projet"], ["labels", "Étiquettes"], ["dueDate", "Échéance"], ["startDate", "Date de début"], ["childProgress", "Avancée des sous-tickets"]];
export const TABLE = [["identifier", "Référence"], ["title", "Titre"], ["status", "Statut"], ["priority", "Priorité"], ["assignee", "Responsable"], ["project", "Projet"], ["labels", "Étiquettes"], ["start_date", "Début"], ["due_date", "Échéance"], ["child_progress", "Sous-tickets"], ["creator", "Créé par"], ["created_at", "Création"], ["updated_at", "Dernier changement"]];
/** Filtres qui acceptent « n'est pas » : nom du filtre → nom chez Multica. */
export const DIMS = [["status", "Statut"], ["priority", "Priorité"], ["owner", "Responsable"], ["project", "Projet"], ["label", "Étiquette"], ["due", "Échéance"], ["creator", "Créé par"], ["projectStatus", "État du projet"]];
/** Chez Multica, « sans valeur » dans un filtre de propriété s'écrit ainsi. */
const NO_VALUE = "__none__";
const NEGATED = { status: "status", priority: "priority", owner: "assignee", creator: "creator", project: "project", projectStatus: "projectStatus", label: "label", due: "dueDate" };

const RANK = Object.fromEntries(PRIORITIES.map(([k], i) => [k, i]));
const FINISHED = new Set(["done", "completed", "cancelled", "canceled", "closed"]);

export const blankFilters = () => ({ status: [], priority: [], owner: [], creator: [], project: [], projectStatus: [], label: [], due: [], props: {}, not: [], running: false, idle: false, blocked: false, date: null });
export const blankState = () => ({
  layout: "board", group: "status", lanes: "project", tableGroup: "none", sort: "position", dir: "asc", subs: true, zoom: "week", ganttDone: true,
  card: { priority: true, assignee: true, project: true, labels: true, dueDate: true, startDate: false, childProgress: true }, cardProps: [],
  cols: ["identifier", "title", "status", "priority", "assignee", "project", "due_date", "updated_at"],
  hidden: ["cancelled"], q: "", f: blankFilters(), view: null,
});

// ---------- ce que l'on sait de l'espace de travail ----------

/** Range ce que le serveur envoie pour répondre vite : statuts, flux, projets, noms. */
export function contextOf(meta, { agents = [], running = new Map() } = {}) {
  const by = (list) => new Map((list ?? []).map((x) => [x.id, x]));
  const statuses = new Map((meta?.statuses ?? []).map((s, i) => [s.key, { ...s, name: baseLabel(s.key) ?? s.name, rank: i }]));
  return {
    meta, running, me: meta?.me ? `member:${meta.me}` : null, statuses,
    projects: by(meta?.projects), labels: by(meta?.labels), props: by(meta?.properties), workflows: by(meta?.workflows),
    normal: (meta?.workflows ?? []).find((w) => w.isDefault) ?? null,
    people: new Map([
      ...agents.map((a) => [`agent:${a.id}`, a.name]), ...(meta?.squads ?? []).map((s) => [`squad:${s.id}`, s.name]), ...(meta?.members ?? []).map((m) => [`member:${m.id}`, m.name]),
    ]),
  };
}
export const isDone = (ctx, key) => FINISHED.has(ctx.statuses.get(key)?.category ?? key);
const isParked = (ctx, key) => !isDone(ctx, key) && (ctx.statuses.get(key)?.parked ?? key === "backlog");
/** Une étape peut confier le ticket à son créateur ou au responsable du projet, sans nommer personne. */
const ROLES = { creator: "Créateur du ticket", project_lead: "Responsable du projet" };
export const nameOf = (ctx, owner) => (!owner ? "Personne" : ROLES[owner] ?? ctx.people.get(owner) ?? { agent: "Agent archivé", squad: "Équipe archivée", member: "Ancien membre" }[owner.split(":")[0]]);
export const projectName = (ctx, id) => (!id ? "Sans projet" : ctx.projects.get(id)?.name ?? "Projet archivé");
const starts = (owner) => /^(agent|squad):/.test(owner ?? "");

// ---------- flux de travail ----------

/** Le flux d'un projet : le sien, sinon celui par défaut. Hors projet, il n'y a pas de passage de main. */
const flowOf = (ctx, project) => (project ? ctx.workflows.get(ctx.projects.get(project)?.workflow) ?? ctx.normal : null);
/** Un ticket peut-il aller à ce statut ? Hors projet, c'est le flux par défaut qui compte. */
export function allows(ctx, t, status, project = t.project) {
  if (t.status === status) return true;
  const s = ctx.statuses.get(status);
  if (!s || s.archived) return false;
  const flow = flowOf(ctx, project) ?? ctx.normal;
  return !flow || flow.steps.some((x) => x.key === status);
}
export const flowName = (ctx, t, project = t.project) => (flowOf(ctx, project) ?? ctx.normal)?.name ?? "";
/** À qui une étape confie vraiment ce ticket. */
const handlerOf = (ctx, to, t, project) => (to === "creator" ? t.by ?? null : to === "project_lead" ? ctx.projects.get(project)?.lead ?? null : to ?? null);

/**
 * Ce qu'un changement déclenche : { to, run } si le ticket change de mains ou si un agent part au
 * travail, sinon null. Dans le doute, on prévient : un clic de trop vaut mieux qu'un agent lancé pour rien.
 * Un couloir change plusieurs choses d'un coup : c'est l'état d'arrivée qui compte (projet, puis
 * statut, puis responsable, dans l'ordre où le serveur les envoie).
 */
export function effectOf(ctx, t, set) {
  const status = set.status ?? t.status, stops = isDone(ctx, status) || isParked(ctx, status);
  const project = set.project !== undefined ? set.project : t.project ?? null, moved = status !== t.status, rehomed = project !== (t.project ?? null);
  if (set.owner !== undefined && (moved || rehomed || set.owner !== (t.owner ?? null))) return starts(set.owner) && !stops ? { to: set.owner, run: true } : null;
  if (!moved && !rehomed) return null;
  const flow = flowOf(ctx, project), step = flow?.steps.find((x) => x.key === status), to = handlerOf(ctx, step?.to, t, project);
  if (to) return { to, run: starts(to) && !stops };
  // Les flux n'ont pas pu être lus : impossible de savoir si une étape lance un agent.
  if (project && ctx.meta?.blind && !stops) return { to: null, run: true };
  if (moved && starts(t.owner) && !stops && (isParked(ctx, t.status) || !ctx.statuses.has(t.status))) return { to: t.owner, run: true };
  // Un statut absent du nouveau flux : Multica choisira une autre étape, qui peut lancer un agent.
  return !moved && flow && !step && !flow.isDefault && flow.steps.some((x) => x.to) ? { to: null, run: true } : null;
}

// ---------- ce que l'on peut montrer ----------

/** L'écran du tableau : "wait" (rien de lu), "error" (pas pu lire), "door" (pas le droit) ou "board". */
export function screenOf({ access, meta, error }) {
  if (error && !(meta && access?.canRead)) return "error";
  return !access ? "wait" : !access.canRead ? "door" : meta ? "board" : "wait";
}

/** Les statuts masqués qui comptent ici : aucun quand on filtre par statut, ni quand les colonnes sont autre chose. */
export const hiddenIn = (state) => new Set((state.layout === "swimlane" || (["board", "list"].includes(state.layout) && state.group === "status")) && !state.f.status.length ? state.hidden : []);

// ---------- filtres ----------

export const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weekEnd = (day) => addDays(day, (7 - (new Date(`${day}T12:00:00Z`).getUTCDay() || 7)) % 7);
function dueIn(t, bucket, today, done) {
  if (bucket === "none") return !t.due;
  if (!t.due) return false;
  if (bucket === "overdue") return t.due < today && !done;
  if (bucket === "today") return t.due === today;
  return t.due >= today && t.due <= (bucket === "this_week" ? weekEnd(today) : addDays(today, 6));
}
const has = (list, v) => list.includes(v ?? "none");
function propIs(t, id, wanted) {
  const v = t.props?.[id];
  return wanted.some((w) => (w === "none" ? v === undefined : Array.isArray(v) ? v.map(String).includes(String(w)) : v !== undefined && String(v) === String(w)));
}
/** Le jour d'une date, à l'heure du bureau. */
export function dayIn(tz) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }); // le créer coûte cher : une fois pour toutes
  return (at) => format.format(new Date(at));
}

export function filterOf(ctx, state, { today, dayOf, only = null }) {
  const { f } = state, fits = finder(state.q);
  const range = !f.date ? null : f.date.preset ? [addDays(today, 1 - (PRESETS.find(([k]) => k === f.date.preset)?.[2] ?? 1)), today] : [f.date.from, f.date.to];
  const tests = {
    status: (t) => f.status.includes(t.status), priority: (t) => has(f.priority, t.priority), owner: (t) => has(f.owner, t.owner), creator: (t) => has(f.creator, t.by),
    project: (t) => has(f.project, t.project), projectStatus: (t) => f.projectStatus.includes(ctx.projects.get(t.project)?.status),
    label: (t) => (t.labels ?? []).some((l) => f.label.includes(l)) || (f.label.includes("none") && !t.labels), due: (t) => f.due.some((b) => dueIn(t, b, today, isDone(ctx, t.status))),
  };
  const active = Object.keys(tests).filter((k) => f[k].length).map((k) => [tests[k], f.not.includes(k)]);
  const props = Object.entries(f.props).filter(([, v]) => v.length);
  return (t) => {
    if (only && !only.has(t.id)) return false;
    if (!state.subs && t.parent) return false;
    for (const [test, not] of active) if (test(t) === not) return false;
    for (const [id, v] of props) if (!propIs(t, id, v)) return false;
    if (f.blocked && !t.blocked) return false;
    if (f.running && !ctx.running.has(t.id)) return false;
    if (f.idle && ctx.running.has(t.id)) return false;
    if (range) {
      const at = f.date.field === "created_at" ? t.created : t.updated;
      if (!at || dayOf(at) < range[0] || dayOf(at) > range[1]) return false;
    }
    return fits(`${t.key} ${t.title}`);
  };
}
export const countFilters = (f) => DIMS.filter(([k]) => f[k].length).length + Object.values(f.props).filter((v) => v.length).length + [f.running, f.idle, f.blocked, f.date].filter(Boolean).length;

// ---------- ordre ----------

/** L'ordre vraiment montré : rangés à la main n'a pas de sens dans des colonnes autres que les statuts, les plus récents passent devant. */
export const orderOf = ({ sort, dir, group, layout }) => (sort !== "position" ? { sort, dir } : group !== "status" && ["board", "list"].includes(layout) ? { sort: "created_at", dir: "desc" } : { sort, dir: "asc" });
export const defaultDir = (sort) => (["created_at", "updated_at"].includes(sort) ? "desc" : "asc");
export function sorter(ctx, sort, dir) {
  const prop = /^property:(.+)$/.exec(sort)?.[1], options = prop && new Map((ctx.props.get(prop)?.options ?? []).map((o, i) => [o.id, i]));
  const read = {
    position: (t) => t.position, status: (t) => ctx.statuses.get(t.status)?.rank ?? 999, priority: (t) => RANK[t.priority ?? "none"], start_date: (t) => t.start, due_date: (t) => t.due,
    created_at: (t) => t.created, updated_at: (t) => t.updated, title: (t) => t.title, identifier: (t) => Number(/\d+$/.exec(t.key ?? "")?.[0] ?? 0),
    assignee: (t) => (t.owner ? nameOf(ctx, t.owner) : undefined), project: (t) => (t.project ? projectName(ctx, t.project) : undefined), creator: (t) => (t.by ? nameOf(ctx, t.by) : undefined),
  }[sort] ?? (prop ? (t) => (options.size ? options.get(t.props?.[prop]) : t.props?.[prop]) : (t) => t.position);
  const way = sort !== "position" && dir === "desc" ? -1 : 1;
  const plain = (a, b) => (typeof a === "string" && typeof b === "string" && !/^\d{4}-/.test(a) ? a.localeCompare(b, "fr", { numeric: true }) : a < b ? -1 : a > b ? 1 : 0);
  return (a, b) => {
    const x = read(a), y = read(b);
    // Ce qui n'a pas de valeur reste à la fin, dans les deux sens.
    if (x === undefined || y === undefined) return x === y ? a.position - b.position : x === undefined ? 1 : -1;
    return way * plain(x, y) || a.position - b.position || String(b.created).localeCompare(String(a.created));
  };
}

// ---------- colonnes ----------

const statusColumn = (ctx, key) => {
  const s = ctx.statuses.get(key);
  return { key, name: s?.name ?? key, color: s?.color, set: { status: key }, done: isDone(ctx, key), archived: Boolean(s?.archived) };
};
/** Un seul projet à l'écran : le tableau suit l'ordre de son flux. */
export const soleProject = (state) => (state.f.project.length === 1 && state.f.project[0] !== "none" && !state.f.not.includes("project") ? state.f.project[0] : null);

/** Les colonnes d'un regroupement, dans l'ordre, avec ce que change une carte qu'on y pose. */
export function columnsOf(ctx, state, tickets, group = state.group) {
  const used = new Map();
  const prop = /^property:(.+)$/.exec(group)?.[1];
  const keyOf = group === "status" ? (t) => t.status : group === "assignee" ? (t) => t.owner ?? "" : group === "project" ? (t) => t.project ?? "" : prop ? (t) => t.props?.[prop] ?? "" : () => "";
  for (const t of tickets) {
    const v = keyOf(t);
    for (const k of Array.isArray(v) ? v : [v]) used.has(k) ? used.get(k).push(t) : used.set(k, [t]);
  }
  const fill = (c) => ({ ...c, tickets: used.get(c.key) ?? [] });
  if (group === "status") {
    const flow = flowOf(ctx, soleProject(state)), catalog = [...ctx.statuses.keys()];
    const order = flow ? flow.steps.map((s) => s.key) : catalog.filter((k) => !ctx.statuses.get(k).archived);
    const wanted = state.f.status.length ? (k) => state.f.status.includes(k) !== state.f.not.includes("status") : () => true;
    const extra = [...used.keys()].filter((k) => !order.includes(k)).sort((a, b) => catalog.indexOf(a) - catalog.indexOf(b));
    return [...order, ...extra].filter(wanted).map((k) => ({ ...fill(statusColumn(ctx, k)), to: flow?.steps.find((s) => s.key === k)?.to ?? null, outside: Boolean(flow) && extra.includes(k) }));
  }
  const byName = (a, b) => (a.key ? 1 : 0) - (b.key ? 1 : 0) || a.name.localeCompare(b.name, "fr");
  if (group === "assignee") return [...used.keys()].map((k) => fill({ key: k, name: nameOf(ctx, k || null), owner: k || null, set: { owner: k || null } })).sort(byName);
  if (group === "project") return [...used.keys()].map((k) => fill({ key: k, name: projectName(ctx, k), set: { project: k || null } })).sort(byName);
  if (prop) {
    const options = ctx.props.get(prop)?.options ?? [], known = new Set(["", ...options.map((o) => o.id)]);
    return [
      ...[{ key: "", name: "Sans valeur" }, ...options.map((o) => ({ key: o.id, name: o.name, color: o.color }))].map((c) => fill({ ...c, set: { property: { id: prop, value: c.key || null } } })),
      // Un choix retiré de la propriété : ses tickets restent visibles, mais rien ne peut plus y aller.
      ...[...used.keys()].filter((k) => !known.has(k)).map((k) => fill({ key: k, name: "Choix supprimé", set: {}, archived: true })),
    ];
  }
  return [{ key: "all", name: "Tous les tickets", set: {}, tickets }];
}

/** Les couloirs : une rangée par projet, par responsable ou par ticket parent. */
export function lanesOf(ctx, state, tickets, all) {
  if (state.lanes !== "parent") return columnsOf(ctx, state, tickets, state.lanes);
  const rows = new Map();
  const parents = new Set(tickets.map((t) => t.parent).filter(Boolean));
  for (const t of tickets) {
    if (parents.has(t.id)) continue; // il a déjà sa rangée
    const k = t.parent ?? "";
    rows.has(k) ? rows.get(k).push(t) : rows.set(k, [t]);
  }
  return [...rows].map(([k, list]) => ({ key: k, name: k ? all.get(k)?.title ?? "Ticket parent" : "Sans ticket parent", ref: k ? all.get(k)?.key : null, open: k || null, set: null, tickets: list }))
    .sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || a.name.localeCompare(b.name, "fr"));
}

/** Les premiers couloirs, jusqu'à limit cartes dessinées : la suite vient quand on approche du bas. */
export function nearLanes(lanes, columns, { limit, closed, size }) {
  const near = [];
  for (let left = limit, i = 0; i < lanes.length && left > 0; i++) {
    const l = lanes[i], cells = closed(l) ? null : columns.map((c) => ({ c, list: l.tickets.filter((t) => t.status === c.key), size: size(l, c) }));
    near.push({ key: l.key, l, closed: !cells, cells: cells ?? [] });
    left -= (cells ?? []).reduce((n, x) => n + Math.min(x.size, x.list.length), 3); // un couloir presque vide coûte aussi
  }
  return near;
}

/** Avancée des sous-tickets : parent → { done, total }. */
export function progressOf(ctx, all) {
  const out = new Map();
  for (const t of all) {
    if (!t.parent) continue;
    const p = out.get(t.parent) ?? { done: 0, total: 0 };
    p.total++;
    if (isDone(ctx, t.status)) p.done++;
    out.set(t.parent, p);
  }
  return out;
}

/** Les changements partis vers Multica : chacun s'affiche jusqu'à sa propre réponse, sans emporter les autres. */
export function createPending() {
  const on = new Map(); // ticket → changements en route, dans l'ordre
  return {
    has: (id) => on.has(id),
    over: (t) => (t && on.has(t.id) ? Object.assign({ ...t }, ...on.get(t.id)) : t),
    /** Ajoute un changement et rend de quoi le retirer. */
    add(id, change) {
      on.set(id, [...(on.get(id) ?? []), change]);
      return () => {
        const rest = (on.get(id) ?? []).filter((x) => x !== change);
        rest.length ? on.set(id, rest) : on.delete(id);
      };
    },
  };
}

/** Où poser la carte : ses voisines dans la colonne d'arrivée, sans elle-même. */
export function placeIn(list, id, index) {
  const rest = list.filter((t) => t.id !== id), at = Math.max(0, Math.min(index, rest.length));
  if (!rest.length) return { place: "top" };
  return at === 0 ? { place: "top" } : at >= rest.length ? { after: rest.at(-1).id } : { before: rest[at].id };
}

// ---------- vues enregistrées de Multica ----------

const owners = (list) => (list ?? []).map((a) => `${a.type}:${a.id}`);
const splitOwner = (o) => ({ type: o.split(":")[0], id: o.slice(o.indexOf(":") + 1) });

/** Une vue de Multica → l'état du tableau. `exact` est faux si un filtre ne peut pas être refait ici. */
export function stateOfView(view, base = blankState()) {
  const q = view.query ?? {}, d = view.display ?? {}, f = blankFilters();
  let exact = !["my"].includes(view.scope) && (!view.variant || ["all", "any"].includes(view.variant)) && !q.unreadFilter && !q.advancedFilter;
  f.status = [...(q.statusFilters ?? [])];
  f.priority = [...(q.priorityFilters ?? [])];
  f.owner = [...owners(q.assigneeFilters), ...(q.includeNoAssignee ? ["none"] : [])];
  f.creator = owners(q.creatorFilters);
  f.project = [...(q.projectFilters ?? []), ...(q.includeNoProject ? ["none"] : [])];
  if (view.project && !f.project.length) f.project = [view.project];
  f.projectStatus = [...(q.projectStatusFilters ?? [])];
  f.label = [...(q.labelFilters ?? [])];
  f.due = (q.dueDateFilters ?? []).filter((x) => typeof x === "string");
  if (f.due.length !== (q.dueDateFilters ?? []).length || (q.relationFilters ?? []).length) exact = false;
  for (const [id, v] of Object.entries(q.propertyFilters ?? {})) {
    if (!Array.isArray(v) || v.some((x) => x && typeof x === "object")) exact = false;
    else if (v.length) f.props[id] = v.map((x) => (x === NO_VALUE ? "none" : String(x)));
  }
  f.not = Object.entries(NEGATED).filter(([, name]) => (q.negatedFilters ?? []).includes(name)).map(([k]) => k);
  f.running = Boolean(q.agentRunningFilter);
  f.idle = Boolean(q.agentIdleFilter);
  f.date = q.dateFilter?.field ? { ...q.dateFilter } : null;
  const known = (v, list) => (list.includes(v) || /^property:/.test(v ?? "") ? v : undefined);
  const start = blankState();
  return {
    exact,
    state: {
      ...start, hidden: base.hidden, view: view.id, f,
      layout: known(d.viewMode, LAYOUTS.map(([k]) => k)) ?? start.layout, group: known(d.grouping, ["status", "assignee", "project"]) ?? start.group,
      lanes: ["parent", "project", "assignee"].includes(d.swimlaneGrouping) ? d.swimlaneGrouping : start.lanes, tableGroup: known(d.tableGrouping, ["none", "status", "assignee", "project"]) ?? start.tableGroup,
      sort: known(d.sortBy, SORTS.map(([k]) => k)) ?? start.sort, dir: d.sortDirection === "desc" ? "desc" : "asc", subs: d.showSubIssues !== false,
      card: { ...start.card, ...Object.fromEntries(CARD.map(([k]) => [k, d.cardProperties?.[k]]).filter(([, v]) => typeof v === "boolean")) }, cardProps: [...(d.cardPropertyIds ?? [])],
      cols: d.tableColumns?.length ? d.tableColumns.map((c) => c.key).filter((k) => /^property:/.test(k) || TABLE.some(([x]) => x === k)) : start.cols,
      zoom: ["day", "week", "month"].includes(d.ganttZoom) ? d.ganttZoom : start.zoom, ganttDone: d.ganttShowCompleted !== false,
    },
  };
}

/** Ce qu'une vue de Multica ne sait pas garder, en clair. */
export function lostIn(state) {
  const { f } = state;
  return [
    state.q.trim() ? "la recherche" : "", f.label.includes("none") ? "« Sans étiquette »" : "", f.blocked ? "« Bloqué par un autre ticket »" : "",
    SORTS.some(([k]) => k === state.sort) || /^property:/.test(state.sort) ? "" : `le tri par « ${TABLE.find(([k]) => k === state.sort)?.[1] ?? "cette colonne"} »`,
  ].filter(Boolean);
}
/** Les valeurs d'un filtre de propriété, avec leur type d'origine (« oui » est un booléen chez Multica). */
const typed = (v) => (v === "none" ? NO_VALUE : v === "true" ? true : v === "false" ? false : v);
function propFilters(props, before = {}) {
  return Object.fromEntries(Object.entries(props).filter(([, v]) => v.length).map(([id, v]) => {
    const old = new Map((Array.isArray(before[id]) ? before[id] : []).map((x) => [String(x === NO_VALUE ? "none" : x), x]));
    return [id, v.map((x) => old.get(x) ?? typed(x))];
  }));
}
/**
 * L'état du tableau → ce que Multica enregistre. Les réglages qu'on ne connaît pas ici sont gardés.
 * La révision lue part avec : si la vue a changé entre-temps dans Multica, il refuse au lieu d'écraser.
 */
export function definitionOf(state, view = null, exact = true) {
  const { f } = state, out = view?.revision ? { revision: view.revision } : {};
  const { sort, dir } = orderOf(SORTS.some(([k]) => k === state.sort) || /^property:/.test(state.sort) ? state : { ...state, sort: "created_at" });
  if (exact) {
    out.query = {
      ...(view?.query ?? {}),
      statusFilters: f.status, priorityFilters: f.priority, assigneeFilters: f.owner.filter((o) => o !== "none").map(splitOwner), includeNoAssignee: f.owner.includes("none"),
      creatorFilters: f.creator.map(splitOwner), projectFilters: f.project.filter((p) => p !== "none"), includeNoProject: f.project.includes("none"), projectStatusFilters: f.projectStatus,
      labelFilters: f.label.filter((l) => l !== "none"), dueDateFilters: f.due, propertyFilters: propFilters(f.props, view?.query?.propertyFilters), negatedFilters: f.not.filter((k) => f[k]?.length).map((k) => NEGATED[k]),
      agentRunningFilter: f.running, agentIdleFilter: f.idle, dateFilter: f.date,
    };
  }
  const widths = new Map((view?.display?.tableColumns ?? []).map((c) => [c.key, c.width]));
  out.display = {
    ...(view?.display ?? {}),
    viewMode: state.layout, grouping: state.group, swimlaneGrouping: state.lanes, tableGrouping: state.tableGroup, sortBy: sort,
    sortDirection: dir, showSubIssues: state.subs, cardProperties: { ...(view?.display?.cardProperties ?? {}), ...state.card }, cardPropertyIds: state.cardProps,
    tableColumns: state.cols.map((key) => ({ key, width: widths.get(key) ?? (key === "title" ? 360 : 150) })), ganttZoom: state.zoom, ganttShowCompleted: state.ganttDone,
  };
  return out;
}
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
/** L'affichage a-t-il changé depuis l'ouverture de la vue ? */
export const sameSetup = (a, b) => {
  const pick = ({ q, hidden, view, mine, ...s }) => JSON.stringify(sorted(s));
  return pick(a) === pick(b);
};
/** L'affichage personnel : celui d'avant la vue ouverte, sans ses filtres. Les colonnes masquées valent partout. */
export function ownState({ mine, ...state }) {
  return { ...(state.view ? mine ?? blankState() : state), hidden: state.hidden, view: null, q: "", f: blankFilters() };
}
/** Relit un état enregistré dans le navigateur : ce qui manque ou a changé de forme reprend sa valeur de départ. */
export function restoreState(raw) {
  const base = blankState();
  if (!raw || typeof raw !== "object") return base;
  const out = { ...base };
  for (const k of Object.keys(base)) if (raw[k] !== undefined && k !== "f" && (base[k] === null || (typeof raw[k] === typeof base[k] && Array.isArray(raw[k]) === Array.isArray(base[k])))) out[k] = raw[k];
  out.card = { ...base.card, ...out.card };
  if (!LAYOUTS.some(([k]) => k === out.layout)) out.layout = base.layout;
  if (raw.mine) out.mine = restoreState({ ...raw.mine, mine: null });
  for (const [k, v] of Object.entries(raw.f ?? {})) if (k in base.f && (base.f[k] === null || (typeof v === typeof base.f[k] && Array.isArray(v) === Array.isArray(base.f[k])))) out.f[k] = v;
  return out;
}

// ---------- fichier pour un tableur ----------

/** Une cellule sûre : un titre qui commence par « = » ne doit pas devenir une formule. */
const cell = (v) => {
  const s = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`;
};
export const toCsv = (rows) => `\uFEFF${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;

// ---------- calendrier en barres ----------

export const ZOOMS = [["day", "Jours", 34], ["week", "Semaines", 13], ["month", "Mois", 4.4]];
/** Les barres : du début à l'échéance ; une seule date fait un repère d'un jour. */
export function ganttOf(ctx, state, tickets, today, room = 0) {
  const rows = tickets.filter((t) => (t.start || t.due) && (state.ganttDone || !isDone(ctx, t.status)))
    .map((t) => {
      const a = t.start ?? t.due, b = t.due ?? t.start;
      return { t, from: a < b ? a : b, to: a < b ? b : a, late: Boolean(t.due) && t.due < today && !isDone(ctx, t.status) };
    })
    .sort((x, y) => x.from.localeCompare(y.from) || x.to.localeCompare(y.to));
  const margin = { day: 5, week: 14, month: 40 }[state.zoom] ?? 14;
  // Une date saisie de travers (an 2062) ne doit pas étirer le calendrier sur des kilomètres.
  const first = rows.reduce((m, r) => (r.from < m ? r.from : m), today), last = rows.reduce((m, r) => (r.to > m ? r.to : m), today);
  const from = addDays(first < addDays(today, -400) ? addDays(today, -400) : first, -margin), to = addDays(last > addDays(today, 700) ? addDays(today, 700) : last, margin * 2);
  const size = ZOOMS.find(([k]) => k === state.zoom)?.[2] ?? 13;
  return { rows, from, to, days: Math.max(dayGap(from, to) + 1, Math.ceil(room / size)), undated: tickets.length - rows.length };
}
export const dayGap = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
