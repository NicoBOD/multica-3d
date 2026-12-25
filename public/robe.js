// Bas de la robe (qamis, djellaba ou robe longue), commun aux agents et aux passants.
import * as THREE from "three";
import { RIG, ease } from "./poses.js";

/** Plis de l'étoffe : élargissement à la hauteur y (0 en haut, -1 à l'ourlet), a = angle depuis le devant. */
export const pleat = (y, a) => Math.max(0, -y) * (0.05 * Math.cos(a * 7 + 0.6) + 0.028 * Math.cos(a * 4 - 1));
/** En haut, la robe est moins profonde que large, comme le buste. */
export const slim = (y) => 0.9 + 0.1 * Math.min(1, Math.max(0, -y / 0.45));
/** Rayon de la robe, sans les plis. */
export const flare = (y) => {
  const i = Math.max(1, ROWS.findIndex((r) => r[1] >= y)), a = ROWS[i - 1], b = ROWS[i];
  return a[0] + (b[0] - a[0]) * Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1])));
};
const ROWS = [[0.43, -1], [0.425, -0.965], [0.4, -0.72], [0.365, -0.42], [0.338, -0.16], [0.322, 0], [0.27, 0.07], [0.2, 0.19], [0.1, 0.235], [0, 0.245]];

/**
 * Du bassin jusqu'au sol (origine en haut, hauteur 1), avec des plis qui s'ouvrent vers le bas.
 * Arrondi au-dessus : penché, on ne voit pas l'intérieur. trim = ourlet et bande de devant plus clairs.
 */
export function robeSkirt(sides, { trim = 0 } = {}) {
  const g = new THREE.LatheGeometry(ROWS.map(([x, y]) => new THREE.Vector2(x, y)), Math.max(20, sides)), p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, -z), wave = 1 + pleat(y, a);
    p.setXYZ(i, x * wave * 0.97, y, z * wave * slim(y));
    const lit = trim && ((y < -0.95 || (Math.abs(a) < 0.13 && y < 0.05)) ? 1 + trim : 1);
    col.fill(lit || 1, i * 3, i * 3 + 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
/** Hauteur du haut de la robe : elle descend quand le buste se penche. */
export const skirtTop = (p) => RIG.hipY + 0.2 + p.y - 0.17 * ease((p.lean - 0.5) / 0.8);
