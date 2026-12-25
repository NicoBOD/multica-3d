// Fluidité : regroupe des centaines de petits objets en quelques gros blocs.
//  - bake(groupe) : fusionne tout ce qui est fixe (murs, meubles, plantes…).
//  - skin(racine, os) : fait d'un personnage articulé une seule pièce, déformée par ses os.
// Les objets d'origine restent en place, sur un calque que la caméra ne voit pas : les clics
// (qui cherchent le bureau, l'agent…) continuent donc de fonctionner comme avant.
import * as THREE from "three";

/** Calque des objets remplacés par un bloc. À activer dans le Raycaster. */
export const HIDDEN_LAYER = 1;

const round = (v, step) => Math.round(v / step) * step;
const MAPS = ["map", "emissiveMap", "normalMap", "roughnessMap", "metalnessMap", "alphaMap", "aoMap", "lightMap", "bumpMap"];
/** Matière unie, sans image ni lumière propre (même éteinte : elle s'allume la nuit) : sa couleur peut être portée par les sommets. */
const isPlain = (m) => m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.vertexColors && MAPS.every((k) => !m[k]) && m.emissive.getHex() === 0;
const plainCache = new Map();
function plainMaterial(m) {
  const o = {
    roughness: round(m.roughness, 0.2), metalness: round(m.metalness, 0.25), side: m.side, flatShading: m.flatShading,
    transparent: m.transparent, opacity: m.transparent ? round(m.opacity, 0.01) : 1, depthWrite: m.depthWrite,
  };
  const key = JSON.stringify(o);
  if (!plainCache.has(key)) plainCache.set(key, new THREE.MeshStandardMaterial({ ...o, vertexColors: true }));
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
function merge(parts, place, { color = false, uv = false, bone = null } = {}) {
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
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const col = color ? new Float32Array(nv * 3) : null, uvs = uv ? new Float32Array(nv * 2) : null;
  const bi = bone ? new Uint16Array(nv * 4) : null, bw = bone ? new Float32Array(nv * 4) : null;
  let ov = 0, oi = 0;
  for (const p of parts) {
    const { index, attributes: at } = p.mesh.geometry, m = place(p.mesh, m4);
    n3.getNormalMatrix(m);
    const c = p.material.color, b = bone?.(p.mesh);
    for (let i = 0; i < p.nv; i++) {
      const s = p.lo + i, d = ov + i;
      v.fromBufferAttribute(at.position, s).applyMatrix4(m).toArray(pos, d * 3);
      if (at.normal) v.fromBufferAttribute(at.normal, s).applyMatrix3(n3).normalize().toArray(nor, d * 3);
      if (col) c.toArray(col, d * 3);
      if (uvs && at.uv) (uvs[d * 2] = at.uv.getX(s)), (uvs[d * 2 + 1] = at.uv.getY(s));
      if (bi) (bi[d * 4] = b), (bw[d * 4] = 1);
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
 * Fusionne les objets fixes d'un groupe. Ce qui bouge, change de couleur ou s'affiche par
 * moments doit porter userData.live = true : il est laissé tel quel, avec tout son contenu.
 */
export function bake(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert();
  const sets = new Map(), meshes = [];
  const visit = (o) => {
    if (o !== root && (o.userData.live || !o.visible)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.userData.baked && o.layers.isEnabled(0) && o.matrixWorld.determinant() > 0) {
      meshes.push(o);
      for (const p of partsOf(o)) {
        const plain = isPlain(p.material);
        const material = plain ? plainMaterial(p.material) : p.material;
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
    const block = new THREE.Mesh(merge(parts, (m, out) => out.multiplyMatrices(inverse, m.matrixWorld), { color: plain, uv: !plain && MAPS.some((k) => material[k]) }), material);
    block.castShadow = o.castShadow;
    block.receiveShadow = o.receiveShadow;
    block.renderOrder = o.renderOrder;
    block.userData.baked = true;
    root.add(block);
    for (const p of parts) done.add(p.mesh);
  }
  for (const m of done) m.layers.set(HIDDEN_LAYER);
  return root;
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
  const used = held(scene);
  for (const x of held({ traverse: (f) => roots.forEach((r) => r.traverse(f)) })) if (!used.has(x)) x.dispose();
}

/**
 * Transforme un personnage (groupes + objets) en une seule pièce. bones = objets qui bougent ;
 * chaque morceau suit son os le plus proche. La racine doit être à l'origine, au repos.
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
  const geo = merge([...plain, ...textured], place, { color: true, uv: textured.length > 0, bone: boneOf });
  const materials = [new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })];
  if (textured.length) {
    const count = (list) => list.reduce((s, p) => s + p.count, 0);
    geo.addGroup(0, count(plain), 0);
    geo.addGroup(count(plain), count(textured), 1);
    materials.push(new THREE.MeshStandardMaterial({ map: textured[0].material.map, vertexColors: true, roughness: 0.8 }));
  }
  const mesh = new THREE.SkinnedMesh(geo, textured.length ? materials : materials[0]);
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
    geo.dispose();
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
