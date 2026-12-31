// De quoi préparer Multica pour un usage : des actions rapides, des tâches planifiées et un flux, tous à cocher.
// Chargé seulement quand on ouvre un formulaire ou « Préparer mon Multica ».
import { cronText } from "./cron.js";
import { layout } from "./layouts.js";
import { TZ } from "./locale.js";
import { FLOWS, QUICK, SCHEDULES, plain, stepsOf } from "./templates.js";

const quick = (id, label, icon, about, text) => ({ id, label, icon, about, text });
const flow = (id) => FLOWS.find((f) => f.id === id), sched = (id) => SCHEDULES.find((s) => s.id === id), ready = (id) => QUICK.find((q) => q.id === id);
const started = (...names) => names.map((name) => ({ name, category: "started" }));

/** need : ce qu'il faut relier pour que l'agent agisse vraiment, dit avant de créer quoi que ce soit. */
export const PACKS = {
  essentiel: {
    quick: [ready("relire"), ready("resumer"), quick("simplifier", "Simplifier", "pencil", "Le même texte, plus facile à lire.", "Récris le dernier texte de ce ticket plus simplement : phrases courtes, mots courants, même sens. Signale ce que tu as dû retirer.")],
    schedules: [sched("bilan"), sched("presse")],
  },
  dev: {
    need: "Un agent ne modifie le code que si le dépôt est relié à Multica et présent sur sa machine.",
    quick: [
      quick("revue", "Revue de code", "eye", "Les défauts, du plus grave au plus léger.", "Relis les changements de code liés à ce ticket. Liste les défauts réels, du plus grave au plus léger, avec le fichier et la ligne. Ne modifie rien."),
      quick("essais", "Écrire les essais", "circle-check", "Ce qui n’est pas encore couvert.", "Écris les essais automatiques qui manquent pour ce ticket. Lance-les, puis dis ce qui passe et ce qui échoue. Ne change pas le reste du code."),
      ready("resumer"),
    ],
    schedules: [sched("tri"), sched("relectures"), sched("dependances")], flow: flow("livraison"),
  },
  marketing: {
    need: "Les agents écrivent les textes. Pour publier ou lire tes statistiques, il leur faut un outil relié à ton site.",
    quick: [
      quick("titres", "Cinq titres", "type", "Cinq pistes et la meilleure.", "Propose cinq titres pour le texte de ce ticket, de moins de 60 caractères. Dis lequel tu choisirais et pourquoi, en une phrase."),
      quick("faits", "Vérifier les faits", "search", "Chaque chiffre et chaque nom.", "Vérifie chaque chiffre, date, nom et citation du texte de ce ticket. Donne la source de chacun et signale ce que tu ne peux pas confirmer. Ne change pas le texte."),
      quick("raccourcir", "Raccourcir", "minus", "Moitié moins long, même idée.", "Raccourcis de moitié le dernier texte de ce ticket. Garde l’idée principale, les chiffres et l’appel à l’action."),
    ],
    schedules: [sched("presse"), {
      id: "lettre", label: "Brouillon de la lettre", icon: "pencil", cron: "0 14 * * 4", ticket: "Brouillon de la lettre, {{date}}",
      text: `Prépare le brouillon de la lettre d’information de la semaine.

1. Reprends ce qui a été terminé ou publié depuis sept jours dans cet espace de travail.
2. Choisis trois sujets utiles aux lecteurs.
3. Écris un objet, une introduction de deux phrases, puis un court paragraphe par sujet.

Laisse le brouillon dans le ticket. N’envoie rien.`,
    }, sched("bilan")], flow: flow("contenu"),
  },
  social: {
    need: "Les agents préparent les textes. Pour publier, il leur faut un outil relié à tes réseaux ; sinon, tu publies toi-même.",
    quick: [
      quick("accroches", "Trois accroches", "zap", "Trois débuts différents.", "Écris trois accroches pour la publication de ce ticket : une question, un fait surprenant, une promesse claire. Une ligne chacune."),
      quick("adapter", "Adapter au réseau", "copy", "Une version par réseau.", "Adapte la publication de ce ticket à Instagram, TikTok et LinkedIn. Respecte la longueur et le ton de chaque réseau. Ne publie rien."),
      quick("reponse", "Préparer la réponse", "message-circle", "Polie, courte, à valider.", "Prépare une réponse au dernier commentaire cité dans ce ticket : courte, polie, sans promesse. Laisse-la ici pour validation. Ne publie rien."),
    ],
    schedules: [{
      id: "idees", label: "Dix idées pour la semaine", icon: "zap", cron: "0 9 * * 1", ticket: "Idées de la semaine, {{date}}",
      text: `Propose dix idées de publications pour la semaine sur ces sujets : [écris tes sujets ici].

Pour chacune : l’accroche, le format (image, carrousel, vidéo) et le réseau le plus adapté. Évite les idées déjà présentes dans les tickets récents. Ne publie rien.`,
    }, {
      id: "publications", label: "Bilan des publications", icon: "chart-column", cron: "0 16 * * 5", ticket: "Bilan des publications, {{date}}",
      text: `Fais le bilan des publications de la semaine à partir des tickets de cet espace de travail.

1. Ce qui a été publié, et où.
2. Ce qui attend une validation.
3. Les chiffres, seulement s’ils sont dans les tickets : n’en invente aucun.
4. Trois conseils pour la semaine suivante.`,
    }],
    flow: { id: "publication", label: "Publication", icon: "send", about: "De l’idée à la publication, avec ta validation.", steps: [{ name: "Idées", category: "unstarted" }, ...started("Texte", "Visuel", "À valider", "Planifié")] },
  },
  admin: {
    need: "Un agent ne voit que la machine où il tourne et ce que tu lui ouvres. Commence par un accès en lecture seule.",
    quick: [
      quick("journaux", "Lire les journaux", "file-text", "Les erreurs récentes, expliquées.", "Lis les journaux du service cité dans ce ticket sur les dernières 24 heures. Résume les erreurs, leur fréquence et la cause la plus probable. Ne redémarre et ne modifie rien."),
      quick("procedure", "Écrire la procédure", "clipboard-list", "Pas à pas, avec les vérifications.", "Écris la procédure pour l’intervention de ce ticket : préparation, étapes numérotées avec les commandes, vérification après chaque étape. N’exécute rien."),
      quick("retour", "Retour en arrière", "undo-2", "Comment annuler si ça tourne mal.", "Propose un plan de retour en arrière pour l’intervention de ce ticket : ce qu’il faut sauvegarder avant, comment revenir à l’état d’avant et comment vérifier. N’exécute rien."),
    ],
    schedules: [{
      id: "matin", label: "Contrôle du matin", icon: "sunrise", cron: "0 7 * * *", ticket: "Contrôle du matin, {{date}}",
      text: `Contrôle l’état de la machine où tu tournes. Lis seulement, ne modifie rien.

1. Espace disque, mémoire et charge.
2. Services arrêtés ou en erreur.
3. Erreurs nouvelles dans les journaux depuis hier.
4. Certificats qui expirent dans moins de 30 jours.

Commence par ce qui demande une action. Si tout va bien, dis-le en une phrase.`,
    }, {
      id: "sauvegardes", label: "Contrôle des sauvegardes", icon: "archive-restore", cron: "0 8 * * *", ticket: "Contrôle des sauvegardes, {{date}}",
      text: `Vérifie les sauvegardes de la nuit dans ce dossier : [écris le dossier ici]. Lis seulement, ne modifie et n’efface rien.

1. La dernière sauvegarde existe et date de moins de 24 heures.
2. Sa taille est proche des précédentes.
3. Le fichier s’ouvre sans erreur.

Signale tout écart en premier. Rappelle qu’une sauvegarde n’est sûre qu’après un essai de restauration.`,
    }, {
      id: "majs", label: "Mises à jour à prévoir", icon: "refresh-cw", cron: "0 9 * * 1", ticket: "Mises à jour à prévoir, {{date}}",
      text: `Liste les mises à jour disponibles pour le système et les services de la machine où tu tournes.

Pour chacune : version actuelle, version proposée, correctif de sécurité ou non, redémarrage nécessaire ou non. Propose un ordre. N’installe rien.`,
    }],
    flow: { id: "incident", label: "Incident", icon: "wrench", about: "Comprendre, corriger, puis faire valider.", steps: [{ name: "Alerte", category: "unstarted" }, ...started("Diagnostic", "Correction", "À valider")] },
  },
};

const uniq = (list) => [...new Map(list.map((m) => [m.id, m])).values()];
/** Les modèles d'un formulaire : ceux de la disposition d'abord, puis les autres. */
export function models(kind, id = layout().id) {
  const p = PACKS[id];
  return kind === "flow" ? uniq([p?.flow, ...FLOWS].filter(Boolean)) : uniq([...(p?.[kind] ?? []), ...(kind === "quick" ? QUICK : SCHEDULES)]);
}
/** Le blanc à remplir dans une consigne : « [écris tes sujets ici] » → « tes sujets ». */
export const blankOf = (text) => /\[écris ([^\]]+?) ici\]/.exec(text)?.[1] ?? null;
export const fillBlank = (text, value) => text.replace(/\[écris [^\]]+? ici\]/, () => value.replace(/\s+/g, " ").trim());

/** Ce que la disposition propose, avec ce qui est déjà là. there : { quick, schedules, flows } en noms, statuses en options ; null : pas lus, donc « unread », rien à cocher. */
export function offerOf(pack, there) {
  const known = (list, label) => (list ?? []).some((x) => plain(x) === plain(label));
  const row = (kind, m, note) => ({ key: `${kind}:${m.id}`, kind, m, note, blank: m.text ? blankOf(m.text) : null, done: known(there[kind], m.label), unread: there[kind] === null || (kind === "flows" && there.statuses === null) });
  const { flow } = pack, missing = flow && there.statuses ? stepsOf(flow, there.statuses).missing : [];
  return [
    ...pack.quick.map((m) => row("quick", m, m.about)),
    ...pack.schedules.map((m) => row("schedules", m, cronText(m.cron))),
    ...(flow ? [{ ...row("flows", flow, `${["À faire", ...flow.steps.map((s) => s.name ?? { in_progress: "En cours", in_review: "En revue" }[s.key]), "Terminé"].join(", ")}.${missing.length ? ` Crée aussi ${missing.length > 1 ? "les statuts" : "le statut"} ${missing.map((s) => `« ${s.name} »`).join(", ")}, pour tout l’espace de travail.` : ""}`), missing }] : []),
  ];
}
/** Une ligne cochée → ce qui part vers Multica. */
export function orderOf(row, { agent = "", value = "" } = {}) {
  const { m } = row, text = row.blank ? fillBlank(m.text, value) : m.text;
  if (row.kind === "quick") return { action: "quick-create", params: { name: m.label, prompt: text, description: m.about, ...(agent ? { target: `agent:${agent}` } : {}) } };
  if (row.kind === "schedules") return { schedule: { title: m.label, agentId: agent, description: text, mode: "create_issue", titleTemplate: m.ticket, cron: m.cron, tz: TZ } };
  return { flow: m };
}
