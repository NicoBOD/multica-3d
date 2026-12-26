// La place des petites choses sur un poste de travail, et le chemin pour y arriver. Repère d'un poste :
// x vers la droite de l'agent assis, z vers lui, l'origine au milieu de son côté du plateau. L'écran est
// au fond (z = -0,3), le clavier devant (z = 0,12), la tasse à droite, devant (0,66 ; 0,34).
import { lanePath, rowAt } from "./floorplan.js";

export const TOP = 1.1; // dessus du plateau, au-dessus du sol de l'étage
/** Souvenirs, au fond de part et d'autre de l'écran ; colis, à droite ; le chat dort à gauche du clavier. */
export const SPOTS = { keepsakes: [[-0.63, -0.3], [0.77, -0.33], [-0.91, -0.31]], parcel: [0.84, 0.02] };

/** Le poste voisin, à gauche de l'agent assis (là où le chat s'étale), ou rien au bout de la table. */
export function leftOf(st, seats) {
  const s = st.rot ? -1 : 1;
  return seats.find((o) => o !== st && Math.abs(o.pos.z - st.pos.z) < 0.5 && (st.pos.x - o.pos.x) * s > 0 && (st.pos.x - o.pos.x) * s < 2.6) ?? null;
}

/** Point du poste st (x, hauteur au-dessus du plateau, z) dans le monde. */
export function deskPoint(st, elev, x, y, z) {
  const s = st.rot ? -1 : 1; // l'autre côté de la table est tourné d'un demi-tour
  return [st.pos.x + s * x, elev + TOP + y, st.pos.z - s + s * z];
}

/**
 * Chemin d'un point (from) jusqu'au bord du bureau, entre deux chaises : par les allées, la porte de la
 * salle, puis le bout de la table. y = hauteur dans l'allée. Points [x, y, z].
 */
export function deskWay(site, st, from, elev, y = elev + 0.12, gap = -1) {
  const p = site.p, x0 = site.ox - p.W / 2, z0 = site.oz - p.D / 2, s = st.rot ? -1 : 1, floor = elev + 0.18;
  const [door, inside, side] = st.entry, end = st.entry.at(-2), behind = st.entry.at(-1), x = st.pos.x + s * gap;
  const lanes = lanePath(p, rowAt(p, from.z - z0 - 1), from.x - x0, rowAt(p, door.z - z0 - 1), door.x - x0);
  return [...lanes.map(([a, b]) => [x0 + a, y, z0 + b]), [door.x, y, door.z], [inside.x, floor, inside.z], [side.x, floor, side.z], [end.x, floor, end.z], [x, floor, behind.z], [x, floor, st.pos.z]];
}
