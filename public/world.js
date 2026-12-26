// Positions : un seul parcours de la scène par image. Ce qui n'a pas bougé n'est pas recalculé, ce qui
// est caché n'est pas visité. Au passage, on relève les étiquettes à placer et ce qui porte une ombre.
import * as THREE from "three";
import { boxOfQuarters, rank } from "./order.js";

/** Calques des objets qui portent une ombre : immobiles, ou en mouvement (voir shadows.js). */
export const STILL = 2, MOVING = 3;
const STILL_BIT = 1 << STILL, MOVING_BIT = 1 << MOVING, CHECK = 45; // on ne trie que toutes les 45 images

// Une matière d'ombre par sorte d'objet : la partager oblige à changer de programme à chaque objet.
const depth = {};
const depthOf = (kind) => (depth[kind] ??= new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
const kindOf = (o) => (o.isSkinnedMesh ? "peau" : o.isInstancedMesh ? (o.instanceColor ? "lot coloré" : "lot") : "simple");
const cut = (m) => m.alphaTest > 0 || m.alphaMap || m.displacementMap;
/**
 * Matière jumelle : la même, réglages et changements compris (elle en hérite), mais avec son propre
 * programme. Une matière partagée entre un lot et un objet simple en changerait à chaque passage.
 */
let twinId = 1e6;
const twins = new WeakMap();
function twinOf(m, kind) {
  if (Array.isArray(m) || (m.transparent && m.side === THREE.DoubleSide)) return m;
  const known = twins.get(m) ?? twins.set(m, { first: kind }).get(m);
  if (known.first === kind) return m;
  return (known[kind] ??= Object.create(m, { id: { value: twinId++ }, uuid: { value: THREE.MathUtils.generateUUID() }, _listeners: { value: undefined, writable: true } }));
}

const FAR_DOWN = -40; // les objets retirés sont rangés sous la scène
/** Boîte qui contient tous les exemplaires d'un lot, sans ceux qui sont rangés. */
function boxOf(o, box) {
  const a = o.instanceMatrix.array, g = o.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const { center: c, radius } = g.boundingSphere, r = c.length() + radius;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, big = 0;
  for (let i = 0, k = 0; i < o.count; i++, k += 16) {
    const s = Math.max(a[k] * a[k] + a[k + 1] * a[k + 1] + a[k + 2] * a[k + 2], a[k + 4] * a[k + 4] + a[k + 5] * a[k + 5] + a[k + 6] * a[k + 6], a[k + 8] * a[k + 8] + a[k + 9] * a[k + 9] + a[k + 10] * a[k + 10]);
    const x = a[k + 12], y = a[k + 13], z = a[k + 14];
    if (s < 1e-5 || y < FAR_DOWN) continue;
    if (s > big) big = s;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const e = r * Math.sqrt(big);
  box.min.set(x0 - e, y0 - e, z0 - e), box.max.set(x1 + e, y1 + e, z1 + e);
  return box;
}

/** sun = lumière à ombres : ce qui bouge hors de sa zone n'a pas d'ombre à dessiner. */
export function createWorld(scene, sun) {
  scene.matrixWorldAutoUpdate = false; // c'est update() qui s'en charge
  const labels = [], plainUpdate = THREE.Object3D.prototype.updateMatrixWorld;
  const eye = new THREE.Frustum(), lit = new THREE.Frustum(), m4 = new THREE.Matrix4(), eyeAt = new THREE.Vector3(), from = new THREE.Vector3();
  let turn = 0, stamp = 0;

  /** Un lot entièrement hors du champ n'est pas dessiné (three ne sait trier que les objets simples). */
  function cull(o, moved) {
    const quarters = o.userData.quarters;
    if (quarters) return void (quarters.cull(eye, lit, moved) ? (o.layers.mask |= 1) : (o.layers.mask &= ~1));
    const version = o.instanceMatrix.version;
    if (!o._box || moved || version !== o._boxed || o.count !== o._count) {
      o._boxed = version, o._count = o.count, o.frustumCulled = false;
      boxOf(o, (o._box ??= new THREE.Box3())).applyMatrix4(o.matrixWorld);
    }
    if (eye.intersectsBox(o._box)) o.layers.mask |= 1;
    else o.layers.mask &= ~1;
  }

  /** Vrai si la position, l'orientation ou la taille ont changé depuis la dernière image. */
  function shifted(o) {
    const { position: p, quaternion: q, scale: s } = o, w = o._was;
    if (!w) return (o._was = [p.x, p.y, p.z, q.x, q.y, q.z, q.w, s.x, s.y, s.z]), true;
    if (w[0] === p.x && w[1] === p.y && w[2] === p.z && w[3] === q.x && w[4] === q.y && w[5] === q.z && w[6] === q.w && w[7] === s.x && w[8] === s.y && w[9] === s.z) return false;
    w[0] = p.x, w[1] = p.y, w[2] = p.z, w[3] = q.x, w[4] = q.y, w[5] = q.z, w[6] = q.w, w[7] = s.x, w[8] = s.y, w[9] = s.z;
    return true;
  }

  /** Range l'objet parmi les ombres immobiles ou mobiles. */
  function sort(o, moved) {
    const quarters = o.userData.quarters, version = quarters ? quarters.version : o.isInstancedMesh ? o.instanceMatrix.version : 0;
    if (moved || o.isSkinnedMesh || version !== o._version || o._turn !== turn - 1) o._quiet = turn;
    o._version = version, o._turn = turn;
    if (o._quiet !== turn && turn % CHECK === 0 && turn - o._quiet >= CHECK) o.layers.mask = (o.layers.mask | STILL_BIT) & ~MOVING_BIT;
    else if (o._quiet === turn || !(o.layers.mask & STILL_BIT)) o.layers.mask = (o._box && !lit.intersectsBox(o._box) ? o.layers.mask & ~MOVING_BIT : o.layers.mask | MOVING_BIT) & ~STILL_BIT;
    if (o.layers.mask & STILL_BIT) stamp = Math.imul(stamp ^ o.id, 16777619) + o.geometry.id + (quarters ? quarters.shades : o.isInstancedMesh ? o.count : 0) | 0;
    if (!o.customDepthMaterial && !(Array.isArray(o.material) ? o.material.some(cut) : cut(o.material))) o.customDepthMaterial = depthOf(kindOf(o));
  }

  function visit(o, force) {
    if (!o.visible) return void (o._late = true); // à refaire en entier quand il reviendra
    if (o._late) (force = true), (o._late = false);
    if (o.updateMatrixWorld !== plainUpdate && !o.isSkinnedMesh) return o.updateMatrixWorld(true);
    if (o.matrixAutoUpdate && shifted(o)) o.updateMatrix();
    if (o.matrixWorldNeedsUpdate) (force = true), (o.matrixWorldNeedsUpdate = false);
    if (force) {
      o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      if (o.isSkinnedMesh && o.bindMode === THREE.AttachedBindMode) o.bindMatrixInverse.copy(o.matrixWorld).invert();
    }
    if (o.isMesh) {
      if (!o._twin) (o._twin = true), (o.material = twinOf(o.material, kindOf(o)));
      if (o.isSkinnedMesh) o.userData.refine?.(from.setFromMatrixPosition(o.matrixWorld).distanceTo(eyeAt));
      if (o.isInstancedMesh) cull(o, force), o.castShadow && sort(o, force);
      else if (o.castShadow && o.layers.mask & 1) sort(o, force);
      if (o.layers.mask & 1) rank(o, eyeAt, force, o._box ?? (o.userData.quarters && boxOfQuarters(o.userData.quarters.list)));
    } else if (o.isCSS2DObject) labels.push(o);
    const list = o.children;
    for (let i = 0; i < list.length; i++) visit(list[i], force);
  }

  return {
    /** Étiquettes visibles, dans l'ordre de la scène (liste réutilisée d'une image à l'autre). */
    labels,
    update(camera) {
      turn++, (stamp = 0), (labels.length = 0);
      camera.updateMatrixWorld(), eyeAt.setFromMatrixPosition(camera.matrixWorld);
      eye.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      const c = sun.shadow.camera;
      lit.setFromProjectionMatrix(m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
      for (const o of scene.children) visit(o, false);
    },
    /** Change dès qu'une ombre immobile apparaît, disparaît ou se met à bouger. */
    get stamp() {
      return stamp;
    },
  };
}
