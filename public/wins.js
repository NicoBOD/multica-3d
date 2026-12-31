// Les souvenirs qu'un agent gagne avec ses exécutions réussies : seuils, noms et phrase de sa fiche.
// Leur forme est dans keepsakes.js ; le compte vient du serveur (feats.mjs).
import { LOCALE } from "./locale.js";

export const STEPS = [10, 50, 250];
const NAMES = { ville: ["une plante", "un cadre", "un trophée"], islam: ["une théière", "une lanterne", "une calligraphie"] };
/** Nombre de souvenirs gagnés (0 à 3). */
export const tierOf = (n) => STEPS.filter((s) => (Number(n) || 0) >= s).length;
const list = (words) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} et ${words.at(-1)}` : (words[0] ?? ""));

/** « 64 exécutions réussies en tout · une plante et un cadre sur son bureau, un trophée à 250 ». "" tant qu'on ne sait rien. */
export function winsLine(n, muslim = false) {
  if (!(n > 0)) return "";
  const names = NAMES[muslim ? "islam" : "ville"], k = tierOf(n), next = STEPS[k];
  return [`${n.toLocaleString(LOCALE)} exécution${n > 1 ? "s" : ""} réussie${n > 1 ? "s" : ""} en tout`, [k ? `${list(names.slice(0, k))} sur son bureau` : "", next ? `${names[k]} à ${next}` : ""].filter(Boolean).join(", ")].filter(Boolean).join(" · ");
}
