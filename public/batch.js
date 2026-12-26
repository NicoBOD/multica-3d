// Fluidité : regroupe des centaines de petits objets en quelques gros blocs.
//  - bake(groupe) : fusionne tout ce qui est fixe (murs, meubles, plantes…).
//  - skin(racine, os) : fait d'un personnage articulé une seule pièce, déformée par ses os.
// Les objets d'origine restent en place, sur un calque que la caméra ne voit pas : les clics
// (qui cherchent le bureau, l'agent…) continuent donc de fonctionner comme avant.
import * as THREE from "three";
import { grain } from "./noise.js";
import { refine } from "./tiers.js";
import { matter } from "./matter.js";
import { roomLight } from "./roomlight.js";

/** Calque des objets remplacés par un bloc. À activer dans le Raycaster. */
export const HIDDEN_LAYER = 1;

const round = (v, step) => Math.round(v / step) * step;
const MAPS = ["map", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "aoMap", "lightMap", "bumpMap"];
/** Matière unie, sans image, ni grain réglé à part, ni lumière propre (même éteinte : elle s'allume la nuit) : sa couleur peut être portée par les sommets. */
const isPlain = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.vertexColors && !m.userData.grain && MAPS.every((k) => !m[k]) && m.emissive.getHex() === 0;
const plainCache = new Map();
function plainMaterial(m, rough = 0) {
  const o = {
    roughness: round(m.roughness, 0.2), metalness: round(m.metalness, 0.25), side: m.side, flatShading: m.flatShading,
    transparent: m.transparent, opacity: m.transparent ? round(m.opacity, 0.01) : 1, depthWrite: m.depthWrite,
  };
  // Pierre, enduit, bois : du grain de près (jamais sur ce qui bouge, car il suit la position dans le monde).
  if (o.roughness <= 0.7 || o.transparent || o.metalness >= 0.2) rough = 0;
  const kind = m.userData.matter; // bois et tissus : leur trame remplace le grain (voir matter.js)
  if (kind) rough = 0;
  const key = JSON.stringify(o) + (kind ?? rough), make = () => new THREE.MeshStandardMaterial({ ...o, vertexColors: true });
  if (!plainCache.has(key)) plainCache.set(key, roomLight(kind ? matter(make(), kind) : rough ? grain(make(), rough) : make()));
  return plainCache.get(key);
}

/** Morceaux d'un objet : un par matière. */
function partsOf(mesh) {
  const g = mesh.geometry, total = g.index ? g.index.count : g.attributes.position.count;
  if (!Array.isArray(mesh.material)) return [{ mesh, material: mesh.material, start: 0, count: total }];
  return g.groups.map((r) => ({ mesh, material: mesh.material[r.materialIndex], start: r.start, count: Math.min(r.count, total - r.start) })).filter((p) => p.material);
}

const v = new THREE.Vector3(), n3 = new THREE.Matrix3(), m4 = new THREE.Matrix4();
/** Fusionne des morceaux. place(mesh) = matrice à appliquer ; bone(mesh) = numéro d'os (ou rien). */
function merge(parts, place, { color = false, uv = false, bone = null, tint = false } = {}) {
  let nv = 0, ni = 0;
  for (const p of parts) {
    const { index, attributes } = p.mesh.geometry;
    if (index) {
      let lo = Infinity, hi = -1;
      for (let i = p.start; i < p.start + p.count; i++) {
        const k = index.getX(i);
        if (k < lo) lo = k;
        if (k > hi) hi = k;
      }
      p.lo = lo;
      p.nv = hi - lo + 1;
    } else {
      p.lo = p.start;
      p.nv = Math.min(p.count, attributes.position.count - p.start);
    }
    nv += p.nv;
    ni += p.count;
  }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new (nv < 65536 ? Uint16Array : Uint32Array)(ni);
  const col = color ? new Float32Array(nv * 3) : null, uvs = uv ? new Float32Array(nv * 2) : null;
  const bi = bone ? new Uint16Array(nv * 4) : null, bw = bone ? new Float32Array(nv * 4) : null;
  let ov = 0, oi = 0;
  for (const p of parts) {
    const { index, attributes: at } = p.mesh.geometry, m = place(p.mesh, m4);
    n3.getNormalMatrix(m);
    const c = p.material.color, b = bone?.(p.mesh), soft = bone && p.mesh.userData.weights;
    for (let i = 0; i < p.nv; i++) {
      const s = p.lo + i, d = ov + i;
      v.fromBufferAttribute(at.position, s).applyMatrix4(m).toArray(pos, d * 3);
      if (at.normal) v.fromBufferAttribute(at.normal, s).applyMatrix3(n3).normalize().toArray(nor, d * 3);
      if (col) p.material.vertexColors && at.color ? (v.fromBufferAttribute(at.color, s), tint && (v.x *= c.r, v.y *= c.g, v.z *= c.b), v.toArray(col, d * 3)) : c.toArray(col, d * 3);
      if (uvs && at.uv) (uvs[d * 2] = at.uv.getX(s)), (uvs[d * 2 + 1] = at.uv.getY(s));
      if (soft) {
        // Tissu souple : le point est partagé entre plusieurs os.
        const mix = soft(at.position.getX(s), at.position.getY(s), at.position.getZ(s)).filter((m) => m[1] > 0.001).slice(0, 4), sum = mix.reduce((t, m) => t + m[1], 0);
        mix.forEach(([o, w], k) => ((bi[d * 4 + k] = bone(o)), (bw[d * 4 + k] = w / sum)));
      } else if (bi) (bi[d * 4] = b), (bw[d * 4] = 1);
    }
    for (let i = 0; i < p.count; i++) idx[oi + i] = (index ? index.getX(p.start + i) : p.start + i) - p.lo + ov;
    ov += p.nv;
    oi += p.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (uvs) g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  if (bi) g.setAttribute("skinIndex", new THREE.BufferAttribute(bi, 4)), g.setAttribute("skinWeight", new THREE.BufferAttribute(bw, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/**
 * Une fois la forme envoyée à la carte graphique, sa copie en mémoire ne sert plus : elle est libérée.
 * Réservé aux formes dessinées telles quelles, jamais relues ni refusionnées.
 */
function shed(g) {
  g.computeBoundingSphere();
  const { skinIndex: bones, skinWeight: weights } = g.attributes;
  if (bones) { // numéros d'os sur un octet, poids sur deux : deux fois moins à lire pour chaque point
    if (bones.array.every((v) => v < 256)) g.setAttribute("skinIndex", new THREE.BufferAttribute(Uint8Array.from(bones.array), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(Uint16Array.from(weights.array, (v) => Math.round(v * 65535)), 4, true));
  }
  const drop = function () {
    this.array = null;
  };
  for (const a of [...Object.values(g.attributes), g.index]) a?.onUpload(drop);
  return g;
}
// Une forme libérée ne se touche plus : les clics visent les objets d'origine, gardés à part (voir reach).
const cast = THREE.Mesh.prototype.raycast;
THREE.Mesh.prototype.raycast = function (raycaster, hits) {
  if (this.geometry.attributes.position?.array) cast.call(this, raycaster, hits);
};

/**
 * Fusionne les objets fixes d'un groupe. Ce qui bouge, change de couleur ou s'affiche par
 * moments doit porter userData.live = true : il est laissé tel quel, avec tout son contenu.
 * rough = force du grain des matières mates (0 : aucun).
 */
export function bake(root, { rough = 0.9 } = {}) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const sets = new Map(), meshes = [];
  const visit = (o) => {
    if (o !== root && (o.userData.live || !o.visible)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.baked && o.layers.isEnabled(0) && o.matrixWorld.determinant() > 0) {
      meshes.push(o);
      for (const p of partsOf(o)) {
        const plain = isPlain(p.material);
        const material = plain ? plainMaterial(p.material, rough) : p.material;
        const key = `${material.uuid}:${o.castShadow}:${o.receiveShadow}:${o.renderOrder}`;
        if (!sets.has(key)) sets.set(key, { material, plain, o, parts: [] });
        sets.get(key).parts.push(p);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  const done = new Set();
  // Un objet seul dans son lot reste tel quel : il n'y a rien à gagner.
  const lone = (s) => s.parts.length === 1 && !Array.isArray(s.parts[0].mesh.material);
  for (const s of sets.values()) {
    if (lone(s)) continue;
    const { material, plain, o, parts } = s;
    const block = new THREE.Mesh(shed(merge(parts, (m, out) => out.multiplyMatrices(inverse, m.matrixWorld), { color: plain || material.vertexColors, uv: !plain && (material.userData.uv || MAPS.some((k) => material[k])) })), material);
    block.castShadow = o.castShadow;
    block.receiveShadow = o.receiveShadow;
    block.renderOrder = o.renderOrder;
    block.userData.baked = true;
    root.add(block);
    for (const p of parts) done.add(p.mesh);
  }
  for (const m of done) m.layers.set(HIDDEN_LAYER);
  prune(root);
  return root;
}
/**
 * Sort de l'arbre ce qui n'est plus dessiné, pour ne plus le parcourir à chaque image. Chaque objet
 * garde son parent, et le groupe la liste (userData.picks) : les clics le trouvent avec reach().
 */
function prune(root) {
  const plain = (o) => o.type === "Group" || o.type === "Object3D";
  const dead = (o) => !o.userData.live && o.visible && (o.isMesh ? !o.layers.isEnabled(0) && o.layers.isEnabled(HIDDEN_LAYER) : plain(o) && (o.children.length > 0 || Boolean(o.userData.picks))) && o.children.every(dead);
  const picks = (root.userData.picks ??= []);
  const visit = (o) => {
    const kept = o.children.filter((c) => !dead(c));
    if (kept.length < o.children.length) picks.push(...o.children.filter(dead)), (o.children = kept);
    for (const c of kept) if (!c.userData.live) visit(c);
  };
  visit(root);
}
/** Un groupe et tout ce que prune() en a sorti. */
export function reach(root, out = []) {
  out.push(root);
  root.traverse((o) => o.userData.picks?.forEach((p) => reach(p, out)));
  return out;
}
/** Formes et images dont se sert un objet. */
function held(root, out = new Set()) {
  root.traverse((o) => {
    if (o.geometry) out.add(o.geometry);
    for (const m of [o.material ?? []].flat()) for (const k of MAPS) if (m[k]) out.add(m[k]);
  });
  return out;
}
/** Libère la mémoire graphique des groupes retirés, sauf ce que la scène utilise encore. */
export function release(roots, scene) {
  if (!roots.length) return;
  const all = (list) => ({ traverse: (f) => list.flatMap((r) => reach(r)).forEach((r) => r.traverse(f)) });
  const used = held(all([scene]));
  for (const x of held(all(roots))) if (!used.has(x)) x.dispose();
}

/** Clic sur un personnage : un volume simple, des pieds à la tête, au lieu de ses 20 000 triangles. */
const BODY = new THREE.Box3(new THREE.Vector3(-0.42, 0, -0.42), new THREE.Vector3(0.42, 2.1, 0.42)), inv = new THREE.Matrix4(), ray = new THREE.Ray(), spot = new THREE.Vector3();
function clickBody(raycaster, hits) {
  ray.copy(raycaster.ray).applyMatrix4(inv.copy(this.matrixWorld).invert());
  if (!ray.intersectBox(BODY, spot)) return;
  const point = spot.clone().applyMatrix4(this.matrixWorld), distance = raycaster.ray.origin.distanceTo(point);
  if (distance >= raycaster.near && distance <= raycaster.far) hits.push({ distance, point, object: this });
}

/**
 * Transforme un personnage (groupes + objets) en une seule pièce. bones = objets qui bougent ;
 * chaque morceau suit son os le plus proche, ou plusieurs avec userData.weights (voir body.js). La racine doit être à l'origine, au repos.
 */
export function skin(root, bones) {
  root.updateMatrixWorld(true);
  const number = new Map(bones.map((b, i) => [b, i]));
  const boneOf = (o) => {
    while (o && !number.has(o)) o = o.parent;
    return number.get(o) ?? 0;
  };
  const parts = [];
  root.traverse((o) => o.isMesh && o.visible && parts.push(...partsOf(o)));
  const textured = parts.filter((p) => p.material.map), plain = parts.filter((p) => !p.material.map);
  const place = (m) => m.matrixWorld;
  const geo = merge([...plain, ...textured], place, { color: true, uv: textured.length > 0, bone: boneOf, tint: true });
  const materials = [roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }))];
  if (textured.length) {
    const count = (list) => list.reduce((s, p) => s + p.count, 0);
    geo.addGroup(0, count(plain), 0);
    geo.addGroup(count(plain), count(textured), 1);
    materials.push(roomLight(new THREE.MeshStandardMaterial({ map: textured[0].material.map, vertexColors: true, roughness: 0.8 })));
  }
  const mesh = new THREE.SkinnedMesh(geo, textured.length ? materials : materials[0]), free = refine(mesh);
  shed(geo);
  mesh.raycast = clickBody;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.bind(new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert())), new THREE.Matrix4());
  // Enveloppe fixe, assez grande pour toutes les positions (debout, prosterné, assis).
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, -0.4), 2.3);
  // Les objets d'origine ne sont plus dessinés ; on garde ceux qui portent une articulation (la tête porte les yeux).
  const carries = (o) => number.has(o) || o.children.some(carries);
  const extra = [];
  root.traverse((o) => o.isMesh && (carries(o) ? o.layers.disableAll() : extra.push(o)));
  for (const o of extra) o.removeFromParent();
  mesh.userData.tint = (color) => materials.forEach((m) => m.color.set(color));
  mesh.userData.free = () => {
    free();
    mesh.skeleton.dispose();
    materials.forEach((m) => m.dispose());
  };
  return mesh;
}

/** Réunit des formes en une seule, chacune avec sa couleur. */
export function join(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    c.setHex(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
