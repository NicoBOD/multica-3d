// Les mots de Multica, en français et une seule fois pour tous les écrans : statuts de ticket, états d'une
// exécution, réflexion. Les statuts personnalisés s'ajoutent avec le nom choisi dans Multica.
const BASE = {
  backlog: ["En réserve", "muted"],
  todo: ["À faire", "muted"],
  in_progress: ["En cours", "live"],
  in_review: ["En revue", "warn"],
  blocked: ["Bloqué", "bad"],
  done: ["Terminé", "ok"],
  cancelled: ["Annulé", "muted"],
};
const CLASS_OF = { backlog: "muted", todo: "muted", in_progress: "live", in_review: "warn", blocked: "bad", done: "ok", cancelled: "muted" };

let custom = new Map(); // clé → { name, category }

/** Reçoit la liste { key, name, category } lue par le serveur. */
export function setStatuses(list) {
  custom = new Map((list ?? []).filter((s) => s?.key && !BASE[s.key]).map((s) => [s.key, s]));
}
/** Le nom français d'un statut de base : Multica les garde en anglais, chaque écran les traduit. */
export const baseLabel = (key) => (Object.hasOwn(BASE, key) ? BASE[key][0] : null);
/** "decision" → nom donné dans Multica, sinon la clé rendue lisible. */
export function statusLabel(key) {
  if (BASE[key]) return BASE[key][0];
  const text = custom.get(key)?.name ?? String(key ?? "").replaceAll("_", " ");
  return text.replace(/^./, (c) => c.toUpperCase());
}
export const statusClass = (key) => BASE[key]?.[1] ?? CLASS_OF[custom.get(key)?.category] ?? "muted";
const FAMILY = { completed: "done", closed: "done", canceled: "cancelled" }; // les mêmes que pour le tableau
/** La famille d'un statut : lui-même, ou celle choisie dans Multica pour un statut ajouté. */
export function familyOf(key) {
  const f = BASE[key] ? key : custom.get(key)?.category;
  return FAMILY[f] ?? f ?? null;
}
/** Terminé ou annulé, y compris pour un statut ajouté dans Multica. */
export const isEnded = (key) => ["done", "cancelled"].includes(familyOf(key));
/** Ouvert = ni terminé, ni annulé, ni bloqué. */
export const isOpenStatus = (key) => !["done", "cancelled", "blocked"].includes(BASE[key] ? key : custom.get(key)?.category);
/** [[clé, libellé], …] pour les listes déroulantes. */
export const statusOptions = () => [...Object.keys(BASE), ...custom.keys()].map((k) => [k, statusLabel(k)]);

/** Où en est une exécution : [mots, couleur, signe]. Le serveur s'en sert aussi (catalog-reads.mjs). */
export const RUNS = {
  completed: ["Terminée", "ok", "circle-check"], failed: ["Échouée", "bad", "circle-x"], cancelled: ["Arrêtée", "muted", "circle-stop"], skipped: ["Ignorée", "muted", "skip-forward"], issue_created: ["Ticket créé", "ok", "file-text"],
  running: ["En cours", "live", "play"], dispatched: ["Démarrage", "live", "send"], queued: ["En file", "muted", "clock"], waiting_local_directory: ["Attend son dossier", "muted", "clock"], deferred: ["Reportée", "muted", "clock"],
};
const SAME = { succeeded: "completed", done: "completed", error: "failed", canceled: "cancelled", pending: "queued" };
export const runState = (key) => RUNS[Object.hasOwn(SAME, key) ? SAME[key] : key] ?? ["État inconnu", "muted", "circle-question-mark"];

/** D'où vient une exécution. */
const KIND = { direct: "Ticket", chat: "Discussion", autopilot: "Planifiée", schedule: "Planifiée", mention: "Mention", comment: "Commentaire" };
export const kindLabel = (key) => (Object.hasOwn(KIND, key ?? "") ? KIND[key] : "Exécution");

/** Le temps de réflexion d'un agent. Vide : le réglage de sa machine. */
export const THINKING = [["off", "Désactivée"], ["minimal", "Minimale"], ["low", "Faible"], ["medium", "Moyenne"], ["high", "Élevée"], ["xhigh", "Très élevée"], ["max", "Maximale"]];
/** Des niveaux que Multica connaît sans qu'ils se choisissent ici. */
const RARE = { none: "Aucune", ultra: "Ultra" };
export const thinkingLabel = (key) => THINKING.find(([k]) => k === key)?.[1] ?? RARE[key] ?? key;
