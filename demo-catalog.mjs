// Données fictives de la vue « Multica » en mode démonstration. Rien ici ne vient d'un vrai
// espace de travail. Les commandes déjà simulées par demo.mjs n'y figurent pas.
import { departures } from "./demo-dates.mjs";

const uid = (n, p) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ago = (h) => new Date(Date.now() - h * 3_600_000).toISOString();
/** Le commentaire qui porte la question à choix de la boîte de réception. */
export const ASKED = "d0000000-0000-4000-8000-000000004900";
/** La conversation de l'agent chef de projet (demo-chats.mjs). */
export const LEAD_TALK = uid(1, "4");
const PEOPLE = [["Camille Exemple", "owner"], ["Alice Démo", "admin"], ["Hugo Test", "member"]];

export function createDemoCatalog({ agents, issues }) {
  const person = (i) => ({ id: uid(700 + i, "7"), user_id: uid(710 + i, "7"), name: PEOPLE[i][0], role: PEOPLE[i][1], email: `personne${i}@exemple.test`, created_at: ago(2400 - i * 300) });
  const members = PEOPLE.map((_, i) => person(i));
  const me = members[0];

  const labels = [["Site web", "#2f7d50"], ["Urgent", "#b2432d"], ["Rédaction", "#8a6d1f"], ["À relire", "#59625d"]].map(([name, color], i) => ({ id: uid(500 + i, "5"), name, color, description: i ? "" : "Tout ce qui touche au site public.", resource_type: "issue", usage_count: 9 - i * 2, created_at: ago(900) }));
  const skillLabels = [{ id: uid(520, "5"), name: "Marketing", color: "#8a6d1f", description: "", resource_type: "skill", usage_count: 2, created_at: ago(700) }];

  const steps = [
    { status_key: "todo", instructions: "Lire le ticket et poser les questions qui bloquent.", handler: { type: "none" }, next_status_key: "in_progress" },
    { status_key: "in_progress", instructions: "Faire le travail, puis résumer ce qui a changé.", handler: { type: "agent", id: agents[4].id }, next_status_key: "relecture" },
    { status_key: "relecture", instructions: "Relire avec un œil neuf. Renvoyer si un point manque.", handler: { type: "agent", id: agents[9].id }, next_status_key: "done", back_status_key: "in_progress" },
    { status_key: "done", instructions: "", handler: { type: "none" } },
  ];
  // Le premier projet a un agent chef, qui fait un point toutes les quatre heures.
  const lead = (i) => (i ? { lead_agent_id: null, checkin_enabled: false } : {
    lead_agent_id: agents[0].id, chat_session_id: LEAD_TALK, checkin_enabled: true, checkin_interval_seconds: 14_400, checkin_quiet_hours: { enabled: true, start: "22:00", end: "08:00", timezone: "Europe/Paris" }, checkin_next_at: ago(-2), checkin_last_checked_at: ago(2),
  });
  const projects = [["Refonte du site", "in_progress", 65], ["Campagne d’été", "in_progress", 35], ["Rangement des archives", "paused", 10], ["Guide des adhérents", "completed", 100]].map(([title, status, percent], i) => ({
    id: uid(600 + i, "6"), title, status, description: `Projet de démonstration : ${title.toLowerCase()}.\n\n- Un responsable\n- Des tickets courts\n- Un point chaque lundi`, icon: ["🌿", "", "📦", ""][i], priority: "medium", visibility: i === 2 ? "private" : "workspace", lead_type: i % 2 ? "member" : "agent", lead_id: i % 2 ? me.user_id : agents[i * 3].id, ...lead(i),
    issue_count: 20, done_count: percent / 5, resource_count: 1, start_date: null, due_date: i === 1 ? ago(-900) : null, archived_at: null, created_at: ago(1200 - i * 90), updated_at: ago(i * 7 + 1), last_activity_at: ago(i * 7 + 1), workflow_id: uid(i === 2 ? 801 : 800, "8"),
    progress: { percent, scope: 20, completed: percent / 5, started: percent === 100 ? 0 : 3, unstarted: percent === 100 ? 0 : 17 - percent / 5, cancelled: 0, unit: "issues" },
  }));
  const projectOf = (i) => projects[issues.indexOf(i) % 3];
  const full = (i) => ({ ...i, project_id: projectOf(i)?.id ?? null, creator_type: "member", creator_id: me.user_id, blocked_by: i.status === "blocked" ? [{ id: issues[2].id, identifier: issues[2].identifier, title: issues[2].title, status: issues[2].status }] : [], description_revision: 3, parent_issue_id: null, labels: labels.slice(0, 2) });
  const activity = issues.slice(0, 9).map((i, k) => ({ id: uid(1000 + k, "d"), action: ["status_changed", "assignee_changed", "created", "label_added"][k % 4], actor_type: k % 3 ? "agent" : "member", actor_id: k % 3 ? agents[k].id : me.user_id, created_at: ago(k * 3 + 1), details: k % 4 ? {} : { from: "todo", to: i.status }, issue_id: i.id, issue_identifier: i.identifier, issue_title: i.title, issue_status: i.status }));
  const history = Array.from({ length: 8 }, (_, w) => ({ date: ago((7 - w) * 168), completed: w * 2 - (w > 5 ? 1 : 0), started: 3, scope: 12 + w }));
  const progress = (p) => ({
    progress: p.progress, history, forecast: { weekly_velocity: 2.4, completion_date: ago(-500) },
    by_assignee: agents.slice(0, 4).map((a, i) => ({ assignee_type: "agent", assignee_id: a.id, scope: 6 - i, completed: Math.max(0, 5 - i * 2), started: 1 })),
    by_label: labels.map((l, i) => ({ label_id: l.id, scope: 7 - i, completed: 4 - i, started: 1 })),
  });

  const squads = [["Rédaction", 0, [1, 2, 27]], ["Technique", 12, [4, 9, 20]]].map(([name, lead, others], i) => ({
    id: uid(650 + i, "6"), name, description: i ? "Répare, automatise et relit le code." : "Écrit, relit et publie.", instructions: "Le chef lit le ticket, choisit une seule personne et lui dit quoi rendre.\n\nPersonne ne travaille à deux sur le même texte.", handoff_mode: i ? "direct" : "leader", leader_id: agents[lead].id, archived_at: null, created_at: ago(1500), member_count: others.length + 1,
    list: [lead, ...others].filter((n) => agents[n]).map((n, k) => ({ id: uid(660 + i * 10 + k, "6"), squad_id: uid(650 + i, "6"), member_type: "agent", member_id: agents[n].id, role: k ? ["relecture", "mise en page", "recherche"][k - 1] : "leader", created_at: ago(1500) })),
  }));

  const skills = [["compte-rendu", "Résume une réunion en décisions et actions."], ["revue-de-code", "Relit une modification avant publication."], ["ton-de-la-maison", "Les règles d’écriture de l’association."], ["tableau-de-suivi", "Met à jour le tableau partagé."]].map(([name, description], i) => ({
    id: uid(850 + i, "8"), name, description, content: `# ${name}\n\n## Quand s’en servir\n\n${description}\n\n## Étapes\n\n1. Lire la demande en entier.\n2. Noter ce qui manque.\n3. Rendre un texte court.\n\n\`\`\`\nDécision : …\nQui : …\nPour quand : …\n\`\`\``, revision: 2 + i, visibility: "workspace", labels: [], created_at: ago(800), updated_at: ago(30 + i * 20),
    files: i === 0 ? [{ id: uid(870, "8"), path: "exemples/reunion.md", content: "# Exemple\n\nRéunion fictive du lundi.", size: 38 }] : [],
  }));

  const docs = [["Règles d’écriture", null], ["Accueil des nouveaux", uid(900, "9")], ["Calendrier des publications", uid(900, "9")]].map(([title, folder_id], i) => ({
    id: uid(910 + i, "9"), title, folder_id, visibility: "workspace", revision: 4, version_count: 3, content: `# ${title}\n\nTexte de démonstration.\n\n## À retenir\n\n- Des phrases courtes\n- **Une idée** par paragraphe\n- Pas de jargon`, created_by_type: "member", created_by_id: me.user_id, updated_by_type: "agent", updated_by_id: agents[1].id, created_at: ago(700), updated_at: ago(12 + i * 40),
  }));
  docs.push({ ...docs[0], id: uid(913, "9"), title: "Mes brouillons", visibility: "private", content: "# Mes brouillons\n\nVisible par une seule personne." });
  const folders = [{ id: uid(900, "9"), title: "Vie de l’équipe", parent_id: null, visibility: "workspace" }, { id: uid(901, "9"), title: "Archives", parent_id: uid(900, "9"), visibility: "workspace" }];

  const quick = [["Relire", 9, "Relis ce ticket et liste ce qui manque avant de le terminer."], ["Résumer", 0, "Résume ce ticket en cinq lignes, sans jargon."], ["Traduire", 5, "Traduis le dernier commentaire en anglais."]].map(([name, a, prompt], i) => ({ id: uid(750 + i, "7"), name, prompt, description: i ? "" : "Un deuxième regard avant de clore.", assignee_type: "agent", assignee_id: agents[a].id, visibility: i ? "private" : "public", status: i === 2 ? "archived" : "active", use_count: 12 - i * 4, last_used_at: ago(20 + i), created_at: ago(600) }));

  const views = [["En attente de relecture", ["relecture", "in_review"]], ["Bloqués", ["blocked"]], ["À faire cette semaine", ["todo"]]].map(([name, statusFilters], i) => ({ id: uid(770 + i, "7"), name, query: { statusFilters }, display: { viewMode: i ? "list" : "board", grouping: "status", sortBy: "priority", sortDirection: "desc" }, scope_type: "workspace", visibility: i === 2 ? "private" : "workspace", revision: 1, created_at: ago(400) }));

  const workflows = [{ id: uid(800, "8"), name: "Rédaction", description: "Du brouillon à la publication, avec une relecture.", is_default: true, project_ids: [projects[0].id, projects[1].id], steps, created_at: ago(1500) }, { id: uid(801, "8"), name: "Direct", description: "Sans relecture, pour les petites tâches.", is_default: false, project_ids: [projects[2].id], steps: [steps[0], steps[3]], created_at: ago(900) }];

  const system = [["backlog", "Backlog", "#8b948f"], ["todo", "Todo", "#8b948f"], ["in_progress", "In Progress", "#2f7d50"], ["in_review", "In Review", "#8a6d1f"], ["blocked", "Blocked", "#b2432d"], ["done", "Done", "#1f5a42"], ["cancelled", "Cancelled", "#bcc2be"]];
  // Des noms anglais, comme Multica les garde : le bureau les traduit d’après la clé.
  // Même ordre que Multica : les statuts ajoutés viennent avant « Terminé » et « Annulé ».
  const base = system.map(([key, name, color], i) => ({ id: uid(540 + i, "5"), key, name, category: key, color, is_system: true, description: "", archived_at: null }));
  const custom = [["relecture", "Relecture", "#8a6d1f", "Un autre agent relit avant de terminer.", "three_quarters"], ["decision", "Décision à prendre", "#9a5b1c", "Un agent attend ta réponse.", "half"]]
    .map(([key, name, color, description, icon], i) => ({ id: uid(550 + i, "5"), key, name, category: "in_progress", color, icon, position: i + 1, is_system: false, description, archived_at: null }));
  const statuses = [...base.slice(0, 5), ...custom, ...base.slice(5)];

  const properties = [
    { id: uid(560, "5"), name: "Canal", type: "select", icon: "tag", description: "Où le contenu est publié.", archived: false, usage_count: 7, config: { options: [{ id: "a", name: "Site", color: "#2f7d50" }, { id: "b", name: "Lettre", color: "#8a6d1f" }] } },
    { id: uid(561, "5"), name: "Lien du brouillon", type: "url", description: "", archived: false, usage_count: 3, config: { options: null } },
  ];

  const inbox = [["agent_question", "Deux chiffres diffèrent selon les sources : 12 % ou 14 % de visiteurs en plus. Lequel je publie ?\n\nJe conseille 12 % : c’est celui de l’office du tourisme.", 3], ["new_comment", "Le rapport est prêt, je l’ai joint au ticket.", 6], ["task_failed", "L’outil n’a pas répondu à temps.", 5], ["mentioned", "@Camille, peux-tu valider le titre ?", 7]].map(([type, summary, n], i) => ({ id: uid(950 + i, "9"), type, title: issues[n].title, summary, issue_id: issues[n].id, issue_identifier: issues[n].identifier, ...(i ? {} : { comment_id: ASKED }), actor_type: "agent", actor_id: agents[n].id, actor: agents[n].name, read: i > 1, created_at: ago(i * 5 + 1) }));

  /** « 1d » ou une date : Multica rend toujours une date. */
  const untilOf = (v) => {
    const hours = { "30m": 0.5, "3h": 3, "1d": 24, "1w": 168 }[v];
    return hours ? ago(-hours) : v;
  };
  const wasRead = new Map(inbox.map((n) => [n.id, n.read]));
  const wakeUp = () => inbox.filter((n) => n.touched && (Date.now() - n.touched > 15 * 60_000 || Date.parse(n.until ?? NaN) <= Date.now())).forEach((n) => Object.assign(n, { box: undefined, until: undefined, touched: 0, read: wasRead.get(n.id) }));

  const comments = (issue) => [
    { id: uid(1100, "d"), type: "comment", author_type: "member", author_id: me.user_id, content: "Commence par le résumé, puis la liste des **actions**.", created_at: ago(9), revision: 1, pinned_at: ago(8), parent_id: null },
    { id: uid(1101, "d"), type: "comment", author_type: "agent", author_id: issue?.assignee_id ?? agents[0].id, content: "Compris. Voici le plan :\n\n1. Relire les notes\n2. Écrire le résumé\n3. Te poser une question si un point manque", created_at: ago(7), revision: 1, parent_id: uid(1100, "d") },
    { id: uid(1102, "d"), type: "comment", author_type: "member", author_id: members[1].user_id, content: "Le titre me va.", created_at: ago(3), revision: 1, resolved_at: ago(2), parent_id: null },
  ];
  const mcp = [{ id: uid(980, "9"), name: "recherche-documentaire", transport: "http" }, { id: uid(981, "9"), name: "calendrier-partage", transport: "http" }];
  const found = [["relecture-bienveillante", "Relit un texte et propose des tournures plus simples.", 1240], ["notes-de-reunion", "Range des notes en décisions, actions et questions.", 860]].map(([name, description, install_count]) => ({ name, description, source: "exemple.test", repo: "exemple/competences", url: `https://exemple.test/competences/${name}`, install_count, github_stars: Math.round(install_count / 9) }));
  const wake = (n, kind, more) => ({ id: uid(990 + n, "9"), agent_id: agents[2].id, agent_name: agents[2].name, kind, mode: "once", enabled: true, fire_count: 0, next_fire_at: null, ...more });
  const wakeups = [
    wake(0, "every", { mode: "continuous", interval_seconds: 7200, instruction: "Vérifie si la réponse est arrivée.", fire_count: 3, next_fire_at: ago(-2), max_fires: 20, expiry_seconds: 259_200 }),
    wake(1, "cron", { mode: "continuous", cron_expression: "0 9 * * 1-5", timezone: "Europe/Paris", instruction: "Fais le point de la veille.", next_fire_at: ago(-14) }),
    wake(2, "event", { mode: "continuous", event_types: ["comment.created", "task.failed"], filter_actor_type: "member", filter_actor_id: me.user_id, instruction: "Réponds au commentaire.", on_timeout: "end" }),
    wake(3, "event", { condition: { type: "issue_field", field: "status", value: "done" }, event_types: ["issue.status_changed"], instruction: "Préviens l’équipe que c’est fini." }),
    wake(4, "at", { enabled: false, disabled_at: ago(20), instruction: "Relance la personne qui devait relire.", fire_count: 1 }),
    wake(5, "every", { mode: "continuous", interval_seconds: 1800, enabled: false, paused_reason: "max_fires", instruction: "Regarde si la page est en ligne.", fire_count: 20, max_fires: 20 }),
  ];
  /** Les prochains départs se comptent à partir de maintenant, même si la démonstration tourne depuis des jours. */
  const plan = () => {
    const every = (hours) => new Date((Math.floor(Date.now() / (hours * 3_600_000)) + 1) * hours * 3_600_000).toISOString();
    projects[0].checkin_next_at = every(4), projects[0].checkin_last_checked_at = new Date(Date.parse(every(4)) - 4 * 3_600_000).toISOString();
    wakeups[0].next_fire_at = every(2), wakeups[1].next_fire_at = new Date(departures({ h: 9, days: [1, 2, 3, 4, 5] }, Date.now())[0]).toISOString();
  };
  const wakesOf = (i) => ({ 0: [4], 1: [0, 1], 2: [2], 3: [3], 5: [5], 9: [4] })[issues.indexOf(i)]?.map((n) => wakeups[n]) ?? [];
  const byId = (list, v) => list.find((x) => x.id === v);
  const flag = (args, name) => args.find((x) => String(x).startsWith(`${name}=`))?.slice(name.length + 1);
  const missing = () => {
    throw Object.assign(new Error("Introuvable dans la démonstration."), { status: 404, stderr: "" });
  };
  const got = (x) => x ?? missing();

  /** Réponse simulée, ou undefined si la commande n'est pas pour ce module. */
  return Object.assign(function answer(args) {
    const [a, b, c, d] = args;
    plan();
    const two = `${a} ${b}`;
    const three = `${two} ${c}`;
    const issue = issues.find((i) => i.id === c || i.identifier === c);
    switch (two) {
      case "workspace get": return { id: uid(1, "f"), name: "Atelier Démo", issue_prefix: "DEMO", description: "Un espace de travail inventé pour la démonstration.", context: "Nous écrivons en français simple.\n\nChaque ticket se termine par un résumé de trois lignes.", feature_flags: { multica_v1: true }, settings: { github_auto_link_prs_enabled: true }, repos: [{}, {}], created_at: ago(2400) };
      case "user profile": return c === "get" ? { ...me, language: "fr", timezone: "Europe/Paris", github_login: null, profile_description: "Je coordonne l’équipe. Je préfère les réponses courtes." } : undefined;
      case "project list": return args.includes("--archived") ? [] : projects.filter((p) => (!flag(args, "--status") || p.status === flag(args, "--status")) && p.title.toLowerCase().includes((flag(args, "--search") ?? "").toLowerCase()));
      case "project get": return got(byId(projects, c));
      case "project overview": return { project: got(byId(projects, c)), progress: progress(byId(projects, c)), activity };
      case "project progress": return progress(got(byId(projects, c)));
      case "project activity": return { entries: activity, next_cursor: null };
      case "squad list": return squads.map(({ list, ...s }) => s);
      case "squad get": { const { list, ...s } = got(byId(squads, c)); return s; }
      case "squad briefs": { const s = got(byId(squads, c)); return { handoff_mode: s.handoff_mode, briefs: s.list.map((m, k) => ({ member_id: m.member_id, member_type: "agent", is_leader: !k, brief: k ? "À appeler pour un travail court et précis." : "Répartit le travail et vérifie le résultat." })) }; }
      case "quick-action list": return args.includes("--include-archived") ? quick : quick.filter((q) => q.status === "active");
      case "quick-action get": return got(byId(quick, c));
      case "doc list": { const seen = (x) => !flag(args, "--scope") || x.visibility === flag(args, "--scope"); return { docs: docs.filter(seen), folders: folders.filter(seen) }; }
      case "doc search": { const q = String(args.at(-1)).toLowerCase(); return docs.filter((x) => `${x.title} ${x.content}`.toLowerCase().includes(q)).map((x) => (x.title.toLowerCase().includes(q) ? x : { ...x, match_source: "content", matched_snippet: x.content.slice(Math.max(0, x.content.toLowerCase().indexOf(q) - 40)).slice(0, 120) })); }
      case "doc get": return got(byId(docs, c));
      case "doc history": return flag(args, "--version") ? { ...got(byId(docs, c)), number: Number(flag(args, "--version")) } : [3, 2, 1].map((number) => ({ number, title: byId(docs, c)?.title, message: ["Correction de fautes", "Ajout de la liste", "Première version"][3 - number], author_type: number === 3 ? "agent" : "member", author_id: number === 3 ? agents[1].id : me.user_id, created_at: ago((4 - number) * 24) }));
      case "view list": return views;
      case "view get": return got(byId(views, c));
      case "view issues": { const v = got(byId(views, c)); const list = issues.filter((i) => v.query.statusFilters.includes(i.status)).map(full); return { issues: list, total: list.length, next_cursor: null }; }
      case "workflow list": return workflows;
      case "workflow get": return got(byId(workflows, c));
      case "label list": return flag(args, "--resource-type") === "skill" ? skillLabels : labels;
      case "label get": return got(byId([...labels, ...skillLabels], c));
      case "property list": return properties;
      case "skill list": return skills.map(({ content, files, ...s }) => s);
      case "skill get": return got(byId(skills, c));
      case "skill search": { const q = String(args.at(-1)).toLowerCase().split(/\s+/); return found.filter((x) => q.some((w) => `${x.name} ${x.description}`.toLowerCase().includes(w))); }
      case "repo list": return [{ url: "https://github.com/exemple/site-web", description: "Le site public." }, { url: "https://github.com/exemple/outils", description: "Les petits scripts de l’équipe.", sparse_paths: ["scripts", "docs"] }];
      case "runtime usage": return Array.from({ length: 12 }, (_, k) => ({ date: ago((k + 1) * 24).slice(0, 10), model: k % 3 ? "modele-rapide" : "modele-precis", provider: "demo", input_tokens: 90_000 + k * 7000, output_tokens: 8000 + k * 400, cache_read_tokens: 600_000 - k * 30_000, cache_write_tokens: 40_000 }));
      case "runtime activity": return Array.from({ length: 24 }, (_, hour) => ({ hour, count: hour < 6 ? 1 : Math.round(8 + 6 * Math.sin(hour / 3)) }));
      case "inbox list": {
        wakeUp();
        if (args.includes("--snoozed")) return inbox.filter((n) => n.box === "snoozed").map((n) => ({ id: n.id, issue_id: n.issue_id, issue_identifier: n.issue_identifier, title: n.title, snoozed_until: n.until, updates: 0 }));
        const box = args.includes("--archived") ? "archived" : undefined;
        const type = flag(args, "--type"), on = flag(args, "--issue"), project = flag(args, "--project");
        const days = { "1d": 1, "1w": 7, "4w": 28 }[flag(args, "--since")];
        return inbox.filter((n) => n.box === box && (!project || projectOf(issues.find((i) => i.id === n.issue_id))?.id === project) && (!days || Date.parse(n.created_at) > Date.now() - days * 86_400_000) && (!type || n.type === type) && (!on || n.issue_id === on || n.issue_identifier === on) && (!args.includes("--unread") || !n.read));
      }
      // La boîte de réception de la démonstration se range pour de vrai, en mémoire, et se remplit de nouveau toute seule.
      case "inbox read": case "inbox unread": case "inbox archive": case "inbox unarchive": case "inbox snooze": case "inbox unsnooze": {
        const hits = inbox.filter((n) => args.includes(n.id));
        if (!hits.length) return undefined;
        for (const n of hits) {
          if (b === "read" || b === "unread") n.read = b === "read";
          else Object.assign(n, { box: { archive: "archived", snooze: "snoozed" }[b], until: untilOf(flag(args, "--until")) });
          n.touched = Date.now();
        }
        return { action: b, count: hits.length };
      }
      case "agent get": { const g = got(byId(agents, c)); const i = agents.indexOf(g); return { ...g, status: "idle", model: i % 3 ? "" : "modele-precis", instructions: `# Ton rôle\n\n${g.description}\n\n## Règles\n\n- Pose une question si une information manque\n- Termine par un résumé court`, max_concurrent_tasks: 2 + (i % 3), permission_mode: i % 3 === 2 ? "private" : "public_to", invocation_targets: i % 3 === 2 ? [] : i % 3 ? [{ target_type: "member", target_id: members[1].user_id }] : [{ target_type: "workspace" }], thinking_level: i % 2 ? "" : "high", service_tier: "", custom_args: i % 5 ? [] : ["--verbose"], runtime_config: {}, conversation_starters: i ? [] : [{ label: "Prépare la réunion", prompt: "Prépare l’ordre du jour de la réunion de lundi." }], custom_env_key_count: i % 4, has_custom_env: i % 4 > 0, created_at: ago(1800 - i * 10), skills: skills.slice(0, 1 + (i % 3)) }; }
      case "agent skills": return c === "list" ? skills.slice(0, 1 + (agents.findIndex((x) => x.id === d) % 3)).map((s) => ({ ...s, enabled: true })) : undefined;
      case "agent mcp": return c === "list" ? [{ ...mcp[0], enabled: true }] : undefined;
      case "autopilot deliveries": return { deliveries: [], total: 0 };
      case "issue search": {
        if (!args.includes("--")) return undefined;
        const q = String(args.at(-1)).toLowerCase();
        // Comme Multica : les titres d'abord, puis les commentaires, avec un extrait.
        const said = (i) => inbox.find((n) => n.issue_id === i.id && n.summary.toLowerCase().includes(q));
        const named = issues.filter((i) => `${i.identifier} ${i.title}`.toLowerCase().includes(q));
        return { issues: [...named.map((i) => ({ ...full(i), match_source: "title" })), ...issues.filter((i) => !named.includes(i) && said(i)).map((i) => ({ ...full(i), match_source: "comment", matched_comment_snippet: said(i).summary.slice(0, 120) }))] };
      }
      case "issue children": return { total: 2, stages: [], unstaged: issues.filter((i) => i !== issue).slice(3, 5).map(full) };
      case "issue-status list": return statuses;
      default:
    }
    switch (three) {
      case "project resource list": return [{ id: uid(690, "6"), label: "Site web", resource_type: "github_repo", resource_ref: { url: "https://github.com/exemple/site-web", default_branch_hint: "main" } }, { id: uid(691, "6"), label: "Images du site", resource_type: "local_directory", resource_ref: { local_path: "/home/exemple/images", daemon_id: "machine-demo", execution_mode: "in_place" } }];
      case "project member list": return { members: members.map((m, k) => ({ user_id: m.user_id, name: m.name, role: k ? "member" : "manager" })), total: 3 };
      case "project workflow get": return { project_id: d, uses_default: d !== projects[2].id, workflow: workflows[d === projects[2].id ? 1 : 0] };
      case "squad member list": return got(byId(squads, d)).list;
      case "workspace member list": return members;
      case "workspace mcp list": return mcp;
      case "doc folder list": return folders.filter((x) => !flag(args, "--scope") || x.visibility === flag(args, "--scope"));
      case "doc comment list": return d === docs[0].id ? comments() : [];
      case "skill files list": return got(byId(skills, d)).files;
      case "skill label list": return d === skills[0].id ? skillLabels : [];
      case "runtime profile list": return [];
      case "issue label list": return labels.slice(0, 2);
      case "issue property list": return [{ property_id: properties[0].id, name: "Canal", type: "select", value: "a", display: "Site" }];
      case "issue metadata list": return { origine: "formulaire du site", version: 2 };
      case "issue subscriber list": return [{ user_type: "member", user_id: me.user_id, reason: "creator", created_at: ago(50) }, { user_type: "agent", user_id: agents[2].id, reason: "assignee", created_at: ago(49) }];
      case "issue wakeup list": return wakesOf(issues.find((i) => i.id === d || i.identifier === d));
      case "project checkin get": return { status: "reported", manual: false, at: projects[0].checkin_last_checked_at, next_at: projects[0].checkin_next_at, overdue: false, brief: "Deux tickets avancent bien. **Un seul attend ta réponse** : les horaires de la page de contact.\n\nJe te propose de fermer « Alléger les images », tout est en ligne." };
      case "issue wakeup runs": return args[4] === wakeups[0].id ? [1, 2, 3].map((n) => ({ id: uid(970 + n, "9"), status: "completed", created_at: ago(n * 2), triggers: [], commented: n === 2, checkin_note: ["Toujours rien.", "Réponse reçue, je la résume.", "Rien de neuf."][n - 1] })) : [];
      default:
    }
    if (two === "issue pull-requests" && c !== "link" && c !== "unlink") return { pull_requests: [{ id: uid(995, "9"), number: 42, title: "Corrige les liens du blog", state: "merged", url: "https://github.com/exemple/site-web/pull/42" }] };
    if (two === "issue comment" && c === "list") return comments(issues.find((i) => i.id === d));
    if (two === "issue get") return issue ? full(issue) : undefined;
    if (two === "issue list" && args.some((x) => String(x).startsWith("--fields=")) && !args.includes("--status")) {
      // La liste filtrée de la vue « Multica » (options écrites « --option=valeur »).
      const want = (i) => (!flag(args, "--status") || flag(args, "--status").split(",").includes(i.status)) && (!flag(args, "--priority") || i.priority === flag(args, "--priority")) && (!flag(args, "--project") || i.project_id === flag(args, "--project")) && (!flag(args, "--assignee-id") || i.assignee_id === flag(args, "--assignee-id"));
      const rank = { priority: (i) => ["urgent", "high", "medium", "low", "none"].indexOf(i.priority ?? "none"), due_date: (i) => i.due_date, title: (i) => i.title, created_at: (i) => i.created_at }[flag(args, "--sort")] ?? (() => null), way = flag(args, "--direction") === "desc" ? -1 : 1;
      const order = (x, y) => (x == null || y == null ? (x == null) - (y == null) : (typeof x === "string" ? x.localeCompare(y, "fr") : x - y) * way); // sans échéance : à la fin dans les deux sens
      const list = issues.map(full).filter(want).sort((x, y) => order(rank(x), rank(y)));
      return { issues: list, has_more: false, total: list.length };
    }
    return undefined;
  }, { data: [members, labels, skillLabels, projects, activity, history, squads, skills, docs, quick, views, workflows, inbox, wakeups] }); // ce qui porte des dates écrites au démarrage
}
