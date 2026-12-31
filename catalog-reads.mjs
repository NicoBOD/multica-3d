// Lectures de la vue « Multica » et menus qui les montrent.
//
// Chaque lecture nomme sa commande et construit une page prête à afficher. Seuls les champs
// nommés ici sortent du serveur : ni variables d'environnement, ni adresses de webhook, ni
// configuration MCP, ni e-mails.
//
// Une valeur affichée est un texte ou { date } { status } { priority } { agent, text }
// { issue, text } { section, id, text } { tag, tone } { color, text } { url }.

import { cronText } from "./public/cron.js";
import { baseLabel } from "./public/statuses.js";
import { EVENTS } from "./catalog-actions.mjs";
import { ID, mark, markOfOptions, markOfSteps, on, oneLine, opt, tail } from "./catalog-fields.mjs";

const PRIORITY = { none: "Sans priorité", low: "Basse", medium: "Moyenne", high: "Haute", urgent: "Urgente" };
const PROJECT_STATUS = { planned: ["Prévu", "muted"], in_progress: ["En cours", "live"], paused: ["En pause", "warn"], completed: ["Terminé", "ok"], cancelled: ["Annulé", "muted"] };
const RUN = { completed: ["Terminée", "ok"], failed: ["Échouée", "bad"], cancelled: ["Annulée", "muted"], running: ["En cours", "live"], dispatched: ["Démarrage", "live"], queued: ["En file", "muted"], skipped: ["Passée", "muted"], issue_created: ["Ticket créé", "ok"] };
const CATEGORY = { backlog: "En réserve", unstarted: "À faire", todo: "À faire", started: "En cours", in_progress: "En cours", in_review: "En revue", blocked: "Bloqué", done: "Terminé", closed: "Fermé", cancelled: "Annulé" };
const PROPERTY_TYPE = { text: "Texte", number: "Nombre", select: "Choix unique", multi_select: "Choix multiples", date: "Date", checkbox: "Case à cocher", url: "Lien", actor: "Personne", multi_actor: "Plusieurs personnes", multi_text: "Plusieurs textes", multi_url: "Plusieurs liens" };
// Les types de message de Multica 0.17.4, les plus courants d'abord.
const INBOX = {
  agent_question: "Question d’un agent", mentioned: "Mention", new_comment: "Commentaire", issue_assigned: "Ticket attribué", unassigned: "Plus responsable", assignee_changed: "Responsable changé", issue_created: "Ticket créé", issue_subscribed: "Abonnement à un ticket",
  status_changed: "Statut changé", priority_changed: "Priorité changée", start_date_changed: "Début changé", due_date_changed: "Échéance changée", task_failed: "Exécution échouée", reaction_added: "Réaction", question_follow_up: "Question à reprendre", issue_snoozed: "Rappel",
  children_done: "Sous-tickets terminés", blockers_done: "Tickets attendus terminés", doc_comment: "Commentaire dans un document", doc_mentioned: "Mention dans un document", quick_create_done: "Ticket créé par un agent", quick_create_failed: "Création par un agent échouée", quick_create_unconfirmed: "Création par un agent à vérifier",
  autopilot_paused: "Tâche planifiée en pause", autopilot_quota_exceeded: "Limite des tâches planifiées atteinte", project_owner_joined: "Propriétaire entré dans un projet", app_action_requested: "Application : accord demandé", app_action_reminder: "Application : accord bientôt périmé", app_action_result: "Application : résultat", app_connect_requested: "Application à relier", app_tool_calls_quota_exceeded: "Limite des applications atteinte",
};
// Multica n'écrit plus ceux-là, mais une vieille boîte peut en garder.
const INBOX_OLD = { review_requested: "Relecture demandée", task_completed: "Exécution terminée", agent_blocked: "Agent bloqué", agent_completed: "Agent qui a fini" };
const inboxType = (t) => INBOX[t] ?? INBOX_OLD[t] ?? String(t ?? "message").replaceAll("_", " ");
const ACTIVITY = {
  created: "a créé le ticket", status_changed: "a changé le statut", priority_changed: "a changé la priorité", assignee_changed: "a changé le responsable", title_changed: "a changé le titre", description_updated: "a modifié la description",
  start_date_changed: "a changé la date de début", due_date_changed: "a changé l’échéance", project_changed: "a changé le projet", label_added: "a ajouté une étiquette", label_removed: "a retiré une étiquette", parent_changed: "a changé le ticket parent", stage_changed: "a changé l’étape",
  blocker_added: "attend un autre ticket", blocker_removed: "n’attend plus un ticket", pr_linked: "a relié une pull request", pr_unlinked: "a détaché une pull request", property_changed: "a changé une propriété", task_cancelled: "a annulé une exécution", task_rerun: "a relancé une exécution", task_reassigned: "a confié l’exécution à un autre agent",
  squad_leader_evaluated: "a évalué le travail de l’équipe", squad_handoff: "a passé le relais", duplicate_marked: "a marqué un doublon", duplicate_unmarked: "n’est plus un doublon", duplicate_added: "a reçu un doublon", duplicate_removed: "a perdu un doublon",
};
const EVENT = Object.fromEntries(EVENTS);
const DELIVERY = { queued: ["En file", "muted"], dispatched: ["Transmise", "ok"], ignored: ["Ignorée", "muted"], rejected: ["Refusée", "bad"], failed: ["Échouée", "bad"] };
const ICONS = { dotted: "Cercle pointillé", circle: "Cercle vide", half: "À moitié plein", three_quarters: "Presque plein", check: "Coche", slash: "Barré", cross: "Croix" };
const SHARED = { workspace: "Tout l’espace de travail", private: "Moi seulement", public: "Tout l’espace de travail", members: "Membres choisis" };

const tag = (map, key) => (map[key] ? { tag: map[key][0], tone: map[key][1] } : key ? { tag: String(key).replaceAll("_", " "), tone: "muted" } : null);
const date = (d) => (d ? { date: d } : null);
const day = (d) => (d ? { day: String(d).slice(0, 10) } : null);
const yes = (b) => (b ? "Oui" : "Non");
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const tokens = (n) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} Md` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n ?? 0)).replace(".", ",");
/** Le chemin de chaque dossier (« 2025 / Factures »), un parent juste avant ce qu'il contient : Map identifiant → chemin. */
export function folderPaths(folders, clean) {
  const by = new Map(folders.map((f) => [f.id, f]));
  const path = (f, seen = new Set()) => (seen.has(f.id) ? [] : [...(by.has(f.parent_id) ? path(by.get(f.parent_id), seen.add(f.id)) : []), clean(f.title ?? "").slice(0, 80)]);
  return new Map(folders.map((f) => [f.id, path(f)]).sort(([, a], [, b]) => {
    const k = a.findIndex((x, i) => x !== b[i]);
    return k < 0 ? a.length - b.length : b[k] === undefined ? 1 : a[k].localeCompare(b[k], "fr", { numeric: true });
  }).map(([id, p]) => [id, p.join(" / ")]));
}
/** Une adresse de dépôt peut contenir un mot de passe : il ne sort pas. */
export const safeUrl = (u) => String(u ?? "").replace(/^(\w+:\/\/)[^/@]*@/, "$1");
const facts = (...pairs) => ({ type: "facts", items: pairs.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([label, value]) => ({ label, value })) });
/** 5400 s → « 1h30m », 90 s → « 1m30s », comme l'attend la commande. */
const delay = (seconds) => [[Math.floor((seconds || 0) / 3600), "h"], [Math.floor(((seconds || 0) % 3600) / 60), "m"], [Math.round((seconds || 0) % 60), "s"]].filter(([n]) => n).map(([n, u]) => n + u).join("");
/** 5400 s → « 1 h 30 min », pour une phrase. */
const spoken = (seconds) => delay(seconds).replace(/(\d+)([hms])/g, (_, n, u) => `${n} ${{ h: "h", m: "min", s: "s" }[u]} `).trim();
/** 259200 s → « 3 jours », 5400 s → « 1 h 30 min » : ce qu'un champ de durée montre, et relit. */
const lasting = (seconds) => (seconds && seconds % 86_400 === 0 ? plural(seconds / 86_400, "jour") : spoken(seconds));
// Pourquoi un champ ne se change pas ici (« locked » : champ → raison).
const MASKED = "il contient un texte masqué par ce bureau. Change-le dans Multica.";
const EXCLUDED = "cette vue montre tout sauf ces choix. Ce filtre se change avec « Voir en tableau ».";
const emoji = (u) => (String(u ?? "").startsWith("emoji:") ? String(u).slice(6) : "");
/** La valeur d'une propriété, comme la commande l'attend. */
function wireOf({ type, value }) {
  const one = (x) => (x && typeof x === "object" ? actor(x.type, x.id) : String(x ?? ""));
  return !Array.isArray(value) ? one(value) : /^multi_(text|url)$/.test(type) ? JSON.stringify(value) : value.map(one).join(",");
}
const actor = (type, id) => (type && id ? `${type}:${id}` : "");
const rowsBlock = (label, items, empty, more = {}) => ({ type: "rows", label, items, empty, ...more });

const lower = (t) => t.slice(0, 1).toLowerCase() + t.slice(1);
/** Ce qui fait revenir l'agent, en quelques mots. */
const conditionOf = (k) => (k?.type === "issue_field" ? k.field : { children_done: "children", pull_request: "pr", other_issue: "issue" }[k?.type]);
function wakeWhat(w) {
  if (w.condition || w.rule === "child_done") {
    const known = { status: "quand le statut change", assignee: "quand le responsable change", label: "quand une étiquette est posée", property: "quand une propriété est remplie", children: "quand les sous-tickets sont finis", pr: "quand la pull request avance", issue: "quand un autre ticket avance" };
    return (w.rule ? known.children : known[conditionOf(w.condition)]) ?? "sur une condition";
  }
  return { at: "une fois", every: `toutes les ${spoken(w.interval_seconds) || "…"}`, cron: `${lower(cronText(w.cron_expression ?? ""))} (${w.timezone ?? "UTC"})`, event: `sur un événement : ${(w.event_types ?? []).map((e) => (EVENT[e] ? lower(EVENT[e]) : e)).join(", ")}` }[w.kind];
}
const STOPPED = { max_fires: "arrêté par Multica : nombre de réveils atteint", loop: "arrêté par Multica : il tournait en boucle", rate: "arrêté par Multica : trop de réveils en une heure" };
/** Une page de réveils : à venir, ou arrêtés. */
const wakeups = (stopped) => ({
  params: [{ name: "fresh", type: "bool" }], // « Actualiser » relit tous les tickets, même ceux lus à l'instant
  calls: {},
  gather: (c) => c.wakeups.all({ stopped, mine: c.canAct, fresh: c.params.fresh }),
  view: (got, c) => {
    const timed = (w) => w.next_fire_at && w.kind !== "event" && !w.condition;
    const row = (w) => {
      const on = { id: w.issue_id, wakeup: w.id }, own = w.source !== "system" && w.can_manage !== false;
      return {
        id: w.id, key: w.issue_identifier, title: w.agent_id ? { agent: w.agent_id, text: c.text(w.agent_name || c.who("agent", w.agent_id)?.text, 80) } : "Le responsable du ticket", face: w.agent_id ?? undefined,
        open: { section: "tickets", id: `${w.issue_id}/reveils` },
        sub: [!stopped && timed(w) ? { date: w.next_fire_at } : null, c.text(w.issue_title, 200), wakeWhat(w), stopped ? (STOPPED[w.paused_reason] ?? "désactivé") : null, c.text(w.instruction, 200) || null, w.last_error ? c.text(w.last_error, 200) : null].filter(Boolean),
        do: own ? [{ action: "wakeup-trigger", with: on }, ...(stopped ? [] : [{ action: "wakeup-disable", with: on }]), { action: "wakeup-delete", with: on }] : [],
      };
    };
    const soon = got.items.filter(timed).sort((a, b) => Date.parse(a.next_fire_at) - Date.parse(b.next_fire_at)), rest = got.items.filter((w) => !timed(w));
    const seen = got.direct ? (got.more ? `${plural(got.more, "autre")} dans Multica.` : null)
      : [`Lu dans ${got.partial ? `les ${got.looked} tickets ouverts les plus récents` : "tous les tickets ouverts"}.`, got.unread ? `${plural(got.unread, "ticket")} sans réponse.` : null].filter(Boolean).join(" ");
    const how = "Clique sur un réveil pour ouvrir son ticket, où il se modifie.";
    if (stopped) return { id: "arretes", title: "Réveils arrêtés", blocks: [rowsBlock(null, got.items.map(row), "Aucun réveil arrêté.", { note: [got.items.length ? "Pour en remettre un en marche, ouvre-le, choisis « Modifier », puis « Enregistrer »." : null, seen].filter(Boolean).join(" ") })] };
    return {
      id: "avenir", title: "Réveils à venir",
      blocks: [
        rowsBlock("À une heure prévue", soon.map(row), "Aucun retour prévu à une heure précise."),
        rowsBlock("Quand quelque chose change", rest.map(row), "Aucun agent n’attend un événement.", { note: [got.items.length ? how : "Un réveil se programme dans la fiche d’un ticket, avec « Faire revenir ».", seen].filter(Boolean).join(" ") }),
        ...(got.chats.length ? [rowsBlock("Dans tes discussions", got.chats.map((w) => ({
          id: w.id, title: { agent: w.agent_id, text: c.who("agent", w.agent_id)?.text }, face: w.agent_id, at: w.fire_at ?? w.next_eval_at ?? null, sub: [c.text(w.title || w.instruction, 200), w.interval_seconds ? `toutes les ${spoken(w.interval_seconds)}` : null].filter(Boolean),
        })), "", { note: "Un agent l’a promis en te répondant. Pour l’arrêter, dis-le-lui dans la discussion." })] : []),
      ],
    };
  },
});

// Le point régulier de l'agent chef de projet.
const EVERY = { 1800: ["30m", "toutes les 30 minutes"], 3600: ["1h", "toutes les heures"], 14400: ["4h", "toutes les 4 heures"], 86400: ["1d", "une fois par jour"] };
const POINT = { running: ["En cours", "live"], reported: ["T’a écrit", "ok"], silent: ["Rien à signaler", "muted"], failed: ["Échoué", "bad"], timeout: ["Trop long", "bad"], offline: ["Agent hors ligne", "warn"], cancelled: ["Annulé", "muted"] };

const SINCE = [["", "Toutes les dates"], ["1d", "Depuis un jour"], ["1w", "Depuis une semaine"], ["4w", "Depuis quatre semaines"]];
const id = { name: "id", type: "id", required: true };
const issueId = { name: "id", type: "issue", required: true };
const FOUND = 50;
const ALONE = 8; // tickets lus un par un, au plus, pour nommer les exécutions d'un agent
const runsOf = (got) => [got, got?.tasks, got?.runs].find(Array.isArray) ?? [];
const ISSUE_FIELDS = "id,identifier,title,status,priority,assignee_type,assignee_id,project_id,updated_at,last_activity_at,due_date";

const issueRow = (i, c) => ({
  id: i.id,
  key: i.identifier,
  title: c.text(i.title, 300),
  badge: { status: i.status },
  sub: [c.who(i.assignee_type, i.assignee_id), i.priority && i.priority !== "none" ? { priority: i.priority } : null, c.project(i.project_id)].filter(Boolean),
  at: i.last_activity_at ?? i.updated_at ?? null,
  open: { section: "tickets", id: i.id },
});
/** La recherche de Multica ne connaît que le projet : les autres filtres et le tri se font ici, sur ses 50 réponses. */
function searched(found, c) {
  const p = c.params, gone = (i) => !p.closed && [i.status, i.status_category].some((x) => x === "cancelled");
  const kept = found.filter((i) => (!p.status || i.status === p.status) && (!p.priority || (i.priority ?? "none") === p.priority) && (!p.assignee || i.assignee_id === p.assignee) && !gone(i));
  const rank = Object.keys(PRIORITY), last = (x) => x ?? "9999";
  const by = { priority: (a, b) => rank.indexOf(b.priority ?? "none") - rank.indexOf(a.priority ?? "none"), due_date: (a, b) => last(a.due_date).localeCompare(last(b.due_date)), title: (a, b) => a.title.localeCompare(b.title, "fr") }[p.sort];
  const left = found.length - kept.length;
  return {
    rows: (by ? kept.sort(by) : kept).map((i) => issueRow(i, c)), total: null, next: null,
    note: [found.length >= FOUND ? `Multica rend au plus ${FOUND} résultats : précise ta recherche pour en voir d’autres.` : null, left ? `${plural(left, "résultat")} ${left > 1 ? "masqués" : "masqué"} par les filtres${found.some(gone) ? ", tickets annulés compris" : ""}.` : null].filter(Boolean).join(" ") || null,
  };
}
const RUN_FOR = { chat: "Discussion", autopilot: "Tâche planifiée", doc_comment: "Réponse dans un document", quick_create: "Création d’un ticket" };
/** `issue` : le ticket, s'il a pu être nommé ; sinon la ligne y mène quand même. */
const runRow = (r, c, issue) => {
  const why = c.text(r.trigger_summary, 200);
  return {
    id: r.id, key: issue?.identifier ?? null, title: issue ? c.text(issue.title, 200) : RUN_FOR[r.kind] ?? "Travail sur un ticket",
    badge: tag(RUN, r.status),
    sub: [why ? `demande : ${why}` : null, r.issue_id ? { section: "tickets", id: r.issue_id, text: "voir le ticket" } : null, r.attribution?.initiator?.name ? `demandé par ${c.text(r.attribution.initiator.name, 60)}` : null, r.error || r.failure_reason ? c.text(typeof r.error === "string" && r.error ? r.error : r.failure_reason, 200) : null].filter(Boolean),
    at: r.created_at,
    open: { run: { id: r.id, agentId: r.agent_id, kind: r.kind, status: r.status, createdAt: r.created_at, startedAt: r.started_at, completedAt: r.completed_at } },
  };
};
/** Un message mis de côté : Multica ne rend ni son type, ni son texte, ni s'il est lu, mais quand il revient. */
function asleep(n, c) {
  const title = c.text(n.title, 300), key = n.issue_identifier ?? null, news = n.updates ? plural(n.updates, "nouveauté depuis", "nouveautés depuis") : null, w = { id: n.id };
  return {
    id: n.id, key, title, sub: [n.snoozed_until ? { prefix: "retour : ", date: n.snoozed_until } : "mis de côté", news].filter(Boolean),
    inline: {
      id: n.id, key, title, badge: { tag: "Mis de côté", tone: "muted" },
      blocks: [
        facts(["Revient", date(n.snoozed_until)], ["Nouveautés depuis", n.updates || null], ["Ticket", n.issue_id ? { section: "tickets", id: n.issue_id, text: key ?? "Ouvrir" } : null]),
        { type: "text", label: "Message", text: "", empty: "Multica ne montre pas le texte d’un message mis de côté. Il se lit dans le ticket, ou ici quand il revient." },
      ],
      do: [...(n.issue_id ? [{ action: "comment-add", label: "Répondre dans le ticket", with: { id: n.issue_id } }] : []), { action: "inbox-unsnooze", with: w }, { action: "inbox-discard", with: w }, { action: "inbox-archive", with: w }],
    },
  };
}
const activityRow = (e, c) => ({
  id: e.id,
  key: e.issue_identifier ?? null,
  title: [c.who(e.actor_type, e.actor_id)?.text ?? "Multica", ACTIVITY[e.action] ?? String(e.action ?? "").replaceAll("_", " ")].join(" "),
  sub: [e.issue_title ? c.text(e.issue_title, 200) : null, e.action === "status_changed" && e.details?.to ? { status: e.details.to } : null].filter(Boolean),
  at: e.created_at,
  open: e.issue_id ? { section: "tickets", id: e.issue_id } : null,
});
const progressBlock = (p) => ({
  type: "progress",
  label: "Avancement",
  percent: Math.round(p?.percent ?? 0),
  parts: [["Terminés", p?.completed, "ok"], ["En cours", p?.started, "live"], ["À faire", p?.unstarted, "muted"], ["Annulés", p?.cancelled, "muted"]].filter(([, n]) => n > 0).map(([label, value, tone]) => ({ label, value, tone })),
});

export const READS = {
  // ---------- tickets ----------
  issues: {
    params: [
      { name: "q", type: "text", max: 200 }, { name: "status", type: "slug" }, { name: "priority", type: "enum", options: Object.entries(PRIORITY) }, { name: "project", type: "id" }, { name: "assignee", type: "id" },
      { name: "sort", type: "enum", options: [["updated", ""], ["created_at", ""], ["priority", ""], ["due_date", ""], ["title", ""]] }, { name: "closed", type: "bool" }, { name: "offset", type: "int", max: 100_000 },
      { name: "count", type: "int", min: 1, max: 100 }, // une relecture rend d'un coup ce qui était déjà chargé
    ],
    // Pour Multica, « urgent » vaut 0 et « sans priorité » 4 : c'est l'ordre croissant qui met les urgents et les retards devant.
    calls: (p) => ({
      list: p.q
        ? ["issue", "search", `--limit=${FOUND}`, "--include-closed", opt("--project", "project"), tail("q")]
        : ["issue", "list", p.count ? opt("--limit", "count") : "--limit=50", `--fields=${ISSUE_FIELDS}`, opt("--status", "status"), opt("--priority", "priority"), opt("--project", "project"), opt("--assignee-id", "assignee"),
          ...(["priority", "due_date", "title"].includes(p.sort) ? [opt("--sort", "sort"), "--direction=asc"] : ["--sort=created_at", "--direction=desc"]), on("--include-closed", "closed"), opt("--offset", "offset")],
    }),
    view: ({ list }, c) => {
      const items = c.rows(list, "issues");
      if (c.params.q) return searched(items, c);
      return { rows: items.map((i) => issueRow(i, c)), total: list.total ?? null, next: list.has_more ? { offset: (c.params.offset ?? 0) + items.length } : null };
    },
  },
  issue: {
    params: [issueId],
    calls: { issue: ["issue", "get", "{id}"] },
    // Multica ne donne que l'identifiant du parent : son numéro se lit à part.
    more: ({ issue: i }) => (ID.test(i.parent_issue_id ?? "") ? { "parent?": ["issue", "get", i.parent_issue_id, "--fields=id,identifier,title"] } : {}),
    view: ({ issue: i, parent }, c) => {
      const auto = i.pr_auto_complete;
      const waits = (i.blocked_by ?? []).map((b) => (typeof b === "string" ? { id: b } : b));
      return {
        id: i.id, key: i.identifier, title: c.text(i.title, 300), badge: { status: i.status }, name: i.identifier,
        blocks: [
          facts(["Responsable", c.who(i.assignee_type, i.assignee_id) ?? "Personne"], ["Priorité", { priority: i.priority ?? "none" }], ["Projet", c.project(i.project_id)], ["Créé par", c.who(i.creator_type, i.creator_id)],
            ["Créé le", date(i.created_at)], ["Dernière activité", date(i.last_activity_at ?? i.updated_at)], ["Début", day(i.start_date)], ["Échéance", day(i.due_date)],
            ["Ticket parent", i.parent_issue_id ? { section: "tickets", id: i.parent_issue_id, text: parent?.identifier ? `${parent.identifier} ${c.text(parent.title, 120)}`.trim() : "Ouvrir le parent" } : null], ["Étape", i.stage]),
          { type: "text", label: "Description", text: c.text(i.description, 40_000), empty: "Aucune description.", markdown: true },
          ...(waits.length ? [rowsBlock("En attente de", waits.map((b) => ({ id: b.id, key: b.identifier, title: c.text(b.title ?? "Ticket", 200), badge: b.status ? { status: b.status } : null, open: { section: "tickets", id: b.id }, do: [{ action: "issue-unblock", with: { id: i.id, by: b.id } }] })))] : []),
        ],
        values: { title: c.raw(i.title), description: c.raw(i.description), priority: i.priority ?? "none", project: i.project_id ?? "", status: i.status, start: i.start_date?.slice(0, 10) ?? "", due: i.due_date?.slice(0, 10) ?? "", stage: i.stage ?? "", parent: parent?.identifier ?? i.parent_issue_id ?? "", prAuto: auto === true || auto === "on" ? "on" : auto === false || auto === "off" ? "off" : "" },
        do: [
          { action: "issue-status" }, { action: "issue-assign" }, { action: "comment-add" }, { action: "issue-edit" }, { action: "issue-describe", with: { revision: i.description_revision ?? undefined } }, { action: "issue-rerun" },
          ...(i.assignee_id ? [{ action: "issue-unassign" }] : []), ...(i.parent_issue_id ? [{ action: "issue-detach" }] : []), { action: "issue-block" }, { action: "issue-duplicate" }, { action: "issue-top" }, { action: "issue-bottom" }, { action: "issue-delete" },
        ].map((d) => ({ ...d, with: { id: i.id, ...d.with } })),
      };
    },
  },
  "issue-children": {
    params: [issueId],
    calls: { got: ["issue", "children", "{id}"], "self?": ["issue", "get", "{id}", "--fields=id,identifier"] },
    view: ({ got, self }, c) => ({
      blocks: [
        ...c.rows(got, "stages").map((s, k) => rowsBlock(`Étape ${s.stage ?? k + 1}`, c.rows(s, "issues", "children").map((i) => issueRow(i, c)))),
        rowsBlock(got.stages?.length ? "Sans étape" : "Sous-tickets", c.rows(got, "unstaged", "issues").map((i) => issueRow(i, c)), "Aucun sous-ticket."),
      ],
      do: [{ action: "issue-create", label: "Ajouter un sous-ticket", blank: true, with: { parent: self?.identifier ?? c.params.id } }],
    }),
  },
  "issue-comments": {
    params: [issueId, { name: "recent", type: "int", min: 30, max: 500 }],
    calls: (p) => ({ got: ["issue", "comment", "list", "{id}", p.recent ? opt("--recent", "recent") : "--recent=30", "--full"] }),
    spare: "--full", // sans elle, Multica replie les discussions résolues ; une version plus ancienne ne la connaît pas
    view: ({ got }, c) => {
      const talk = c.rows(got, "comments"), all = talk.filter((x) => x.type !== "system"), asked = c.params.recent ?? 30, more = asked < 500 && talk.filter((x) => !x.parent_id).length >= asked;
      return {
        blocks: [{
          type: "comments", label: "Commentaires", empty: "Aucun commentaire.", note: more ? `Les ${asked} discussions les plus récentes.` : null,
          items: all.map((x) => ({
            id: x.id, who: c.who(x.author_type, x.author_id), at: x.created_at, reply: Boolean(x.parent_id), text: c.text(x.content, 20_000),
            tags: [x.pinned_at ? { tag: "Épinglé", tone: "warn" } : null, x.resolved_at ? { tag: "Résolu", tone: "ok" } : null, x.folded_count ? { tag: `${plural(x.folded_count, "réponse repliée", "réponses repliées")} par Multica`, tone: "warn" } : null].filter(Boolean),
            values: { content: c.raw(x.content) },
            do: [
              { action: "comment-add", label: "Répondre", with: { id: c.params.id, parent: x.id }, blank: true }, { action: "comment-edit", with: { comment: x.id, revision: x.revision } },
              { action: x.pinned_at ? "comment-unpin" : "comment-pin", with: { comment: x.id } },
              ...(x.parent_id ? [] : [{ action: x.resolved_at ? "comment-unresolve" : "comment-resolve", with: { comment: x.id } }]), { action: "comment-delete", with: { comment: x.id } },
            ],
          })),
        }],
        // La page suivante contient aussi celle-ci : elle la remplace.
        ...(more ? { next: { recent: Math.min(500, asked + 30) }, more: "Voir les discussions plus anciennes" } : {}), whole: true,
        do: [{ action: "comment-add", with: { id: c.params.id } }],
      };
    },
  },
  "issue-labels": {
    params: [issueId],
    calls: { got: ["issue", "label", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Étiquettes", c.rows(got, "labels").map((l) => ({ id: l.id, title: c.text(l.name, 80), color: l.color, sub: l.description ? [c.text(l.description, 200)] : [], do: [{ action: "issue-label-remove", with: { id: c.params.id, label: l.id } }] })), "Aucune étiquette.")],
      do: [{ action: "issue-label-add", with: { id: c.params.id } }],
    }),
  },
  "issue-properties": {
    params: [issueId],
    calls: { got: ["issue", "property", "list", "{id}"], "meta?": ["issue", "metadata", "list", "{id}"] },
    view: ({ got, meta }, c) => ({
      blocks: [
        rowsBlock("Propriétés", c.rows(got, "properties").map((p) => ({ id: p.property_id, title: c.text(p.name, 80), sub: [c.text(String(p.display ?? p.value ?? ""), 500)], do: [{ action: "issue-property-set", label: "Modifier", icon: "pencil", with: { id: c.params.id, property: p.property_id, value: c.raw(wireOf(p)) } }, { action: "issue-property-unset", with: { id: c.params.id, property: p.property_id } }] })), "Aucune propriété remplie."),
        rowsBlock("Données techniques", Object.entries(meta ?? {}).map(([k, v]) => {
          const kind = typeof v === "number" ? "number" : typeof v === "boolean" ? "bool" : "string";
          return { id: k, title: c.text(k, 60), sub: [c.text(typeof v === "string" ? v : JSON.stringify(v), 300)], do: [{ action: "issue-metadata-set", label: "Modifier", icon: "pencil", with: { id: c.params.id, key: k, type: kind, value: c.raw(typeof v === "string" ? v : JSON.stringify(v)) } }, { action: "issue-metadata-delete", with: { id: c.params.id, key: k } }] };
        }), "Aucune donnée technique.", { note: "Des données que les agents et les outils se laissent d’une exécution à l’autre." }),
      ],
      do: [{ action: "issue-property-set", with: { id: c.params.id } }, { action: "issue-metadata-set", with: { id: c.params.id } }],
    }),
  },
  "issue-subscribers": {
    params: [issueId],
    calls: { got: ["issue", "subscriber", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Abonnés", c.rows(got, "subscribers").map((s) => ({
        id: s.user_id, title: c.who(s.user_type, s.user_id), sub: [{ creator: "a créé le ticket", assignee: "responsable", mentioned: "mentionné", commenter: "a commenté", manual: "abonné à la main" }[s.reason] ?? null].filter(Boolean),
        at: s.created_at, do: [{ action: "issue-subscriber-remove", with: { id: c.params.id, user: s.user_id } }],
      })), "Personne n’est abonné.")],
      do: [{ action: "issue-subscriber-add", with: { id: c.params.id } }],
    }),
  },
  "issue-prs": {
    params: [issueId],
    calls: { got: ["issue", "pull-requests", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Pull requests", c.rows(got, "pull_requests").map((p) => {
        const url = safeUrl(p.html_url ?? p.url ?? p.pr_url);
        return {
          id: p.id, key: p.number ? `#${p.number}` : null, title: c.text(p.title ?? url, 300), sub: url ? [{ url }] : [],
          badge: tag({ open: ["Ouverte", "live"], merged: ["Fusionnée", "ok"], closed: ["Fermée", "muted"], draft: ["Brouillon", "muted"] }, p.state ?? p.status),
          do: url ? [{ action: "issue-pr-unlink", with: { id: c.params.id, url } }] : [],
        };
      }), "Aucune pull request reliée.")],
      do: [{ action: "issue-pr-link", with: { id: c.params.id } }],
    }),
  },
  "issue-usage": {
    params: [issueId],
    calls: { u: ["issue", "usage", "{id}"] },
    view: ({ u }) => ({
      blocks: [
        facts(["Exécutions", u.task_count ?? 0], ["Terminées", u.terminal_task_count], ["Sans mesure", u.unreported_task_count || null]),
        { type: "bars", label: "Tokens utilisés", items: [["Lus", u.total_input_tokens], ["Écrits", u.total_output_tokens], ["Relus depuis le cache", u.total_cache_read_tokens], ["Mis en cache", u.total_cache_write_tokens]].map(([label, value]) => ({ label, value: value ?? 0, text: tokens(value ?? 0) })) },
      ],
    }),
  },
  "issue-wakeups": {
    params: [issueId],
    calls: { got: ["issue", "wakeup", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Réveils", c.rows(got, "wakeups").map((w) => {
        const on = { id: c.params.id, wakeup: w.id };
        const k = w.condition ?? {}, kind = w.condition ? "until" : w.kind, condition = conditionOf(k), what = wakeWhat(w);
        return {
          id: w.id, title: { agent: w.agent_id, text: c.text(w.agent_name ?? "Agent", 80) }, badge: w.enabled ? { tag: "Actif", tone: "ok" } : { tag: "Arrêté", tone: "muted" }, at: w.next_fire_at,
          sub: [what, c.text(w.instruction, 300) || null, w.fire_count ? `déjà réveillé ${w.fire_count} fois` : null, w.last_error ? c.text(w.last_error, 200) : null].filter(Boolean),
          values: {
            agent: w.agent_id, instruction: c.raw(w.instruction), at: w.next_fire_at ?? "", every: lasting(w.interval_seconds), cron: w.cron_expression ?? "", tz: w.timezone ?? "", events: w.event_types ?? [], by: actor(w.filter_actor_type, w.filter_actor_id), runner: w.filter_agent_id ?? "",
            mode: w.mode, maxFires: w.max_fires ?? "", expires: lasting(w.expiry_seconds), expiresAt: w.expiry_seconds ? "" : (w.expires_at ?? ""), onTimeout: w.on_timeout ?? "",
            condition: condition ?? "", untilStatus: k.field === "status" ? k.value : "", untilAssignee: actor(k.assignee_type, k.assignee_id), untilLabel: k.label_id ?? "", untilProperty: k.property_id ?? "", untilValue: k.field === "property" ? (typeof k.value === "string" ? k.value : JSON.stringify(k.value)) : "",
            untilStage: k.stage ?? "", untilPr: { checks_finished: "checks" }[k.event] ?? k.event ?? "", untilIssue: k.identifier ?? k.issue_id ?? "", untilIssueState: k.state ?? "",
          },
          do: [
            { action: "wakeup-trigger", with: on }, { action: "wakeup-edit", with: { ...on, kind, ...(w.parent_comment_id ? { parent: w.parent_comment_id } : {}), ...(w.filter_task_id ? { task: w.filter_task_id } : {}) } }, { label: "Voir ses réveils passés", icon: "history", read: { read: "issue-wakeup-runs", with: on } },
            ...(w.enabled ? [{ action: "wakeup-disable", with: on }] : []), { action: "wakeup-delete", with: on },
          ],
        };
      }), "Aucun réveil programmé.")],
      do: [
        { action: "wakeup-once", with: { id: c.params.id } }, { action: "wakeup-new", label: "À une date précise", with: { id: c.params.id, kind: "at" } }, { action: "wakeup-every", with: { id: c.params.id } }, { action: "wakeup-new", label: "À heure fixe", icon: "clock", with: { id: c.params.id, kind: "cron" } },
        { action: "wakeup-new", label: "Sur un événement", icon: "zap", with: { id: c.params.id, kind: "event" } }, { action: "wakeup-new", label: "Quand une condition est remplie", icon: "check", with: { id: c.params.id, kind: "until" } },
      ],
    }),
  },
  "wakeups-active": wakeups(false),
  "wakeups-stopped": wakeups(true),
  "issue-wakeup-runs": {
    params: [issueId, { name: "wakeup", type: "id", required: true }],
    calls: { got: ["issue", "wakeup", "runs", "{id}", "{wakeup}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Réveils passés", c.rows(got, "runs").map((r) => ({
        id: r.id, title: (r.triggers ?? []).map((t) => EVENT[t] ?? c.text(t, 80)).join(", ") || "Réveil", badge: tag(RUN, r.status), at: r.created_at, sub: [c.text(r.checkin_note, 300) || null, r.commented ? "a laissé un commentaire" : null].filter(Boolean),
      })), "Ce réveil n’a pas encore lancé d’exécution.")],
    }),
  },
  "issue-questions": {
    params: [issueId],
    calls: { now: ["inbox", "list", opt("--issue", "id"), "--type=agent_question"], "old?": ["inbox", "list", opt("--issue", "id"), "--type=agent_question", "--archived"] },
    view: ({ now, old }, c) => ({
      blocks: [rowsBlock("Questions des agents", [...c.rows(now, "items"), ...c.rows(old, "items")].map((q) => ({ id: q.id, title: c.text(q.summary || q.title, 600), sub: [c.text(q.actor, 80)].filter(Boolean), at: q.created_at, badge: q.read ? null : { tag: "Non lue", tone: "warn" } })), "Aucune question posée sur ce ticket.")],
      do: [{ action: "comment-add", label: "Répondre dans le ticket", with: { id: c.params.id } }],
    }),
  },

  // ---------- projets ----------
  projects: {
    params: [{ name: "q", type: "text", max: 100 }, { name: "status", type: "enum", options: Object.entries(PROJECT_STATUS) }, { name: "archived", type: "bool" }],
    calls: { list: ["project", "list", "--sort=last_activity_at", opt("--search", "q"), opt("--status", "status"), on("--archived", "archived")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "projects").map((p) => ({ id: p.id, title: c.text(p.title, 200), badge: tag(PROJECT_STATUS, p.status), sub: [c.who(p.lead_type, p.lead_id), `${p.done_count ?? 0} sur ${plural(p.issue_count ?? 0, "ticket")}`].filter(Boolean), percent: Math.round(p.progress?.percent ?? 0), at: p.last_activity_at })),
    }),
  },
  project: {
    params: [id],
    calls: { got: ["project", "overview", "{id}"] },
    view: ({ got }, c) => {
      const p = got.project ?? got;
      const w = { id: p.id };
      const lead = c.who(p.lead_type, p.lead_id);
      return {
        id: p.id, title: c.text(p.title, 200), badge: tag(PROJECT_STATUS, p.status), name: c.text(p.title, 200),
        blocks: [
          progressBlock(got.progress?.progress ?? p.progress),
          facts(["Responsable", lead], ["Agent chef de projet", p.lead_agent_id ? c.who("agent", p.lead_agent_id) : null], ["Début", day(p.start_date)], ["Échéance", day(p.due_date)], ["Fin estimée", day(got.progress?.forecast?.completion_date)], ["Visible par", { workspace: "Tout l’espace de travail", private: "Ses membres" }[p.visibility]], ["Icône", c.text(p.icon, 16)], ["Archivé le", date(p.archived_at)]),
          { type: "text", label: "Description", text: c.text(p.description, 20_000), empty: "Aucune description.", markdown: true },
          rowsBlock("Dernières activités", c.rows(got, "activity").slice(0, 8).map((e) => activityRow(e, c)), "Aucune activité."),
        ],
        values: { title: c.raw(p.title), description: c.raw(p.description), lead: actor(p.lead_type, p.lead_id), status: p.status, start: p.start_date?.slice(0, 10) ?? "", due: p.due_date?.slice(0, 10) ?? "", visibility: p.visibility ?? "", icon: p.icon ?? "" },
        do: p.archived_at
          ? [{ action: "project-restore", with: w }, { action: "project-delete", with: w }]
          : [{ action: "issue-create", label: "Nouveau ticket dans ce projet", blank: true, with: { project: p.id } }, { action: "project-status", with: w }, { action: "project-edit", with: w }, { action: "project-workflow", with: w }, { action: "project-archive", with: w }, { action: "project-delete", with: w }],
      };
    },
  },
  "project-lead": {
    params: [id],
    calls: { p: ["project", "get", "{id}"], "space?": ["workspace", "get"] },
    // Le détail du dernier point n'existe que s'il y a un chef, et la commande le refuse aux autres personnes.
    more: ({ p }) => (p?.lead_agent_id ? { "now?": ["project", "checkin", "get", "{id}"] } : {}),
    view: ({ p, space, now }, c) => {
      const w = { id: c.params.id }, say = (text) => ({ blocks: [{ type: "text", text, markdown: true }] });
      if (!("lead_agent_id" in p)) return say("Ton Multica ne connaît pas encore les agents chefs de projet. Ils sont arrivés avec la **version 0.17.2** : mets Multica à jour pour t’en servir.");
      const flags = space?.feature_flags;
      if (flags && !flags.multica_v1) return say("**Multica essaie encore cette fonction**, et ne l’a pas ouverte à ton espace de travail.\n\nUn agent chef de projet garde l’objectif en tête, relit les tickets de temps en temps et t’écrit seulement si quelque chose mérite ton attention.\n\nSi le serveur de Multica est à toi, tu peux l’ouvrir toi-même : la marche à suivre est dans docs/configuration.md, « Agent chef de projet ».");
      const act = !p.archived_at;
      if (!p.lead_agent_id) return { ...say("**Aucun agent chef de projet.**\n\nTu peux donner ce projet à un agent : il garde l’objectif en tête, répond à tes questions sur le projet et, si tu le veux, fait un point régulier. Il t’écrit seulement si quelque chose mérite ton attention."), do: act ? [{ action: "project-lead-set", with: w }] : [] };
      const every = EVERY[p.checkin_interval_seconds || 14400], q = p.checkin_quiet_hours, quiet = q?.enabled ? q : null, last = now ?? {};
      const brief = c.canAct ? c.text(last.brief || p.checkin_last_note, 4000) : "";
      return {
        name: c.text(p.title, 200),
        blocks: [
          facts(["Agent chef de projet", c.who("agent", p.lead_agent_id)],
            ["Point régulier", p.checkin_enabled ? { tag: every?.[1] ?? `toutes les ${spoken(p.checkin_interval_seconds)}`, tone: "ok" } : p.checkin_paused_reason ? { tag: "en pause : rien n’a bougé depuis cinq jours", tone: "warn" } : { tag: "arrêté", tone: "muted" }],
            ["Prochain point", p.checkin_enabled ? date(last.next_at ?? p.checkin_next_at) : null], ["Heures de silence", quiet ? `de ${quiet.start} à ${quiet.end}${quiet.timezone ? ` (${quiet.timezone})` : ""}` : null],
            ["Dernier point", date(last.at ?? p.checkin_last_checked_at)], ["Résultat", last.status === "idle" ? null : tag(POINT, last.status)]),
          { type: "text", label: "Ce qu’il a retenu au dernier point", text: brief, empty: "Rien pour l’instant.", markdown: true },
          ...(c.canAct && !c.linked ? [{ type: "text", text: "Pour lui parler, ouvre ce projet dans Multica. Pour le faire d’ici, active les discussions : docs/configuration.md, « Suivre, discuter et répondre en direct »." }] : []),
        ],
        values: { every: every?.[0] ?? "4h", silence: "keep", quiet: quiet ? `${quiet.start}-${quiet.end}` : "", tz: quiet?.timezone ?? "" },
        do: !act ? [] : [
          ...(c.canAct && c.linked && ID.test(p.chat_session_id ?? "") ? [{ label: "Discuter avec cet agent", icon: "message-circle", chat: { agent: p.lead_agent_id, session: p.chat_session_id } }] : []),
          { action: "project-checkin-run", with: w }, { action: "project-checkin-on", with: w }, ...(p.checkin_enabled ? [{ action: "project-checkin-off", with: w }] : []),
          { action: "project-lead-set", label: "Changer d’agent", blank: true, with: w }, { action: "project-lead-clear", with: w },
        ],
      };
    },
  },
  "project-issues": {
    params: [id],
    calls: { list: ["issue", "list", "--limit=100", `--fields=${ISSUE_FIELDS}`, "--sort=created_at", "--direction=desc", opt("--project", "id")] },
    view: ({ list }, c) => ({ blocks: [rowsBlock("Tickets", c.rows(list, "issues").map((i) => issueRow(i, c)), "Aucun ticket dans ce projet.", { note: list.has_more ? "Les 100 plus récents. Pour les autres, filtre la section Tickets par projet." : null })] }),
  },
  "project-progress": {
    params: [id],
    calls: { p: ["project", "progress", "{id}", "--history"], "labels?": ["label", "list"] },
    view: ({ p, labels }, c) => {
      const name = new Map(c.rows(labels, "labels").map((l) => [l.id, c.text(l.name, 80)]));
      const bar = (label) => (x) => ({ label: label(x), value: x.completed ?? 0, max: x.scope ?? 0, text: `${x.completed ?? 0} sur ${x.scope ?? 0}` });
      return {
        blocks: [
          progressBlock(p.progress),
          facts(["Rythme", p.forecast?.weekly_velocity ? `${String(Math.round(p.forecast.weekly_velocity * 10) / 10).replace(".", ",")} tickets par semaine` : null], ["Fin estimée", day(p.forecast?.completion_date)]),
          { type: "bars", label: "Par responsable", items: c.rows(p, "by_assignee").map(bar((x) => c.who(x.assignee_type, x.assignee_id) ?? "Sans responsable")) },
          { type: "bars", label: "Par étiquette", items: c.rows(p, "by_label").map(bar((x) => name.get(x.label_id) ?? "Sans étiquette")) },
          { type: "bars", label: "Semaine après semaine", items: c.rows(p, "history").slice(-12).map(bar((x) => day(x.date))) },
        ].filter((b) => b.type !== "bars" || b.items.length),
      };
    },
  },
  "project-activity": {
    params: [id, { name: "before", type: "text", max: 300 }],
    calls: { got: ["project", "activity", "{id}", "--limit=50", opt("--before", "before")] },
    view: ({ got }, c) => ({ blocks: [rowsBlock("Activité", c.rows(got, "entries").map((e) => activityRow(e, c)), "Aucune activité.")], next: got.next_cursor ? { before: got.next_cursor } : null }),
  },
  "project-resources": {
    params: [id],
    calls: { got: ["project", "resource", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Ressources", c.rows(got, "resources").map((r) => {
        const at = r.resource_ref ?? {};
        const url = safeUrl(at.url), folder = r.resource_type === "local_directory";
        const known = folder || r.resource_type === "github_repo";
        const w = { id: c.params.id, resource: r.id };
        return {
          id: r.id, title: c.text(r.label || url.split("/").slice(-2).join("/") || at.label || "Dossier local", 200), badge: { tag: { github_repo: "Dépôt", local_directory: "Dossier local" }[r.resource_type] ?? r.resource_type, tone: "muted" },
          sub: [url ? { url } : null, folder ? c.text(at.local_path, 400) : null, at.default_branch_hint ? `branche ${c.text(at.default_branch_hint, 100)}` : null, at.sparse_paths?.length ? `seulement ${c.text(at.sparse_paths.join(", "), 200)}` : null, at.execution_mode === "worktree" ? "une copie par agent" : null].filter(Boolean),
          values: { label: r.label ?? "", url, branch: at.default_branch_hint ?? "", paths: at.sparse_paths ?? [], machine: at.daemon_id ?? "", path: at.local_path ?? "", mode: at.execution_mode ?? "", position: r.position ?? "" },
          locked: at.url && url !== at.url ? { url: "elle contient un identifiant, jamais affiché ici. Change-la dans Multica." } : {},
          do: [...(known ? [{ action: "project-resource-edit", with: { ...w, kind: folder ? "folder" : "repo" } }] : []), { action: "project-resource-remove", with: w }],
        };
      }), "Aucune ressource.")],
      do: [{ action: "project-resource-add", with: { id: c.params.id } }, { action: "project-folder-add", with: { id: c.params.id } }],
    }),
  },
  "project-members": {
    params: [id],
    calls: { got: ["project", "member", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Membres", c.rows(got, "members").map((m) => ({ id: m.user_id ?? m.id, title: c.text(m.name ?? c.who("member", m.user_id ?? m.id)?.text, 100), badge: m.role ? { tag: m.role === "manager" ? "Responsable" : "Membre", tone: "muted" } : null, do: [{ action: "project-member-remove", with: { id: c.params.id, member: m.user_id ?? m.id } }] })), "Pas de liste de membres : le projet est ouvert à tout l’espace de travail.")],
      do: [{ action: "project-member-add", with: { id: c.params.id } }],
    }),
  },
  "project-workflow": {
    params: [id],
    calls: { got: ["project", "workflow", "get", "{id}"] },
    view: ({ got }, c) => ({ blocks: [facts(["Flux", got.workflow ? { section: "flux", id: got.workflow.id, text: c.text(got.workflow.name, 80) } : "Flux par défaut"], ["Flux par défaut", yes(got.uses_default)]), stepsBlock(got.workflow, c)], do: [{ action: "project-workflow", with: { id: c.params.id } }] }),
  },

  // ---------- agents ----------
  agents: {
    params: [{ name: "archived", type: "bool" }],
    calls: { list: ["agent", "list", on("--include-archived", "archived")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "agents").filter((a) => !c.params.archived || a.archived_at).sort((a, b) => a.name.localeCompare(b.name, "fr"))
        .map((a) => ({ id: a.id, face: a.id, title: c.text(a.name, 100), badge: a.archived_at ? { tag: "Archivé", tone: "muted" } : null, sub: [c.runtime(a.runtime_id)?.text, c.text(a.description, 160)].filter(Boolean) })),
    }),
  },
  agent: {
    params: [id],
    calls: { a: ["agent", "get", "{id}"] },
    view: ({ a }, c) => {
      const w = { id: a.id };
      const env = a.custom_env_key_count ?? 0;
      const targets = a.invocation_targets ?? [], everyone = targets.some((t) => t.target_type === "workspace"), guests = targets.filter((t) => t.target_type === "member").map((t) => t.target_id);
      const extra = Array.isArray(a.custom_args) ? a.custom_args : [], settings = Object.keys(a.runtime_config ?? {}).length;
      // Un texte masqué par le bureau ne doit pas revenir masqué dans Multica : ce champ se change alors ailleurs.
      const config = settings ? JSON.stringify(a.runtime_config, null, 2) : "";
      const locked = {};
      if (extra.some((x) => c.masked(x))) locked.extra = MASKED;
      else if (extra.some((x) => typeof x !== "string" || !x || x !== oneLine(x))) locked.extra = "l’une d’elles est vide, tient sur plusieurs lignes ou commence par une espace, et ce champ la changerait. Modifie-les dans Multica.";
      if (c.masked(config)) locked.config = MASKED;
      return {
        id: a.id, face: a.id, title: c.text(a.name, 100), badge: a.archived_at ? { tag: "Archivé", tone: "muted" } : tag({ working: ["Au travail", "live"], idle: ["Disponible", "ok"], offline: ["Hors ligne", "muted"] }, a.status), name: c.text(a.name, 100),
        blocks: [
          { type: "text", text: c.text(a.description, 2000), empty: "Aucune description." },
          facts(["Machine", c.runtime(a.runtime_id)], ["Modèle", c.text(a.model, 100) || "Celui de la machine"], ["Réflexion", c.text(a.thinking_level, 40)], ["En même temps", a.max_concurrent_tasks ? plural(a.max_concurrent_tasks, "exécution") : null],
            ["Peut l’appeler", a.permission_mode === "public_to" ? (everyone ? "Tout l’espace de travail" : { list: guests.map((g) => c.who("member", g)) }) : a.permission_mode === "private" ? "Son propriétaire" : null], ["Vitesse", { default: "Normale", priority: "Rapide" }[a.service_tier] ?? c.text(a.service_tier, 40)],
            ["Options de la commande", extra.length ? plural(extra.length, "option") : null], ["Réglages de la machine", settings ? plural(settings, "réglage") : null], ["Variables secrètes", env ? `${plural(env, "variable")} (valeurs jamais affichées)` : "Aucune"], ["Créé le", date(a.created_at)]),
          { type: "text", label: "Instructions", text: c.text(a.instructions, 60_000), empty: "Aucune instruction.", markdown: true },
          ...(a.conversation_starters?.length ? [rowsBlock("Débuts de conversation", a.conversation_starters.map((x, k) => ({ id: String(k), title: c.text(x.label, 80), text: c.text(x.prompt, 4000) })))] : []),
        ],
        values: {
          name: c.raw(a.name), description: c.raw(a.description), model: a.model ?? "", max: a.max_concurrent_tasks ?? "", thinking: a.thinking_level ?? "", tier: a.service_tier ?? "", access: a.permission_mode === "public_to" ? (everyone ? "workspace" : "members") : (a.permission_mode ?? ""), people: guests,
          starters: (a.conversation_starters ?? []).map((x) => ({ label: c.raw(x.label), prompt: c.raw(x.prompt) })), ...(locked.extra ? {} : { extra: extra.map((x) => c.raw(x)) }), ...(locked.config ? {} : { config: c.raw(config) }),
        },
        locked,
        do: a.archived_at ? [{ action: "agent-restore", with: w }]
          : [{ action: "issue-create", label: "Lui confier un ticket", blank: true, with: { assignee: a.id } }, { action: "agent-edit", with: w }, { action: "agent-copy", with: w, blank: true }, { action: "agent-archive", with: w }],
        archived: Boolean(a.archived_at),
      };
    },
  },
  "agent-skills": {
    params: [id],
    calls: { got: ["agent", "skills", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Compétences", c.rows(got, "skills").map((s) => ({ id: s.id, title: c.text(s.name, 100), sub: [c.text(s.description, 300)].filter(Boolean), badge: s.enabled === false ? { tag: "Désactivée", tone: "muted" } : null, open: { section: "competences", id: s.id }, do: [{ action: "agent-skill-remove", with: { id: c.params.id, skill: s.id } }] })), "Aucune compétence ajoutée.")],
      do: [{ action: "agent-skill-add", with: { id: c.params.id } }],
    }),
  },
  "agent-runs": {
    params: [id],
    calls: { got: ["agent", "tasks", "{id}", "--limit=50"] },
    // Une exécution ne donne que l'identifiant de son ticket. Deux lectures les nomment presque tous : les tickets
    // confiés à l'agent, et les derniers créés, où d'autres l'ont mentionné. Les autres se lisent un par un.
    more: ({ got }) => (runsOf(got).some((r) => r.issue_id) ? Object.fromEntries([["mine?", [opt("--assignee-id", "id")]], ["last?", []]].map(([k, more]) => [k, ["issue", "list", "--limit=100", "--include-closed", "--fields=id,identifier,title", ...more, "--sort=created_at", "--direction=desc"]])) : {}),
    last: ({ got, mine, last }) => {
      if (!mine && !last) return {}; // Multica n'a pas répondu : on n'insiste pas
      const known = new Set([mine, last].flatMap((x) => x?.issues ?? x ?? []).map((i) => i.id));
      const left = [...new Set(runsOf(got).map((r) => r.issue_id))].filter((id) => ID.test(id ?? "") && !known.has(id));
      return Object.fromEntries(left.slice(0, ALONE).map((id) => [`${id}?`, ["issue", "get", id]]));
    },
    view: ({ got, mine, last, ...alone }, c) => {
      const named = new Map([...c.rows(mine, "issues"), ...c.rows(last, "issues"), ...Object.values(alone)].map((i) => [i?.id, i]));
      return { blocks: [rowsBlock("Exécutions", runsOf(got).map((r) => ({ ...runRow(r, c, named.get(r.issue_id)), ...(r.issue_id && ["completed", "failed", "cancelled"].includes(r.status) ? { do: [{ action: "issue-rerun-task", label: "Refaire", with: { run: r.id } }] } : {}) })), "Aucune exécution.", { note: "Les 50 dernières." })] };
    },
  },
  "agent-mcp": {
    params: [id],
    calls: { got: ["agent", "mcp", "list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Serveurs MCP", c.rows(got, "servers", "mcp_servers").map((s) => {
        const sid = s.server_id ?? s.id;
        return { id: sid, title: c.text(s.name, 100), badge: s.enabled === false ? { tag: "Désactivé", tone: "muted" } : { tag: "Activé", tone: "ok" }, sub: [c.text(s.transport ?? s.type, 40)].filter(Boolean), do: [{ action: s.enabled === false ? "agent-mcp-enable" : "agent-mcp-disable", with: { id: c.params.id, server: sid } }, { action: "agent-mcp-remove", with: { id: c.params.id, server: sid } }] };
      }), "Aucun serveur MCP de l’espace de travail.", { note: "Seuls les noms sont affichés : la configuration contient souvent des clés secrètes." })],
      do: [{ action: "agent-mcp-add", with: { id: c.params.id } }],
    }),
  },

  // ---------- équipes ----------
  squads: {
    calls: { list: ["squad", "list"] },
    view: ({ list }, c) => ({ rows: c.rows(list, "squads").map((s) => ({ id: s.id, title: c.text(s.name, 100), sub: [plural(s.member_count ?? 0, "membre"), c.text(s.description, 160)].filter(Boolean), badge: s.archived_at ? { tag: "Archivée", tone: "muted" } : null })) }),
  },
  squad: {
    params: [id],
    calls: { s: ["squad", "get", "{id}"] },
    view: ({ s }, c) => {
      const w = { id: s.id };
      return {
        id: s.id, title: c.text(s.name, 100), name: c.text(s.name, 100),
        blocks: [
          { type: "text", text: c.text(s.description, 2000), empty: "Aucune description." },
          facts(["Agent chef", c.who("agent", s.leader_id)], ["Membres", s.member_count], ["Passage de relais", { leader: "Par le chef", direct: "Directement entre membres" }[s.handoff_mode] ?? s.handoff_mode], ["Créée le", date(s.created_at)]),
          { type: "text", label: "Consignes de coordination", text: c.text(s.instructions, 40_000), empty: "Aucune consigne.", markdown: true },
        ],
        values: { name: c.raw(s.name), description: c.raw(s.description), instructions: c.raw(s.instructions), leader: s.leader_id ?? "", handoff: s.handoff_mode ?? "", avatar: emoji(s.avatar_url) },
        do: [{ action: "issue-create", label: "Lui confier un ticket", blank: true, with: { assignee: s.id } }, { action: "squad-edit", with: w }, { action: "squad-export", with: w }, { action: "squad-delete", with: w }],
      };
    },
  },
  "squad-members": {
    params: [id],
    calls: { got: ["squad", "member", "list", "{id}"], "briefs?": ["squad", "briefs", "{id}"] },
    view: ({ got, briefs }, c) => {
      const brief = new Map(c.rows(briefs, "briefs").map((b) => [b.member_id, b]));
      return {
        blocks: [rowsBlock("Membres", c.rows(got, "members").map((m) => ({
          id: m.member_id, title: c.who(m.member_type, m.member_id), badge: brief.get(m.member_id)?.is_leader ? { tag: "Chef", tone: "ok" } : null,
          sub: [m.role && !["member", "leader"].includes(m.role) ? c.text(m.role, 80) : null, c.text(brief.get(m.member_id)?.brief, 400)].filter(Boolean), values: { role: c.raw(m.role) },
          do: [{ action: "squad-role", with: { id: c.params.id, member: m.member_id, type: m.member_type } }, { action: "squad-member-remove", with: { id: c.params.id, member: m.member_id, type: m.member_type } }],
        })), "Aucun membre.")],
        do: [{ action: "squad-agent-add", with: { id: c.params.id } }, { action: "squad-person-add", with: { id: c.params.id } }],
      };
    },
  },

  // ---------- tâches planifiées ----------
  schedules: {
    params: [{ name: "status", type: "enum", options: [["active", ""], ["paused", ""]] }],
    calls: { list: ["autopilot", "list", opt("--status", "status")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "autopilots").map((a) => ({ id: a.id, title: c.text(a.title, 200), badge: a.status === "active" ? { tag: "Active", tone: "ok" } : { tag: "En pause", tone: "muted" }, sub: [c.who(a.assignee_type, a.assignee_id), a.next_run_at && a.status === "active" ? { prefix: "prochaine ", date: a.next_run_at } : null].filter(Boolean) })),
    }),
  },
  schedule: {
    params: [id],
    calls: { got: ["autopilot", "get", "{id}"] },
    view: ({ got }, c) => {
      const a = got.autopilot ?? got;
      const w = { id: a.id };
      return {
        id: a.id, title: c.text(a.title, 200), name: c.text(a.title, 200), badge: a.status === "active" ? { tag: "Active", tone: "ok" } : { tag: "En pause", tone: "muted" },
        blocks: [
          facts(["Responsable", c.who(a.assignee_type, a.assignee_id)], ["À chaque fois", { create_issue: "Crée un ticket", run_only: "Exécute sans ticket" }[a.execution_mode]], ["Projet", c.project(a.project_id)], ["Prochaine", a.status === "active" ? date(a.next_run_at) : null], ["Dernière", date(a.last_run_at)], ["Dernier résultat", tag(RUN, a.last_run_status)], ["Mise en pause", c.text(a.pause_reason, 200)], ["Titre des tickets", c.text(a.issue_title_template, 200)], ["Membres prévenus", a.subscribers?.length ? { list: a.subscribers.map((x) => c.who("member", x.user_id)) } : null]),
          { type: "text", label: "Consignes", text: c.text(a.description, 40_000), empty: "Aucune consigne.", markdown: true },
        ],
        values: { title: c.raw(a.title), description: c.raw(a.description), mode: a.execution_mode ?? "", worker: actor(a.assignee_type, a.assignee_id), project: a.project_id ?? "", subscribers: (a.subscribers ?? []).map((x) => x.user_id), template: c.raw(a.issue_title_template) },
        do: [...(a.status === "active" ? [{ action: "schedule-run", with: w }] : []), { action: "schedule-edit", with: w }, { action: a.status === "active" ? "schedule-pause" : "schedule-resume", with: w }, { action: "schedule-delete", with: w }],
      };
    },
  },
  "schedule-triggers": {
    params: [id],
    calls: { got: ["autopilot", "trigger-list", "{id}"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Déclencheurs", c.rows(got, "triggers").map((t) => {
        const w = { id: c.params.id, trigger: t.id };
        const hook = t.kind === "webhook";
        return {
          id: t.id, title: c.text(t.label, 80) || (hook ? "Webhook" : cronText(t.cron_expression)), badge: t.enabled ? { tag: "Actif", tone: "ok" } : { tag: "Arrêté", tone: "muted" }, at: t.enabled ? t.next_run_at : null,
          sub: [hook ? "Déclenché par une adresse secrète, jamais affichée ici" : `${t.label ? `${lower(cronText(t.cron_expression))}, ` : ""}fuseau ${t.timezone ?? "UTC"}`, t.event_filters?.length ? `seulement ${c.text(t.event_filters.map((f) => f.event + (f.actions?.length ? ` (${f.actions.join(", ")})` : "")).join(", "), 300)}` : null, t.last_fired_at ? { prefix: "dernier ", date: t.last_fired_at } : null].filter(Boolean),
          values: { cron: t.cron_expression ?? "", tz: t.timezone ?? "", label: c.raw(t.label), filters: (t.event_filters ?? []).map((f) => ({ event: f.event, actions: (f.actions ?? []).join(", "), ...(f.conditions?.length ? { conditions: f.conditions } : {}) })) },
          do: [{ action: "schedule-trigger-edit", with: { ...w, kind: hook ? "webhook" : "schedule" } }, { action: t.enabled ? "schedule-trigger-off" : "schedule-trigger-on", with: w }, ...(hook ? [{ action: "schedule-trigger-rotate", with: w }] : []), { action: "schedule-trigger-delete", with: w }],
        };
      }), "Aucun déclencheur.")],
      do: [{ action: "schedule-trigger-add", with: { id: c.params.id } }],
    }),
  },
  "schedule-runs": {
    params: [id],
    calls: { got: ["autopilot", "runs", "{id}", "--limit=50"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Exécutions", c.rows(got, "runs").map((r) => ({ id: r.id, title: { schedule: "À l’heure prévue", manual: "Lancée à la main", webhook: "Par webhook", api: "Par l’API" }[r.source] ?? "Exécution", badge: tag(RUN, r.status), sub: [r.failure_reason ? c.text(r.failure_reason, 300) : null].filter(Boolean), at: r.triggered_at ?? r.created_at, open: r.issue_id ? { section: "tickets", id: r.issue_id } : null })), "N’a pas encore tourné.", { note: "Les 50 dernières." })],
    }),
  },
  "schedule-deliveries": {
    params: [id],
    calls: { got: ["autopilot", "deliveries", "{id}", "--limit=50"] },
    view: ({ got }, c) => ({
      blocks: [rowsBlock("Livraisons de webhook", c.rows(got, "deliveries").map((d) => ({ id: d.id, title: c.text(d.event ?? d.event_type ?? "Appel reçu", 100), badge: tag(DELIVERY, d.status && c.text(d.status, 30)), sub: [c.text(d.error ?? d.reason, 200)].filter(Boolean), at: d.received_at ?? d.created_at })), "Aucun appel de webhook reçu.")],
    }),
  },

  // ---------- actions rapides ----------
  quick: {
    params: [{ name: "archived", type: "bool" }],
    calls: { list: ["quick-action", "list", on("--include-archived", "archived")] },
    view: ({ list }, c) => ({ rows: c.rows(list, "quick_actions", "actions").filter((q) => !c.params.archived || q.status === "archived").map((q) => ({ id: q.id, title: c.text(q.name, 80), sub: [c.who(q.assignee_type, q.assignee_id) ?? "Sans destinataire", c.text(q.description, 160)].filter(Boolean), badge: q.status === "archived" ? { tag: "Archivée", tone: "muted" } : null })) }),
  },
  "quick-one": {
    params: [id],
    calls: { q: ["quick-action", "get", "{id}"] },
    view: ({ q }, c) => {
      const w = { id: q.id };
      return {
        id: q.id, title: c.text(q.name, 80), name: c.text(q.name, 80), badge: q.status === "archived" ? { tag: "Archivée", tone: "muted" } : null,
        blocks: [
          { type: "text", text: c.text(q.description, 400), empty: "Aucune description." },
          facts(["Envoyée à", c.who(q.assignee_type, q.assignee_id) ?? "Personne en particulier"], ["Visible par", SHARED[q.visibility]], ["Utilisée", plural(q.use_count ?? 0, "fois", "fois")], ["Dernière fois", date(q.last_used_at)]),
          { type: "text", label: "Consigne envoyée", text: c.text(q.prompt, 4000), empty: "Vide." },
        ],
        values: { name: c.raw(q.name), prompt: c.raw(q.prompt), description: c.raw(q.description), target: actor(q.assignee_type, q.assignee_id), visibility: q.visibility },
        do: q.status === "archived" ? [{ action: "quick-restore", with: w }, { action: "quick-delete", with: w }] : [{ action: "quick-run", with: w }, { action: "quick-edit", with: w }, { action: "quick-archive", with: w }, { action: "quick-delete", with: w }],
      };
    },
  },

  // ---------- boîte de réception ----------
  inbox: {
    params: [{ name: "box", type: "enum", options: [["unread", ""], ["snoozed", ""], ["archived", ""]] }, { name: "kind", type: "enum", options: Object.entries(INBOX) }, { name: "since", type: "enum", options: SINCE }, { name: "project", type: "id" }],
    // Multica refuse tout autre filtre avec les rappels.
    calls: (p) => ({ list: p.box === "snoozed" ? ["inbox", "list", "--snoozed"] : ["inbox", "list", ...(p.box ? [`--${p.box}`] : []), opt("--type", "kind"), opt("--since", "since"), opt("--project", "project")] }),
    view: ({ list }, c) => ({
      rows: c.rows(list, "items").map((n) => {
        const w = { id: n.id };
        if (c.params.box === "snoozed") return asleep(n, c);
        const badge = n.read ? null : { tag: "Non lu", tone: "warn" };
        const title = c.text(n.title, 300);
        const from = c.who(n.actor_type, n.actor_id) ?? c.text(n.actor, 80).replace(/^(agent|member|system):/, "");
        return {
          id: n.id, key: n.issue_identifier ?? null, title, badge, sub: [inboxType(n.type), from].filter(Boolean), at: n.created_at,
          inline: {
            id: n.id, key: n.issue_identifier ?? null, title, badge,
            blocks: [
              facts(["Type", inboxType(n.type)], ["De", from], ["Reçu", date(n.created_at)], ["Ticket", n.issue_id ? { section: "tickets", id: n.issue_id, text: n.issue_identifier ?? "Ouvrir" } : null]),
              { type: "text", label: "Message", text: c.text(n.summary, 8000), empty: "Pas de message.", markdown: true },
            ],
            do: [
              ...(n.issue_id ? [{ action: "comment-add", label: "Répondre dans le ticket", with: { id: n.issue_id } }] : []), { action: n.read ? "inbox-unread" : "inbox-read", with: w },
              { action: "inbox-snooze", with: w }, { action: c.params.box === "archived" ? "inbox-unarchive" : "inbox-archive", with: w },
            ],
          },
        };
      }),
    }),
  },

  // ---------- documents ----------
  docs: {
    params: [{ name: "q", type: "text", max: 200 }, { name: "scope", type: "enum", options: [["workspace", ""], ["private", ""]] }],
    calls: (p) => (p.q ? { found: ["doc", "search", "--limit=50", opt("--scope", "scope"), tail("q")] } : { list: ["doc", "list", opt("--scope", "scope")], "folders?": ["doc", "folder", "list", opt("--scope", "scope")] }),
    view: ({ list, found, folders }, c) => {
      const dirs = new Map([...c.rows(folders, "folders"), ...c.rows(list ?? {}, "folders")].map((f) => [f.id, f])), paths = folderPaths([...dirs.values()], c.clean);
      const docs = c.rows(found ?? list, "docs", "results", "items");
      return {
        rows: [
          // Les dossiers d'abord, chacun avec son chemin : deux « Factures » ne se confondent plus.
          ...[...paths].map(([fid, path]) => {
            const f = dirs.get(fid), inside = [...paths].filter(([x]) => dirs.get(x).parent_id === fid), mine = docs.filter((d) => d.folder_id === fid), up = dirs.has(f.parent_id) ? f.parent_id : null;
            return {
              id: fid, icon: "folder", title: path, sub: ["Dossier", [mine.length ? plural(mine.length, "document") : null, inside.length ? plural(inside.length, "sous-dossier") : null].filter(Boolean).join(", ") || "vide"],
              inline: {
                id: fid, title: c.text(f.title, 200), badge: { tag: "Dossier", tone: "muted" },
                blocks: [
                  ...(up ? [facts(["Dans", { section: "documents", id: up, text: paths.get(up) }])] : []),
                  ...(inside.length ? [rowsBlock("Sous-dossiers", inside.map(([x]) => ({ id: x, title: c.text(dirs.get(x).title, 200), open: { section: "documents", id: x } })))] : []),
                  rowsBlock("Documents du dossier", mine.map((d) => ({ id: d.id, title: c.text(d.title, 200), at: d.updated_at, open: { section: "documents", id: d.id } })), inside.length ? "Aucun document directement dans ce dossier." : "Dossier vide."),
                ],
                values: { title: c.raw(f.title) }, do: [{ action: "folder-rename", with: { id: fid } }, { action: "folder-move", with: { id: fid } }],
              },
            };
          }),
          ...docs.map((d) => ({ id: d.id ?? d.doc_id, title: c.text(d.title, 200), sub: [paths.get(d.folder_id), d.visibility === "private" ? "privé" : null, d.version_count ? plural(d.version_count, "version") : null].filter(Boolean), at: d.updated_at })),
        ],
      };
    },
  },
  doc: {
    params: [id],
    calls: { d: ["doc", "get", "{id}"] },
    view: ({ d }, c) => {
      const w = { id: d.id };
      return {
        id: d.id, title: c.text(d.title, 200), badge: d.visibility === "private" ? { tag: "Privé", tone: "muted" } : null,
        blocks: [facts(["Modifié", date(d.updated_at)], ["Par", c.who(d.updated_by_type, d.updated_by_id)], ["Créé par", c.who(d.created_by_type, d.created_by_id)], ["Visible par", SHARED[d.visibility]]), { type: "text", label: "Contenu", text: c.text(d.content, 200_000), empty: "Document vide.", markdown: true }],
        values: { title: c.raw(d.title), content: c.raw(d.content) },
        do: [{ action: "doc-edit", with: { ...w, revision: d.revision } }, { action: "doc-move", with: w }],
      };
    },
  },
  "doc-history": {
    params: [id],
    calls: { got: ["doc", "history", "{id}"], d: ["doc", "get", "{id}"] },
    view: ({ got, d }, c) => ({
      blocks: [rowsBlock("Versions", c.rows(got, "versions").map((v) => ({ id: String(v.number), title: `Version ${v.number}`, sub: [c.who(v.author_type, v.author_id), c.text(v.message, 200)].filter(Boolean), at: v.created_at, read: { read: "doc-version", with: { id: c.params.id, version: v.number } }, do: [{ action: "doc-restore", with: { id: c.params.id, version: v.number, revision: d.revision } }] })), "Aucune version.")],
    }),
  },
  "doc-version": {
    params: [id, { name: "version", type: "int", required: true, min: 1 }],
    calls: { v: ["doc", "history", "{id}", opt("--version", "version")] },
    view: ({ v }, c) => ({ blocks: [{ type: "text", label: `Version ${c.params.version}`, text: c.text(v.content ?? v.version?.content, 200_000), empty: "Version vide.", markdown: true }] }),
  },
  "doc-comments": {
    params: [id],
    calls: { got: ["doc", "comment", "list", "{id}", "--include-resolved"] },
    view: ({ got }, c) => ({
      blocks: [{
        type: "comments", label: "Commentaires", empty: "Aucun commentaire. Une discussion s’ouvre dans Multica, sur un passage du document.",
        items: c.rows(got, "comments").map((x) => ({ id: x.id, who: c.who(x.author_type, x.author_id), at: x.created_at, reply: Boolean(x.parent_id), text: c.text(x.content, 20_000), tags: x.resolved_at ? [{ tag: "Résolu", tone: "ok" }] : [], do: [{ action: "doc-reply", with: { id: c.params.id, parent: x.id } }] })),
      }],
    }),
  },

  // ---------- vues enregistrées ----------
  views: {
    calls: { list: ["view", "list"] },
    view: ({ list }, c) => ({ rows: c.rows(list, "views").map((v) => ({ id: v.id, title: c.text(v.name, 80), sub: [{ workspace: "Tous les tickets", my: "Mes tickets", project: "Projet" }[v.scope_type], SHARED[v.visibility]].filter(Boolean) })) }),
  },
  view: {
    params: [id, { name: "cursor", type: "text", max: 500 }],
    calls: { v: ["view", "get", "{id}"], got: ["view", "issues", "{id}", "--limit=50", opt("--cursor", "cursor")] },
    view: ({ v, got }, c) => {
      const q = v.query ?? {};
      const w = { id: v.id };
      const not = (k) => Boolean(q.negatedFilters?.includes(k)); // « sauf ces choix »
      const among = (k, list) => (list?.length ? { ...(not(k) ? { prefix: "Sauf : " } : {}), list } : null);
      const filters = { status: ["statuses", "statusFilters"], priority: ["priorities", "priorityFilters"], label: ["labels", "labelFilters"], dueDate: ["due", "dueDateFilters"], relation: ["relation", "relationFilters"] };
      const shown = Object.entries(filters).map(([k, [field, key]]) => [k, field, q[key] ?? []]);
      return {
        id: v.id, title: c.text(v.name, 80), name: c.text(v.name, 80), badge: v.visibility === "private" ? { tag: "Privée", tone: "muted" } : null,
        blocks: [
          facts(["Présentation", { board: "Tableau en colonnes", list: "Liste", table: "Table", gantt: "Gantt", swimlane: "Couloirs" }[v.display?.viewMode]], ["Statuts", among("status", q.statusFilters?.map((k) => ({ status: k })))], ["Priorités", among("priority", q.priorityFilters?.map((k) => ({ priority: k })))], ["Projets", among("project", q.projectFilters?.map((p) => c.project(p)))], ["Autres filtres", Object.keys(q).some((k) => !["statusFilters", "priorityFilters", "projectFilters", "negatedFilters"].includes(k) && q[k] && (!Array.isArray(q[k]) || q[k].length)) ? "Oui, à voir dans le tableau" : null]),
          rowsBlock(got.total == null ? "Tickets" : plural(got.total, "ticket"), c.rows(got, "issues").map((i) => issueRow(i, c)), "Aucun ticket ne correspond."),
        ],
        next: got.next_cursor ? { cursor: got.next_cursor } : null,
        values: {
          name: c.raw(v.name), visibility: v.visibility, ...Object.fromEntries(shown.filter(([k, , list]) => !not(k) || !list.length).map(([, field, list]) => [field, list])),
          mode: v.display?.viewMode ?? "", grouping: v.display?.grouping ?? "", sort: v.display?.sortBy ?? "", direction: v.display?.sortDirection ?? "",
        },
        locked: Object.fromEntries(shown.filter(([k, , list]) => not(k) && list.length).map(([, field]) => [field, EXCLUDED])),
        do: [{ action: "view-edit", with: w }, { action: "view-copy", with: w, blank: true }, { action: "view-delete", with: w }],
      };
    },
  },

  // ---------- flux de travail ----------
  workflows: {
    calls: { list: ["workflow", "list"] },
    view: ({ list }, c) => ({ rows: c.rows(list, "workflows").map((w) => ({ id: w.id, title: c.text(w.name, 80), badge: w.is_default ? { tag: "Par défaut", tone: "ok" } : null, sub: [plural(w.steps?.length ?? 0, "étape"), w.project_ids?.length ? plural(w.project_ids.length, "projet") : null].filter(Boolean) })) }),
  },
  workflow: {
    params: [id],
    calls: { w: ["workflow", "get", "{id}"] },
    view: ({ w }, c) => ({
      id: w.id, title: c.text(w.name, 80), name: c.text(w.name, 80), badge: w.is_default ? { tag: "Par défaut", tone: "ok" } : null,
      blocks: [{ type: "text", text: c.text(w.description, 2000), empty: "Aucune description." }, facts(["Projets", w.project_ids?.length ? { list: w.project_ids.map((p) => c.project(p)) } : "Aucun"]), stepsBlock(w, c, true)],
      values: {
        name: c.raw(w.name), description: c.raw(w.description),
        steps: (w.steps ?? []).map((x) => ({ status_key: x.status_key, handler: x.handler?.id ? actor(x.handler.type, x.handler.id) : (x.handler?.type ?? "none"), route: Boolean(x.route_by_instructions), next: x.next_status_key ?? "", back: x.back_status_key ?? "", instructions: c.raw(x.instructions) })),
      },
      do: [{ action: "workflow-steps", with: { id: w.id, seen: c.seen(markOfSteps(w)) } }, { action: "workflow-edit", with: { id: w.id } }, ...(w.is_default ? [] : [{ action: "workflow-delete", with: { id: w.id } }])],
    }),
  },

  // ---------- statuts, étiquettes, propriétés ----------
  statuses: {
    params: [{ name: "archived", type: "bool" }],
    calls: { list: ["issue-status", "list", on("--include-archived", "archived")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "statuses").filter((s) => !c.params.archived || s.archived_at).map((s) => {
        const badge = s.archived_at ? { tag: "Archivé", tone: "muted" } : null, title = c.text(baseLabel(s.key) ?? s.name, 80);
        return {
          id: s.id, title, color: s.color, badge, sub: [CATEGORY[s.category] ?? s.category, s.is_system ? "de base" : "ajouté"],
          inline: { id: s.id, title, color: s.color, badge, blocks: [facts(["Famille", CATEGORY[s.category] ?? s.category], ["Clé", s.key], ["Icône", ICONS[s.icon]], ["Rang", s.is_system ? null : s.position], ["Origine", s.is_system ? "Statut de base de Multica, impossible à modifier" : "Ajouté dans cet espace de travail"]), { type: "text", label: "Description", text: c.text(s.description, 600), empty: "Aucune description." }], values: { name: c.raw(s.name), color: s.color, description: c.raw(s.description), icon: s.icon ?? "", position: s.position ?? "" }, do: s.archived_at || s.is_system ? [] : [{ action: "status-edit", with: { key: s.key } }, { action: "status-archive", with: { key: s.key } }] },
        };
      }),
    }),
  },
  labels: {
    params: [{ name: "kind", type: "enum", options: [["issue", ""], ["skill", ""]] }],
    calls: { list: ["label", "list", opt("--resource-type", "kind")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "labels").map((l) => ({
        id: l.id, title: c.text(l.name, 80), color: l.color, sub: [`utilisée ${plural(l.usage_count ?? 0, "fois", "fois")}`],
        inline: { id: l.id, title: c.text(l.name, 80), name: c.text(l.name, 80), color: l.color, blocks: [facts(["Pour", l.resource_type === "skill" ? "Les compétences" : "Les tickets"], ["Utilisée", plural(l.usage_count ?? 0, "fois", "fois")], ["Créée le", date(l.created_at)]), { type: "text", label: "Description", text: c.text(l.description, 600), empty: "Aucune description." }], values: { name: c.raw(l.name), color: l.color, description: c.raw(l.description) }, do: [{ action: "label-edit", with: { id: l.id } }, { action: "label-delete", with: { id: l.id } }] },
      })),
    }),
  },
  properties: {
    params: [{ name: "archived", type: "bool" }],
    calls: { list: ["property", "list", on("--include-archived", "archived")] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "properties").filter((p) => !c.params.archived || p.archived).map((p) => ({
        id: p.id, title: c.text(p.name, 80), badge: p.archived ? { tag: "Archivée", tone: "muted" } : null, sub: [PROPERTY_TYPE[p.type] ?? p.type, `remplie sur ${plural(p.usage_count ?? 0, "ticket")}`],
        inline: {
          id: p.id, title: c.text(p.name, 80), badge: p.archived ? { tag: "Archivée", tone: "muted" } : null,
          blocks: [facts(["Type", PROPERTY_TYPE[p.type] ?? p.type], ["Remplie sur", plural(p.usage_count ?? 0, "ticket")], ["Icône", c.text(p.icon, 60)]), { type: "text", label: "Description", text: c.text(p.description, 600), empty: "Aucune description." }, ...(Array.isArray(p.config?.options) ? [rowsBlock("Choix possibles", p.config.options.map((o, k) => ({ id: String(o.id ?? k), title: c.text(o.name ?? o.label ?? o, 80), color: o.color })))] : [])],
          values: { name: c.raw(p.name), description: c.raw(p.description), icon: p.icon ?? "", options: (p.config?.options ?? []).map((o) => c.raw(`${o.name}${o.color ? `:${o.color}` : ""}`)) },
          // La commande n'accepte que « Nom » ou « Nom:#rrggbb » : toute autre forme abîmerait le choix.
          locked: (p.config?.options ?? []).some((o) => !o.name || o.name !== oneLine(o.name) || /:#[0-9a-f]{6}$/i.test(o.name) || (o.color && !/^#[0-9a-f]{6}$/i.test(o.color))) ? { options: "ce champ ne saurait pas garder leur nom ou leur couleur exacts. Change-les dans Multica." } : {},
          do: p.archived ? [{ action: "property-unarchive", with: { id: p.id } }] : [{ action: "property-edit", with: { id: p.id, seen: c.seen(markOfOptions(p)), kind: /select/.test(p.type) ? "choices" : "free" } }, { action: "property-archive", with: { id: p.id } }],
        },
      })),
    }),
  },

  // ---------- compétences ----------
  skills: {
    params: [{ name: "q", type: "text", max: 100 }, { name: "source", type: "enum", options: [["public", ""]] }],
    calls: (p) => (p.source !== "public" ? { list: ["skill", "list"] } : p.q ? { found: ["skill", "search", tail("q")] } : {}),
    view: ({ list, found }, c) => {
      const q = (c.params.q ?? "").toLowerCase();
      if (c.params.source !== "public") {
        const mine = c.rows(list, "skills").filter((s) => `${s.name} ${s.description ?? ""}`.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name, "fr"));
        return { rows: mine.map((s) => ({ id: s.id, title: c.text(s.name, 100), badge: s.visibility === "members" ? { tag: "Réservée", tone: "muted" } : null, sub: [c.text(s.description, 200)].filter(Boolean) })) };
      }
      return {
        rows: c.rows(found, "skills", "results").filter((s) => /^https:\/\//.test(s.url ?? "")).map((s) => {
          const url = safeUrl(s.url), title = c.text(s.name, 100);
          return {
            id: url, icon: "download", title, sub: [c.text(s.source, 40), c.text(s.description, 160)].filter(Boolean),
            inline: { id: url, title, badge: { tag: "Publique", tone: "muted" }, blocks: [facts(["Source", c.text(s.source, 60)], ["Adresse", { url }], ["Étoiles sur GitHub", s.github_stars], ["Installations", s.install_count]), { type: "text", label: "Description", text: c.text(s.description, 4000), empty: "Aucune description." }], do: [{ action: "skill-import", label: "Importer", with: { url } }] },
          };
        }),
        note: found?.length === 0 ? "Aucune compétence publique ne correspond." : q ? "Ces compétences sont écrites par d’autres : lis leur contenu à la source avant de les importer." : "Tape un mot dans la recherche pour trouver une compétence publique.",
      };
    },
  },
  skill: {
    params: [id],
    calls: { s: ["skill", "get", "{id}", "--with-content"] },
    view: ({ s }, c) => {
      const w = { id: s.id };
      return {
        id: s.id, title: c.text(s.name, 100), name: c.text(s.name, 100),
        blocks: [{ type: "text", text: c.text(s.description, 2000), empty: "Aucune description." }, facts(["Visible par", s.visibility === "members" && s.visible_to?.length ? { list: s.visible_to.map((x) => c.who("member", x)) } : SHARED[s.visibility]], ["Fichiers joints", s.files?.length ?? 0], ["Modifiée", date(s.updated_at)]), { type: "text", label: "Contenu", text: c.text(s.content, 200_000), empty: "Contenu vide.", markdown: true }],
        values: { name: c.raw(s.name), description: c.raw(s.description), content: c.raw(s.content), visibility: s.visibility ?? "", visibleTo: s.visible_to ?? [] },
        do: [{ action: "skill-edit", with: { ...w, revision: s.revision } }, { action: "skill-refresh", with: w }, { action: "skill-delete", with: w }],
      };
    },
  },
  "skill-files": {
    params: [id],
    calls: { got: ["skill", "files", "list", "{id}", "--with-content"], s: ["skill", "get", "{id}"] },
    view: ({ got, s }, c) => ({
      blocks: [{ type: "files", label: "Fichiers", empty: "Aucun fichier joint.", items: c.rows(got, "files").map((f) => ({ id: f.id, title: c.text(f.path, 200), text: c.text(f.content, 100_000), values: { path: f.path, content: c.raw(f.content) }, do: [{ action: "skill-file-save", label: "Modifier", with: { id: c.params.id, revision: s.revision } }, { action: "skill-file-delete", with: { id: c.params.id, file: f.id, revision: s.revision } }] })) }],
      do: [{ action: "skill-file-save", with: { id: c.params.id, revision: s.revision } }],
    }),
  },
  "skill-labels": {
    params: [id],
    calls: { got: ["skill", "label", "list", "{id}"] },
    view: ({ got }, c) => ({ blocks: [rowsBlock("Étiquettes", c.rows(got, "labels").map((l) => ({ id: l.id, title: c.text(l.name, 80), color: l.color, do: [{ action: "skill-label-remove", with: { id: c.params.id, label: l.id } }] })), "Aucune étiquette.")], do: [{ action: "skill-label-add", with: { id: c.params.id } }] }),
  },

  // ---------- dépôts, machines, espace de travail ----------
  repos: {
    calls: { list: ["repo", "list"] },
    view: ({ list }, c) => ({
      rows: c.rows(list, "repos").map((r, k, all) => {
        const url = safeUrl(r.url), repo = c.seen(mark(r.url));
        const twin = all.findIndex((x) => safeUrl(x.url) === url) < k; // deux adresses qui ne diffèrent que par l'identifiant masqué
        const title = url.replace(/\.git$/, "").split(/[/:]/).slice(-2).join("/");
        const at = twin ? `${url}#${k + 1}` : url;
        return { id: at, title, sub: [c.text(r.description, 200)].filter(Boolean), inline: { id: at, title, blocks: [facts(["Adresse", { url }], ["Dossiers récupérés", r.sparse_paths?.length ? c.text(r.sparse_paths.join(", "), 600) : "Tout le dépôt"]), { type: "text", label: "Description", text: c.text(r.description, 1000), empty: "Aucune description." }], values: { paths: r.sparse_paths ?? [] }, do: [{ action: "repo-paths", with: { repo } }, { action: "repo-remove", with: { repo } }] } };
      }),
    }),
  },
  machines: {
    calls: { list: ["runtime", "list"], "profiles?": ["runtime", "profile", "list"] },
    view: ({ list, profiles }, c) => ({
      rows: c.rows(list, "runtimes").map((r) => ({ id: r.id, title: c.text(r.custom_name || r.name, 100), badge: r.status === "online" ? { tag: "En ligne", tone: "ok" } : { tag: "Hors ligne", tone: "muted" }, sub: [c.text(r.provider, 40), r.max_concurrent_tasks ? `limite : ${r.max_concurrent_tasks}` : null].filter(Boolean) })),
      note: c.rows(profiles, "profiles").length ? `Profils personnalisés : ${c.rows(profiles, "profiles").map((p) => c.text(p.name ?? p.display_name, 60)).join(", ")}.` : null,
    }),
  },
  machine: {
    params: [id],
    calls: { list: ["runtime", "list"], agents: ["agent", "list"] },
    view: ({ list, agents }, c) => {
      const r = c.rows(list, "runtimes").find((x) => x.id === c.params.id);
      if (!r) throw Object.assign(new Error("machine introuvable"), { status: 404 });
      const w = { id: r.id };
      const name = c.text(r.custom_name || r.name, 100);
      return {
        id: r.id, title: name, name, badge: r.status === "online" ? { tag: "En ligne", tone: "ok" } : { tag: "Hors ligne", tone: "muted" },
        blocks: [
          facts(["Moteur", c.text(r.provider, 60)], ["Nom d’origine", r.custom_name ? c.text(r.name, 100) : null], ["Vue pour la dernière fois", date(r.last_seen_at)], ["En même temps", r.max_concurrent_tasks ? plural(r.max_concurrent_tasks, "exécution") : "Sans limite"], ["Version du moteur", c.text(r.metadata?.version, 60)], ["Version de Multica", c.text(r.metadata?.cli_version, 60)]),
          rowsBlock("Agents sur cette machine", c.rows(agents, "agents").filter((a) => a.runtime_id === r.id && !a.archived_at).map((a) => ({ id: a.id, face: a.id, title: c.text(a.name, 100), open: { section: "agents", id: a.id } })), "Aucun agent."),
        ],
        values: { name: c.raw(r.custom_name || r.name), limit: r.max_concurrent_tasks ? String(r.max_concurrent_tasks) : "" },
        do: [{ action: "runtime-rename", with: w }, { action: "runtime-limit", with: w }, { action: "runtime-delete", with: w }],
      };
    },
  },
  "machine-usage": {
    params: [id],
    calls: { got: ["runtime", "usage", "{id}", "--days=30"] },
    view: ({ got }, c) => {
      const list = c.rows(got, "usage");
      const sum = (keyOf) => {
        const m = new Map();
        for (const u of list) {
          const k = keyOf(u);
          m.set(k, (m.get(k) ?? 0) + (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_read_tokens ?? 0) + (u.cache_write_tokens ?? 0));
        }
        return [...m];
      };
      return {
        blocks: list.length
          ? [
            { type: "bars", label: "Tokens par modèle, 30 derniers jours", items: sum((u) => c.text(u.model, 80) || "modèle inconnu").sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, text: tokens(value) })) },
            { type: "bars", label: "Tokens par jour", items: sum((u) => String(u.date).slice(0, 10)).sort((a, b) => b[0].localeCompare(a[0])).map(([d, value]) => ({ label: day(d), value, text: tokens(value) })) },
          ]
          : [{ type: "text", label: "Consommation", text: "", empty: "Aucune consommation mesurée sur les 30 derniers jours." }],
      };
    },
  },
  "machine-activity": {
    params: [id],
    calls: { got: ["runtime", "activity", "{id}"] },
    view: ({ got }, c) => {
      const by = new Map(c.rows(got, "activity").map((h) => [h.hour, h.count]));
      return { blocks: by.size ? [{ type: "bars", label: "Exécutions selon l’heure de la journée", items: Array.from({ length: 24 }, (_, h) => ({ label: `${h} h`, value: by.get(h) ?? 0, text: String(by.get(h) ?? 0) })) }] : [{ type: "text", label: "Activité", text: "", empty: "Aucune activité enregistrée." }] };
    },
  },
  workspace: {
    calls: { w: ["workspace", "get"] },
    view: ({ w }, c) => ({
      id: "infos", title: c.text(w.name, 100),
      blocks: [facts(["Préfixe des tickets", w.issue_prefix], ["Dépôts", { section: "depots", text: plural(w.repos?.length ?? 0, "dépôt") }], ["Relie seul les pull requests", yes(w.settings?.github_auto_link_prs_enabled)], ["Créé le", date(w.created_at)]), { type: "text", label: "Description", text: c.text(w.description, 4000), empty: "Aucune description." }, { type: "text", label: "Contexte commun aux agents", text: c.text(w.context, 40_000), empty: "Aucun contexte commun.", markdown: true }],
      values: { name: c.raw(w.name), description: c.raw(w.description), context: c.raw(w.context), prefix: w.issue_prefix },
      do: [{ action: "workspace-edit" }, { action: "workspace-prefix" }],
    }),
  },
  members: {
    calls: { list: ["workspace", "member", "list"] },
    view: ({ list }, c) => ({
      id: "membres", title: "Membres",
      blocks: [rowsBlock(null, c.rows(list, "members").map((m) => ({ id: m.id, title: c.text(m.name, 100), badge: { tag: { owner: "Propriétaire", admin: "Administrateur", member: "Membre" }[m.role] ?? m.role, tone: "muted" }, sub: [{ prefix: "depuis le ", day: String(m.created_at).slice(0, 10) }] })), "Aucun membre.", { note: "Les adresses e-mail ne sont pas affichées. Changer un rôle ou retirer un membre se fait dans Multica." })],
      do: [{ action: "member-invite" }],
    }),
  },
  "mcp-library": {
    calls: { list: ["workspace", "mcp", "list"] },
    view: ({ list }, c) => ({ id: "mcp", title: "Serveurs MCP partagés", blocks: [rowsBlock(null, c.rows(list, "servers", "mcp_servers").map((s) => ({ id: s.id, title: c.text(s.name, 100), name: c.text(s.name, 100), values: { name: c.raw(s.name) }, sub: [c.text(s.transport ?? s.type, 40)].filter(Boolean), do: [{ action: "mcp-rename", with: { id: s.id } }, { action: "mcp-remove", with: { id: s.id } }] })), "Aucun serveur MCP partagé.", { note: "Seuls les noms sont affichés : la configuration contient souvent des clés secrètes. L’ajout se fait au terminal." })] }),
  },
  profile: {
    calls: { me: ["user", "profile", "get"] },
    view: ({ me }, c) => ({ id: "profil", title: c.text(me.name, 100), blocks: [facts(["Langue", me.language], ["Fuseau horaire", me.timezone], ["Compte GitHub", c.text(me.github_login, 60)], ["Membre depuis", date(me.created_at)]), { type: "text", label: "Présentation lue par les agents", text: c.text(me.profile_description, 4000), empty: "Aucune présentation." }], values: { description: c.raw(me.profile_description) }, do: [{ action: "profile-edit" }, ...(me.profile_description ? [{ action: "profile-clear" }] : [])] }),
  },
};

function stepsBlock(w, c, edit = false) {
  const special = { none: null, project_lead: "Responsable du projet", creator: "Créateur du ticket" };
  return rowsBlock("Étapes", (w?.steps ?? []).map((s, k) => {
    const h = s.handler ?? {};
    const who = h.type in special ? special[h.type] : c.who(h.type, h.id);
    return {
      id: s.status_key, key: String(k + 1), title: { status: s.status_key, plain: true },
      sub: [who ? { ...(typeof who === "string" ? { text: who } : who), prefix: "pris en charge par " } : null, s.route_by_instructions ? "il choisit la suite" : null, s.next_status_key ? { status: s.next_status_key, plain: true, prefix: "puis " } : null, s.back_status_key ? { status: s.back_status_key, plain: true, prefix: "retour vers " } : null].filter(Boolean),
      text: c.text(s.instructions, 8000),
      values: { handler: h.type in special ? h.type : (h.id ?? "none"), next: s.next_status_key ?? "", back: s.back_status_key ?? "", route: Boolean(s.route_by_instructions), instructions: c.raw(s.instructions) },
      do: edit ? [{ action: "workflow-handoff", with: { id: w.id, status: s.status_key } }] : [],
    };
  }), "Aucune étape.");
}

// ---------- menus ----------

const all = ["", "Tous"];
const archived = { name: "archived", label: "Affichage", options: [["", "Actifs"], ["true", "Archivés"]] };

export const SECTIONS = [
  {
    group: "Travail", id: "tickets", label: "Tickets", icon: "clipboard-list", what: "Le travail confié aux agents et aux membres.", list: "issues", search: "Chercher dans les titres, descriptions et commentaires…", create: ["issue-create"], sheet: "issue",
    filters: [{ name: "status", label: "Statut", ref: "statuses", all }, { name: "project", label: "Projet", ref: "projects", all }, { name: "assignee", label: "Responsable", ref: "assignees", all }, { name: "priority", label: "Priorité", options: [["", "Toutes"], ...Object.entries(PRIORITY)] }, { name: "closed", label: "Annulés", options: [["", "Masqués"], ["true", "Affichés"]] }, { name: "sort", label: "Trier par", options: [["", "Plus récents"], ["priority", "Priorité"], ["due_date", "Échéance"], ["title", "Titre"]] }],
    tabs: [
      { id: "resume", label: "Résumé", read: "issue" }, { id: "sous-tickets", label: "Sous-tickets", read: "issue-children" }, { id: "commentaires", label: "Commentaires", read: "issue-comments" }, { id: "executions", label: "Exécutions", sheet: "runs" }, { id: "chronologie", label: "Chronologie", sheet: "timeline" },
      { id: "etiquettes", label: "Étiquettes", read: "issue-labels" }, { id: "proprietes", label: "Propriétés", read: "issue-properties" }, { id: "abonnes", label: "Abonnés", read: "issue-subscribers" }, { id: "pull-requests", label: "Pull requests", read: "issue-prs" }, { id: "tokens", label: "Tokens", read: "issue-usage" }, { id: "reveils", label: "Réveils", read: "issue-wakeups" }, { id: "questions", label: "Questions", read: "issue-questions" },
    ],
  },
  {
    group: "Travail", id: "projets", label: "Projets", icon: "folder", what: "Les tickets rangés par objectif.", list: "projects", search: "Chercher un projet…", create: ["project-create"],
    filters: [{ name: "status", label: "Statut", options: [["", "Tous"], ...Object.entries(PROJECT_STATUS).map(([k, v]) => [k, v[0]])] }, archived],
    tabs: [{ id: "resume", label: "Vue d’ensemble", read: "project" }, { id: "tickets", label: "Tickets", read: "project-issues" }, { id: "chef", label: "Agent chef de projet", read: "project-lead" }, { id: "progression", label: "Progression", read: "project-progress" }, { id: "activite", label: "Activité", read: "project-activity" }, { id: "ressources", label: "Ressources", read: "project-resources" }, { id: "membres", label: "Membres", read: "project-members" }, { id: "flux", label: "Flux de travail", read: "project-workflow" }],
  },
  { group: "Travail", id: "vues", label: "Vues enregistrées", icon: "bookmark", what: "Des listes de tickets filtrées, gardées sous un nom.", list: "views", create: ["view-create"], tabs: [{ id: "resume", label: "Tickets", read: "view" }] },
  {
    group: "Travail", id: "reception", label: "Boîte de réception", icon: "inbox", what: "Ce que les agents et les membres t’ont adressé.", list: "inbox", create: ["inbox-read-all", "inbox-archive-read", "inbox-archive-done"],
    filters: [{ name: "box", label: "Affichage", options: [["", "Reçus"], ["unread", "Non lus"], ["snoozed", "Rappels"], ["archived", "Archivés"]] }, { name: "kind", label: "Type", options: [["", "Tous"], ...Object.entries(INBOX)], off: { box: "snoozed" } }, { name: "since", label: "Reçus", options: SINCE, off: { box: "snoozed" } }, { name: "project", label: "Projet", ref: "projects", all, off: { box: "snoozed" } }],
  },
  { group: "Équipe", id: "agents", label: "Agents", icon: "users", what: "Qui ils sont, ce qu’ils savent faire et ce qu’ils ont fait.", list: "agents", create: ["agent-create"], sheet: "agent", filters: [archived], tabs: [{ id: "resume", label: "Résumé", read: "agent" }, { id: "competences", label: "Compétences", read: "agent-skills" }, { id: "executions", label: "Exécutions", read: "agent-runs" }, { id: "mcp", label: "Serveurs MCP", read: "agent-mcp" }] },
  { group: "Équipe", id: "equipes", label: "Équipes", icon: "users-round", what: "Des agents qui se partagent le travail sous un chef.", list: "squads", create: ["squad-create"], tabs: [{ id: "resume", label: "Résumé", read: "squad" }, { id: "membres", label: "Membres", read: "squad-members" }] },
  { group: "Équipe", id: "competences", label: "Compétences", icon: "book-open", what: "Les savoir-faire que tu donnes aux agents.", list: "skills", search: "Chercher une compétence…", create: ["skill-create", "skill-import"], filters: [{ name: "source", label: "Où chercher", options: [["", "Mes compétences"], ["public", "Compétences publiques"]] }], tabs: [{ id: "resume", label: "Contenu", read: "skill" }, { id: "fichiers", label: "Fichiers", read: "skill-files" }, { id: "etiquettes", label: "Étiquettes", read: "skill-labels" }] },
  { group: "Équipe", id: "machines", label: "Machines", icon: "laptop", what: "Les ordinateurs et les moteurs qui font tourner les agents.", list: "machines", tabs: [{ id: "resume", label: "Résumé", read: "machine" }, { id: "consommation", label: "Consommation", read: "machine-usage" }, { id: "activite", label: "Activité", read: "machine-activity" }] },
  { group: "Automatismes", id: "planifiees", label: "Tâches planifiées", icon: "alarm-clock", what: "Le travail qui se lance seul, à heure fixe ou sur un appel.", list: "schedules", create: ["new-schedule", "schedule-create"], sheet: "schedule", filters: [{ name: "status", label: "État", options: [["", "Toutes"], ["active", "Actives"], ["paused", "En pause"]] }], tabs: [{ id: "resume", label: "Résumé", read: "schedule" }, { id: "declencheurs", label: "Déclencheurs", read: "schedule-triggers" }, { id: "executions", label: "Exécutions", read: "schedule-runs" }, { id: "livraisons", label: "Livraisons", read: "schedule-deliveries" }] },
  { group: "Automatismes", id: "rapides", label: "Actions rapides", icon: "zap", what: "Des consignes prêtes, à lancer sur un ticket.", list: "quick", create: ["quick-create"], filters: [{ ...archived, options: [["", "Actives"], ["true", "Archivées"]] }], tabs: [{ id: "resume", label: "Résumé", read: "quick-one" }] },
  { group: "Automatismes", id: "flux", label: "Flux de travail", icon: "workflow", what: "Les étapes d’un ticket et qui prend le relais.", list: "workflows", create: ["workflow-create"], tabs: [{ id: "resume", label: "Étapes", read: "workflow" }] },
  {
    group: "Automatismes", id: "reveils", label: "Réveils", icon: "hourglass", what: "Les agents qui vont revenir d’eux-mêmes sur un ticket.",
    pages: [{ id: "avenir", label: "À venir", icon: "alarm-clock", read: "wakeups-active", fresh: true }, { id: "arretes", label: "Arrêtés", icon: "pause", read: "wakeups-stopped", fresh: true }],
  },
  { group: "Contenu", id: "documents", label: "Documents", icon: "file-text", what: "Les textes partagés avec les agents.", list: "docs", search: "Chercher dans les documents…", create: ["doc-create", "folder-create"], filters: [{ name: "scope", label: "Visibles par", options: [["", "Tous"], ["workspace", "Tout l’espace de travail"], ["private", "Moi seulement"]] }], tabs: [{ id: "resume", label: "Contenu", read: "doc" }, { id: "historique", label: "Historique", read: "doc-history" }, { id: "commentaires", label: "Commentaires", read: "doc-comments" }] },
  { group: "Contenu", id: "depots", label: "Dépôts", icon: "git-branch", what: "Le code que les agents peuvent récupérer.", list: "repos", create: ["repo-add"] },
  { group: "Réglages", id: "statuts", label: "Statuts", icon: "circle-dot", what: "Les états par lesquels passe un ticket.", list: "statuses", create: ["status-create"], filters: [archived] },
  { group: "Réglages", id: "etiquettes", label: "Étiquettes", icon: "tag", what: "Des mots-clés de couleur pour classer.", list: "labels", create: ["label-create"], filters: [{ name: "kind", label: "Pour", options: [["", "Les tickets"], ["skill", "Les compétences"]] }] },
  { group: "Réglages", id: "proprietes", label: "Propriétés", icon: "sliders-horizontal", what: "Des champs en plus sur les tickets.", list: "properties", create: ["property-create"], filters: [{ ...archived, options: [["", "Actives"], ["true", "Archivées"]] }] },
  {
    group: "Réglages", id: "espace", label: "Espace de travail", icon: "building-2", what: "Les informations communes et les personnes.",
    pages: [{ id: "infos", label: "Informations", icon: "building-2", read: "workspace" }, { id: "membres", label: "Membres", icon: "users-round", read: "members" }, { id: "mcp", label: "Serveurs MCP partagés", icon: "wrench", read: "mcp-library" }, { id: "profil", label: "Mon profil", icon: "user", read: "profile" }],
  },
  { group: "Réglages", id: "terminal", label: "À faire dans le terminal", icon: "terminal", what: "Ce que ce bureau ne fait pas, et pourquoi.", terminal: true },
  { group: "Réglages", id: "ailleurs", label: "Seulement dans Multica", icon: "external-link", what: "Ce que Multica ne propose que sur son propre site.", web: true },
];

/** Ce qui reste hors de l'interface, avec la raison. */
export const TERMINAL = [
  { label: "Se connecter, se déconnecter, installer", commands: ["multica login", "multica auth", "multica setup"], why: "Ces commandes manipulent la clé de ton compte. Elle ne doit pas passer par une page web." },
  { label: "Régler et mettre à jour Multica", commands: ["multica config", "multica update", "multica runtime update"], why: "Elles changent le programme installé sur la machine, et une mise à jour coupe les agents en cours." },
  { label: "Démarrer ou arrêter les agents d’une machine", commands: ["multica daemon start", "multica daemon stop", "multica daemon restart", "multica daemon status", "multica daemon logs", "multica daemon autostart"], why: "Arrêter ce service coupe tous les agents de la machine, et ce bureau ne pourrait plus le relancer." },
  { label: "Place prise sur le disque", commands: ["multica daemon disk-usage", "multica daemon gc", "multica daemon ensure-lark-cli"], why: "Elles parcourent, nettoient ou installent des fichiers sur l’ordinateur où elles sont tapées." },
  { label: "Créer un espace de travail ou en changer", commands: ["multica workspace create", "multica workspace switch"], why: "Ce bureau montre un seul espace de travail. En changer ferait basculer aussi tes autres outils." },
  { label: "Clés secrètes des agents", commands: ["multica agent env", "multica workspace mcp add", "multica autopilot trigger-add --kind webhook"], why: "Variables, configurations MCP et adresses de webhook contiennent des mots de passe. Elles ne s’affichent ni ne s’écrivent ici." },
  { label: "Brancher Multica dans un autre outil", commands: ["multica mcp"], why: "Cette commande est lancée par Codex, Claude Code ou Cursor, qui lui parlent directement. Elle emploie la clé de ton compte." },
  { label: "Dossiers et profils de la machine", commands: ["multica repo checkout", "multica environment", "multica runtime profile"], why: "Elles agissent sur les fichiers et les programmes de l’ordinateur où elles sont tapées." },
  { label: "Fichiers et portraits", commands: ["multica attachment", "multica agent avatar"], why: "Elles envoient ou reçoivent un fichier de ton disque. La fiche d’un ticket sait déjà joindre et télécharger ; le portrait d’un agent se change dans Multica." },
  { label: "Réservé aux agents", commands: ["multica chat", "multica issue question ask", "multica squad activity", "multica project checkin-silent", "multica project checkin silent", "multica issue wakeup checkin", "multica app"], why: "Un agent s’en sert pendant son travail. Tapées par toi, elles n’ont pas d’effet utile." },
];

/** Ce que Multica ne propose que sur son site : aucune commande n'existe pour le faire d'ici. */
export const WEB = [
  { label: "Notifications", what: "Choisir ce qui te prévient, par e-mail ou dans le navigateur." },
  { label: "Ton compte", what: "Changer ton nom, ton portrait ou ta langue, sécuriser la connexion, supprimer le compte." },
  { label: "Clés d’accès", what: "Créer ou annuler une clé qui permet à un programme d’agir à ta place." },
  { label: "Apparence", what: "Thème, raccourcis clavier et éléments épinglés dans le menu de Multica." },
  { label: "Services reliés", what: "Brancher GitHub, Slack, Telegram ou une autre messagerie, et gérer les extensions." },
  { label: "Membres et droits", what: "Changer un rôle, retirer un membre, quitter ou supprimer l’espace de travail." },
  { label: "Abonnement", what: "Offre, sièges et factures." },
  { label: "Discussions", what: "Ranger ou supprimer tes conversations avec les agents. Pour leur parler d’ici, sans ticket, utilise « Discuter »." },
  { label: "Documents", what: "Supprimer un document, ouvrir une discussion sur un passage, la résoudre." },
];
