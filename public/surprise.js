// La surprise du jour : une petite scène tirée de la date, la même pour tout le monde. Les règles
// seulement ; les scènes sont dans scenes.js.

export const SURPRISES = {
  ville: [
    ["croissant", "Un chat a volé un croissant."], ["cerf-volant", "Un cerf-volant passe au-dessus de la terrasse."], ["gateau", "Un gâteau arrive à la pause."], ["canetons", "Une cane et ses petits traversent le bureau."], ["bulles", "Des bulles de savon volent sur la terrasse."],
  ],
  islam: [
    ["dattes", "Un marchand de dattes passe au bureau."], ["faucon", "Un faucon tourne au-dessus de la terrasse."], ["enfant", "Un enfant court avec son cerf-volant."], ["canetons", "Une cane et ses petits traversent le bureau."], ["gazelle", "Un chat a volé une corne de gazelle."],
  ],
};
const listOf = (muslim) => SURPRISES[muslim ? "islam" : "ville"];

/** Mélange stable de 0 … n-1. */
function shuffle(n, seed) {
  const out = Array.from({ length: n }, (_, i) => i);
  let s = (Math.imul(seed + 11, 2654435761) >>> 0) % 2147483646 + 1;
  for (let i = n - 1; i > 0; i--) (s = (s * 16807) % 2147483647), ([out[i], out[s % (i + 1)]] = [out[s % (i + 1)], out[i]]);
  return out;
}
const FIRST = 4100; // tour de départ : l'été 2026
/** La scène d'un jour (AAAA-MM-JJ) : toutes passent avant qu'une seule revienne, et jamais deux fois de suite la même. */
export function surpriseOf(date, muslim = false) {
  const list = listOf(muslim), n = list.length, day = Math.floor(Date.parse(`${date}T12:00:00Z`) / 86_400_000), round = Math.floor(day / n), at = day - round * n;
  // De tour en tour depuis une date fixe : un tour ne commence jamais par la dernière scène du précédent.
  let order = shuffle(n, Math.min(round, FIRST));
  for (let r = FIRST + 1, last = order.at(-1); r <= round; r++, last = order.at(-1)) if (((order = shuffle(n, r)), order[0] === last)) order.push(order.shift());
  const [id, text] = list[order[at]];
  return { id, text };
}
/** Une autre scène au choix : la suivante dans la liste (commande « une autre surprise »). */
export const nextOf = (id, muslim = false) => {
  const list = listOf(muslim), i = list.findIndex(([k]) => k === id);
  const [next, text] = list[(i + 1) % list.length];
  return { id: next, text };
};
