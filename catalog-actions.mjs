// Actions de la vue « Multica » : une ligne = une commande `multica` figée et ses champs.
// Les options viennent de `multica <commande> --help` (versions 0.17.1 à 0.17.4).
//
//   fixed    : fourni par l'objet ouvert, jamais demandé à l'utilisateur
//   diff     : seuls les champs modifiés partent
//   confirm  : question posée avant d'agir
//   typed    : suppression définitive, il faut recopier le nom (vérifié aussi par le serveur)
//   check    : règle entre plusieurs champs, vérifiée par le serveur seul
//   before   : relecture juste avant d'écrire ; rend des valeurs à remplacer, ou { ask } pour poser une question
//   first    : commande lancée avant, pour vider les champs que la commande principale ne sait pas vider
//   then     : commande lancée après la création, si son champ « when » est rempli ; `fail` : ce qu'on dit si elle échoue
//   stale    : message si Multica refuse parce que l'élément a changé entre-temps
//   batch    : plusieurs tickets d'un coup, avec un résultat par ticket
//   download : la commande écrit un fichier, renvoyé au navigateur
//   json     : false si la commande n'accepte pas « --output »
//
// Champs : more = sous « Plus d'options » ; only = selon le choix d'un champ placé avant ;
// aside = réglage de l'envoi, pas une modification ; lines = une valeur par ligne ; cols = lignes à remplir ;
// empty = nom du choix vide ; alone = ce qu'il faut savoir tant que rien n'est choisi ;
// by = valeur d'une propriété, choisie dans ce champ : la case prend la forme de son type.

import { ACTOR, bad, choose, byType, emptied, file, joined, many, mark, markOfOptions, markOfSteps, on, oneLine, opt, paired, split, tail } from "./catalog-fields.mjs";
import { TIMEZONE } from "./config.mjs";
import { THINKING } from "./public/statuses.js";

const PRIORITIES = [["none", "Sans priorité"], ["low", "Basse"], ["medium", "Moyenne"], ["high", "Haute"], ["urgent", "Urgente"]];
const PROJECT_STATUS = [["planned", "Prévu"], ["in_progress", "En cours"], ["paused", "En pause"], ["completed", "Terminé"], ["cancelled", "Annulé"]];
const SCOPE = [["workspace", "Tout l’espace de travail"], ["private", "Moi seulement"]];
const CATEGORY = [["backlog", "En réserve"], ["unstarted", "À faire"], ["started", "En cours"], ["done", "Terminé"], ["closed", "Fermé"]];
const PROPERTY_TYPE = [["text", "Texte"], ["number", "Nombre"], ["select", "Choix unique"], ["multi_select", "Choix multiples"], ["date", "Date"], ["checkbox", "Case à cocher"], ["url", "Lien"], ["actor", "Personne"], ["multi_actor", "Plusieurs personnes"], ["multi_text", "Plusieurs textes"], ["multi_url", "Plusieurs liens"]];
const PROJECT_FOR = [["workspace", "Tout l’espace de travail"], ["private", "Ses membres seulement"]];
const SKILL_FOR = [["workspace", "Tout l’espace de travail"], ["members", "Des membres choisis"]];
const AGENT_FOR = [["private", "Son propriétaire seulement"], ["workspace", "Tout l’espace de travail"], ["members", "Des membres choisis"]];
const HANDOFF = [["leader", "Par le chef"], ["direct", "Directement entre membres"]];
const STATUS_ICON = [["dotted", "Cercle pointillé"], ["circle", "Cercle vide"], ["half", "À moitié plein"], ["three_quarters", "Presque plein"], ["check", "Coche"], ["slash", "Barré"], ["cross", "Croix"]];
/** Des icônes de Lucide, que Multica désigne par leur nom anglais. */
const PROPERTY_ICON = [["tag", "Étiquette"], ["flag", "Drapeau"], ["star", "Étoile"], ["user", "Personne"], ["users", "Groupe"], ["calendar", "Calendrier"], ["clock", "Horloge"], ["link", "Lien"], ["globe", "Globe"], ["mail", "Enveloppe"], ["phone", "Téléphone"], ["folder", "Dossier"], ["hash", "Dièse"], ["list", "Liste"]];
const FOLDER_MODE = [["in_place", "Un agent à la fois, dans le dossier"], ["worktree", "Chacun sa copie (dépôt Git)"]];
const VIEW_MODE = [["board", "Tableau en colonnes"], ["list", "Liste"], ["table", "Table"], ["gantt", "Calendrier de Gantt"], ["swimlane", "Couloirs"]];
const VIEW_GROUP = [["status", "Le statut"], ["assignee", "Le responsable"], ["project", "Le projet"]];
const VIEW_SORT = [["position", "Ordre à la main"], ["priority", "Priorité"], ["due_date", "Échéance"], ["start_date", "Début"], ["created_at", "Création"], ["updated_at", "Dernier changement"], ["status", "Statut"], ["title", "Titre"]];
const DUE = [["overdue", "En retard"], ["today", "Aujourd’hui"], ["this_week", "Cette semaine"], ["next_7_days", "Dans les 7 jours"], ["none", "Sans échéance"]];
const RELATION = [["assigned", "Qui me sont attribués"], ["created", "Que j’ai créés"], ["my_agents", "Confiés à mes agents"], ["subscribed", "Auxquels je suis abonné"]];
export const EVENTS = [
  ["task.completed", "Une exécution se termine"], ["task.failed", "Une exécution échoue"], ["task.cancelled", "Une exécution est arrêtée"], ["task.started", "Une exécution démarre"], ["task.queued", "Une exécution entre en file"],
  ["task.dispatched", "Une exécution est envoyée à la machine"], ["task.deferred", "Une exécution est reportée"], ["task.waiting_local_directory", "Une exécution attend un dossier occupé"],
  ["comment.created", "Un commentaire arrive"], ["comment.updated", "Un commentaire est modifié"], ["comment.deleted", "Un commentaire est supprimé"], ["comment.resolved", "Une discussion est résolue"], ["comment.unresolved", "Une discussion est rouverte"],
  ["issue.status_changed", "Le statut change"], ["issue.assignee_changed", "Le responsable change"], ["issue.updated", "Le ticket est modifié"], ["issue.parent_changed", "Le ticket parent change"], ["issue.project_changed", "Le projet change"],
  ["issue.labels_changed", "Les étiquettes changent"], ["issue.properties_changed", "Une propriété change"], ["issue.metadata_changed", "Une donnée technique change"], ["reaction.added", "Une réaction est ajoutée"], ["reaction.removed", "Une réaction est retirée"],
  ["attachment.attached", "Un fichier est joint"], ["attachment.detached", "Un fichier est retiré"],
];

const fixed = (name, type = "id") => ({ name, type, required: true, fixed: true });
const seen = { name: "seen", type: "mark", fixed: true }; // ce que la fiche montrait
const text = (name, label, more = {}) => ({ name, label, type: "text", ...more });
const long = (name, label, more = {}) => ({ name, label, type: "long", ...more });
/** Une description courte peut tenir sur plusieurs lignes : un champ d'une ligne les écraserait. */
const about = (max, more = {}) => long("description", "Description", { max, rows: 3, ...more });
const pick = (name, label, options, more = {}) => ({ name, label, type: "enum", options, ...more });
const ref = (name, label, list, more = {}) => ({ name, label, type: "id", ref: list, ...more });
const field = (name, label, type, more = {}) => ({ name, label, type, ...more });
const must = { required: true };
const clear = { clearable: true };
const plus = { more: true }; // rangé sous « Plus d'options »
const ready = { unless: "definition" }; // inutile quand la présentation est déjà donnée
const lines = { list: true, lines: true }; // une valeur par ligne
/** Le champ n'existe que pour certains choix d'un champ placé avant lui (null : rien de choisi). */
const when = (name, ...values) => ({ only: { field: name, in: values } });
const JOINED = { name: "files", label: "Fichiers joints", type: "upload", list: true, many: 5 };
const noStart = { name: "noStart", label: "Ne pas lancer l’agent maintenant", type: "bool", aside: true };
const typed = (what, args, name = "name") => ({ what, args, pick: (r) => r?.[name] ?? r?.[Object.keys(r ?? {})[0]]?.[name] });
const notBoth = (a, b, message) => (p) => {
  if (p[a] && p[b]) throw bad(message);
};

// ---------- relectures juste avant d'écrire ----------

const changed = (what) => Object.assign(new Error(`${what} dans Multica depuis l’ouverture de cette fiche. Rien n’a été enregistré : ferme ce formulaire, actualise la fiche et recommence.`), { status: 409 });
const nameOf = (option) => oneLine(String(option).replace(/:#[0-9a-f]{6}$/i, ""));

/** Multica relie les choix d'une propriété par leur nom : un choix renommé est un choix perdu. */
async function keepOptions(p, { read, rows, clean, sure }) {
  if (p.options === undefined) return {};
  const now = rows(await read(["property", "list", "--include-archived"]), "properties").find((x) => x.id === p.id);
  if (!now) throw changed("Cette propriété a disparu");
  if (p.seen !== markOfOptions(now)) throw changed("Les choix de cette propriété ont changé");
  const after = new Set(p.options.map(nameOf));
  const lost = (now.config?.options ?? []).map((o) => oneLine(o.name)).filter((n) => !after.has(n));
  if (!lost.length || sure) return {};
  const list = lost.map((n) => `« ${clean(n)} »`).join(", ");
  return { ask: lost.length > 1
    ? `Ces choix n’existeront plus : ${list}. Les tickets qui les portent perdront leur valeur, même si tu les as seulement renommés.`
    : `Le choix ${list} n’existera plus. Les tickets qui le portent perdront leur valeur, même si tu l’as seulement renommé.` };
}
/** Toutes les étapes sont remplacées : celles d'un autre, ajoutées entre-temps, seraient perdues. */
async function sameSteps(p, { read }) {
  if (p.seen !== markOfSteps(await read(["workflow", "get", p.id]))) throw changed("Les étapes de ce flux ont changé");
}
/** « --lead » attend un nom : on le relit, car celui de l'écran peut être masqué. */
async function leadName(p, { read, rows, clean }) {
  if (!p.lead) return {};
  const [, type, id] = ACTOR.exec(p.lead) ?? [];
  const [agents, members] = await Promise.all([read(["agent", "list"]), read(["workspace", "member", "list"])]);
  const all = [...rows(agents, "agents").map((a) => ({ type: "agent", id: a.id, name: a.name })), ...rows(members, "members").map((m) => ({ type: "member", id: m.user_id, name: m.name }))];
  const name = all.find((x) => x.type === type && x.id === id)?.name;
  if (!name) throw bad("Responsable : cette personne ou cet agent n’est plus dans l’espace de travail.");
  if (all.filter((x) => x.name?.toLowerCase() === name.toLowerCase()).length > 1) throw bad(`Responsable : plusieurs s’appellent « ${clean(name)} », et Multica ne saurait pas lequel choisir. Change-le dans Multica.`);
  return { lead: name };
}
/** L'adresse exacte d'un dépôt peut contenir un identifiant : le navigateur n'en a que l'empreinte. */
async function repoUrl(p, { read, rows }) {
  const url = rows(await read(["repo", "list"]), "repos").find((r) => mark(r.url) === p.repo)?.url;
  if (!url) throw changed("La liste des dépôts a changé");
  return { repo: url };
}

// ---------- champs partagés par la création et la modification ----------

const AUTO = [["on", "Oui"], ["off", "Non"]];
const stage = field("stage", "Étape parmi les sous-tickets (1, 2, 3…)", "int", { min: 1, max: 999, ...plus });
const prAuto = pick("prAuto", "Changer de statut quand la pull request est fusionnée", AUTO, plus);

const AGENT_FIELDS = [
  pick("thinking", "Réflexion", THINKING, { ...clear, ...plus, empty: "Celle de la machine" }),
  field("max", "En même temps", "int", { min: 1, max: 50, ...plus }),
  pick("access", "Qui peut l’appeler", AGENT_FOR, plus), ref("people", "Membres autorisés", "members", { list: true, ...must, ...when("access", "members"), ...plus }),
  pick("tier", "Vitesse (Codex)", [["default", "Normale"], ["priority", "Rapide"]], { ...clear, ...plus }),
  field("starters", "Débuts de discussion (3 au plus)", "starters", { rows: 3, cols: [{ name: "label", label: "Titre", max: 80 }, { name: "prompt", label: "Message", long: true, max: 4000 }], ...clear, ...plus }),
  field("extra", "Options de la commande (une par ligne)", "args", { lines: true, placeholder: "--option", ...clear, ...plus }),
  field("config", "Réglages de la machine (JSON)", "config", { code: true, placeholder: "{\"cle\": \"valeur\"}", ...clear, ...plus }),
];
const AGENT_ARGS = [
  opt("--thinking-level", "thinking"), opt("--max-concurrent-tasks", "max"),
  choose("access", { private: ["--permission-mode=private"], workspace: ["--permission-mode=public_to", "--public-to-workspace"], members: ["--permission-mode=public_to"] }), many("--public-to-member", "people"),
  opt("--service-tier", "tier"), opt("--conversation-starters", "starters"), opt("--custom-args", "extra"), opt("--runtime-config", "config"),
];

const SCHEDULE_FIELDS = [
  pick("mode", "À chaque fois", [["create_issue", "Créer un ticket"], ["run_only", "Exécuter sans ticket"]], must), field("worker", "Confiée à", "actor", { ref: "workers", ...must }), long("description", "Consignes", { ...must, max: 60_000, rows: 8 }),
  ref("project", "Projet", "projects", clear), ref("subscribers", "Membres prévenus", "members", { list: true, ...clear, ...plus }),
  text("template", "Titre des tickets créés ({{date}} donne le jour)", { max: 200, ...clear, ...plus }),
];
const SCHEDULE_ARGS = [
  opt("--mode", "mode"), byType({ agent: "--agent", squad: "--squad-id" }, "worker"), opt("--description", "description"), opt("--project", "project"),
  many("--subscriber", "subscribers", { clear: "--clear-subscribers" }), opt("--issue-title-template", "template"),
];

const WAKE_FIELDS = [
  pick("kind", "Type de réveil", [["at", "Une date"], ["every", "Un intervalle"], ["cron", "Un horaire"], ["event", "Un événement"], ["until", "Une condition"]], { ...must, fixed: true }),
  ref("agent", "Agent à réveiller", "agents", must),
  field("at", "Le", "moment", { ...must, ...when("kind", "at") }),
  field("every", "Tous les", "delay", { placeholder: "1 h, 1 jour", ...must, ...when("kind", "every") }),
  field("cron", "Horaire (minute, heure, jour, mois, jour de la semaine)", "cron", { placeholder: "0 9 * * 1-5", ...must, ...when("kind", "cron") }), field("tz", "Fuseau horaire", "zone", { value: TIMEZONE, ...when("kind", "cron") }),
  field("events", "Quand", "event", { options: EVENTS, list: true, ...must, ...when("kind", "event") }), // Multica peut en connaître d'autres
  pick("condition", "Quand", [["status", "Le ticket prend un statut"], ["assignee", "Le ticket change de responsable"], ["label", "Le ticket reçoit une étiquette"], ["property", "Une propriété prend une valeur"], ["children", "Ses sous-tickets sont terminés"], ["pr", "Sa pull request avance"], ["issue", "Un autre ticket avance"]], { ...must, ...when("kind", "until") }),
  field("untilStatus", "Statut attendu", "slug", { ref: "statuses", ...must, ...when("condition", "status") }),
  field("untilAssignee", "Responsable attendu", "actor", { ref: "actors", ...must, ...when("condition", "assignee") }),
  ref("untilLabel", "Étiquette attendue", "labels", { ...must, ...when("condition", "label") }),
  ref("untilProperty", "Propriété", "properties", { ...must, ...when("condition", "property") }), text("untilValue", "Valeur attendue", { ...must, max: 500, by: "untilProperty", ...when("condition", "property") }),
  field("untilStage", "Jusqu’à l’étape (vide : tous)", "int", { min: 1, max: 999, ...when("condition", "children") }),
  pick("untilPr", "La pull request", [["checks", "a fini ses vérifications"], ["merged", "est fusionnée"], ["conflicts", "a un conflit"]], { ...must, ...when("condition", "pr") }),
  field("untilIssue", "Autre ticket", "issue", { placeholder: "ABC-123", ...must, ...when("condition", "issue") }), pick("untilIssueState", "Il est", [["done", "terminé"], ["ended", "terminé ou annulé"], ["in_review", "en revue"], ["blocked", "bloqué"]], when("condition", "issue")),
  long("instruction", "Consigne", { ...must, max: 8000 }),
  field("by", "Seulement si c’est fait par", "actor", { ref: "doers", ...when("kind", "event"), ...plus }), ref("runner", "Seulement les exécutions de", "agents", { ...when("kind", "event"), ...plus }),
  pick("mode", "Combien de fois", [["once", "Une seule fois"], ["continuous", "À chaque fois"]], { ...when("kind", "event", "until"), ...plus }),
  field("maxFires", "S’arrêter après tant de réveils", "int", { min: 1, max: 1000, ...when("kind", "every", "cron", "event", "until"), ...plus }),
  field("expires", "S’arrêter après ce délai", "delay", { placeholder: "3 jours", ...when("kind", "every", "cron", "event", "until"), ...plus }), field("expiresAt", "Ou s’arrêter le", "moment", { ...when("kind", "every", "cron", "event", "until"), ...plus }),
  pick("onTimeout", "À la fin du délai", [["end", "S’arrêter sans rien faire"], ["wake", "Réveiller l’agent une fois"]], { ...when("kind", "event", "until"), ...plus }),
  { name: "parent", type: "id", fixed: true }, { name: "task", type: "id", fixed: true },
];
const WAKE_ARGS = [
  choose("kind", { at: ["--kind=at"], every: ["--kind=every"], cron: ["--kind=cron"], event: ["--kind=event"], until: ["--kind=event"] }), opt("--agent-id", "agent"), opt("--at", "at"), opt("--every", "every"), opt("--cron", "cron"), opt("--timezone", "tz"),
  joined("--event", "events"), split(["--filter-actor-type", "--filter-actor-id"], "by"), opt("--filter-agent-id", "runner"),
  opt("--until-status", "untilStatus"), opt("--until-assignee", "untilAssignee"), opt("--until-label", "untilLabel"), paired("--until-property", "untilProperty", "untilValue"), choose("condition", { children: ["--until-children-done"] }), opt("--stage", "untilStage"),
  opt("--until-pr", "untilPr"), opt("--until-issue", "untilIssue"), opt("--until-issue-state", "untilIssueState"),
  opt("--mode", "mode"), opt("--max-fires", "maxFires"), opt("--expires-in", "expires"), opt("--expires-at", "expiresAt"), opt("--on-timeout", "onTimeout"), opt("--parent", "parent"), opt("--task-id", "task"), opt("--instruction", "instruction"),
];
const wakeCheck = notBoth("expires", "expiresAt", "Choisis un délai ou une date de fin, pas les deux.");

const VIEW_FIELDS = [
  field("statuses", "Statuts", "slug", { list: true, ref: "statuses", ...clear }), pick("priorities", "Priorités", PRIORITIES, { list: true, ...clear }), ref("labels", "Étiquettes", "labels", { list: true, ...clear, ...plus }),
  pick("due", "Échéance", DUE, { list: true, ...clear, ...plus }), pick("relation", "Seulement les tickets", RELATION, { list: true, ...clear, ...plus }),
  pick("mode", "Présentation", VIEW_MODE), pick("grouping", "Colonnes selon", VIEW_GROUP, plus), pick("sort", "Trier par", VIEW_SORT, plus), pick("direction", "Sens", [["asc", "Croissant"], ["desc", "Décroissant"]], plus),
];
/** Le tri « à la main » n'existe que dans des colonnes par statut. */
const viewCheck = (p) => {
  if (p.sort === "position" && p.grouping && p.grouping !== "status") throw bad("L’ordre à la main demande des colonnes selon le statut : change le tri ou les colonnes.");
};
const VIEW_ARGS = [
  many("--status", "statuses", { clear: "--status=" }), many("--priority", "priorities", { clear: "--priority=" }), many("--label", "labels", { clear: "--label=" }), many("--due", "due", { clear: "--due=" }), many("--relation", "relation", { clear: "--relation=" }),
  opt("--view-mode", "mode"), opt("--grouping", "grouping"), opt("--sort", "sort"), opt("--direction", "direction"),
];

const VIEW_CHANGED = "Cette vue a changé dans Multica entre-temps : recharge-la, puis refais ton changement. Rien n’a été enregistré.";

const STEP_COLS = [
  { name: "status_key", label: "Statut", ref: "statuses" }, { name: "handler", label: "Pris en charge par", ref: "stepHandlers" }, { name: "route", label: "Il choisit la suite d’après les consignes", bool: true },
  { name: "next", label: "Étape suivante", ref: "statuses", empty: "Aucune" }, { name: "back", label: "Retour en arrière vers", ref: "statuses", empty: "Aucun" }, { name: "instructions", label: "Consignes", long: true, max: 20_000 },
];
const STEPS = { cols: STEP_COLS, rows: 40, ordered: true, add: "Ajouter une étape" };
const MAP = { cols: [{ name: "from", label: "Ancien statut", ref: "statuses" }, { name: "to", label: "Nouveau statut", ref: "statuses" }], rows: 50, add: "Ajouter une correspondance" };
const PAIRS = { cols: [{ name: "property", label: "Propriété", ref: "properties" }, { name: "value", label: "Valeur", max: 1000, by: "property" }], rows: 50, add: "Ajouter une propriété" };
const HOOK = { cols: [{ name: "event", label: "Événement", max: 100, placeholder: "push" }, { name: "actions", label: "Actions (facultatif, séparées par des virgules)", max: 1000, placeholder: "opened, closed" }], rows: 50, keep: ["conditions"], add: "Ajouter un filtre" };

export const ACTIONS = {
  // ---------- tickets ----------
  "issue-create": {
    label: "Nouveau ticket", icon: "plus", tone: "primary", done: "Ticket créé.",
    hint: "Attribué à un agent et « À faire », le ticket démarre aussitôt.",
    fields: [
      text("title", "Titre", { ...must, max: 200 }), long("description", "Consignes", { max: 60_000 }),
      field("assignee", "Responsable", "person", { ref: "assignees", alone: "Personne ne s’en chargera, sauf si le flux du projet le prévoit : choisis un agent ou une équipe pour que le travail commence." }), field("status", "Statut", "slug", { ref: "statuses", value: "todo" }),
      pick("priority", "Priorité", PRIORITIES), ref("project", "Projet", "projects"),
      field("parent", "Ticket parent", "issue", { placeholder: "ABC-123" }), field("start", "Début", "day", plus), field("due", "Échéance", "day"), JOINED,
      field("blockedBy", "Attendre ces tickets (un par ligne)", "issue", { ...lines, placeholder: "ABC-123", ...plus }), stage, prAuto,
      field("properties", "Propriétés", "pairs", { ...PAIRS, ...plus }), field("duplicateOk", "Créer même si un ticket semblable est en cours", "bool", plus), noStart,
    ],
    args: ["issue", "create", opt("--title", "title"), file("--description-file", "description", { external: true, footer: true }), opt("--assignee-id", "assignee"), opt("--status", "status"),
      opt("--priority", "priority"), opt("--project", "project"), opt("--parent", "parent"), opt("--start-date", "start"), opt("--due-date", "due"), many("--blocked-by", "blockedBy"), opt("--stage", "stage"),
      opt("--pr-auto-complete", "prAuto"), many("--property", "properties"), on("--allow-duplicate", "duplicateOk"), on("--no-start", "noStart"), many("--attachment", "files"), on("--allow-external-file", "files")],
  },
  "issue-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Ticket modifié.",
    fields: [fixed("id", "issue"), text("title", "Titre", { max: 200 }), pick("priority", "Priorité", PRIORITIES), ref("project", "Projet", "projects", clear),
      field("start", "Début", "day", clear), field("due", "Échéance", "day", clear), field("parent", "Ticket parent", "issue", { placeholder: "ABC-123", ...clear }), { ...stage, more: false }, { ...prAuto, more: false, empty: "Réglage actuel inconnu ici" }],
    // « issue update » ne sait vider ni le projet ni l'échéance : la commande groupée le fait d'abord.
    first: { fields: ["project", "due"], batch: "update", args: ["issue", "batch", "update", "{id}", emptied("--project", "project"), emptied("--due-date", "due")] },
    args: ["issue", "update", "{id}", opt("--title", "title"), opt("--priority", "priority"), opt("--project", "project", { filled: true }), opt("--start-date", "start"), opt("--due-date", "due", { filled: true }), opt("--parent", "parent"), opt("--stage", "stage"), opt("--pr-auto-complete", "prAuto")],
  },
  // Plusieurs tickets d'un coup : la réponse dit ce qui a été fait ticket par ticket.
  "issues-batch-update": {
    label: "Modifier ces tickets", icon: "pencil", diff: true, batch: "update", done: "Tickets modifiés.",
    fields: [field("ids", "Tickets", "issue", { list: true, many: 200, ...must, fixed: true }), field("status", "Statut", "slug", { ref: "statuses" }), field("assignee", "Responsable", "person", { ref: "assignees" }), field("unassign", "Retirer le responsable", "bool"),
      pick("priority", "Priorité", PRIORITIES), ref("project", "Projet", "projects", clear), field("startDate", "Début", "day", clear), field("dueDate", "Échéance", "day", clear),
      ref("addLabels", "Étiquettes à ajouter", "labels", { list: true }), ref("removeLabels", "Étiquettes à retirer", "labels", { list: true }), field("clearLabels", "Retirer toutes les étiquettes", "bool", plus),
      field("parent", "Ticket parent", "issue", { placeholder: "ABC-123", ...clear, ...plus }), stage, field("properties", "Propriétés à remplir", "pairs", { ...PAIRS, ...plus }), ref("unsetProperties", "Propriétés à vider", "properties", { list: true, ...plus }), noStart],
    check: notBoth("assignee", "unassign", "Choisis un responsable ou retire-le, pas les deux."),
    args: ["issue", "batch", "update", "{ids...}", opt("--status", "status"), opt("--assignee-id", "assignee"), on("--unassign", "unassign"), opt("--priority", "priority"), opt("--project", "project"), opt("--start-date", "startDate"), opt("--due-date", "dueDate"),
      on("--clear-labels", "clearLabels"), many("--add-label", "addLabels"), many("--remove-label", "removeLabels"), opt("--parent", "parent"), opt("--stage", "stage"), many("--property", "properties"), many("--unset-property", "unsetProperties"), on("--no-start", "noStart")],
  },
  "issues-batch-delete": {
    label: "Supprimer ces tickets", icon: "trash-2", tone: "danger", batch: "delete", done: "Tickets supprimés.",
    confirm: "Ces tickets, leurs commentaires et leur historique disparaissent pour de bon. Leurs exécutions en cours sont arrêtées.",
    typed: { what: "cette phrase", of: "ids", phrase: ["supprimer 1 ticket", "supprimer {n} tickets"] },
    fields: [field("ids", "Tickets", "issue", { list: true, many: 100, ...must, fixed: true })], args: ["issue", "delete", "{ids...}", "--yes"],
  },
  "issue-describe": {
    label: "Modifier la description", icon: "file-text", done: "Description modifiée.",
    hint: "Si quelqu’un l’a changée entre-temps, Multica fusionne les deux versions.",
    fields: [fixed("id", "issue"), { name: "revision", type: "int", fixed: true }, long("description", "Description", { max: 60_000, rows: 12, ...clear })],
    check: (p) => { if (p.description === undefined) throw bad("Description : à remplir."); },
    args: ["issue", "update", "{id}", file("--description-file", "description", { external: true }), emptied("--description", "description"), opt("--description-base-revision", "revision")],
  },
  "issue-status": {
    label: "Changer le statut", icon: "circle-dot", done: "Statut changé.",
    fields: [fixed("id", "issue"), field("status", "Statut", "slug", { ref: "statuses", ...must }), { ...noStart, label: "Ne pas lancer l’agent" }],
    args: ["issue", "status", "{id}", "{status}", on("--no-start", "noStart")],
  },
  "issue-assign": {
    label: "Attribuer", icon: "user-plus", done: "Responsable changé.", hint: "Un agent ou une équipe commence le travail aussitôt, sauf si tu coches la case.",
    fields: [fixed("id", "issue"), field("to", "Responsable", "person", { ref: "assignees", ...must }), { ...noStart, label: "Ne pas lancer l’agent" }],
    args: ["issue", "assign", "{id}", opt("--to-id", "to"), on("--no-start", "noStart")],
  },
  "issue-unassign": { label: "Retirer le responsable", icon: "user", done: "Responsable retiré.", fields: [fixed("id", "issue")], args: ["issue", "assign", "{id}", "--unassign"] },
  "issue-rerun": { label: "Relancer l’agent", icon: "repeat-2", done: "Ticket remis en file.", confirm: "Relancer le responsable sur ce ticket ?", fields: [fixed("id", "issue")], args: ["issue", "rerun", "{id}"] },
  "issue-rerun-task": {
    label: "Refaire cette exécution", icon: "repeat-2", done: "Exécution relancée.", hint: "Le même agent reprend, même si le ticket a changé de responsable depuis.",
    fields: [fixed("run"), field("fresh", "Repartir de zéro, sans reprendre sa session ni son dossier", "bool")], args: ["issue", "rerun-task", "{run}", on("--fresh", "fresh")],
  },
  "issue-top": { label: "Placer en haut de sa colonne", icon: "arrow-up", done: "Ticket placé en haut.", fields: [fixed("id", "issue")], args: ["issue", "reorder", "{id}", "--top"] },
  "issue-bottom": { label: "Placer en bas de sa colonne", icon: "arrow-down", done: "Ticket placé en bas.", fields: [fixed("id", "issue")], args: ["issue", "reorder", "{id}", "--bottom"] },
  "issue-duplicate": {
    label: "Marquer comme doublon", icon: "copy", done: "Ticket marqué comme doublon.", confirm: "Le ticket sera annulé et relié à l’original.",
    fields: [fixed("id", "issue"), { name: "of", label: "Ticket d’origine", type: "issue", placeholder: "ABC-123", ...must }],
    args: ["issue", "update", "{id}", opt("--duplicate-of", "of")],
  },
  "issue-detach": { label: "Détacher du ticket parent", icon: "x", done: "Ticket détaché.", confirm: "Ce ticket ne sera plus un sous-ticket.", fields: [fixed("id", "issue")], args: ["issue", "update", "{id}", "--parent="] },
  "issue-block": {
    label: "Attendre un autre ticket", icon: "hourglass", done: "Attente ajoutée.",
    fields: [fixed("id", "issue"), { name: "by", label: "Ticket à attendre", type: "issue", placeholder: "ABC-123", ...must }], args: ["issue", "update", "{id}", opt("--blocked-by", "by")],
  },
  "issue-unblock": { label: "Ne plus attendre", icon: "x", done: "Attente retirée.", fields: [fixed("id", "issue"), fixed("by", "issue")], args: ["issue", "update", "{id}", opt("--remove-blocked-by", "by")] },
  "issue-delete": {
    label: "Supprimer le ticket", icon: "trash-2", tone: "danger", done: "Ticket supprimé.",
    confirm: "Le ticket, ses commentaires et son historique disparaissent pour de bon.",
    typed: typed("le numéro du ticket", ["issue", "get", "{id}"], "identifier"),
    fields: [fixed("id", "issue")], args: ["issue", "delete", "{id}", "--yes"],
  },
  "comment-add": {
    keyed: true, label: "Commenter", icon: "message-circle", done: "Commentaire envoyé.", hint: "Pour réveiller un agent précis, passe plutôt par la fiche du ticket : elle propose les noms après « @ ».",
    fields: [fixed("id", "issue"), { name: "parent", type: "id", fixed: true }, long("content", "Commentaire", { ...must, max: 60_000 }), JOINED, field("steer", "Le transmettre tout de suite aux agents déjà au travail sur ce ticket", "bool")],
    args: ["issue", "comment", "add", "{id}", file("--content-file", "content", { external: true, footer: true }), opt("--parent", "parent"), on("--steer-active", "steer"), many("--attachment", "files")],
  },
  "comment-edit": {
    label: "Modifier", icon: "pencil", done: "Commentaire modifié.", hint: "Multica n’accepte que l’auteur du commentaire.",
    confirm: "Enregistrer annule les exécutions en cours que ce commentaire a lancées, puis relance les agents qui y sont mentionnés.",
    fields: [fixed("comment"), { name: "revision", type: "int", ...must, fixed: true }, long("content", "Commentaire", must)],
    args: ["issue", "comment", "update", "{comment}", file("--content-file", "content", { external: true }), opt("--expected-revision", "revision")],
  },
  "comment-pin": { label: "Épingler", icon: "pin", done: "Commentaire épinglé.", fields: [fixed("comment")], args: ["issue", "comment", "pin", "{comment}"] },
  "comment-unpin": { label: "Ne plus épingler", icon: "pin-off", done: "Épingle retirée.", fields: [fixed("comment")], args: ["issue", "comment", "unpin", "{comment}"] },
  "comment-resolve": { label: "Marquer comme résolu", icon: "check", done: "Discussion résolue.", fields: [fixed("comment")], args: ["issue", "comment", "resolve", "{comment}"] },
  "comment-unresolve": { label: "Rouvrir la discussion", icon: "undo-2", done: "Discussion rouverte.", fields: [fixed("comment")], args: ["issue", "comment", "unresolve", "{comment}"] },
  "comment-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Commentaire supprimé.", confirm: "Supprimer ce commentaire pour de bon ?", json: false, fields: [fixed("comment")], args: ["issue", "comment", "delete", "{comment}"] },
  "issue-label-add": { label: "Ajouter une étiquette", icon: "tag", done: "Étiquette ajoutée.", fields: [fixed("id", "issue"), ref("label", "Étiquette", "labels", must)], args: ["issue", "label", "add", "{id}", "{label}"] },
  "issue-label-remove": { label: "Retirer", icon: "x", done: "Étiquette retirée.", fields: [fixed("id", "issue"), fixed("label")], args: ["issue", "label", "remove", "{id}", "{label}"] },
  "issue-property-set": {
    label: "Remplir une propriété", icon: "sliders-horizontal", done: "Propriété enregistrée.",
    fields: [fixed("id", "issue"), ref("property", "Propriété", "properties", must), text("value", "Valeur", { ...must, max: 1000, by: "property" })],
    args: ["issue", "property", "set", "{id}", opt("--name", "property"), opt("--value", "value")],
  },
  "issue-property-unset": { label: "Vider", icon: "x", done: "Propriété vidée.", fields: [fixed("id", "issue"), fixed("property")], args: ["issue", "property", "unset", "{id}", opt("--name", "property")] },
  "issue-metadata-set": {
    label: "Ajouter une donnée technique", icon: "plus", done: "Donnée enregistrée.", hint: "Une donnée que les agents et les outils lisent, par exemple « origine » ou « version ».",
    fields: [fixed("id", "issue"), text("key", "Nom", { ...must, max: 64 }), text("value", "Valeur", { ...must, max: 2000 }), pick("type", "Type", [["string", "Texte"], ["number", "Nombre"], ["bool", "Vrai ou faux"]], { value: "string" })],
    args: ["issue", "metadata", "set", "{id}", opt("--key", "key"), opt("--value", "value"), opt("--type", "type")],
  },
  "issue-metadata-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Donnée supprimée.", confirm: "Supprimer cette donnée du ticket ?", fields: [fixed("id", "issue"), { ...fixed("key", "text"), max: 200 }], args: ["issue", "metadata", "delete", "{id}", opt("--key", "key")] },
  "issue-subscriber-add": { label: "Abonner quelqu’un", icon: "user-plus", done: "Abonnement ajouté.", fields: [fixed("id", "issue"), ref("user", "Membre ou agent", "people", must)], args: ["issue", "subscriber", "add", "{id}", opt("--user-id", "user")] },
  "issue-subscriber-remove": { label: "Désabonner", icon: "x", done: "Abonnement retiré.", fields: [fixed("id", "issue"), fixed("user")], args: ["issue", "subscriber", "remove", "{id}", opt("--user-id", "user")] },
  "issue-pr-link": {
    label: "Relier une pull request", icon: "link", done: "Pull request reliée.",
    fields: [fixed("id", "issue"), { name: "url", label: "Adresse de la pull request", type: "url", placeholder: "https://github.com/…/pull/12", ...must }], args: ["issue", "pull-requests", "link", "{id}", "{url}"],
  },
  "issue-pr-unlink": { label: "Détacher", icon: "x", done: "Pull request détachée.", confirm: "Détacher cette pull request du ticket ?", fields: [fixed("id", "issue"), fixed("url", "url")], args: ["issue", "pull-requests", "unlink", "{id}", "{url}"] },
  "wakeup-once": {
    label: "Réveiller un agent plus tard", icon: "alarm-clock", done: "Réveil programmé.",
    fields: [fixed("id", "issue"), ref("agent", "Agent", "agents", must), { name: "after", label: "Dans combien de temps", type: "delay", placeholder: "30 min, 2 h, 3 jours", ...must }, long("instruction", "Consigne", { ...must, max: 8000 })],
    args: ["issue", "wakeup", "create", "{id}", "--kind=at", opt("--agent-id", "agent"), opt("--after", "after"), opt("--instruction", "instruction")],
  },
  "wakeup-every": {
    label: "Réveiller un agent régulièrement", icon: "repeat-2", done: "Réveil régulier programmé.",
    fields: [fixed("id", "issue"), ref("agent", "Agent", "agents", must), { name: "every", label: "Tous les", type: "delay", placeholder: "1 h, 1 jour", ...must }, { name: "expires", label: "Pendant", type: "delay", placeholder: "3 jours", ...must }, long("instruction", "Consigne", { ...must, max: 8000 })],
    args: ["issue", "wakeup", "create", "{id}", "--kind=every", opt("--agent-id", "agent"), opt("--every", "every"), opt("--expires-in", "expires"), opt("--instruction", "instruction")],
  },
  "wakeup-new": {
    label: "Programmer un réveil", verb: "Programmer", icon: "alarm-clock", done: "Réveil programmé.",
    fields: [fixed("id", "issue"), ...WAKE_FIELDS], check: wakeCheck, args: ["issue", "wakeup", "create", "{id}", ...WAKE_ARGS],
  },
  "wakeup-edit": {
    label: "Modifier", verb: "Enregistrer", icon: "pencil", done: "Réveil modifié.", hint: "Enregistrer remet le réveil en marche, même s’il était arrêté.",
    fields: [fixed("id", "issue"), fixed("wakeup"), ...WAKE_FIELDS], check: wakeCheck, args: ["issue", "wakeup", "update", "{id}", "{wakeup}", ...WAKE_ARGS],
  },
  "wakeup-trigger": { label: "Réveiller maintenant", icon: "play", done: "Agent réveillé.", confirm: "Réveiller l’agent maintenant ?", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "trigger", "{id}", "{wakeup}"] },
  "wakeup-disable": { label: "Désactiver", icon: "pause", done: "Réveil désactivé.", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "disable", "{id}", "{wakeup}"] },
  "wakeup-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Réveil supprimé.", confirm: "Supprimer ce réveil pour de bon ?", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "delete", "{id}", "{wakeup}"] },

  // ---------- projets ----------
  "project-create": {
    label: "Nouveau projet", icon: "plus", tone: "primary", done: "Projet créé.",
    fields: [text("title", "Titre", must), long("description", "Description", { max: 20_000 }), field("lead", "Responsable", "actor", { ref: "doers" }), pick("status", "Statut", PROJECT_STATUS), field("start", "Début", "day"), field("due", "Échéance", "day"),
      pick("visibility", "Visible par", PROJECT_FOR), ref("members", "Membres", "members", { list: true, ...when("visibility", "private") }), field("workflow", "Flux de travail", "workflow", { ref: "workflows", ...plus }), field("icon", "Icône (un emoji)", "emoji", plus), field("repos", "Dépôts (une adresse par ligne)", "repo", { ...lines, placeholder: "https://github.com/…", ...plus })],
    before: leadName, args: ["project", "create", opt("--title", "title"), opt("--description", "description"), opt("--lead", "lead"), opt("--status", "status"), opt("--start-date", "start"), opt("--due-date", "due"), opt("--visibility", "visibility"), many("--member", "members"), opt("--workflow", "workflow"), opt("--icon", "icon"), many("--repo", "repos")],
  },
  "project-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Projet modifié.",
    fields: [fixed("id"), text("title", "Titre"), long("description", "Description", { max: 20_000, ...clear }), field("lead", "Responsable", "actor", { ref: "doers" }), field("start", "Début", "day", clear), field("due", "Échéance", "day", clear),
      pick("visibility", "Visible par", PROJECT_FOR), ref("members", "Membres à ajouter", "members", { list: true, ...when("visibility", "private") }), field("icon", "Icône (un emoji)", "emoji", clear)],
    before: leadName, args: ["project", "update", "{id}", opt("--title", "title"), opt("--description", "description"), opt("--lead", "lead"), opt("--start-date", "start"), opt("--due-date", "due"), opt("--visibility", "visibility"), many("--member", "members"), opt("--icon", "icon")],
  },
  "project-status": { label: "Changer le statut", icon: "circle-dot", done: "Statut du projet changé.", fields: [fixed("id"), pick("status", "Statut", PROJECT_STATUS, must)], args: ["project", "status", "{id}", "{status}"] },
  "project-workflow": {
    label: "Changer de flux de travail", icon: "workflow", done: "Flux de travail changé.", confirm: "Les prochains tickets du projet suivront ce flux. Si un ticket a un statut absent du nouveau flux, dis où le déplacer : sinon Multica refuse.",
    fields: [fixed("id"), field("workflow", "Flux de travail", "workflow", { ref: "workflows", ...must }), field("map", "Statuts à remplacer", "mapping", { ...MAP, ...plus })], args: ["project", "workflow", "set", "{id}", "{workflow}", many("--map", "map")],
  },
  "project-lead-set": {
    label: "Choisir l’agent chef de projet", verb: "Choisir", icon: "user", done: "Agent chef de projet choisi.", hint: "Il garde l’objectif du projet en tête. Son point régulier reste arrêté tant que tu ne le mets pas en route.",
    fields: [fixed("id"), ref("agent", "Agent", "agents", must), field("kickoff", "Le laisser se présenter tout de suite (il travaille, donc il consomme)", "bool")],
    args: ["project", "update", "{id}", opt("--lead-agent", "agent"), on("--kickoff", "kickoff")],
  },
  "project-lead-clear": { label: "Ne plus avoir de chef", icon: "x", done: "Ce projet n’a plus d’agent chef.", confirm: "Sa discussion sera archivée, ce qu’il avait en attente sera annulé et son point régulier s’arrêtera.", fields: [fixed("id")], args: ["project", "update", "{id}", "--clear-lead-agent"] },
  "project-checkin-on": {
    label: "Régler le point régulier", verb: "Mettre en route", icon: "alarm-clock", done: "Point régulier en route.", hint: "L’agent relit le projet à ce rythme et t’écrit seulement si c’est utile. Chaque point consomme, sauf quand rien n’a changé.",
    fields: [fixed("id"), pick("every", "Rythme", [["1d", "Une fois par jour"], ["4h", "Toutes les 4 heures"], ["1h", "Toutes les heures"], ["30m", "Toutes les 30 minutes"]], { ...must, value: "1d" }),
      pick("silence", "Heures de silence", [["keep", "Ne rien changer"], ["set", "Choisir une plage"], ["none", "Aucune"]], { ...must, value: "keep" }), field("quiet", "De… à…", "window", { placeholder: "23:00-08:00", ...must, ...when("silence", "set") }), field("tz", "Fuseau horaire (vide : celui de l’ordinateur du bureau)", "zone", { placeholder: "Africa/Casablanca", ...when("silence", "set") })],
    args: ["project", "checkin", "set", "{id}", "--enabled", opt("--every", "every"), choose("silence", { none: ["--no-quiet-hours"] }), opt("--quiet-hours", "quiet"), opt("--timezone", "tz")],
  },
  "project-checkin-off": { label: "Arrêter le point régulier", icon: "pause", done: "Point régulier arrêté.", fields: [fixed("id")], args: ["project", "checkin", "set", "{id}", "--disabled"] },
  "project-checkin-run": { label: "Faire un point maintenant", icon: "play", done: "L’agent fait le point.", confirm: "L’agent va relire le projet maintenant. Il travaille pour de vrai, donc il consomme.", fields: [fixed("id")], args: ["project", "checkin", "run", "{id}"] },
  "project-member-add": { label: "Ajouter un membre", icon: "user-plus", done: "Membre ajouté.", fields: [fixed("id"), ref("member", "Membre", "members", must)], args: ["project", "member", "add", "{id}", "{member}"] },
  "project-member-remove": { label: "Retirer", icon: "x", done: "Membre retiré.", confirm: "Retirer ce membre du projet ?", json: false, fields: [fixed("id"), fixed("member")], args: ["project", "member", "remove", "{id}", "{member}"] },
  "project-resource-add": {
    label: "Ajouter un dépôt", icon: "plus", done: "Ressource ajoutée.",
    fields: [fixed("id"), field("url", "Adresse du dépôt", "repo", { placeholder: "https://github.com/…", ...must }), text("label", "Nom affiché", { max: 80 }), text("branch", "Branche de départ", { max: 200, placeholder: "main", ...plus }), field("paths", "Dossiers à récupérer (un par ligne, vide : tout)", "path", { ...lines, ...plus })],
    args: ["project", "resource", "add", "{id}", "--type=github_repo", opt("--url", "url"), opt("--label", "label"), opt("--default-branch-hint", "branch"), joined("--sparse-paths", "paths")],
  },
  "project-folder-add": {
    label: "Ajouter un dossier local", icon: "folder", done: "Dossier ajouté.", hint: "Un dossier d’un de tes ordinateurs. Les agents de ce projet y travaillent directement.",
    fields: [fixed("id"), field("machine", "Ordinateur", "key", { ref: "computers", ...must }), field("path", "Chemin complet", "folderPath", { placeholder: "/home/moi/projet", ...must }), text("label", "Nom affiché", { max: 80 }), pick("mode", "Utilisation", FOLDER_MODE)],
    args: ["project", "resource", "add", "{id}", "--type=local_directory", opt("--daemon-id", "machine"), opt("--local-path", "path"), opt("--label", "label"), opt("--execution-mode", "mode")],
  },
  "project-resource-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Ressource modifiée.",
    fields: [fixed("id"), fixed("resource"), pick("kind", "Type", [["repo", "Dépôt"], ["folder", "Dossier"]], { ...must, fixed: true }), text("label", "Nom affiché", { max: 80, ...clear }),
      field("url", "Adresse du dépôt", "repo", when("kind", "repo")), text("branch", "Branche de départ", { max: 200, ...when("kind", "repo") }), field("paths", "Dossiers à récupérer (un par ligne, vide : tout)", "path", { ...lines, ...clear, ...when("kind", "repo") }),
      field("machine", "Ordinateur", "key", { ref: "computers", ...when("kind", "folder") }), field("path", "Chemin complet", "folderPath", when("kind", "folder")), pick("mode", "Utilisation", FOLDER_MODE, when("kind", "folder")), field("position", "Rang dans la liste", "int", { max: 10_000 })],
    args: ["project", "resource", "update", "{id}", "{resource}", opt("--label", "label"), opt("--url", "url"), opt("--default-branch-hint", "branch"), joined("--sparse-paths", "paths", { clear: "--clear-sparse-paths" }), opt("--daemon-id", "machine"), opt("--local-path", "path"), opt("--execution-mode", "mode"), opt("--position", "position")],
  },
  "project-resource-remove": { label: "Retirer", icon: "x", done: "Ressource retirée.", confirm: "Retirer cette ressource du projet ?", fields: [fixed("id"), fixed("resource")], args: ["project", "resource", "remove", "{id}", "{resource}"] },
  "project-archive": { label: "Archiver", icon: "archive", done: "Projet archivé.", confirm: "Archiver ce projet ? Tu pourras le restaurer.", fields: [fixed("id")], args: ["project", "archive", "{id}"] },
  "project-restore": { label: "Restaurer", icon: "archive-restore", done: "Projet restauré.", fields: [fixed("id")], args: ["project", "restore", "{id}"] },
  "project-delete": {
    label: "Supprimer le projet", icon: "trash-2", tone: "danger", done: "Projet supprimé.", confirm: "Le projet disparaît pour de bon.",
    typed: typed("le titre du projet", ["project", "get", "{id}"], "title"), fields: [fixed("id")], args: ["project", "delete", "{id}"],
  },

  // ---------- agents ----------
  "agent-create": {
    label: "Nouvel agent", icon: "plus", tone: "primary", done: "Agent créé.",
    fields: [text("name", "Nom", { ...must, max: 80 }), ref("runtime", "Machine", "runtimes", must), about(500), long("instructions", "Consignes"), text("model", "Modèle", { max: 100, placeholder: "Vide : celui de la machine" }), ...AGENT_FIELDS],
    args: ["agent", "create", opt("--name", "name"), opt("--runtime-id", "runtime"), opt("--description", "description"), file("--instructions-file", "instructions"), opt("--model", "model"), ...AGENT_ARGS],
  },
  "agent-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Agent modifié.", hint: "Les consignes et la machine se changent dans la fiche complète, onglet « Configurer ».",
    fields: [fixed("id"), text("name", "Nom", { max: 80 }), about(500, clear), text("model", "Modèle", { max: 100, ...clear }), ...AGENT_FIELDS],
    args: ["agent", "update", "{id}", opt("--name", "name"), opt("--description", "description"), opt("--model", "model"), ...AGENT_ARGS],
  },
  "agent-copy": { label: "Dupliquer", icon: "copy", done: "Agent dupliqué.", hint: "Les variables secrètes et la configuration MCP ne sont pas copiées. Pour une autre machine, passe par la fiche complète, onglet « Configurer ».", fields: [fixed("id"), text("name", "Nom de la copie", { max: 80 })], args: ["agent", "copy", "{id}", opt("--name", "name")] },
  "agent-skill-add": { label: "Ajouter une compétence", icon: "plus", done: "Compétence ajoutée.", fields: [fixed("id"), ref("skill", "Compétence", "skills", must)], args: ["agent", "skills", "add", "{id}", opt("--skill-ids", "skill")] },
  "agent-skill-remove": { label: "Retirer", icon: "x", done: "Compétence retirée.", confirm: "Retirer cette compétence à l’agent ?", fields: [fixed("id"), fixed("skill")], args: ["agent", "skills", "remove", "{id}", opt("--skill-ids", "skill")] },
  "agent-mcp-add": { label: "Ajouter un serveur MCP", icon: "plus", done: "Serveur MCP ajouté.", fields: [fixed("id"), ref("server", "Serveur de l’espace de travail", "mcp", must)], args: ["agent", "mcp", "add", "{id}", "{server}"] },
  "agent-mcp-enable": { label: "Activer", icon: "play", done: "Serveur MCP activé.", fields: [fixed("id"), fixed("server")], args: ["agent", "mcp", "enable", "{id}", "{server}"] },
  "agent-mcp-disable": { label: "Désactiver", icon: "pause", done: "Serveur MCP désactivé.", fields: [fixed("id"), fixed("server")], args: ["agent", "mcp", "disable", "{id}", "{server}"] },
  "agent-mcp-remove": { label: "Retirer", icon: "x", done: "Serveur MCP retiré.", confirm: "Retirer ce serveur MCP à l’agent ?", fields: [fixed("id"), fixed("server")], args: ["agent", "mcp", "remove", "{id}", "{server}"] },
  "agent-archive": { label: "Archiver", icon: "archive", done: "Agent archivé.", confirm: "L’agent ne prend plus de travail et quitte le bureau. Tu pourras le restaurer.", fields: [fixed("id")], args: ["agent", "archive", "{id}"] },
  "agent-restore": { label: "Restaurer", icon: "archive-restore", done: "Agent restauré.", fields: [fixed("id")], args: ["agent", "restore", "{id}"] },

  // ---------- équipes ----------
  "squad-create": {
    label: "Nouvelle équipe", icon: "plus", tone: "primary", done: "Équipe créée.",
    fields: [text("name", "Nom", { ...must, max: 80 }), ref("leader", "Agent chef", "agents", must), about(500), long("instructions", "Consignes de coordination"), pick("handoff", "Passage de relais", HANDOFF, plus), field("avatar", "Portrait (un emoji)", "emoji", plus)],
    args: ["squad", "create", opt("--name", "name"), opt("--leader", "leader"), opt("--description", "description"), file("--instructions-file", "instructions"), opt("--handoff-mode", "handoff"), opt("--avatar-url", "avatar", { prefix: "emoji:" })],
  },
  "squad-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Équipe modifiée.",
    fields: [fixed("id"), text("name", "Nom", { max: 80 }), ref("leader", "Agent chef", "agents"), pick("handoff", "Passage de relais", HANDOFF), about(500, clear), long("instructions", "Consignes de coordination", { rows: 10, ...clear }), field("avatar", "Portrait (un emoji)", "emoji")],
    args: ["squad", "update", "{id}", opt("--name", "name"), opt("--leader", "leader"), opt("--handoff-mode", "handoff"), opt("--description", "description"), file("--instructions-file", "instructions"), emptied("--instructions", "instructions"), opt("--avatar-url", "avatar", { prefix: "emoji:" })],
  },
  // Le paquet est écrit dans un fichier temporaire, puis renvoyé au navigateur.
  "squad-export": {
    label: "Exporter l’équipe", icon: "download", done: "Paquet téléchargé.", download: { flag: "--out", name: "equipe.squad", type: "application/zip" },
    confirm: "Le paquet contient les consignes des agents et les fichiers de leurs compétences, tels quels. Relis-les avant de le partager. Les clés secrètes, configurations MCP et e-mails n’y sont pas.",
    fields: [fixed("id"), ref("without", "Compétences à laisser de côté", "skills", { list: true, ...plus })], args: ["squad", "export", "{id}", many("--exclude-skill", "without")],
  },
  "squad-agent-add": { label: "Ajouter un agent", icon: "user-plus", done: "Agent ajouté à l’équipe.", fields: [fixed("id"), ref("member", "Agent", "agents", must), text("role", "Rôle", { max: 80 })], args: ["squad", "member", "add", "{id}", "--type=agent", opt("--member-id", "member"), opt("--role", "role")] },
  "squad-person-add": { label: "Ajouter une personne", icon: "user-plus", done: "Personne ajoutée à l’équipe.", fields: [fixed("id"), ref("member", "Membre", "members", must), text("role", "Rôle", { max: 80 })], args: ["squad", "member", "add", "{id}", "--type=member", opt("--member-id", "member"), opt("--role", "role")] },
  "squad-role": { label: "Changer le rôle", icon: "pencil", done: "Rôle changé.", fields: [fixed("id"), fixed("member"), pick("type", "Type", [["agent", "Agent"], ["member", "Personne"]], { ...must, fixed: true }), text("role", "Rôle", { ...must, max: 80 })], args: ["squad", "member", "set-role", "{id}", opt("--member-id", "member"), opt("--member-type", "type"), opt("--role", "role")] },
  "squad-member-remove": { label: "Retirer", icon: "x", done: "Membre retiré de l’équipe.", confirm: "Retirer ce membre de l’équipe ?", fields: [fixed("id"), fixed("member"), pick("type", "Type", [["agent", "Agent"], ["member", "Personne"]], { ...must, fixed: true })], args: ["squad", "member", "remove", "{id}", opt("--member-id", "member"), opt("--type", "type")] },
  "squad-delete": { label: "Supprimer l’équipe", icon: "trash-2", tone: "danger", done: "Équipe supprimée.", confirm: "L’équipe disparaît. Ses agents restent.", typed: typed("le nom de l’équipe", ["squad", "get", "{id}"]), fields: [fixed("id")], args: ["squad", "delete", "{id}"] },

  // ---------- tâches planifiées ----------
  "schedule-create": {
    label: "Nouvelle tâche, toutes les options", icon: "sliders-horizontal", done: "Tâche créée.", hint: "Sans horaire, la tâche ne part pas toute seule. « 0 9 * * 1-5 » = du lundi au vendredi à 9 h.",
    fields: [text("title", "Titre", { ...must, max: 200 }), ...SCHEDULE_FIELDS.slice(0, 3), field("cron", "Horaire (minute, heure, jour, mois, jour de la semaine)", "cron", { placeholder: "0 9 * * 1-5" }), field("tz", "Fuseau horaire", "zone", { value: TIMEZONE, ...plus }), ...SCHEDULE_FIELDS.slice(3)],
    args: ["autopilot", "create", opt("--title", "title"), ...SCHEDULE_ARGS],
    then: { when: "cron", args: ["autopilot", "trigger-add", "{id}", "--kind=schedule", opt("--cron", "cron"), opt("--timezone", "tz")], fail: "La tâche est créée, mais pas son horaire. Ajoute-le dans l’onglet « Déclencheurs »" },
  },
  "schedule-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Tâche modifiée.",
    fields: [fixed("id"), text("title", "Titre", { max: 200 }), ...SCHEDULE_FIELDS.map((f) => ({ ...f, required: undefined, more: undefined }))], args: ["autopilot", "update", "{id}", opt("--title", "title"), ...SCHEDULE_ARGS],
  },
  "schedule-run": { label: "Lancer maintenant", icon: "play", tone: "primary", done: "Tâche lancée.", confirm: "Lancer cette tâche maintenant ?", fields: [fixed("id")], args: ["autopilot", "trigger", "{id}"] },
  "schedule-pause": { label: "Mettre en pause", icon: "pause", done: "Tâche en pause.", confirm: "La tâche s’arrête jusqu’à ce que tu la reprennes.", fields: [fixed("id")], args: ["autopilot", "update", "{id}", "--status=paused"] },
  "schedule-resume": { label: "Reprendre", icon: "play", done: "Tâche reprise.", fields: [fixed("id")], args: ["autopilot", "update", "{id}", "--status=active"] },
  "schedule-trigger-add": {
    label: "Ajouter un horaire", icon: "plus", done: "Horaire ajouté.", hint: "Cinq champs : minute, heure, jour du mois, mois, jour de la semaine. « 0 9 * * 1-5 » = du lundi au vendredi à 9 h.",
    fields: [fixed("id"), field("cron", "Horaire", "cron", { placeholder: "0 9 * * 1-5", ...must }), field("tz", "Fuseau horaire", "zone", { value: TIMEZONE }), text("label", "Nom", { max: 80 })],
    args: ["autopilot", "trigger-add", "{id}", "--kind=schedule", opt("--cron", "cron"), opt("--timezone", "tz"), opt("--label", "label")],
  },
  "schedule-trigger-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Déclencheur modifié.",
    fields: [fixed("id"), fixed("trigger"), pick("kind", "Type", [["schedule", "Horaire"], ["webhook", "Appel extérieur"]], { ...must, fixed: true }), field("cron", "Horaire (minute, heure, jour, mois, jour de la semaine)", "cron", when("kind", "schedule")), field("tz", "Fuseau horaire", "zone", when("kind", "schedule")),
      text("label", "Nom", { max: 80, ...clear }), field("filters", "Événements acceptés (vide : tous)", "filters", { ...HOOK, ...clear, ...when("kind", "webhook") })],
    args: ["autopilot", "trigger-update", "{id}", "{trigger}", opt("--cron", "cron"), opt("--timezone", "tz"), opt("--label", "label"), file("--event-filters-file", "filters", { clear: "--clear-event-filters" })],
  },
  "schedule-trigger-on": { label: "Activer", icon: "play", done: "Déclencheur activé.", fields: [fixed("id"), fixed("trigger")], args: ["autopilot", "trigger-update", "{id}", "{trigger}", "--enabled=true"] },
  "schedule-trigger-off": { label: "Désactiver", icon: "pause", done: "Déclencheur désactivé.", fields: [fixed("id"), fixed("trigger")], args: ["autopilot", "trigger-update", "{id}", "{trigger}", "--enabled=false"] },
  "schedule-trigger-rotate": {
    label: "Changer l’adresse secrète", icon: "refresh-cw", tone: "danger", done: "Adresse changée. Lis la nouvelle dans Multica.",
    confirm: "L’ancienne adresse cesse de marcher aussitôt. La nouvelle n’est pas affichée ici : elle se lit dans Multica.",
    fields: [fixed("id"), fixed("trigger")], args: ["autopilot", "trigger-rotate-url", "{id}", "{trigger}", "--yes"],
  },
  "schedule-trigger-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Déclencheur supprimé.", confirm: "Supprimer ce déclencheur pour de bon ?", json: false, fields: [fixed("id"), fixed("trigger")], args: ["autopilot", "trigger-delete", "{id}", "{trigger}"] },
  "schedule-delete": { label: "Supprimer la tâche", icon: "trash-2", tone: "danger", done: "Tâche planifiée supprimée.", confirm: "La tâche et ses horaires disparaissent pour de bon.", json: false, typed: typed("le titre de la tâche", ["autopilot", "get", "{id}"], "title"), fields: [fixed("id")], args: ["autopilot", "delete", "{id}"] },

  // ---------- actions rapides ----------
  "quick-create": {
    label: "Nouvelle action rapide", icon: "plus", tone: "primary", done: "Action rapide créée.",
    fields: [text("name", "Nom", { ...must, max: 32 }), long("prompt", "Consigne envoyée", { ...must, max: 4000 }), about(200, { rows: 2 }), field("target", "Envoyée à", "actor", { ref: "workers" }), pick("visibility", "Visible par", [["private", "Moi seulement"], ["public", "Tout l’espace de travail"]])],
    args: ["quick-action", "create", opt("--name", "name"), file("--prompt-file", "prompt", { external: true }), opt("--description", "description"), byType({ agent: "--agent", squad: "--squad" }, "target"), opt("--visibility", "visibility")],
  },
  "quick-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Action rapide modifiée.",
    fields: [fixed("id"), text("name", "Nom", { max: 32 }), long("prompt", "Consigne envoyée", { max: 4000 }), about(200, { rows: 2, ...clear }), field("target", "Envoyée à", "actor", { ref: "workers", ...clear }), pick("visibility", "Visible par", [["private", "Moi seulement"], ["public", "Tout l’espace de travail"]])],
    args: ["quick-action", "update", "{id}", opt("--name", "name"), file("--prompt-file", "prompt", { external: true }), opt("--description", "description"), byType({ agent: "--agent", squad: "--squad" }, "target", { clear: "--clear-target" }), opt("--visibility", "visibility")],
  },
  "quick-run": { label: "Lancer sur un ticket", icon: "play", tone: "primary", done: "Consigne envoyée sur le ticket.", confirm: "La consigne est publiée en commentaire et réveille l’agent visé.", fields: [fixed("id"), { name: "issue", label: "Ticket", type: "issue", placeholder: "ABC-123", ...must }], args: ["quick-action", "run", "{id}", "{issue}"] },
  "quick-archive": { label: "Archiver", icon: "archive", done: "Action rapide archivée.", confirm: "Archiver cette action rapide ? Tu pourras la restaurer.", fields: [fixed("id")], args: ["quick-action", "archive", "{id}"] },
  "quick-restore": { label: "Restaurer", icon: "archive-restore", done: "Action rapide restaurée.", fields: [fixed("id")], args: ["quick-action", "restore", "{id}"] },
  "quick-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Action rapide supprimée.", confirm: "L’action rapide disparaît pour de bon.", typed: typed("le nom de l’action", ["quick-action", "get", "{id}"]), fields: [fixed("id")], args: ["quick-action", "delete", "{id}"] },

  // ---------- boîte de réception ----------
  "inbox-read": { label: "Marquer comme lu", icon: "check", done: "Marqué comme lu.", fields: [fixed("id")], args: ["inbox", "read", "{id}"] },
  "inbox-unread": { label: "Marquer comme non lu", icon: "circle-dot", done: "Marqué comme non lu.", fields: [fixed("id")], args: ["inbox", "unread", "{id}"] },
  "inbox-archive": { label: "Archiver", icon: "archive", done: "Archivé.", confirm: "Archiver cette notification ? Tu pourras la désarchiver.", fields: [fixed("id")], args: ["inbox", "archive", "{id}"] },
  "inbox-unarchive": { label: "Désarchiver", icon: "archive-restore", done: "Désarchivé.", fields: [fixed("id")], args: ["inbox", "unarchive", "{id}"] },
  "inbox-snooze": { label: "Me le rappeler plus tard", icon: "clock", done: "Rappel programmé.", fields: [fixed("id"), pick("until", "Quand", [["30m", "Dans 30 minutes"], ["3h", "Dans 3 heures"], ["1d", "Dans un jour"], ["1w", "Dans une semaine"]], must)], args: ["inbox", "snooze", "{id}", opt("--until", "until")] },
  "inbox-unsnooze": { label: "Annuler le rappel", icon: "undo-2", done: "Rappel annulé.", fields: [fixed("id")], args: ["inbox", "unsnooze", "{id}"] },
  "inbox-discard": { label: "Supprimer le rappel", icon: "trash-2", done: "Rappel supprimé.", confirm: "Le rappel disparaît. Les autres messages mis de côté pour ce ticket reviennent dans la boîte.", fields: [fixed("id")], args: ["inbox", "unsnooze", "{id}", "--discard"] },
  "inbox-read-all": { label: "Tout marquer comme lu", icon: "check", done: "Tout est marqué comme lu.", confirm: "Marquer toute la boîte de réception comme lue ?", fields: [], args: ["inbox", "read", "--all", "--yes"] },
  "inbox-archive-read": { label: "Archiver ce qui est lu", icon: "archive", done: "Notifications lues archivées.", confirm: "Archiver toutes les notifications déjà lues ?", fields: [], args: ["inbox", "archive", "--read", "--yes"] },
  "inbox-archive-done": { label: "Archiver les tickets terminés", icon: "archive", done: "Tickets terminés archivés.", confirm: "Archiver les notifications de tous les tickets terminés ou annulés ?", fields: [], args: ["inbox", "archive", "--completed", "--yes"] },

  // ---------- documents ----------
  "doc-create": {
    label: "Nouveau document", icon: "plus", tone: "primary", done: "Document créé.",
    fields: [text("title", "Titre", must), long("content", "Contenu (Markdown)", { rows: 12 }), { name: "folder", label: "Dossier", type: "folder", ref: "folders" }, pick("visibility", "Visible par", SCOPE)],
    args: ["doc", "create", opt("--title", "title"), file("--content-file", "content"), opt("--folder", "folder"), opt("--visibility", "visibility")],
  },
  "doc-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Document enregistré.", hint: "Chaque enregistrement crée une version, à retrouver dans l’historique.",
    fields: [fixed("id"), { name: "revision", type: "int", ...must, fixed: true }, text("title", "Titre"), long("content", "Contenu (Markdown)", { rows: 16 }), text("message", "Résumé du changement", { max: 200 })],
    args: ["doc", "update", "{id}", opt("--base-revision", "revision"), opt("--title", "title"), file("--content-file", "content"), opt("--message", "message")],
  },
  "doc-move": { label: "Déplacer", icon: "folder", done: "Document déplacé.", fields: [fixed("id"), { name: "folder", label: "Dossier", type: "folder", ref: "folders", ...must }], args: ["doc", "move", "{id}", opt("--folder", "folder")] },
  "doc-restore": { label: "Revenir à cette version", icon: "undo-2", done: "Version restaurée.", confirm: "Le contenu actuel est remplacé, mais il reste dans l’historique.", fields: [fixed("id"), { name: "revision", type: "int", ...must, fixed: true }, { name: "version", type: "int", ...must, fixed: true }], args: ["doc", "restore", "{id}", opt("--base-revision", "revision"), opt("--version", "version")] },
  "doc-reply": { label: "Répondre", icon: "message-circle", done: "Réponse envoyée.", fields: [fixed("id"), fixed("parent"), long("content", "Réponse", must)], args: ["doc", "comment", "add", "{id}", opt("--parent", "parent"), file("--content-file", "content")] },
  "folder-create": { label: "Nouveau dossier", icon: "folder", done: "Dossier créé.", fields: [text("title", "Titre", must), { name: "parent", label: "Dans", type: "folder", ref: "folders" }], args: ["doc", "folder", "create", opt("--title", "title"), opt("--parent", "parent")] },
  "folder-rename": { label: "Renommer", icon: "pencil", done: "Dossier renommé.", fields: [fixed("id"), text("title", "Titre", must)], args: ["doc", "folder", "update", "{id}", opt("--title", "title")] },
  "folder-move": { label: "Déplacer", icon: "folder", done: "Dossier déplacé.", fields: [fixed("id"), { name: "parent", label: "Dans", type: "folder", ref: "folders", ...must }], args: ["doc", "folder", "move", "{id}", opt("--parent", "parent")] },

  // ---------- vues enregistrées ----------
  "view-create": {
    label: "Nouvelle vue", icon: "plus", tone: "primary", done: "Vue enregistrée.",
    fields: [text("name", "Nom", { ...must, max: 80 }), pick("scope", "Porte sur", [["workspace", "Tous les tickets"], ["my", "Mes tickets"], ["project", "Un projet"]], ready), ref("scopeProject", "Projet de la vue", "projects", { ...must, ...when("scope", "project") }),
      ref("project", "Projet", "projects", { ...when("scope", null, "workspace", "my"), ...ready }), ...VIEW_FIELDS.map((f) => ({ ...f, ...ready, ...(f.name === "relation" ? when("scope", null, "workspace", "project") : {}) })), pick("visibility", "Visible par", SCOPE, when("scope", null, "workspace", "project")),
      pick("variant", "Partie", [["all", "Tout"], ["members", "Confiés aux membres"], ["agents", "Confiés aux agents"]], { ...plus, ...ready, ...when("scope", null, "workspace", "project") }),
      pick("mine", "Partie", [["any", "Tous les miens"], ["assigned", "Attribués à moi"], ["created", "Créés par moi"], ["involved", "Où je participe"]], { ...plus, ...ready, ...when("scope", "my") }), { name: "definition", type: "definition", fixed: true }],
    check: viewCheck, args: ["view", "create", opt("--name", "name"), file("--definition-file", "definition"), opt("--scope", "scope"), opt("--project", "scopeProject"), opt("--project-filter", "project"), ...VIEW_ARGS, opt("--visibility", "visibility"), opt("--scope-variant", "variant"), opt("--scope-variant", "mine")],
  },
  "view-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Vue modifiée.", fields: [fixed("id"), text("name", "Nom", { max: 80 }), pick("visibility", "Visible par", SCOPE), ...VIEW_FIELDS],
    check: viewCheck, stale: VIEW_CHANGED, args: ["view", "update", "{id}", opt("--name", "name"), opt("--visibility", "visibility"), ...VIEW_ARGS],
  },
  // Employée par le tableau : filtres et présentation remplacés d'un bloc.
  "view-definition": { label: "Enregistrer la présentation", icon: "save", hidden: true, done: "Vue enregistrée.", stale: VIEW_CHANGED, fields: [fixed("id"), fixed("definition", "definition")], args: ["view", "update", "{id}", file("--definition-file", "definition")] },
  "view-copy": { label: "Dupliquer", icon: "copy", done: "Vue dupliquée.", fields: [fixed("id"), text("name", "Nom de la copie", { max: 80 })], args: ["view", "duplicate", "{id}", opt("--name", "name")] },
  "view-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Vue supprimée.", confirm: "La vue disparaît. Les tickets ne changent pas.", typed: typed("le nom de la vue", ["view", "get", "{id}"]), fields: [fixed("id")], args: ["view", "delete", "{id}"] },

  // ---------- flux de travail ----------
  "workflow-create": {
    label: "Nouveau flux", icon: "plus", tone: "primary", done: "Flux créé.", hint: "« À faire », « Terminé » et « Annulé » sont ajoutés s’ils manquent.",
    fields: [text("name", "Nom", { ...must, max: 80 }), about(500), field("steps", "Étapes, dans l’ordre", "steps", STEPS)], args: ["workflow", "create", opt("--name", "name"), opt("--description", "description"), file("--steps-file", "steps")],
  },
  "workflow-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Flux modifié.", fields: [fixed("id"), text("name", "Nom", { max: 80 }), about(500, clear)], args: ["workflow", "update", "{id}", opt("--name", "name"), opt("--description", "description")] },
  "workflow-steps": {
    label: "Modifier les étapes", verb: "Enregistrer", icon: "list", done: "Étapes enregistrées.", hint: "Toutes les étapes sont remplacées par celles d’ici. « À faire », « Terminé » et « Annulé » sont ajoutés s’ils manquent.",
    fields: [fixed("id"), seen, field("steps", "Étapes, dans l’ordre", "steps", { ...STEPS, ...must }), field("map", "Tickets à déplacer si un statut quitte le flux", "mapping", { ...MAP, ...plus })], before: sameSteps, args: ["workflow", "update", "{id}", file("--steps-file", "steps"), many("--map", "map")],
  },
  "workflow-handoff": {
    label: "Régler le relais", icon: "arrow-left-right", diff: true, done: "Relais réglé.", hint: "Qui prend le ticket à cette étape, et où il l’envoie ensuite.",
    fields: [fixed("id"), fixed("status", "slug"), field("handler", "Pris en charge par", "handler", { ref: "handlers" }), field("route", "Laisser l’agent ou l’équipe choisir la suite d’après les consignes", "bool"),
      field("next", "Étape suivante", "slug", { ref: "statuses", ...clear, ...when("route", null, false) }), field("back", "Retour en arrière vers", "slug", { ref: "statuses", ...clear, ...when("route", null, false) }), long("instructions", "Consignes de l’étape", { rows: 8 }),
      ref("copyFor", "Seulement pour ce projet (sur une copie du flux)", "projects", { aside: true, ...plus })],
    args: ["workflow", "handoff", "set", "{id}", "{status}", opt("--handler", "handler"), opt("--route-by-instructions", "route"), opt("--next", "next"), opt("--back", "back"), file("--instructions-file", "instructions"), opt("--copy-for-project", "copyFor")],
  },
  "workflow-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Flux supprimé.", confirm: "Le flux disparaît pour de bon.", typed: typed("le nom du flux", ["workflow", "get", "{id}"]), fields: [fixed("id")], args: ["workflow", "delete", "{id}"] },

  // ---------- statuts, étiquettes, propriétés ----------
  "status-create": {
    label: "Nouveau statut", icon: "plus", tone: "primary", done: "Statut créé.", fields: [text("name", "Nom", { ...must, max: 60 }), pick("category", "Famille", CATEGORY, must), field("color", "Couleur", "color", { value: "#2f7d50", ...must }), about(300, { rows: 2 }), pick("icon", "Icône", STATUS_ICON), field("key", "Clé technique (définitive)", "slug", { placeholder: "Vide : tirée du nom", ...plus })],
    args: ["issue-status", "create", opt("--name", "name"), opt("--category", "category"), opt("--color", "color"), opt("--description", "description"), opt("--icon", "icon"), opt("--key", "key")],
  },
  "status-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Statut modifié.", fields: [fixed("key", "slug"), text("name", "Nom", { max: 60 }), field("color", "Couleur", "color"), about(300, { rows: 2, ...clear }), pick("icon", "Icône", STATUS_ICON, clear), field("position", "Rang dans sa famille", "float")],
    args: ["issue-status", "update", "{key}", opt("--name", "name"), opt("--color", "color"), opt("--description", "description"), opt("--icon", "icon"), opt("--position", "position")],
  },
  "status-archive": { label: "Archiver", icon: "archive", tone: "danger", done: "Statut archivé.", confirm: "Ce statut ne pourra plus être choisi. La commande ne permet pas de le désarchiver.", fields: [fixed("key", "slug")], args: ["issue-status", "archive", "{key}"] },
  "label-create": { label: "Nouvelle étiquette", icon: "plus", tone: "primary", done: "Étiquette créée.", fields: [text("name", "Nom", { ...must, max: 60 }), { name: "color", label: "Couleur", type: "color", value: "#2f7d50", ...must }, pick("kind", "Pour", [["issue", "Les tickets"], ["skill", "Les compétences"]]), about(300, { rows: 2 })], args: ["label", "create", opt("--name", "name"), opt("--color", "color"), opt("--resource-type", "kind"), opt("--description", "description")] },
  "label-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Étiquette modifiée.", fields: [fixed("id"), text("name", "Nom", { max: 60 }), { name: "color", label: "Couleur", type: "color" }, about(300, { rows: 2, ...clear })], args: ["label", "update", "{id}", opt("--name", "name"), opt("--color", "color"), opt("--description", "description")] },
  "label-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Étiquette supprimée.", confirm: "L’étiquette disparaît de tous les tickets.", typed: typed("le nom de l’étiquette", ["label", "get", "{id}"]), fields: [fixed("id")], args: ["label", "delete", "{id}"] },
  "property-create": {
    label: "Nouvelle propriété", icon: "plus", tone: "primary", done: "Propriété créée.",
    fields: [text("name", "Nom", { ...must, max: 60 }), pick("type", "Type", PROPERTY_TYPE, must), field("options", "Choix possibles (un par ligne)", "line", { ...lines, placeholder: "Urgent:#b2432d", ...when("type", "select", "multi_select") }), about(300, { rows: 2 }), pick("icon", "Icône", PROPERTY_ICON, plus)],
    args: ["property", "create", opt("--name", "name"), opt("--type", "type"), opt("--description", "description"), many("--option", "options"), opt("--icon", "icon")],
  },
  "property-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Propriété modifiée.",
    fields: [fixed("id"), seen, pick("kind", "Type", [["choices", "Avec des choix"], ["free", "Libre"]], { fixed: true }), text("name", "Nom", { max: 60 }), about(300, { rows: 2, ...clear }), field("options", "Choix possibles, un par ligne. Un choix retiré ou renommé disparaît aussi des tickets", "line", { ...lines, placeholder: "Urgent:#b2432d", ...when("kind", "choices") }), pick("icon", "Icône", PROPERTY_ICON, clear)],
    before: keepOptions, args: ["property", "update", "{id}", opt("--name", "name"), opt("--description", "description"), many("--option", "options"), opt("--icon", "icon")],
  },
  "property-archive": { label: "Archiver", icon: "archive", done: "Propriété archivée.", confirm: "Archiver cette propriété ? Tu pourras la désarchiver.", fields: [fixed("id")], args: ["property", "archive", "{id}"] },
  "property-unarchive": { label: "Désarchiver", icon: "archive-restore", done: "Propriété désarchivée.", fields: [fixed("id")], args: ["property", "unarchive", "{id}"] },

  // ---------- compétences ----------
  "skill-create": {
    label: "Nouvelle compétence", icon: "plus", tone: "primary", done: "Compétence créée.", fields: [text("name", "Nom", { ...must, max: 80 }), about(1000), long("content", "Contenu (SKILL.md)", { rows: 14 }), pick("visibility", "Visible par", SKILL_FOR), ref("visibleTo", "Membres qui la voient", "members", { list: true, ...when("visibility", "members") })],
    args: ["skill", "create", opt("--name", "name"), opt("--description", "description"), file("--content-file", "content"), opt("--visibility", "visibility"), joined("--visible-to", "visibleTo")],
  },
  "skill-import": {
    label: "Importer depuis une adresse", icon: "download", done: "Compétence importée.", confirm: "Les agents suivront ces consignes : n’importe que ce que tu as lu et approuvé.",
    fields: [{ name: "url", label: "Adresse (github.com, skills.sh ou clawhub.ai)", type: "url", ...must }, pick("conflict", "Si elle existe déjà", [["fail", "Ne rien faire"], ["rename", "La renommer"], ["overwrite", "La remplacer"]])],
    args: ["skill", "import", opt("--url", "url"), opt("--on-conflict", "conflict")],
  },
  "skill-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Compétence modifiée.",
    fields: [fixed("id"), { name: "revision", type: "int", fixed: true }, text("name", "Nom", { max: 80 }), about(1000, clear), long("content", "Contenu (SKILL.md)", { rows: 16 }), pick("visibility", "Visible par", SKILL_FOR), ref("visibleTo", "Membres qui la voient", "members", { list: true, ...clear, ...when("visibility", "members") })],
    args: ["skill", "update", "{id}", opt("--base-revision", "revision"), opt("--name", "name"), opt("--description", "description"), file("--content-file", "content"), opt("--visibility", "visibility"), joined("--visible-to", "visibleTo")],
  },
  "skill-refresh": { label: "Mettre à jour depuis la source", icon: "refresh-cw", done: "Compétence mise à jour.", confirm: "Le contenu est remplacé par celui de la source d’origine.", fields: [fixed("id")], args: ["skill", "refresh", "{id}"] },
  "skill-file-save": {
    label: "Ajouter ou remplacer un fichier", icon: "file-text", done: "Fichier enregistré.",
    fields: [fixed("id"), { name: "revision", type: "int", fixed: true }, { name: "path", label: "Chemin dans la compétence", type: "path", placeholder: "references/exemple.md", ...must }, long("content", "Contenu", { ...must, rows: 14 })],
    args: ["skill", "files", "upsert", "{id}", opt("--path", "path"), file("--content-file", "content"), opt("--base-revision", "revision")],
  },
  "skill-file-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Fichier supprimé.", confirm: "Supprimer ce fichier pour de bon ?", json: false, fields: [fixed("id"), fixed("file"), { name: "revision", type: "int", fixed: true }], args: ["skill", "files", "delete", "{id}", "{file}", opt("--base-revision", "revision")] },
  "skill-label-add": { label: "Ajouter une étiquette", icon: "tag", done: "Étiquette ajoutée.", fields: [fixed("id"), ref("label", "Étiquette", "skillLabels", must)], args: ["skill", "label", "add", "{id}", "{label}"] },
  "skill-label-remove": { label: "Retirer", icon: "x", done: "Étiquette retirée.", fields: [fixed("id"), fixed("label")], args: ["skill", "label", "remove", "{id}", "{label}"] },
  "skill-delete": { label: "Supprimer la compétence", icon: "trash-2", tone: "danger", done: "Compétence supprimée.", confirm: "Elle disparaît pour de bon, aussi chez les agents qui l’utilisent.", json: false, typed: typed("le nom de la compétence", ["skill", "get", "{id}"]), fields: [fixed("id")], args: ["skill", "delete", "{id}", "--yes"] },

  // ---------- dépôts, machines, espace de travail ----------
  "repo-add": { label: "Ajouter un dépôt", icon: "plus", tone: "primary", done: "Dépôt ajouté.", fields: [field("url", "Adresse", "repo", { placeholder: "https://github.com/…", ...must }), about(300, { rows: 2 }), field("paths", "Dossiers à récupérer (un par ligne, vide : tout)", "path", { ...lines, ...plus })], args: ["repo", "add", opt("--url", "url"), opt("--description", "description"), joined("--sparse-paths", "paths")] },
  "repo-paths": {
    label: "Choisir les dossiers récupérés", icon: "folder", diff: true, done: "Dossiers enregistrés.", hint: "Les agents ne récupèrent que ces dossiers. Laisse vide pour tout le dépôt.",
    fields: [fixed("repo", "mark"), field("paths", "Dossiers (un par ligne)", "path", { ...lines, ...clear })], before: repoUrl, args: ["repo", "add", opt("--url", "repo"), joined("--sparse-paths", "paths", { clear: "--clear-sparse-paths" })],
  },
  "repo-remove": { label: "Retirer de l’espace de travail", icon: "x", tone: "danger", done: "Dépôt retiré.", confirm: "Les agents ne pourront plus le récupérer. Le dépôt lui-même n’est pas supprimé.", fields: [fixed("repo", "mark")], before: repoUrl, args: ["repo", "remove", opt("--url", "repo")] },
  "runtime-rename": { label: "Renommer", icon: "pencil", done: "Machine renommée.", fields: [fixed("id"), text("name", "Nom", { ...must, max: 80 }), { name: "machine", label: "Renommer aussi les autres outils d’IA de cette machine", type: "bool" }], args: ["runtime", "rename", "{id}", on("--machine", "machine"), tail("name")] },
  "runtime-limit": { label: "Limiter les exécutions", verb: "Enregistrer", icon: "sliders-horizontal", diff: true, done: "Limite enregistrée.", fields: [fixed("id"), { name: "limit", label: "Exécutions en même temps (vide : sans limite)", type: "limit", placeholder: "Sans limite", ...clear }], args: ["runtime", "concurrency", "{id}", "{limit}"] },
  "runtime-delete": {
    label: "Supprimer la machine", icon: "trash-2", tone: "danger", done: "Machine supprimée.", confirm: "Si des agents l’utilisent encore, Multica refuse, sauf si tu coches la case.",
    typed: { what: "le nom de la machine", args: ["runtime", "list"], pick: (list, p) => { const r = (Array.isArray(list) ? list : (list?.runtimes ?? [])).find((x) => x.id === p.id); return r && (r.custom_name || r.name); } },
    fields: [fixed("id"), field("cascade", "Détacher ses agents et annuler leurs exécutions en cours", "bool")], args: ["runtime", "delete", "{id}", on("--cascade", "cascade")],
  },
  "workspace-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Espace de travail modifié.", hint: "Le contexte est lu par tous les agents.", fields: [text("name", "Nom", { max: 80 }), long("description", "Description", { max: 4000, rows: 4, ...clear }), long("context", "Contexte commun aux agents", { max: 40_000, rows: 10, ...clear })], args: ["workspace", "update", opt("--name", "name"), opt("--description", "description"), opt("--context", "context")] },
  "workspace-prefix": { label: "Changer le préfixe des tickets", icon: "tag", tone: "danger", done: "Préfixe changé.", confirm: "Tous les numéros de tickets changent de préfixe : les anciennes références écrites ailleurs ne correspondront plus.", fields: [{ name: "prefix", label: "Préfixe", type: "slug", ...must }], args: ["workspace", "update", opt("--issue-prefix", "prefix")] },
  "mcp-rename": { label: "Renommer", icon: "pencil", done: "Serveur MCP renommé.", hint: "Les agents qui l’utilisent le gardent.", fields: [fixed("id"), text("name", "Nom", { ...must, max: 80 })], args: ["workspace", "mcp", "update", "{id}", opt("--name", "name")] },
  "mcp-remove": {
    label: "Retirer", icon: "trash-2", tone: "danger", done: "Serveur MCP retiré.", confirm: "Il disparaît de l’espace de travail et de tous les agents qui l’utilisent. Sa configuration est perdue.",
    typed: { what: "le nom du serveur", args: ["workspace", "mcp", "list"], pick: (list, p) => (Array.isArray(list) ? list : (list?.servers ?? list?.mcp_servers ?? [])).find((x) => x.id === p.id)?.name },
    fields: [fixed("id")], args: ["workspace", "mcp", "remove", "{id}"],
  },
  "member-invite": { label: "Inviter un membre", icon: "user-plus", tone: "primary", done: "Invitation envoyée.", confirm: "Un e-mail d’invitation part aussitôt.", fields: [{ name: "email", label: "Adresse e-mail", type: "email", ...must }, pick("role", "Rôle", [["member", "Membre"], ["admin", "Administrateur"]])], args: ["workspace", "member", "invite", "{email}", opt("--role", "role")] },
  "profile-edit": { label: "Modifier ma présentation", icon: "pencil", done: "Présentation enregistrée.", hint: "Les agents s’en servent pour savoir avec qui ils travaillent.", fields: [long("description", "Présentation", { ...must, max: 4000, rows: 6 })], args: ["user", "profile", "update", opt("--description", "description")] },
  "profile-clear": { label: "Effacer ma présentation", icon: "trash-2", tone: "danger", done: "Présentation effacée.", confirm: "Les agents ne sauront plus avec qui ils travaillent.", fields: [], args: ["user", "profile", "update", "--clear"] },
};
