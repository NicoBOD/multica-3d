// Les dispositions : ce que l'écran met devant selon ce que l'on fait de ses agents. Rien n'est retiré :
// le reste est sous « Tout voir ». Le choix reste dans ce navigateur et ne change rien dans Multica.
import { keep, kept } from "./kept.js";

const KEY = "painel-disposition";
// Toujours devant, quelle que soit la disposition.
const BASE = ["board", "multica/tickets", "2d", "multica/agents", "agenda", "multica/planifiees", "multica/rapides"];

/** front : pages ajoutées à la base. asks : demandes prêtes, posées dans « Que veux-tu faire ? » et à compléter. */
export const LAYOUTS = [
  {
    id: "essentiel", label: "Essentiel", icon: "house", about: "Pour débuter, ou un peu de tout.", front: ["multica/documents"],
    asks: ["Résume ce qui s’est passé cette semaine", "Prépare un compte rendu à partir de ces notes : ", "Compare trois solutions pour ", "Propose un plan pour "],
  },
  {
    id: "dev", label: "Développement", icon: "laptop", about: "Créer et corriger une application.", front: ["multica/projets", "multica/depots", "multica/equipes", "multica/machines", "multica/flux", "multica/reveils"],
    asks: ["Corrige ce bug : ", "Ajoute cette fonction à l’application : ", "Relis la dernière pull request", "Explique comment lancer ce projet"],
  },
  {
    id: "marketing", label: "Contenu et marketing", icon: "megaphone", about: "Articles, campagnes, lettres d’information.", front: ["multica/projets", "multica/documents", "multica/competences", "multica/flux"],
    asks: ["Écris un article sur ", "Prépare la campagne du mois pour ", "Améliore le référencement de cette page : ", "Rédige la lettre d’information de la semaine"],
  },
  {
    id: "social", label: "Réseaux sociaux", icon: "send", about: "Idées, publications, réponses.", front: ["multica/documents", "multica/competences", "multica/flux"],
    asks: ["Trouve dix idées de publications sur ", "Transforme cet article en trois publications : ", "Écris un script vidéo d’une minute sur ", "Prépare une réponse à ce commentaire : "],
  },
  {
    id: "admin", label: "Administration système", icon: "wrench", about: "Serveurs, sauvegardes, alertes.", front: ["multica/documents", "multica/machines", "multica/flux", "multica/reveils"],
    asks: ["Cherche pourquoi ce service est lent : ", "Vérifie les sauvegardes de la nuit", "Prépare la mise à jour de ", "Écris la procédure de redémarrage de "],
  },
  { id: "tout", label: "Tout afficher", icon: "layout-grid", about: "Toutes les pages, sans tri.", front: null, asks: [] },
];
const byId = (id) => LAYOUTS.find((l) => l.id === id);

/** Première visite : l'essentiel. Un navigateur qui connaît déjà le bureau garde tout, comme avant. */
export function firstLayout(keys) {
  return keys.some((k) => k.startsWith("painel-")) ? "tout" : "essentiel";
}
let now = null;
export function layout() {
  if (now) return now;
  now = byId(kept(KEY));
  if (!now) {
    let keys = ["painel-"]; // stockage interdit : on ne cache rien
    try {
      keys = Object.keys(globalThis.localStorage);
    } catch {}
    now = byId(firstLayout(keys));
    keep(KEY, now.id); // décidé une fois : la deuxième visite ne change pas d'avis
  }
  return now;
}
export const setLayout = (id) => ((now = byId(id) ?? byId("tout")), keep(KEY, now.id), now);
/** Cette page passe-t-elle devant ? Une entrée à une ou deux pages ne se trie pas. */
export const inFront = (page, entry, l = layout()) => !l.front || entry.aside || entry.id === "accueil" || entry.id === "bureau" || BASE.includes(page) || l.front.includes(page);
