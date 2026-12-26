// La ville en quartiers. Un modèle d'immeuble ou d'arbre est un seul lot, étalé d'un bout à l'autre de
// la ville : il serait dessiné en entier dès qu'on en voit un exemplaire. Ici le lot est rangé par
// carrés, et seuls les carrés en vue sont envoyés à la carte graphique. Le nombre d'appels ne change pas.
import * as THREE from "three";

const SIDE = 44, REST = -40; // côté d'un quartier, en mètres ; plus bas que REST, l'exemplaire est rangé (retiré)
const AROUND = 12; // marge des ombres : leur zone avance par crans, un peu après la vue

/**
 * Range un lot immobile par quartiers. Il s'emploie toujours comme avant (setMatrixAt, setColorAt,
 * needsUpdate) ; world.js appelle cull() à chaque image.
 */
export function quarter(o, side = SIDE) {
  const n = o.instanceMatrix.count, all = o.instanceMatrix.array.slice();
  let tints = null, list = [], stale = true, seen = "", shades = 0, version = 0;
  o.setMatrixAt = (i, m) => (m.toArray(all, i * 16), (stale = true));
  o.getMatrixAt = (i, m) => m.fromArray(all, i * 16);
  o.setColorAt = (i, c) => {
    o.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    c.toArray((tints ??= new Float32Array(n * 3).fill(1)), i * 3), (stale = true);
  };
  if (o.instanceColor) tints = o.instanceColor.array.slice();
  o.raycast = () => {}; // le décor ne se clique pas, et ses numéros changent avec la vue
  function sort() {
    const map = new Map(), g = o.geometry, p = new THREE.Vector3(), W = o.matrixWorld;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere.center.length() + g.boundingSphere.radius, k = W.getMaxScaleOnAxis();
    for (let i = 0; i < n; i++) {
      const j = i * 16, s = Math.sqrt(Math.max(all[j] ** 2 + all[j + 1] ** 2 + all[j + 2] ** 2, all[j + 4] ** 2 + all[j + 5] ** 2 + all[j + 6] ** 2, all[j + 8] ** 2 + all[j + 9] ** 2 + all[j + 10] ** 2));
      if (s < 0.003 || all[j + 13] < REST) continue;
      p.set(all[j + 12], all[j + 13], all[j + 14]).applyMatrix4(W);
      const key = `${Math.floor(p.x / side)},${Math.floor(p.z / side)}`, q = map.get(key) ?? map.set(key, { who: [], box: new THREE.Box3(), far: 0 }).get(key);
      q.who.push(i), q.box.expandByPoint(p), (q.far = Math.max(q.far, s * r * k));
    }
    list = [...map.values()];
    for (const q of list) q.box.expandByScalar(q.far), (q.wide = q.box.clone().expandByScalar(AROUND));
    stale = false, seen = "", version++;
  }
  const quarters = {
    /** Remplit le lot avec les quartiers en vue, et avec ceux dont l'ombre compte. Vrai s'il y a quelque chose à voir. */
    cull(eye, lit, moved) {
      if (moved || stale) sort();
      let now = "", any = false, sum = 0;
      for (let i = 0; i < list.length; i++) {
        const q = list[i], on = eye.intersectsBox(q.box), shade = o.castShadow && lit.intersectsBox(q.wide);
        if (on) any = true;
        if (shade) sum = (Math.imul(sum, 31) + i + 1) | 0;
        now += (q.on = on || shade) ? "1" : "0";
      }
      shades = sum;
      if (now === seen) return any;
      seen = now;
      const a = o.instanceMatrix.array, c = o.instanceColor?.array;
      let k = 0;
      for (const q of list) if (q.on) for (const i of q.who) {
        for (let x = 0; x < 16; x++) a[k * 16 + x] = all[i * 16 + x];
        if (c) for (let x = 0; x < 3; x++) c[k * 3 + x] = tints[i * 3 + x];
        k++;
      }
      o.count = k;
      for (const [t, size] of [[o.instanceMatrix, 16], [o.instanceColor, 3]]) if (t) t.clearUpdateRanges(), t.addUpdateRange(0, Math.max(1, k * size)), (t.needsUpdate = true);
      return any;
    },
    /** Change quand le lot change vraiment (et non quand la vue tourne). */
    get version() {
      return version;
    },
    /** Quartiers dont l'ombre est dessinée, en un nombre : les ombres gardées sont refaites quand il change. */
    get shades() {
      return shades;
    },
    get list() {
      return list;
    },
  };
  o.userData.quarters = quarters;
  return o;
}
