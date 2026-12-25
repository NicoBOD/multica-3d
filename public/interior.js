// Aménagement du bureau : le sol, les séparations et la place des pièces. Chaque navigateur garde
// ses choix. Le sol et les séparations valent pour le mode muslim, la place des pièces partout.
import { cleanRooms } from "./floorplan.js";

/** Chaque style existe en sol et en séparations : on peut les accorder ou les mélanger. */
export const FLOORS = {
  riad: { label: "Riad clair", note: "Enduit sable" },
  bois: { label: "Bois", note: "Parquet et pierre" },
  kasbah: { label: "Kasbah", note: "Terre cuite" },
  andalou: { label: "Palais andalou", note: "Pierre claire" },
};
export const WALLS = {
  riad: { label: "Riad clair", note: "Murets blancs" },
  bois: { label: "Moucharabieh", note: "Bois ajouré" },
  kasbah: { label: "Kasbah", note: "Murets crénelés" },
  andalou: { label: "Palais andalou", note: "Arcades blanches" },
};
const KEY = "painel-interieur", FIRST = "riad";

/** Rend un aménagement toujours utilisable, même si ce qui a été gardé est incomplet ou abîmé. */
export function cleanInterior(v) {
  const pick = (set, id) => (typeof id === "string" && Object.hasOwn(set, id) ? id : FIRST);
  return { floor: pick(FLOORS, v?.floor), walls: pick(WALLS, v?.walls), rooms: cleanRooms(v?.rooms) };
}
function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null; // rien de gardé, ou illisible : on repart de l'aménagement d'origine
  }
}
let current = cleanInterior(read());
export const interior = () => current;
/** Change une partie de l'aménagement et la garde pour la prochaine visite. */
export function setInterior(change) {
  current = cleanInterior({ ...current, ...change });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Mémoire du navigateur pleine : le choix vaut jusqu'à la fermeture de la page.
  }
  return current;
}

/**
 * Place où tombe une pièce glissée à la fraction f (0 à 1) d'une rangée. widths = largeurs des autres
 * pièces de la rangée, w = la sienne. Ne dépend que de f : la pièce ne saute pas d'un côté à l'autre.
 */
export function dropIndex(widths, w, f) {
  const total = widths.reduce((s, x) => s + x, w);
  let left = 0, best = 0, near = Infinity;
  for (let i = 0; i <= widths.length; i++) {
    const gap = Math.abs((left + w / 2) / total - f);
    if (gap < near) (near = gap), (best = i);
    left += widths[i] ?? 0;
  }
  return best;
}
