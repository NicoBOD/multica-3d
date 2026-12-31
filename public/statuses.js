// Libellés et couleurs des statuts de ticket. Les statuts personnalisés de
// l'espace de travail s'ajoutent avec le nom choisi dans Multica.
const BASE = {
  backlog: ["Backlog", "muted"],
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
