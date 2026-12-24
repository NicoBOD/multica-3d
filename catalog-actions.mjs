// Actions de la vue « Multica » : une ligne = une commande `multica` figée et ses champs.
// Les options viennent de `multica <commande> --help` (version 0.17.1).
//
//   fixed    : fourni par l'objet ouvert, jamais demandé à l'utilisateur
//   diff     : seuls les champs modifiés partent
//   confirm  : question posée avant d'agir
//   typed    : suppression définitive, il faut recopier le nom (vérifié aussi par le serveur)
//   json     : false si la commande n'accepte pas « --output »

import { file, many, on, opt, tail } from "./catalog-fields.mjs";

const PRIORITIES = [["none", "Sans priorité"], ["low", "Basse"], ["medium", "Moyenne"], ["high", "Haute"], ["urgent", "Urgente"]];
const PROJECT_STATUS = [["planned", "Prévu"], ["in_progress", "En cours"], ["paused", "En pause"], ["completed", "Terminé"], ["cancelled", "Annulé"]];
const SCOPE = [["workspace", "Tout l’espace de travail"], ["private", "Moi seulement"]];
const CATEGORY = [["backlog", "En réserve"], ["unstarted", "À faire"], ["started", "En cours"], ["done", "Terminé"], ["closed", "Fermé"]];
const PROPERTY_TYPE = [["text", "Texte"], ["number", "Nombre"], ["select", "Choix unique"], ["multi_select", "Choix multiples"], ["date", "Date"], ["checkbox", "Case à cocher"], ["url", "Lien"], ["actor", "Personne"], ["multi_actor", "Plusieurs personnes"], ["multi_text", "Plusieurs textes"], ["multi_url", "Plusieurs liens"]];

const fixed = (name, type = "id") => ({ name, type, required: true, fixed: true });
const text = (name, label, more = {}) => ({ name, label, type: "text", ...more });
const long = (name, label, more = {}) => ({ name, label, type: "long", ...more });
const pick = (name, label, options, more = {}) => ({ name, label, type: "enum", options, ...more });
const ref = (name, label, list, more = {}) => ({ name, label, type: "id", ref: list, ...more });
const must = { required: true };
const clear = { clearable: true };
const typed = (what, args, name = "name") => ({ what, args, pick: (r) => r?.[name] ?? r?.[Object.keys(r ?? {})[0]]?.[name] });

export const ACTIONS = {
  // ---------- tickets ----------
  "issue-create": {
    label: "Nouveau ticket", icon: "plus", tone: "primary", done: "Ticket créé.",
    hint: "Attribué à un agent et « À faire », le ticket démarre aussitôt.",
    fields: [
      text("title", "Titre", { ...must, max: 200 }), long("description", "Consignes", { max: 60_000 }),
      ref("assignee", "Responsable", "assignees"), { name: "status", label: "Statut", type: "slug", ref: "statuses", value: "todo" },
      pick("priority", "Priorité", PRIORITIES), ref("project", "Projet", "projects"),
      { name: "parent", label: "Ticket parent", type: "issue", placeholder: "ABC-123" }, { name: "due", label: "Échéance", type: "day" },
      { name: "noStart", label: "Ne pas lancer l’agent maintenant", type: "bool" },
    ],
    args: ["issue", "create", opt("--title", "title"), file("--description-file", "description", { external: true, footer: true }), opt("--assignee-id", "assignee"), opt("--status", "status"),
      opt("--priority", "priority"), opt("--project", "project"), opt("--parent", "parent"), opt("--due-date", "due"), on("--no-start", "noStart")],
  },
  "issue-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Ticket modifié.",
    fields: [fixed("id", "issue"), text("title", "Titre", { max: 200 }), pick("priority", "Priorité", PRIORITIES), ref("project", "Projet", "projects"),
      { name: "start", label: "Début", type: "day", ...clear }, { name: "due", label: "Échéance", type: "day" }, { name: "parent", label: "Ticket parent", type: "issue", placeholder: "ABC-123", ...clear }],
    args: ["issue", "update", "{id}", opt("--title", "title"), opt("--priority", "priority"), opt("--project", "project"), opt("--start-date", "start"), opt("--due-date", "due"), opt("--parent", "parent")],
  },
  "issue-describe": {
    label: "Modifier la description", icon: "file-text", done: "Description modifiée.",
    hint: "Si quelqu’un l’a changée entre-temps, Multica fusionne les deux versions.",
    fields: [fixed("id", "issue"), { name: "revision", type: "int", fixed: true }, long("description", "Description", { ...must, max: 60_000, rows: 12 })],
    args: ["issue", "update", "{id}", file("--description-file", "description", { external: true }), opt("--description-base-revision", "revision")],
  },
  "issue-status": {
    label: "Changer le statut", icon: "circle-dot", done: "Statut changé.",
    fields: [fixed("id", "issue"), { name: "status", label: "Statut", type: "slug", ref: "statuses", ...must }, { name: "noStart", label: "Ne pas lancer l’agent", type: "bool" }],
    args: ["issue", "status", "{id}", "{status}", on("--no-start", "noStart")],
  },
  "issue-assign": {
    label: "Attribuer", icon: "user-plus", done: "Responsable changé.", hint: "Un agent ou une équipe commence le travail aussitôt, sauf si tu coches la case.",
    fields: [fixed("id", "issue"), ref("to", "Responsable", "assignees", must), { name: "noStart", label: "Ne pas lancer l’agent", type: "bool" }],
    args: ["issue", "assign", "{id}", opt("--to-id", "to"), on("--no-start", "noStart")],
  },
  "issue-unassign": { label: "Retirer le responsable", icon: "user", done: "Responsable retiré.", fields: [fixed("id", "issue")], args: ["issue", "assign", "{id}", "--unassign"] },
  "issue-rerun": { label: "Relancer l’agent", icon: "repeat-2", done: "Ticket remis en file.", confirm: "Relancer le responsable sur ce ticket ?", fields: [fixed("id", "issue")], args: ["issue", "rerun", "{id}"] },
  "issue-top": { label: "Placer en haut de sa colonne", icon: "arrow-up", done: "Ticket placé en haut.", fields: [fixed("id", "issue")], args: ["issue", "reorder", "{id}", "--top"] },
  "issue-bottom": { label: "Placer en bas de sa colonne", icon: "arrow-down", done: "Ticket placé en bas.", fields: [fixed("id", "issue")], args: ["issue", "reorder", "{id}", "--bottom"] },
  "issue-duplicate": {
    label: "Marquer comme doublon", icon: "copy", done: "Ticket marqué comme doublon.", confirm: "Le ticket sera annulé et relié à l’original.",
    fields: [fixed("id", "issue"), { name: "of", label: "Ticket d’origine", type: "issue", placeholder: "ABC-123", ...must }],
    args: ["issue", "update", "{id}", opt("--duplicate-of", "of")],
  },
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
    label: "Commenter", icon: "message-circle", done: "Commentaire envoyé.", hint: "Pour réveiller un agent précis, passe plutôt par la fiche complète du ticket.",
    fields: [fixed("id", "issue"), { name: "parent", type: "id", fixed: true }, long("content", "Commentaire", must)],
    args: ["issue", "comment", "add", "{id}", file("--content-file", "content", { external: true, footer: true }), opt("--parent", "parent")],
  },
  "comment-edit": {
    label: "Modifier", icon: "pencil", done: "Commentaire modifié.",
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
    hint: "Choix : le nom de l’option. Plusieurs valeurs : sépare-les par des virgules. Date : 2026-07-13. Case : true ou false.",
    fields: [fixed("id", "issue"), ref("property", "Propriété", "properties", must), text("value", "Valeur", { ...must, max: 1000 })],
    args: ["issue", "property", "set", "{id}", opt("--name", "property"), opt("--value", "value")],
  },
  "issue-property-unset": { label: "Vider", icon: "x", done: "Propriété vidée.", fields: [fixed("id", "issue"), fixed("property")], args: ["issue", "property", "unset", "{id}", opt("--name", "property")] },
  "issue-subscriber-add": { label: "Abonner quelqu’un", icon: "user-plus", done: "Abonnement ajouté.", fields: [fixed("id", "issue"), ref("user", "Membre ou agent", "people", must)], args: ["issue", "subscriber", "add", "{id}", opt("--user-id", "user")] },
  "issue-subscriber-remove": { label: "Désabonner", icon: "x", done: "Abonnement retiré.", fields: [fixed("id", "issue"), fixed("user")], args: ["issue", "subscriber", "remove", "{id}", opt("--user-id", "user")] },
  "issue-pr-link": {
    label: "Relier une pull request", icon: "link", done: "Pull request reliée.",
    fields: [fixed("id", "issue"), { name: "url", label: "Adresse de la pull request", type: "url", placeholder: "https://github.com/…/pull/12", ...must }], args: ["issue", "pull-requests", "link", "{id}", "{url}"],
  },
  "issue-pr-unlink": { label: "Détacher", icon: "x", done: "Pull request détachée.", confirm: "Détacher cette pull request du ticket ?", fields: [fixed("id", "issue"), fixed("url", "url")], args: ["issue", "pull-requests", "unlink", "{id}", "{url}"] },
  "wakeup-once": {
    label: "Réveiller un agent plus tard", icon: "alarm-clock", done: "Réveil programmé.",
    fields: [fixed("id", "issue"), ref("agent", "Agent", "agents", must), { name: "after", label: "Dans combien de temps", type: "delay", placeholder: "30m, 2h, 24h", ...must }, long("instruction", "Consigne", { ...must, max: 8000 })],
    args: ["issue", "wakeup", "create", "{id}", "--kind=at", opt("--agent-id", "agent"), opt("--after", "after"), opt("--instruction", "instruction")],
  },
  "wakeup-every": {
    label: "Réveiller un agent régulièrement", icon: "repeat-2", done: "Réveil régulier programmé.",
    fields: [fixed("id", "issue"), ref("agent", "Agent", "agents", must), { name: "every", label: "Tous les", type: "delay", placeholder: "1h, 24h", ...must }, { name: "expires", label: "Pendant", type: "delay", placeholder: "72h", ...must }, long("instruction", "Consigne", { ...must, max: 8000 })],
    args: ["issue", "wakeup", "create", "{id}", "--kind=every", opt("--agent-id", "agent"), opt("--every", "every"), opt("--expires-in", "expires"), opt("--instruction", "instruction")],
  },
  "wakeup-trigger": { label: "Réveiller maintenant", icon: "play", done: "Agent réveillé.", confirm: "Réveiller l’agent maintenant ?", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "trigger", "{id}", "{wakeup}"] },
  "wakeup-disable": { label: "Désactiver", icon: "pause", done: "Réveil désactivé.", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "disable", "{id}", "{wakeup}"] },
  "wakeup-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Réveil supprimé.", confirm: "Supprimer ce réveil pour de bon ?", fields: [fixed("id", "issue"), fixed("wakeup")], args: ["issue", "wakeup", "delete", "{id}", "{wakeup}"] },

  // ---------- projets ----------
  "project-create": {
    label: "Nouveau projet", icon: "plus", tone: "primary", done: "Projet créé.",
    fields: [text("title", "Titre", must), long("description", "Description", { max: 20_000 }), text("lead", "Responsable", { ref: "leads" }), pick("status", "Statut", PROJECT_STATUS),
      { name: "start", label: "Début", type: "day" }, { name: "due", label: "Échéance", type: "day" }, pick("visibility", "Visible par", [["workspace", "Tout l’espace de travail"], ["private", "Ses membres seulement"]])],
    args: ["project", "create", opt("--title", "title"), opt("--description", "description"), opt("--lead", "lead"), opt("--status", "status"), opt("--start-date", "start"), opt("--due-date", "due"), opt("--visibility", "visibility")],
  },
  "project-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Projet modifié.",
    fields: [fixed("id"), text("title", "Titre"), long("description", "Description", { max: 20_000 }), text("lead", "Responsable", { ref: "leads" }), { name: "start", label: "Début", type: "day", ...clear }, { name: "due", label: "Échéance", type: "day", ...clear }],
    args: ["project", "update", "{id}", opt("--title", "title"), opt("--description", "description"), opt("--lead", "lead"), opt("--start-date", "start"), opt("--due-date", "due")],
  },
  "project-status": { label: "Changer le statut", icon: "circle-dot", done: "Statut du projet changé.", fields: [fixed("id"), pick("status", "Statut", PROJECT_STATUS, must)], args: ["project", "status", "{id}", "{status}"] },
  "project-workflow": {
    label: "Changer de flux de travail", icon: "workflow", done: "Flux de travail changé.", confirm: "Les prochains tickets du projet suivront ce flux. Multica refuse si un ticket a un statut absent du nouveau flux.",
    fields: [fixed("id"), { name: "workflow", label: "Flux de travail", type: "workflow", ref: "workflows", ...must }], args: ["project", "workflow", "set", "{id}", "{workflow}"],
  },
  "project-member-add": { label: "Ajouter un membre", icon: "user-plus", done: "Membre ajouté.", fields: [fixed("id"), ref("member", "Membre", "members", must)], args: ["project", "member", "add", "{id}", "{member}"] },
  "project-member-remove": { label: "Retirer", icon: "x", done: "Membre retiré.", confirm: "Retirer ce membre du projet ?", json: false, fields: [fixed("id"), fixed("member")], args: ["project", "member", "remove", "{id}", "{member}"] },
  "project-resource-add": {
    label: "Ajouter un dépôt", icon: "plus", done: "Ressource ajoutée.",
    fields: [fixed("id"), { name: "url", label: "Adresse du dépôt", type: "repo", placeholder: "https://github.com/…", ...must }, text("label", "Nom affiché", { max: 80 })],
    args: ["project", "resource", "add", "{id}", "--type=github_repo", opt("--url", "url"), opt("--label", "label")],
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
    fields: [text("name", "Nom", { ...must, max: 80 }), ref("runtime", "Machine", "runtimes", must), text("description", "Description", { max: 500 }), long("instructions", "Instructions"), text("model", "Modèle", { max: 100, placeholder: "Vide : celui de la machine" })],
    args: ["agent", "create", opt("--name", "name"), opt("--runtime-id", "runtime"), opt("--description", "description"), file("--instructions-file", "instructions"), opt("--model", "model")],
  },
  "agent-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Agent modifié.", hint: "Les instructions et la machine se changent dans la fiche complète, onglet « Configurer ».",
    fields: [fixed("id"), text("name", "Nom", { max: 80 }), text("description", "Description", { max: 500, ...clear }), text("model", "Modèle", { max: 100, ...clear }), { name: "max", label: "Exécutions en même temps", type: "int", min: 1, max: 50 }],
    args: ["agent", "update", "{id}", opt("--name", "name"), opt("--description", "description"), opt("--model", "model"), opt("--max-concurrent-tasks", "max")],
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
    fields: [text("name", "Nom", { ...must, max: 80 }), ref("leader", "Agent chef", "agents", must), text("description", "Description", { max: 500 }), long("instructions", "Consignes de coordination")],
    args: ["squad", "create", opt("--name", "name"), opt("--leader", "leader"), opt("--description", "description"), file("--instructions-file", "instructions")],
  },
  "squad-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Équipe modifiée.",
    fields: [fixed("id"), text("name", "Nom", { max: 80 }), ref("leader", "Agent chef", "agents"), pick("handoff", "Passage de relais", [["leader", "Par le chef"], ["direct", "Directement entre membres"]]), text("description", "Description", { max: 500 }), long("instructions", "Consignes de coordination", { rows: 10 })],
    args: ["squad", "update", "{id}", opt("--name", "name"), opt("--leader", "leader"), opt("--handoff-mode", "handoff"), opt("--description", "description"), file("--instructions-file", "instructions")],
  },
  "squad-agent-add": { label: "Ajouter un agent", icon: "user-plus", done: "Agent ajouté à l’équipe.", fields: [fixed("id"), ref("member", "Agent", "agents", must), text("role", "Rôle", { max: 80 })], args: ["squad", "member", "add", "{id}", "--type=agent", opt("--member-id", "member"), opt("--role", "role")] },
  "squad-person-add": { label: "Ajouter une personne", icon: "user-plus", done: "Personne ajoutée à l’équipe.", fields: [fixed("id"), ref("member", "Membre", "members", must), text("role", "Rôle", { max: 80 })], args: ["squad", "member", "add", "{id}", "--type=member", opt("--member-id", "member"), opt("--role", "role")] },
  "squad-role": { label: "Changer le rôle", icon: "pencil", done: "Rôle changé.", fields: [fixed("id"), fixed("member"), pick("type", "Type", [["agent", "Agent"], ["member", "Personne"]], { ...must, fixed: true }), text("role", "Rôle", { ...must, max: 80 })], args: ["squad", "member", "set-role", "{id}", opt("--member-id", "member"), opt("--member-type", "type"), opt("--role", "role")] },
  "squad-member-remove": { label: "Retirer", icon: "x", done: "Membre retiré de l’équipe.", confirm: "Retirer ce membre de l’équipe ?", fields: [fixed("id"), fixed("member"), pick("type", "Type", [["agent", "Agent"], ["member", "Personne"]], { ...must, fixed: true })], args: ["squad", "member", "remove", "{id}", opt("--member-id", "member"), opt("--type", "type")] },
  "squad-delete": { label: "Supprimer l’équipe", icon: "trash-2", tone: "danger", done: "Équipe supprimée.", confirm: "L’équipe disparaît. Ses agents restent.", typed: typed("le nom de l’équipe", ["squad", "get", "{id}"]), fields: [fixed("id")], args: ["squad", "delete", "{id}"] },

  // ---------- tâches planifiées ----------
  "schedule-run": { label: "Lancer maintenant", icon: "play", tone: "primary", done: "Tâche lancée.", confirm: "Lancer cette tâche maintenant ?", fields: [fixed("id")], args: ["autopilot", "trigger", "{id}"] },
  "schedule-pause": { label: "Mettre en pause", icon: "pause", done: "Tâche en pause.", fields: [fixed("id")], args: ["autopilot", "update", "{id}", "--status=paused"] },
  "schedule-resume": { label: "Reprendre", icon: "play", done: "Tâche reprise.", fields: [fixed("id")], args: ["autopilot", "update", "{id}", "--status=active"] },
  "schedule-trigger-add": {
    label: "Ajouter un horaire", icon: "plus", done: "Horaire ajouté.", hint: "Cinq champs : minute, heure, jour du mois, mois, jour de la semaine. « 0 9 * * 1-5 » = du lundi au vendredi à 9 h.",
    fields: [fixed("id"), { name: "cron", label: "Horaire", type: "cron", placeholder: "0 9 * * 1-5", ...must }, text("tz", "Fuseau horaire", { max: 60, value: "Europe/Paris" }), text("label", "Nom", { max: 80 })],
    args: ["autopilot", "trigger-add", "{id}", "--kind=schedule", opt("--cron", "cron"), opt("--timezone", "tz"), opt("--label", "label")],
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
    fields: [text("name", "Nom", { ...must, max: 32 }), long("prompt", "Consigne envoyée", { ...must, max: 4000 }), text("description", "Description", { max: 200 }), ref("agent", "Agent visé", "agents"), ref("squad", "Ou équipe visée", "squads"), pick("visibility", "Visible par", [["private", "Moi seulement"], ["public", "Tout l’espace de travail"]])],
    args: ["quick-action", "create", opt("--name", "name"), file("--prompt-file", "prompt", { external: true }), opt("--description", "description"), opt("--agent", "agent"), opt("--squad", "squad"), opt("--visibility", "visibility")],
  },
  "quick-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Action rapide modifiée.",
    fields: [fixed("id"), text("name", "Nom", { max: 32 }), long("prompt", "Consigne envoyée", { max: 4000 }), text("description", "Description", { max: 200, ...clear }), ref("agent", "Agent visé", "agents"), ref("squad", "Ou équipe visée", "squads"), pick("visibility", "Visible par", [["private", "Moi seulement"], ["public", "Tout l’espace de travail"]])],
    args: ["quick-action", "update", "{id}", opt("--name", "name"), file("--prompt-file", "prompt", { external: true }), opt("--description", "description"), opt("--agent", "agent"), opt("--squad", "squad"), opt("--visibility", "visibility")],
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
    fields: [text("name", "Nom", { ...must, max: 80 }), { name: "statuses", label: "Statuts", type: "slug", list: true, ref: "statuses" }, pick("priorities", "Priorités", PRIORITIES, { list: true }), ref("project", "Projet", "projects"),
      pick("mode", "Présentation", [["board", "Tableau en colonnes"], ["list", "Liste"], ["table", "Table"], ["gantt", "Calendrier de Gantt"], ["swimlane", "Couloirs"]]), pick("visibility", "Visible par", SCOPE)],
    args: ["view", "create", opt("--name", "name"), many("--status", "statuses"), many("--priority", "priorities"), opt("--project-filter", "project"), opt("--view-mode", "mode"), opt("--visibility", "visibility")],
  },
  "view-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Vue modifiée.", fields: [fixed("id"), text("name", "Nom", { max: 80 }), pick("visibility", "Visible par", SCOPE)], args: ["view", "update", "{id}", opt("--name", "name"), opt("--visibility", "visibility")] },
  "view-copy": { label: "Dupliquer", icon: "copy", done: "Vue dupliquée.", fields: [fixed("id"), text("name", "Nom de la copie", { max: 80 })], args: ["view", "duplicate", "{id}", opt("--name", "name")] },
  "view-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Vue supprimée.", confirm: "La vue disparaît. Les tickets ne changent pas.", typed: typed("le nom de la vue", ["view", "get", "{id}"]), fields: [fixed("id")], args: ["view", "delete", "{id}"] },

  // ---------- flux de travail ----------
  "workflow-create": { label: "Nouveau flux", icon: "plus", tone: "primary", done: "Flux créé.", hint: "Les étapes s’ajoutent ensuite dans Multica.", fields: [text("name", "Nom", { ...must, max: 80 }), text("description", "Description", { max: 500 })], args: ["workflow", "create", opt("--name", "name"), opt("--description", "description")] },
  "workflow-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Flux modifié.", fields: [fixed("id"), text("name", "Nom", { max: 80 }), text("description", "Description", { max: 500, ...clear })], args: ["workflow", "update", "{id}", opt("--name", "name"), opt("--description", "description")] },
  "workflow-handoff": {
    label: "Régler le relais", icon: "arrow-left-right", diff: true, done: "Relais réglé.", hint: "Qui prend le ticket à cette étape, et où il l’envoie ensuite.",
    fields: [fixed("id"), fixed("status", "slug"), { name: "handler", label: "Pris en charge par", type: "handler", ref: "handlers" }, { name: "next", label: "Étape suivante", type: "slug", ref: "statuses", ...clear }, { name: "back", label: "Retour en arrière vers", type: "slug", ref: "statuses", ...clear }, long("instructions", "Consignes de l’étape", { rows: 8 })],
    args: ["workflow", "handoff", "set", "{id}", "{status}", opt("--handler", "handler"), opt("--next", "next"), opt("--back", "back"), file("--instructions-file", "instructions")],
  },
  "workflow-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Flux supprimé.", confirm: "Le flux disparaît pour de bon.", typed: typed("le nom du flux", ["workflow", "get", "{id}"]), fields: [fixed("id")], args: ["workflow", "delete", "{id}"] },

  // ---------- statuts, étiquettes, propriétés ----------
  "status-create": { label: "Nouveau statut", icon: "plus", tone: "primary", done: "Statut créé.", fields: [text("name", "Nom", { ...must, max: 60 }), pick("category", "Famille", CATEGORY, must), { name: "color", label: "Couleur", type: "color", value: "#2f7d50", ...must }, text("description", "Description", { max: 300 })], args: ["issue-status", "create", opt("--name", "name"), opt("--category", "category"), opt("--color", "color"), opt("--description", "description")] },
  "status-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Statut modifié.", fields: [fixed("key", "slug"), text("name", "Nom", { max: 60 }), { name: "color", label: "Couleur", type: "color" }, text("description", "Description", { max: 300, ...clear })], args: ["issue-status", "update", "{key}", opt("--name", "name"), opt("--color", "color"), opt("--description", "description")] },
  "status-archive": { label: "Archiver", icon: "archive", tone: "danger", done: "Statut archivé.", confirm: "Ce statut ne pourra plus être choisi. La commande ne permet pas de le désarchiver.", fields: [fixed("key", "slug")], args: ["issue-status", "archive", "{key}"] },
  "label-create": { label: "Nouvelle étiquette", icon: "plus", tone: "primary", done: "Étiquette créée.", fields: [text("name", "Nom", { ...must, max: 60 }), { name: "color", label: "Couleur", type: "color", value: "#2f7d50", ...must }, pick("kind", "Pour", [["issue", "Les tickets"], ["skill", "Les compétences"]]), text("description", "Description", { max: 300 })], args: ["label", "create", opt("--name", "name"), opt("--color", "color"), opt("--resource-type", "kind"), opt("--description", "description")] },
  "label-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Étiquette modifiée.", fields: [fixed("id"), text("name", "Nom", { max: 60 }), { name: "color", label: "Couleur", type: "color" }, text("description", "Description", { max: 300, ...clear })], args: ["label", "update", "{id}", opt("--name", "name"), opt("--color", "color"), opt("--description", "description")] },
  "label-delete": { label: "Supprimer", icon: "trash-2", tone: "danger", done: "Étiquette supprimée.", confirm: "L’étiquette disparaît de tous les tickets.", typed: typed("le nom de l’étiquette", ["label", "get", "{id}"]), fields: [fixed("id")], args: ["label", "delete", "{id}"] },
  "property-create": { label: "Nouvelle propriété", icon: "plus", tone: "primary", done: "Propriété créée.", fields: [text("name", "Nom", { ...must, max: 60 }), pick("type", "Type", PROPERTY_TYPE, must), text("description", "Description", { max: 300 }), { name: "options", label: "Choix possibles (un par ligne)", type: "line", list: true }], args: ["property", "create", opt("--name", "name"), opt("--type", "type"), opt("--description", "description"), many("--option", "options")] },
  "property-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Propriété modifiée.", fields: [fixed("id"), text("name", "Nom", { max: 60 }), text("description", "Description", { max: 300, ...clear })], args: ["property", "update", "{id}", opt("--name", "name"), opt("--description", "description")] },
  "property-archive": { label: "Archiver", icon: "archive", done: "Propriété archivée.", confirm: "Archiver cette propriété ? Tu pourras la désarchiver.", fields: [fixed("id")], args: ["property", "archive", "{id}"] },
  "property-unarchive": { label: "Désarchiver", icon: "archive-restore", done: "Propriété désarchivée.", fields: [fixed("id")], args: ["property", "unarchive", "{id}"] },

  // ---------- compétences ----------
  "skill-create": { label: "Nouvelle compétence", icon: "plus", tone: "primary", done: "Compétence créée.", fields: [text("name", "Nom", { ...must, max: 80 }), text("description", "Description", { max: 1000 }), long("content", "Contenu (SKILL.md)", { rows: 14 })], args: ["skill", "create", opt("--name", "name"), opt("--description", "description"), file("--content-file", "content")] },
  "skill-import": {
    label: "Importer depuis une adresse", icon: "download", done: "Compétence importée.", confirm: "Les agents suivront ces instructions : n’importe que ce que tu as lu et approuvé.",
    fields: [{ name: "url", label: "Adresse (github.com, skills.sh ou clawhub.ai)", type: "url", ...must }, pick("conflict", "Si elle existe déjà", [["fail", "Ne rien faire"], ["rename", "La renommer"], ["overwrite", "La remplacer"]])],
    args: ["skill", "import", opt("--url", "url"), opt("--on-conflict", "conflict")],
  },
  "skill-edit": {
    label: "Modifier", icon: "pencil", diff: true, done: "Compétence modifiée.",
    fields: [fixed("id"), { name: "revision", type: "int", fixed: true }, text("name", "Nom", { max: 80 }), text("description", "Description", { max: 1000 }), long("content", "Contenu (SKILL.md)", { rows: 16 })],
    args: ["skill", "update", "{id}", opt("--base-revision", "revision"), opt("--name", "name"), opt("--description", "description"), file("--content-file", "content")],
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
  "repo-add": { label: "Ajouter un dépôt", icon: "plus", tone: "primary", done: "Dépôt ajouté.", fields: [{ name: "url", label: "Adresse", type: "repo", placeholder: "https://github.com/…", ...must }, text("description", "Description", { max: 300 })], args: ["repo", "add", opt("--url", "url"), opt("--description", "description")] },
  "repo-remove": { label: "Retirer de l’espace de travail", icon: "x", tone: "danger", done: "Dépôt retiré.", confirm: "Les agents ne pourront plus le récupérer. Le dépôt lui-même n’est pas supprimé.", fields: [fixed("url", "repo")], args: ["repo", "remove", opt("--url", "url")] },
  "runtime-rename": { label: "Renommer", icon: "pencil", done: "Machine renommée.", fields: [fixed("id"), text("name", "Nom", { ...must, max: 80 }), { name: "machine", label: "Renommer aussi les autres moteurs de cette machine", type: "bool" }], args: ["runtime", "rename", "{id}", on("--machine", "machine"), tail("name")] },
  "runtime-limit": { label: "Limiter les exécutions", icon: "sliders-horizontal", done: "Limite enregistrée.", fields: [fixed("id"), { name: "limit", label: "Exécutions en même temps (ou « none »)", type: "limit", placeholder: "3", ...must }], args: ["runtime", "concurrency", "{id}", "{limit}"] },
  "runtime-delete": {
    label: "Supprimer la machine", icon: "trash-2", tone: "danger", done: "Machine supprimée.", confirm: "Multica refuse si des agents l’utilisent encore.",
    typed: { what: "le nom de la machine", args: ["runtime", "list"], pick: (list, p) => { const r = (Array.isArray(list) ? list : (list?.runtimes ?? [])).find((x) => x.id === p.id); return r && (r.custom_name || r.name); } },
    fields: [fixed("id")], args: ["runtime", "delete", "{id}"],
  },
  "workspace-edit": { label: "Modifier", icon: "pencil", diff: true, done: "Espace de travail modifié.", hint: "Le contexte est lu par tous les agents.", fields: [text("name", "Nom", { max: 80 }), long("description", "Description", { max: 4000, rows: 4 }), long("context", "Contexte commun aux agents", { max: 40_000, rows: 10 })], args: ["workspace", "update", opt("--name", "name"), opt("--description", "description"), opt("--context", "context")] },
  "workspace-prefix": { label: "Changer le préfixe des tickets", icon: "tag", tone: "danger", done: "Préfixe changé.", confirm: "Tous les numéros de tickets changent de préfixe : les anciennes références écrites ailleurs ne correspondront plus.", fields: [{ name: "prefix", label: "Préfixe", type: "slug", ...must }], args: ["workspace", "update", opt("--issue-prefix", "prefix")] },
  "member-invite": { label: "Inviter un membre", icon: "user-plus", tone: "primary", done: "Invitation envoyée.", confirm: "Un e-mail d’invitation part aussitôt.", fields: [{ name: "email", label: "Adresse e-mail", type: "email", ...must }, pick("role", "Rôle", [["member", "Membre"], ["admin", "Administrateur"]])], args: ["workspace", "member", "invite", "{email}", opt("--role", "role")] },
  "profile-edit": { label: "Modifier ma présentation", icon: "pencil", done: "Présentation enregistrée.", hint: "Les agents s’en servent pour savoir avec qui ils travaillent.", fields: [long("description", "Présentation", { ...must, max: 4000, rows: 6 })], args: ["user", "profile", "update", opt("--description", "description")] },
};
