// Finesse selon la distance : de près, la forme entière ; de loin, une forme légère que l'œil ne
// distingue pas. Chaque pièce répétée (un bras, une roue, un chat…) a jusqu'à trois lots, et un
// exemplaire passe de l'un à l'autre quand la caméra s'approche ou s'éloigne. Un lot ne contient que ce
// qui est montré : ce qui est caché ne coûte rien, ni à l'image ni aux ombres.
import * as THREE from "three";

/** Distances, en mètres, où l'on passe à la forme légère puis à la forme minimale. */
export const NEAR = 40, FAR = 90;
const SLACK = 0.07; // marge des deux côtés d'un seuil : pas d'aller-retour quand on s'y promène
let reach = 1, lens = 1;
/** k > 1 : les formes entières se voient de plus loin (qualité maximale) ; k < 1 : de moins loin. */
export const setReach = (k) => (reach = k);
/** Hauteur de l'image, en points : plus elle est grande, plus on distingue de détails au même endroit. */
export const setLens = (px) => (lens = Math.min(1.6, Math.max(0.8, px / 1000)));
/** Palier à la distance d : 0 entier, 1 léger, 2 minimal. was = palier actuel, ou -1 si l'objet arrive. */
export function tierAt(d, was = -1, k = reach) {
  d /= k * lens;
  const near = was < 0 ? NEAR : NEAR * (was > 0 ? 1 - SLACK : 1 + SLACK), far = was < 0 ? FAR : FAR * (was > 1 ? 1 - SLACK : 1 + SLACK);
  return d < near ? 0 : d < far ? 1 : 2;
}

let spare = 1; // formes de personnages à préparer dans cette image : une seule, pour ne pas la retarder
/** Où est la caméra (rio.js la donne à chaque image). */
const eye = new THREE.Vector3(1e9, 0, 0), spot = new THREE.Vector3();
export const setEye = (p) => (eye.copy(p), (spare = 1));
/** Distance de la caméra à un objet posé par la matrice m dans le groupe root. */
export const farFrom = (root, m) => spot.setFromMatrixPosition(m).applyMatrix4(root.matrixWorld).distanceTo(eye);

const kept = new WeakMap(); // forme → { pas : forme légère }
/**
 * Morceaux d'un seul tenant d'une forme (le crâne, la chevelure posée dessus, un bouton…) : simplifiés
 * à part, ils ne se mélangent pas. Les tout petits, qui disparaîtraient, sont fondus ensemble (0).
 */
function piecesOf(p, n, index, total, small) {
  const up = new Int32Array(n), same = new Map(), box = new Map(), out = new Int32Array(n);
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, fine = (v) => Math.round(v * 5000) + 65536;
  for (let i = 0; i < n; i++) {
    const key = (fine(p[i * 3]) * 131072 + fine(p[i * 3 + 1])) * 131072 + fine(p[i * 3 + 2]), j = same.get(key);
    j === undefined ? same.set(key, (up[i] = i)) : (up[i] = j);
  }
  for (let t = 0; t < total; t += 3) {
    const a = top(index ? index[t] : t);
    for (let k = 1; k < 3; k++) up[top(index ? index[t + k] : t + k)] = a;
  }
  for (let i = 0; i < n; i++) {
    const r = top(i), b = box.get(r) ?? box.set(r, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]).get(r);
    for (let k = 0; k < 3; k++) (b[k] = Math.min(b[k], p[i * 3 + k])), (b[k + 3] = Math.max(b[k + 3], p[i * 3 + k]));
  }
  let id = 0;
  for (const b of box.values()) if (Math.max(b[3] - b[0], b[4] - b[1], b[5] - b[2]) > small) b[6] = ++id;
  for (let i = 0; i < n; i++) out[i] = box.get(top(i))[6];
  return out;
}
/** Os principal d'un point : celui qui pèse le plus. */
const boneOf = (I, W, i) => {
  let k = i * 4;
  for (let j = k + 1; j < i * 4 + 4; j++) if (W[j] > W[k]) k = j;
  return I[k];
};
/**
 * Forme légère : les points d'une même case de côté cell n'en font plus qu'un. Les arêtes vives, les
 * couleurs franches et les os sont gardés ; couleurs, normales et images sont des moyennes.
 */
export function lighten(geo, cell) {
  const known = kept.get(geo) ?? kept.set(geo, new Map()).get(geo);
  if (known.has(cell)) return known.get(cell);
  const at = geo.attributes, n = at.position.count, p = at.position.array, nor = at.normal.array, col = at.color?.array, uv = at.uv?.array, bones = at.skinIndex?.array, weights = at.skinWeight?.array, index = geo.index?.array, total = index ? index.length : n;
  const cells = new Map(), corners = new Map(), cellOf = new Int32Array(n), cornerOf = new Int32Array(n), sum = [], from = [];
  const piece = piecesOf(p, n, index, total, cell * 2.5), mean = new Float64Array(n * 9); // par coin : normale, couleur, image, nombre
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    // Décalage d'une demi-case : un objet centré garde un point de chaque côté, et reste symétrique.
    const key = piece[i] * 1073741824 + (Math.floor(x / cell + 0.5) + 512) * 1048576 + (Math.floor(y / cell + 0.5) + 512) * 1024 + (Math.floor(z / cell + 0.5) + 512);
    let c = cells.get(key);
    if (c === undefined) cells.set(key, (c = sum.length / 4)), sum.push(0, 0, 0, 0);
    sum[c * 4] += x, sum[c * 4 + 1] += y, sum[c * 4 + 2] += z, sum[c * 4 + 3]++;
    cellOf[i] = c;
    const a = nor[i * 3], b = nor[i * 3 + 1], d = nor[i * 3 + 2], A = Math.abs(a), B = Math.abs(b), D = Math.abs(d), face = A > B && A > D ? (a > 0 ? 0 : 1) : B > D ? (b > 0 ? 2 : 3) : d > 0 ? 4 : 5;
    const level = (v) => Math.min(3, (v * 2.2) | 0), tone = col ? level(col[i * 3]) * 16 + level(col[i * 3 + 1]) * 4 + level(col[i * 3 + 2]) : 0, patch = uv ? (Math.floor(uv[i * 2] * 4) & 7) * 8 + (Math.floor(uv[i * 2 + 1] * 4) & 7) : 0;
    const corner = (((c * 64 + patch) * 64 + (bones ? boneOf(bones, weights, i) & 63 : 0)) * 8 + face) * 64 + tone;
    let k = corners.get(corner);
    if (k === undefined) corners.set(corner, (k = from.length)), from.push(i);
    k *= 9;
    mean[k] += a, mean[k + 1] += b, mean[k + 2] += d, mean[k + 8]++;
    if (col) mean[k + 3] += col[i * 3], mean[k + 4] += col[i * 3 + 1], mean[k + 5] += col[i * 3 + 2];
    if (uv) mean[k + 6] += uv[i * 2], mean[k + 7] += uv[i * 2 + 1];
    cornerOf[i] = k / 9;
  }
  const idx = [], seen = new Set(), size = sum.length / 4, light = new THREE.BufferGeometry();
  for (const g of geo.groups.length ? geo.groups : [{ start: 0, count: total }]) {
    const first = idx.length;
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = index ? index[t] : t, b = index ? index[t + 1] : t + 1, c = index ? index[t + 2] : t + 2, x = cellOf[a], y = cellOf[b], z = cellOf[c];
      if (x === y || y === z || z === x) continue; // triangle réduit à un point ou à un trait
      // Même triangle, même sens : une fois suffit.
      const lo = Math.min(x, y, z), key = lo === x ? (x * size + y) * size + z : lo === y ? (y * size + z) * size + x : (z * size + x) * size + y;
      if (seen.has(key)) continue;
      seen.add(key), idx.push(cornerOf[a], cornerOf[b], cornerOf[c]);
    }
    if (geo.groups.length) light.addGroup(first, idx.length - first, g.materialIndex);
  }
  const m = from.length, make = (name, size, put, List = Float32Array) => {
    const a = new List(m * size);
    for (let k = 0; k < m; k++) put(a, k * size, from[k], k * 9);
    light.setAttribute(name, new THREE.BufferAttribute(a, size));
  };
  make("position", 3, (a, o, i) => { const c = cellOf[i] * 4; for (let k = 0; k < 3; k++) a[o + k] = sum[c + k] / sum[c + 3]; });
  make("normal", 3, (a, o, i, k) => { const l = Math.hypot(mean[k], mean[k + 1], mean[k + 2]) || 1; for (let j = 0; j < 3; j++) a[o + j] = mean[k + j] / l; });
  if (col) make("color", 3, (a, o, i, k) => { for (let j = 0; j < 3; j++) a[o + j] = mean[k + 3 + j] / mean[k + 8]; });
  if (uv) make("uv", 2, (a, o, i, k) => { for (let j = 0; j < 2; j++) a[o + j] = mean[k + 6 + j] / mean[k + 8]; });
  if (bones) make("skinIndex", 4, (a, o, i) => { for (let j = 0; j < 4; j++) a[o + j] = bones[i * 4 + j]; }, Uint16Array), make("skinWeight", 4, (a, o, i) => { for (let j = 0; j < 4; j++) a[o + j] = weights[i * 4 + j]; });
  light.setIndex(idx);
  known.set(cell, light);
  return light;
}

const LIGHT = 0.06, LEAST = 0.13; // côté d'une case, en mètres : environ deux points d'écran à la distance où la forme sert
/** Les trois formes d'une pièce. size = échelle à laquelle elle est posée ; fine = trop petite pour être vue de loin. */
export const forms = (geo, size = 1, fine = false) => [geo, lighten(geo, LIGHT / size), fine ? null : lighten(geo, LEAST / size)];

/**
 * Un personnage articulé : ses formes légères sont préparées à la première fois où il est loin, une par
 * image. À appeler avant que la forme entière ne soit libérée (voir shed dans batch.js). world.js
 * appelle mesh.userData.refine(distance) à chaque image.
 */
export function refine(mesh) {
  const full = mesh.geometry, shapes = [full, null, null];
  let tier = 0, raw = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(full.attributes)) raw.setAttribute(k, new THREE.BufferAttribute(a.array, a.itemSize));
  raw.setIndex(new THREE.BufferAttribute(full.index.array, 1)), (raw.groups = full.groups);
  mesh.userData.refine = (d) => {
    const want = tierAt(d, tier, Math.max(0.9, reach)); // les agents restent soignés, même quand la machine peine
    if (want === tier && mesh.geometry === shapes[tier]) return;
    tier = want;
    if (!shapes[want] && spare > 0) {
      spare--, (shapes[want] = lighten(raw, want > 1 ? LEAST : LIGHT));
      if (shapes[1] && shapes[2]) raw = null;
    }
    mesh.geometry = shapes[want] ?? shapes[want - 1] ?? full;
  };
  return () => shapes.forEach((g) => g?.dispose());
}

const OUT = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0);
/**
 * n exemplaires d'une forme, rangés par palier. geos = [entière, légère, minimale] ; une forme absente
 * (null) ne se voit plus à ce palier. S'emploie comme un InstancedMesh (setMatrixAt, setColorAt), avec
 * en plus tier(i, palier) ; palier -1 = caché. mats = matière, ou une par palier.
 */
export function createTiers(root, geos, mats, n, { cast = true, receive = true } = {}) {
  const at = new Int8Array(n).fill(-1), slot = new Int32Array(n), tints = new Float32Array(n * 3).fill(1);
  let tinted = false, shown = true, shade = true;
  const lots = geos.map((geo, t) => {
    if (!geo) return null;
    const o = new THREE.InstancedMesh(geo, Array.isArray(mats) ? mats[t] : mats, n);
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.castShadow = cast, o.receiveShadow = receive, o.frustumCulled = false, o.count = 0, o.visible = false;
    root.add(o);
    return { o, who: new Int32Array(n), dirty: false };
  });
  const color = (lot, s, i) => {
    lot.o.instanceColor.array.set(tints.subarray(i * 3, i * 3 + 3), s * 3), (lot.recolor = true);
  };
  return {
    lots: lots.flatMap((l) => l?.o ?? []),
    /** Change un exemplaire de palier ; vrai si sa position est à redonner. */
    tier(i, t) {
      if (at[i] === t) return false;
      const from = lots[at[i]], to = lots[t];
      if (from) {
        // Le dernier du lot prend la place libérée.
        const s = slot[i], last = --from.o.count, j = from.who[last], a = from.o.instanceMatrix.array;
        if (s !== last) a.copyWithin(s * 16, last * 16, last * 16 + 16), (from.who[s] = j), (slot[j] = s), tinted && color(from, s, j);
        from.dirty = true;
      }
      at[i] = t;
      if (to) (to.who[(slot[i] = to.o.count++)] = i), tinted && color(to, slot[i], i), OUT.toArray(to.o.instanceMatrix.array, slot[i] * 16), (to.dirty = true);
      return Boolean(to);
    },
    tierOf: (i) => at[i],
    setMatrixAt(i, m) {
      const lot = lots[at[i]];
      if (lot) m.toArray(lot.o.instanceMatrix.array, slot[i] * 16), (lot.dirty = true);
    },
    getMatrixAt(i, m) {
      return lots[at[i]] ? m.fromArray(lots[at[i]].o.instanceMatrix.array, slot[i] * 16) : m.copy(OUT);
    },
    setColorAt(i, c) {
      if (!tinted) {
        tinted = true;
        for (const l of lots) if (l) l.o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
      }
      c.toArray(tints, i * 3);
      if (lots[at[i]]) color(lots[at[i]], slot[i], i);
    },
    /** Envoie ce qui a changé ; à appeler une fois par image. */
    flush() {
      for (const l of lots) {
        if (!l) continue;
        const { o } = l, count = o.count;
        o.visible = shown && count > 0;
        if (!count) continue;
        if (l.dirty) send(o.instanceMatrix, count * 16), (l.dirty = false);
        if (l.recolor) send(o.instanceColor, count * 3), (l.recolor = false);
      }
    },
    set visible(on) {
      shown = on;
      for (const l of lots) if (l) l.o.visible = on && l.o.count > 0;
    },
    get visible() {
      return shown;
    },
    /** Ombre portée, ou non (qualité légère). */
    set castShadow(on) {
      shade = on;
      for (const l of lots) if (l) l.o.castShadow = shade && cast;
    },
  };
}
/** N'envoie que le début utile d'une liste, au lieu de toute la réserve. */
function send(attribute, length) {
  attribute.clearUpdateRanges(), attribute.addUpdateRange(0, length), (attribute.needsUpdate = true);
}
