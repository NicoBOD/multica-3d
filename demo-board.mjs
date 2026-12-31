// Tickets fictifs du tableau en mode démonstration : assez pour remplir les colonnes, les
// couloirs et le planning. Rien ici ne vient d'un vrai espace de travail.

const DAY = 86_400_000;
const uid = (n) => `c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const FAR = [
  ["backlog", ["Choisir les photos de la brochure d’automne", "Lister les partenaires à relancer", "Idées pour l’anniversaire de l’association", "Comparer trois outils de réservation", "Refaire le plan d’accès", "Trier les vieux modèles de lettres", "Étudier une version anglaise du site", "Préparer un questionnaire de satisfaction", "Regrouper les mots de passe partagés dans un coffre", "Écrire une page sur l’histoire du lieu", "Imaginer un jeu pour les enfants", "Chercher un imprimeur local", "Noter les questions fréquentes de l’accueil", "Mettre à jour les tarifs de l’an prochain"]],
  ["todo", ["Corriger les horaires sur la page de contact", "Écrire le message d’accueil du répondeur", "Préparer le point du lundi", "Ajouter une carte sur la page « Venir »", "Vérifier les liens de la lettre d’information", "Rédiger la fiche du guide des plages", "Planifier les publications de janvier", "Raccourcir le formulaire d’inscription", "Répondre aux avis de la semaine"]],
  ["in_progress", ["Refaire la page d’accueil", "Traduire la page des tarifs", "Mettre à jour le fichier des adhérents", "Monter la vidéo de l’atelier poterie", "Alléger les images du site"]],
  ["in_review", ["Nouvelle page « Associations »", "Lettre de rentrée aux adhérents", "Affiche du marché de Noël"]],
  ["blocked", ["Brancher le paiement en ligne", "Importer l’ancien agenda"]],
  ["relecture", ["Guide des destinations, version courte", "Communiqué sur les chiffres de l’été", "Modèle de compte rendu", "Page des mentions légales"]],
  ["decision", ["Garder ou non le forum", "Couleur de la nouvelle affiche"]],
  ["done", ["Changer la photo de l’équipe", "Publier le programme de décembre", "Nettoyer les fiches en double", "Remettre en ligne la galerie", "Corriger l’adresse du siège", "Annoncer les nouveaux horaires", "Archiver les tickets de l’an dernier", "Ajouter le logo du partenaire", "Tester le formulaire sur téléphone", "Rédiger le mode d’emploi du planning", "Mettre à jour la page des dons", "Envoyer les remerciements", "Relier la billetterie", "Vérifier les sauvegardes"]],
  ["cancelled", ["Créer un compte sur un réseau de plus", "Imprimer les anciens dépliants"]],
];

export function createDemoTickets({ agents, base, catalog, start }) {
  const ask = (...args) => catalog(args) ?? [];
  const projects = ask("project", "list"), labels = ask("label", "list"), squads = ask("squad", "list"), props = ask("property", "list");
  const me = ask("user", "profile", "get");
  const day = (n) => new Date(start + n * DAY).toISOString().slice(0, 10), at = (h) => new Date(start - h * 3_600_000).toISOString();
  const list = [];
  const add = (status, title, given = {}) => {
    const n = list.length, k = (n * 7) % 11;
    const owner = status === "backlog" && n % 3 ? null : k === 3 ? ["member", me.user_id] : k === 7 && squads.length ? ["squad", squads[n % squads.length].id] : ["agent", agents[(n * 5 + 2) % agents.length].id];
    const select = props.find((p) => p.type === "select" && p.config?.options?.length);
    list.push({
      id: uid(2000 + n), identifier: `DEMO-${301 + n}`, title, description: `Ticket de démonstration : ${title}.`, status, position: n,
      priority: ["none", "medium", "high", "low", "none", "urgent", "medium"][n % 7], assignee_type: owner?.[0] ?? null, assignee_id: owner?.[1] ?? null, creator_type: n % 4 ? "agent" : "member", creator_id: n % 4 ? agents[(n * 3) % agents.length].id : me.user_id,
      project_id: n % 5 === 4 ? null : projects[(n * 2) % 3]?.id ?? null, parent_issue_id: null, stage: null, blocked_count: status === "blocked" ? 1 + (n % 2) : 0,
      start_date: n % 4 === 1 ? day((n % 19) - 12) : null, due_date: n % 3 === 1 ? day((n % 23) - 6 + (n % 4 === 1 ? 8 : 0)) : null,
      created_at: at(30 + n * 9), updated_at: at(1 + ((n * 13) % 170)), last_activity_at: at(1 + ((n * 13) % 170)),
      labels: labels.filter((_, i) => (n + i * 3) % 6 === 0), properties: select && n % 3 === 0 ? { [select.id]: select.config.options[n % select.config.options.length].id } : {}, ...given,
    });
    return list.at(-1);
  };
  for (const [status, titles] of FAR) for (const t of titles) add(status, t);
  const home = list.find((i) => i.title === "Refaire la page d’accueil");
  for (const [status, t] of [["done", "Dessiner la maquette de l’accueil"], ["in_progress", "Écrire les textes de l’accueil"], ["todo", "Choisir les trois actualités à la une"], ["todo", "Relire l’accueil sur téléphone"]]) add(status, t, { parent_issue_id: home.id, project_id: home.project_id });
  for (const [status, t] of [["done", "Choisir les trois sujets de la lettre"], ["in_progress", "Écrire l’édito de la lettre"]]) add(status, t, { parent_issue_id: base[0].id });
  // Les tickets que les agents fictifs ont en main : les mêmes que dans le reste de la démonstration.
  const known = base.map((i, k) => ({ position: -20 + k, creator_type: "member", creator_id: me.user_id, project_id: projects[k % 3]?.id ?? null, parent_issue_id: null, blocked_count: i.status === "blocked" ? 1 : 0, start_date: null, due_date: k % 3 ? null : day(k - 2), labels: labels.slice(k % 3, (k % 3) + 1), properties: {}, ...i }));
  const all = [...known, ...list];

  const flag = (args, name) => (args.includes(name) ? args[args.indexOf(name) + 1] : args.find((x) => String(x).startsWith(`${name}=`))?.slice(name.length + 1));
  return {
    named: (q) => all.filter((i) => `${i.identifier} ${i.title}`.toLowerCase().includes(q)),
    find: (id) => all.find((i) => i.id === id || i.identifier === id),
    all,
    /** La lecture paginée du tableau ; undefined pour toute autre commande. */
    answer(args) {
      if (args[0] !== "issue" || args[1] !== "list" || !args.includes("--offset")) return undefined;
      const wanted = flag(args, "--status")?.split(","), since = flag(args, "--updated-since"), limit = Number(flag(args, "--limit")) || 50, offset = Number(flag(args, "--offset")) || 0;
      // Comme Multica : un ticket annulé ne vient que si on le demande.
      const found = all.filter((i) => (args.includes("--include-closed") || wanted || i.status !== "cancelled") && (!wanted || wanted.includes(i.status)) && (!since || i.updated_at >= since));
      return { issues: found.slice(offset, offset + limit), total: found.length, limit, offset, has_more: offset + limit < found.length };
    },
  };
}
