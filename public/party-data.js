// Les grandes étapes : ce que l'on annonce, et quand (sans 3D). La fête elle-même est dans party.js.
import { LOCALE } from "./locale.js";

/** Ce que l'on annonce. */
export function announce({ kind, n, title } = {}, muslim = false) {
  const text = kind === "projet" ? `Projet terminé : ${title || "bravo"}` : `${Number(n).toLocaleString(LOCALE)} exécutions réussies par l’équipe`;
  return muslim ? `Macha Allah ! ${text}` : `${text} !`;
}
/** Faut-il fêter cette étape sur ce navigateur ? seen = la dernière déjà fêtée ici. */
export const isNew = (party, seen, now = Date.now()) => Boolean(party?.id) && party.id !== seen && now - Date.parse(party.at) < 24 * 3600_000;
