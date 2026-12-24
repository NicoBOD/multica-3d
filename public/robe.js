// Bas de la robe (qamis ou robe longue), commun aux agents et aux fidèles de la mosquée.
import * as THREE from "three";
import { RIG, ease } from "./poses.js";

/** Du bassin jusqu'au sol (origine en haut, hauteur 1), arrondi au-dessus : penché, on ne voit pas l'intérieur. */
export const robeSkirt = (sides) =>
  new THREE.LatheGeometry([[0.375, -1], [0.322, 0], [0.27, 0.07], [0.2, 0.19], [0.1, 0.235], [0, 0.245]].map(([x, y]) => new THREE.Vector2(x, y)), sides);
/** Hauteur du haut de la robe : elle descend quand le buste se penche. */
export const skirtTop = (p) => RIG.hipY + 0.2 + p.y - 0.17 * ease((p.lean - 0.5) / 0.8);
