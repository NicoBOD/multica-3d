// Ordre de dessin des objets pleins : du premier plan vers le fond, le ciel en dernier. Un point caché
// par ce qui est déjà dessiné devant lui n'est pas calculé : la carte graphique travaille jusqu'à trois
// fois moins, et l'image est la même. three range par matière, ce qui dessine souvent le sol et la ville
// d'abord, puis les recouvre.
//
// « Devant » se mesure au point le plus éloigné de chaque objet : une chaise passe avant le sol qui la
// porte, un étage avant la ville. Les objets d'une même tranche de distance restent rangés par
// programme puis par matière, pour ne pas changer de réglages à chaque objet.
import * as THREE from "three";

const LAST = 1e6, STEP = 2; // tranches par doublement de la distance
let programOf = () => 0; // numéro du programme d'une matière, une fois compilée
const ball = new THREE.Sphere(), all = new THREE.Box3();

/** Tranche de distance d'une boule (centre à d mètres, rayon r), du plus proche au plus lointain. */
export const slice = (d, r) => Math.floor(Math.log2(1 + d + r) * STEP);

/** Dit à chaque image où est rangé un objet. box = boîte d'un lot dans le monde, ou rien. */
export function rank(o, eye, moved, box = null) {
  o._program = Array.isArray(o.material) ? 0 : programOf(o.material);
  if (o.material.userData?.last) return void (o._rank = LAST); // le ciel : ce qui reste
  if (box) box.getBoundingSphere(ball);
  else {
    const g = o.boundingSphere ?? o.geometry.boundingSphere ?? (o.geometry.computeBoundingSphere(), o.geometry.boundingSphere);
    if (moved || !o._ball || o._shape !== g) (o._shape = g), (o._ball ??= new THREE.Sphere()).copy(g).applyMatrix4(o.matrixWorld);
    ball.copy(o._ball);
  }
  o._rank = slice(ball.center.distanceTo(eye), Math.max(0, ball.radius));
}
/** Boîte qui réunit les quartiers en vue d'un lot. */
export function boxOfQuarters(list) {
  all.makeEmpty();
  for (const q of list) if (q.on) all.union(q.box);
  return all;
}

/** Qui passe d'abord ? */
export const inOrder = (a, b) =>
  a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.object._rank ?? 0) - (b.object._rank ?? 0) || (a.object._program ?? 0) - (b.object._program ?? 0) || a.material.id - b.material.id || a.z - b.z || a.id - b.id;

/** Remplace le tri de three pour les objets pleins. */
export function useOrder(renderer) {
  programOf = (material) => renderer.properties.get(material).currentProgram?.id ?? 0;
  renderer.setOpaqueSort(inOrder);
}
