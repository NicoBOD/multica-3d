// Les saisons du décor, d'après la date (hémisphère nord) ou au choix. Des nombres seulement, sans 3D :
// plants.js, grass.js, land.js et mountains.js en font des feuilles, des fleurs et de la neige. Le climat
// est celui d'un bord de mer : l'hiver reste doux, la neige est surtout en montagne.
const KEY = "painel-saison";

export const SEASONS = { auto: "Automatique", printemps: "Printemps", ete: "Été", automne: "Automne", hiver: "Hiver" };
/** Date qui représente une saison choisie à la main (mois, jour). */
const TYPICAL = { printemps: [3, 14], ete: [6, 14], automne: [9, 28], hiver: [1, 4] };

// Au milieu de chaque mois, de janvier à décembre ; entre deux, on glisse de l'un à l'autre.
const YEAR = {
  peaks: [1, 0.95, 0.75, 0.5, 0.3, 0.1, 0, 0, 0.1, 0.3, 0.6, 0.9], // neige en montagne
  ground: [1, 0.75, 0.15, 0, 0, 0, 0, 0, 0, 0, 0.15, 0.85], // neige en ville, par touches
  leaves: [0.55, 0.55, 0.75, 0.95, 1, 1, 1, 1, 1, 0.9, 0.7, 0.58], // feuilles restantes aux arbres
  gold: [0.12, 0.05, 0, 0, 0, 0, 0, 0.05, 0.3, 0.9, 1, 0.35], // arbres roux et dorés
  blossom: [0, 0.1, 0.65, 1, 0.45, 0.05, 0, 0, 0, 0, 0, 0], // arbres en fleurs
  almond: [0.35, 1, 0.75, 0.1, 0, 0, 0, 0, 0, 0, 0, 0], // amandiers (mode muslim)
  flowers: [0.05, 0.15, 0.65, 1, 0.9, 0.6, 0.45, 0.35, 0.25, 0.12, 0.05, 0.05], // fleurs des prés
};

/** Nom de la saison d'une date. */
export const seasonAt = (date) => ["hiver", "hiver", "printemps", "printemps", "printemps", "ete", "ete", "ete", "automne", "automne", "automne", "hiver"][date.getMonth()];
/** Réglages du décor (de 0 à 1) pour une saison choisie, ou pour une date. */
export function seasonLook(choice = "auto", date = new Date()) {
  const typical = TYPICAL[choice], month = typical ? typical[0] : date.getMonth(), day = typical ? typical[1] : date.getDate();
  const x = month + (day - 15) / new Date(date.getFullYear(), month + 1, 0).getDate(), i = Math.floor(x), k = x - i, look = { name: typical ? choice : seasonAt(date) };
  for (const [key, v] of Object.entries(YEAR)) look[key] = Math.round((v[(i + 12) % 12] * (1 - k) + v[(i + 13) % 12] * k) * 100) / 100;
  return look;
}
export function savedSeason() {
  try {
    const v = localStorage.getItem(KEY);
    return SEASONS[v] ? v : "auto";
  } catch {
    return "auto";
  }
}
export function saveSeason(v) {
  try {
    localStorage.setItem(KEY, SEASONS[v] ? v : "auto");
  } catch { /* navigation privée : le choix ne dure que le temps de la visite */ }
}

/**
 * Teinte d'un arbre : ce par quoi multiplier le vert de ses feuilles. h et h2 (0 à 1) sont propres à
 * l'arbre, pour qu'il change toujours de la même façon ; pink = part d'arbres en fleurs.
 */
export function leafTint(look, h, h2, pink = look.blossom * 0.42) {
  if (h < pink) return h2 < 0.45 ? [2.9, 1.5, 6.2] : [2.8, 1.02, 4.3]; // fleurs blanches, ou roses
  if (h > 1 - look.gold * 0.85) return h2 < 0.36 ? [2.6, 0.98, 0.42] : h2 < 0.74 ? [2.15, 0.62, 0.34] : [1.75, 0.36, 0.3]; // doré, orangé, roux
  return [1 + look.gold * 0.35, 1 + look.gold * 0.04, 1 - look.gold * 0.25];
}
/** Couleur de l'herbe (multiplie son vert). */
export function grassTint(look) {
  const cold = Math.max(look.ground, look.gold * 0.8);
  return [1 + cold * 0.22 - look.blossom * 0.06, 1 + look.blossom * 0.06 - look.gold * 0.05, 1 + look.ground * 0.5 - look.gold * 0.15];
}
