// Les cinq entrées du bureau, et ce que chacune range. Tout l'écran du haut se lit ici :
// short = le nom au téléphone, où l'autre serait coupé ; une page = une vue (« board »), ou une rubrique de Multica (« multica/projets », voir catalog-reads.mjs).

export const ENTRIES = [
  { id: "accueil", label: "Accueil", icon: "house", pages: [["home", "Aujourd’hui", "sun"], ["multica/reception", "Boîte de réception", "inbox"], ["history", "Historique", "history"]], tools: ["feed", "usage", "replay"] },
  { id: "bureau", label: "Bureau", icon: "box", pages: [["3d", "Bureau en 3D", "box"]] },
  {
    id: "travail", label: "Travail", icon: "square-kanban",
    pages: [["board", "Tableau", "square-kanban"], ["multica/tickets", "Tickets", "clipboard-list"], ["multica/projets", "Projets", "folder"], ["multica/documents", "Documents", "file-text"], ["multica/vues", "Vues enregistrées", "bookmark"], ["multica/depots", "Dépôts", "git-branch"]],
  },
  {
    id: "agents", label: "Agents", icon: "users",
    pages: [["2d", "Qui fait quoi", "list"], ["multica/agents", "Agents", "users"], ["multica/equipes", "Équipes", "users-round"], ["multica/competences", "Compétences", "book-open"], ["multica/machines", "Machines", "laptop"]], tools: ["list", "chat", "meet"],
  },
  {
    id: "auto", label: "Automatismes", short: "Auto", icon: "zap",
    pages: [["agenda", "Agenda", "calendar-days"], ["multica/planifiees", "Tâches planifiées", "alarm-clock"], ["multica/rapides", "Actions rapides", "zap"], ["multica/flux", "Flux de travail", "workflow"], ["multica/reveils", "Réveils", "hourglass"]], tools: ["list"],
  },
  // Pas dans la barre : on y vient par les réglages.
  {
    id: "reglages", label: "Réglages de Multica", icon: "settings", aside: true,
    pages: [["multica/statuts", "Statuts", "circle-dot"], ["multica/etiquettes", "Étiquettes", "tag"], ["multica/proprietes", "Propriétés", "sliders-horizontal"], ["multica/espace", "Espace de travail", "building-2"], ["multica/terminal", "À faire dans le terminal", "terminal"], ["multica/ailleurs", "Seulement dans Multica", "external-link"]],
  },
];

/** Les gestes posés à droite des pages : ils ouvrent une fenêtre, sans changer d'écran. */
export const TOOLS = {
  list: { label: "Liste", icon: "panel-left", tip: "liste3d", on: ["2d", "agenda"] }, // la colonne de gauche n'existe que là
  feed: { label: "En direct", icon: "activity", tip: "fil" },
  usage: { label: "Consommation", icon: "chart-column", tip: "conso" },
  replay: { label: "Revoir la journée", icon: "history", tip: "revoir" },
  chat: { label: "Discuter", icon: "message-circle", tip: "discuter" },
  meet: { label: "Réunion", icon: "users-round", tip: "reunion" },
};

/** Le menu « Créer » : tout ce qui commence quelque chose, au même endroit. */
export const MAKE = [
  { id: "ticket", label: "Confier un travail", note: "Un ticket pour un agent ou une équipe", icon: "send", action: "issue-create", tip: "tickets" },
  { id: "chat", label: "Discuter avec un agent", note: "Une question, sans ticket", icon: "message-circle", tip: "discuter" },
  { id: "meet", label: "Réunir des agents", note: "Plusieurs avis sur un même sujet", icon: "users-round", tip: "reunion" },
  { id: "schedule", label: "Programmer une tâche", note: "Elle partira toute seule", icon: "alarm-clock", tip: "planifiees" },
  { id: "project", label: "Nouveau projet", icon: "folder", action: "project-create", tip: "projets" },
  { id: "doc", label: "Nouveau document", icon: "file-text", action: "doc-create", tip: "documents" },
  { id: "agent", label: "Nouvel agent", icon: "user-plus", action: "agent-create", tip: "nouvelagent" },
];

// Les autres mots que l'on tape pour la même chose.
const WORDS = {
  ticket: "nouvelle tâche demande", schedule: "planifier automatisation", agent: "créer collègue", feed: "fil", usage: "jetons coût", replay: "accéléré", list: "colonne", history: "exécutions échecs", board: "kanban", "multica/projets": "objectifs", "2d": "liste de tous les agents",
};
/** Tout ce que montrent les menus et les barres, pour la recherche rapide : mêmes mots, même geste. */
export const commands = ({ make, open, tool }) => [
  ...MAKE.map((m) => ({ type: "Créer", icon: m.icon, label: m.label, sub: m.note, words: WORDS[m.id], run: () => make(m) })),
  // Une entrée dont le nom n'est pas déjà celui d'une page (« Accueil », « Travail »…) : sa première page.
  ...ENTRIES.filter((e) => !e.aside && !e.pages.some(([, label]) => label === e.label)).map((e) => ({ type: "Page", icon: e.icon, label: e.label, sub: e.pages[0][1], run: () => open(e.pages[0][0]) })),
  ...ENTRIES.flatMap((e) => e.pages.map(([page, label, icon]) => ({ type: "Page", icon, label, sub: e.label, words: WORDS[page], run: () => open(page) }))),
  ...Object.entries(TOOLS).map(([id, t]) => ({ type: "Action", icon: t.icon, label: t.label, words: WORDS[id], run: () => tool(id) })),
];

/** « multica/projets/abc » ou « board » → la page qui le montre. */
export const pageOf = (view, place) => (view === "multica" ? `multica/${String(place ?? "").split("/")[0]}` : view);
export const entryOf = (page) => ENTRIES.find((e) => e.pages.some(([p]) => p === page)) ?? null;

/**
 * Où mène une entrée : la page où on l'avait laissée, ou sa première si l'on y est déjà
 * (un deuxième appui ramène au début).
 */
export function target(id, here, last) {
  const e = ENTRIES.find((x) => x.id === id);
  if (!e) return null;
  const kept = last.get(id);
  return entryOf(here) !== e && e.pages.some(([p]) => p === kept) ? kept : e.pages[0][0];
}
