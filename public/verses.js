// Verset du jour : un passage par jour, le même toute la journée. Le texte arabe est dans verses-data.js ;
// la traduction française n'est pas livrée avec le projet (voir scripts/traduction.mjs).
import { SURAS, VERSES } from "./verses-data.js";

export const PASSAGES = VERSES.map(([sura, from, to, page, ...ar]) => ({
  sura, from, to, page, ar, name: SURAS[sura],
  keys: ar.map((_, i) => `${sura}:${from + i}`),
  ref: `Sourate ${SURAS[sura]} (${sura}), ${to > from ? `versets ${from} à ${to}` : `verset ${from}`}`,
}));

const STEP = 37; // sans diviseur commun avec le nombre de passages : tous passent avant qu'un seul revienne
/** Le passage d'un jour civil { y, m, d }. */
export const verseOf = ({ y, m, d }) => PASSAGES[(Math.floor(Date.UTC(y, m - 1, d) / 86_400_000) * STEP) % PASSAGES.length];

const digits = (n) => String(n).replace(/\d/g, (c) => "٠١٢٣٤٥٦٧٨٩"[c]);
/** Les signes d'arrêt restent collés au mot qui précède : seule l'espace change, jamais le texte. */
export const arabicOf = (p) => p.ar.map((t, i) => (p.ar.length > 1 ? `${t} ﴿${digits(p.from + i)}﴾` : t)).join(" ").replace(/ (?=[\u06d6-\u06ed﴿])/g, "\u00a0");
/** La traduction du passage, ou null s'il en manque un verset. */
export const frenchOf = (p, table) => (p.keys.every((k) => table?.[k]) ? p.keys.map((k) => table[k]).join(" ") : null);
