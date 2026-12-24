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
/** "decision" → nom donné dans Multica, sinon la clé rendue lisible. */
export function statusLabel(key) {
  if (BASE[key]) return BASE[key][0];
  const text = custom.get(key)?.name ?? String(key ?? "").replaceAll("_", " ");
  return text.replace(/^./, (c) => c.toUpperCase());
}
export const statusClass = (key) => BASE[key]?.[1] ?? CLASS_OF[custom.get(key)?.category] ?? "muted";
/** Ouvert = ni terminé, ni annulé, ni bloqué. */
export const isOpenStatus = (key) => !["done", "cancelled", "blocked"].includes(BASE[key] ? key : custom.get(key)?.category);
/** [[clé, libellé], …] pour les listes déroulantes. */
export const statusOptions = () => [...Object.keys(BASE), ...custom.keys()].map((k) => [k, statusLabel(k)]);
