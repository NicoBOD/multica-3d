// Champs composés de la vue « Multica » : ceux que la commande attend en JSON (définition d'une
// vue, étapes d'un flux, filtres de webhook…). Tout est relu clé par clé : une clé inconnue ou une
// valeur d'un autre type est refusée, et ce qui part vers la commande est reconstruit ici.

export const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

export const ID = /^[0-9a-f][0-9a-f-]{7,39}$/i;
export const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
export const ACTOR = /^(agent|squad|member):([0-9a-f][0-9a-f-]{7,39})$/i;
// Les caractères de contrôle n'ont rien à faire dans une valeur (un octet nul ferait échouer la commande).
export const oneLine = (v) => String(v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
export const block = (v) => String(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");

const isObject = (v) => Boolean(v) && typeof v === "object" && !Array.isArray(v);
const text = (v, max, what) => {
  if (typeof v !== "string") throw bad(`${what} : écris du texte`);
  if (v.length > max) throw bad(`${what} : ${max} caractères au maximum`);
  return v;
};
function rowsOf(v, max, what = "liste") {
  if (!Array.isArray(v) || !v.every(isObject)) throw bad(`${what} : recommence la saisie, elle n’est pas arrivée en entier`);
  if (v.length > max) throw bad(`${max} lignes au maximum`);
  return v;
}
function onlyKeys(o, keys, what) {
  for (const k of Object.keys(o)) if (!keys.includes(k)) throw bad(`${what} : « ${oneLine(k).slice(0, 40)} » n’est pas prévu : recharge la page`);
}

/** Un JSON quelconque mais borné : profondeur, longueur des textes, nombre d'éléments. */
function bounded(v, depth = 0) {
  if (v === null || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "string") return v.length <= 1000;
  if (depth >= 8) return false;
  if (Array.isArray(v)) return v.length <= 200 && v.every((x) => bounded(x, depth + 1));
  return isObject(v) && Object.keys(v).length <= 100 && Object.entries(v).every(([k, x]) => k.length <= 100 && k !== "__proto__" && bounded(x, depth + 1));
}

// ---------- définition d'une vue ----------

const bool = (v) => typeof v === "boolean";
const slug = (v) => typeof v === "string" && SLUG.test(v);
const id = (v) => typeof v === "string" && ID.test(v);
const one = (...all) => (v) => all.includes(v);
const list = (f) => (v) => Array.isArray(v) && v.length <= 200 && v.every(f);
const actor = (v) => isObject(v) && Object.keys(v).length === 2 && ["agent", "squad", "member"].includes(v.type) && id(v.id);
const orNull = (f) => (v) => v === null || f(v);
/** Une clé connue, ou « property:<identifiant> » : le classement par une propriété. */
const orProperty = (...all) => (v) => all.includes(v) || (typeof v === "string" && /^property:[0-9a-f-]{8,40}$/i.test(v));
const COLUMNS = ["title", "identifier", "status", "priority", "assignee", "labels", "project", "start_date", "due_date", "created_at", "updated_at", "child_progress", "pull_requests", "creator"];

const QUERY = {
  statusFilters: list(slug), priorityFilters: list(one("none", "low", "medium", "high", "urgent")),
  assigneeFilters: list(actor), includeNoAssignee: bool, creatorFilters: list(actor),
  projectFilters: list(id), includeNoProject: bool, projectStatusFilters: list(one("planned", "in_progress", "paused", "completed", "cancelled")),
  labelFilters: list(id), relationFilters: list(one("assigned", "created", "my_agents", "subscribed")), dueDateFilters: list(one("overdue", "today", "this_week", "next_7_days", "none")),
  negatedFilters: list(one("status", "priority", "assignee", "creator", "project", "projectStatus", "label", "relation", "dueDate")),
  propertyFilters: (v) => isObject(v) && Object.keys(v).every(id) && bounded(v), advancedFilter: orNull((v) => isObject(v) && bounded(v)),
  agentRunningFilter: bool, agentIdleFilter: bool, unreadFilter: bool, dateFilter: orNull((v) => isObject(v) && bounded(v)),
};
const DISPLAY = {
  showSubIssues: bool, viewMode: one("board", "list", "table", "gantt", "swimlane"), grouping: orProperty("status", "assignee", "project"),
  sortBy: orProperty("position", "status", "priority", "start_date", "due_date", "created_at", "updated_at", "title"), sortDirection: one("asc", "desc"),
  cardProperties: (v) => isObject(v) && Object.keys(v).length <= 30 && Object.entries(v).every(([k, x]) => /^[A-Za-z]{1,40}$/.test(k) && bool(x)), cardPropertyIds: list(id),
  tableColumns: list((c) => isObject(c) && orProperty(...COLUMNS)(c.key) && Object.keys(c).every((k) => k === "key" || k === "width") && (c.width === undefined || (Number.isFinite(c.width) && c.width > 0 && c.width < 5000))),
  tableGrouping: orProperty("none", "status", "assignee", "project"), tableHierarchy: bool, tableCalculation: one("none", "sum", "average", "count"),
  swimlaneGrouping: one("parent", "project", "assignee"), ganttZoom: one("day", "week", "month"), ganttShowCompleted: bool,
};

const VIEW = "Cette vue n’a pas pu être enregistrée. Recharge le tableau, puis recommence.";
/** Le nom de chaque filtre à l'écran, pour dire lequel est refusé. */
const FILTER = {
  statusFilters: "Statut", priorityFilters: "Priorité", assigneeFilters: "Responsable", includeNoAssignee: "Responsable", creatorFilters: "Créateur", projectFilters: "Projet", includeNoProject: "Projet", projectStatusFilters: "État du projet", labelFilters: "Étiquettes",
  relationFilters: "Lien avec moi", dueDateFilters: "Échéance", negatedFilters: "Filtre « sauf »", propertyFilters: "Propriétés", advancedFilter: "Filtre avancé", dateFilter: "Dates", viewMode: "Présentation", grouping: "Regrouper", sortBy: "Trier", sortDirection: "Trier", tableColumns: "Colonnes de la grille",
};

/** { query?, display?, revision? } → le fichier attendu par « view create|update --definition-file ». */
export function definition(v) {
  if (!isObject(v)) throw bad(VIEW);
  onlyKeys(v, ["query", "display", "revision"], "vue");
  if (!v.query && !v.display) throw bad(VIEW);
  const out = { definition_version: 1 };
  if (v.revision !== undefined && v.revision !== null) {
    if (!Number.isInteger(v.revision) || v.revision < 1) throw bad(VIEW);
    out.revision = v.revision;
  }
  for (const [part, rules] of [["query", QUERY], ["display", DISPLAY]]) {
    if (v[part] === undefined || v[part] === null) continue;
    if (!isObject(v[part])) throw bad(VIEW);
    onlyKeys(v[part], Object.keys(rules), "vue");
    for (const [k, x] of Object.entries(v[part])) if (!rules[k](x)) throw bad(`${FILTER[k] ?? "Un réglage de l’affichage"} : Multica ne peut pas garder ce choix. Change-le, puis enregistre la vue.`);
    out[part] = v[part];
  }
  const json = JSON.stringify(out);
  if (json.length > 60_000) throw bad("Cette vue a trop de filtres pour être gardée : retires-en quelques-uns.");
  return json;
}

// ---------- étapes d'un flux de travail ----------

const HANDLERS = ["none", "project_lead", "creator"];
function handler(v) {
  if (v === undefined || v === null || v === "") return { type: "none" };
  if (HANDLERS.includes(v)) return { type: v };
  const m = ACTOR.exec(typeof v === "string" ? v : "");
  if (!m) throw bad("choisis une personne ou un agent de la liste");
  return { type: m[1].toLowerCase(), id: m[2] };
}

/** Lignes { status_key, handler, instructions, next, back, route } → « --steps-file ». « ‹clé› » dans un message devient le nom du statut (catalog.mjs). */
export function steps(v) {
  const seen = new Set();
  const out = rowsOf(v, 40, "étapes").map((s, k) => {
    const what = `étape ${k + 1}`;
    onlyKeys(s, ["status_key", "handler", "instructions", "next", "back", "route"], what);
    if (!slug(s.status_key)) throw bad(`${what} : choisis un statut`);
    if (seen.has(s.status_key)) throw bad(`${what} : ce statut est déjà dans le flux`);
    seen.add(s.status_key);
    const step = { status_key: s.status_key, handler: handler(s.handler) };
    const words = block(text(s.instructions ?? "", 20_000, what)).trim();
    if (words) step.instructions = words;
    for (const [from, to] of [["next", "next_status_key"], ["back", "back_status_key"]]) {
      if (s[from] === undefined || s[from] === "" || s[from] === null) continue;
      if (!slug(s[from])) throw bad(`${what} : ce statut n’existe plus, choisis-en un autre`);
      step[to] = s[from];
    }
    if (s.route !== undefined && !bool(s.route)) throw bad(`${what} : recoche la case`);
    if (s.route) {
      if (!["agent", "squad"].includes(step.handler.type)) throw bad(`${what} : seuls un agent ou une équipe peuvent choisir la suite`);
      delete step.next_status_key;
      delete step.back_status_key;
      step.route_by_instructions = true;
    }
    return step;
  });
  for (const [k, s] of out.entries()) {
    for (const [to, what] of [[s.next_status_key, "envoie ensuite vers"], [s.back_status_key, "renvoie en arrière vers"]]) {
      if (to && !seen.has(to) && !["todo", "done", "cancelled"].includes(to)) throw bad(`l’étape ${k + 1}, ‹${s.status_key}›, ${what} ‹${to}›, qui n’est pas une étape du flux. Ajoute cette étape ou choisis un autre statut`);
    }
  }
  return JSON.stringify(out);
}

// ---------- débuts de conversation, options de la commande, réglages de la machine ----------

export function starters(v) {
  return JSON.stringify(rowsOf(v, 3, "débuts de discussion").map((s) => {
    onlyKeys(s, ["label", "prompt"], "début de discussion");
    const label = oneLine(text(s.label ?? "", 80, "titre")), prompt = block(text(s.prompt ?? "", 4000, "message")).trim();
    if (!label || !prompt) throw bad("il faut un titre et un message");
    return { label, prompt };
  }));
}
export function args(v) {
  if (!Array.isArray(v) || v.length > 50) throw bad("écris une option par ligne, 50 au plus");
  return JSON.stringify(v.map((x) => oneLine(text(x, 2000, "argument"))));
}
export function config(v) {
  let o = v;
  if (typeof v === "string") {
    try {
      o = JSON.parse(v);
    } catch {
      throw bad("ce JSON est mal écrit : vérifie les accolades, les guillemets et les virgules");
    }
  }
  if (!isObject(o) || !bounded(o)) throw bad("un objet JSON est attendu, par exemple {\"cle\": \"valeur\"}");
  const json = JSON.stringify(o);
  if (json.length > 20_000) throw bad("20 000 caractères au maximum");
  return json;
}

// ---------- filtres d'un webhook ----------

const OPS = ["equals", "not_equals", "contains", "in", "exists"];
const plain = (v) => ["string", "number", "boolean"].includes(typeof v) && bounded(v);
/** Lignes { event, actions: "a, b", conditions? } → « --event-filters-file ». */
export function filters(v) {
  return JSON.stringify(rowsOf(v, 50, "filtres").map((f) => {
    onlyKeys(f, ["event", "actions", "conditions"], "filtre");
    const event = oneLine(text(f.event ?? "", 100, "événement"));
    if (!event) throw bad("indique le nom de l’événement");
    const actions = (Array.isArray(f.actions) ? f.actions : text(f.actions ?? "", 1000, "actions").split(",")).map((a) => oneLine(text(a, 100, "action"))).filter(Boolean);
    const out = { event, ...(actions.length ? { actions } : {}) };
    if (f.conditions?.length) {
      out.conditions = rowsOf(f.conditions, 20, "conditions").map((c) => {
        onlyKeys(c, ["path", "op", "value", "values", "ignore_case"], "condition");
        const ok = typeof c.path === "string" && c.path.length <= 200 && OPS.includes(c.op) && (c.value === undefined || plain(c.value)) && (c.values === undefined || (Array.isArray(c.values) && c.values.length <= 50 && c.values.every(plain))) && (c.ignore_case === undefined || bool(c.ignore_case));
        if (!ok) throw bad("ce filtre a des conditions que le bureau ne sait pas garder : change-les dans Multica");
        return c;
      });
    }
    return out;
  }));
}

// ---------- paires ----------

/** Lignes { property, value } → « identifiant=valeur ». */
export function pairs(v) {
  const seen = new Set();
  return rowsOf(v, 50, "propriétés").map((p) => {
    onlyKeys(p, ["property", "value"], "propriété");
    const value = oneLine(text(p.value ?? "", 1000, "valeur"));
    if (!id(p.property)) throw bad("choisis une propriété");
    if (!value) throw bad("indique une valeur");
    if (seen.has(p.property)) throw bad("la même propriété est là deux fois");
    seen.add(p.property);
    return `${p.property}=${value}`;
  });
}
/** Lignes { from, to } → « ancien=nouveau » (tickets à déplacer quand un statut quitte un flux). */
export function mapping(v) {
  return rowsOf(v, 50, "correspondances").map((p) => {
    onlyKeys(p, ["from", "to"], "correspondance");
    if (!slug(p.from) || !slug(p.to)) throw bad("choisis les deux statuts");
    return `${p.from}=${p.to}`;
  });
}
