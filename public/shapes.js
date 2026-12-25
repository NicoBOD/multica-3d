// Formes lisses fabriquées par le code : tubes galbés (animaux, coques, carrosseries), feuilles, rubans.
import * as THREE from "three";

const V = (a) => new THREE.Vector3(...a);
/** Courbe douce (Catmull-Rom) d'une valeur entre des étapes régulières. */
const curve = (list, t) => {
  const n = list.length - 1, x = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(x), k = x - i, p = (j) => list[Math.max(0, Math.min(n, j))];
  const a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
};

/**
 * Tube galbé qui passe par des anneaux [x, y, z, demi-largeur, demi-hauteur, (fuite du bas)]. L'axe va
 * librement dans l'espace ; la largeur reste horizontale. Bouts arrondis. color(t, a) → THREE.Color,
 * où t = 0…1 le long du tube et a = angle autour (0 à droite, π/2 dessus).
 */
export function loft(rings, { seg = 14, steps = 5, color = null, bump = null } = {}) {
  const rows = (rings.length - 1) * steps + 1, path = Array.from({ length: rows }, (_, i) => {
    const t = i / (rows - 1), get = (k) => curve(rings.map((r) => r[k] ?? 0), t);
    return { t, c: V([get(0), get(1), get(2)]), w: Math.max(0.001, get(3)), h: Math.max(0.001, get(4)) };
  });
  const pos = [], col = [], idx = [], side = new THREE.Vector3(1, 0, 0), dir = new THREE.Vector3(), up = new THREE.Vector3(), over = new THREE.Vector3(), v = new THREE.Vector3();
  const put = (p, t, a) => {
    pos.push(p.x, p.y, p.z);
    if (color) {
      const c = color(t, a);
      col.push(c.r, c.g, c.b);
    }
  };
  // Un tube couché dans le sens de la largeur (bouche, sourcil, mèche) garde le même repère d'un bout à l'autre.
  let across = 0, long = 0;
  path.forEach((p, i) => i && (dir.subVectors(p.c, path[i - 1].c), (across += Math.abs(dir.x)), (long += dir.length())));
  const lateral = across > long * 0.72;
  path.forEach((p, i) => {
    dir.subVectors(path[Math.min(rows - 1, i + 1)].c, path[Math.max(0, i - 1)].c).normalize();
    if (lateral) side.set(0, 0, 1).addScaledVector(dir, -dir.z).normalize();
    else if (side.set(1, 0, 0).addScaledVector(dir, -dir.x), Math.abs(dir.x) > 0.95) side.set(0, 0, 1);
    side.normalize();
    up.crossVectors(dir, side).normalize();
    // Le dessus reste du même côté tout le long, même quand le tube passe par la verticale.
    if (i ? up.dot(over) < 0 : up.y < 0 || (Math.abs(up.y) < 0.05 && up.z > 0)) up.negate();
    over.copy(up);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, r = 1 + (bump ? bump(p.t, a) : 0);
      put(v.copy(p.c).addScaledVector(side, Math.cos(a) * p.w * r).addScaledVector(up, Math.sin(a) * p.h * r), p.t, a);
    }
  });
  const W = seg + 1;
  // Le sens des faces dépend du repère de chaque anneau : on l'accorde sur le premier.
  const a0 = V(pos.slice(0, 3)), b0 = V(pos.slice(3, 6)), c0 = V(pos.slice(W * 3, W * 3 + 3)), mid = path[0].c.clone().add(path[1].c).multiplyScalar(0.5);
  const flip = b0.sub(a0).cross(c0.sub(a0)).dot(a0.clone().sub(mid)) < 0;
  const tri = (a, b, c) => (flip ? idx.push(a, c, b) : idx.push(a, b, c));
  for (let i = 0; i < rows - 1; i++) for (let k = 0; k < seg; k++) {
    const p = i * W + k;
    tri(p, p + 1, p + W), tri(p + 1, p + W + 1, p + W);
  }
  for (const [i, s] of [[0, 1], [rows - 1, 0]]) {
    const c = pos.length / 3;
    put(path[i].c, path[i].t, 0);
    for (let k = 0; k < seg; k++) s ? tri(c, i * W + k + 1, i * W + k) : tri(c, i * W + k, i * W + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Couture : les deux bords du tube partagent la même normale.
  const n = g.attributes.normal;
  for (let i = 0; i < rows; i++) {
    v.fromBufferAttribute(n, i * W).add(side.fromBufferAttribute(n, i * W + seg)).normalize();
    n.setXYZ(i * W, v.x, v.y, v.z), n.setXYZ(i * W + seg, v.x, v.y, v.z);
  }
  return g;
}

/** Réunit des formes en gardant leurs normales : [[géométrie, couleur ou null si elle porte la sienne], …]. */
export function weld(parts) {
  const pos = [], nor = [], col = [], idx = [], c = new THREE.Color();
  for (const [g, color] of parts) {
    const at = g.attributes, o = pos.length / 3, n = at.position.count;
    if (!at.normal) g.computeVertexNormals();
    for (let i = 0; i < n * 3; i++) pos.push(at.position.array[i]), nor.push(at.normal.array[i]);
    if (color == null && at.color) for (let i = 0; i < n * 3; i++) col.push(at.color.array[i]);
    else {
      color?.isColor ? c.copy(color) : c.setHex(color ?? 0xffffff);
      for (let i = 0; i < n; i++) col.push(c.r, c.g, c.b);
    }
    if (g.index) for (const i of g.index.array) idx.push(i + o);
    else for (let i = 0; i < n; i++) idx.push(i + o);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

export const ball = (r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 12) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)).scale(sx, sy, sz).translate(x, y, z);
export const block = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
export const rod = (a, b, x = 0, y = 0, z = 0, h = 1, seg = 8) => new THREE.CylinderGeometry(a, b, h, seg).translate(x, y, z);
/** Bloc aux arêtes adoucies. */
export function slab(w, h, d, r = 0.1, x = 0, y = 0, z = 0) {
  r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
  const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
  s.absarc(a, b, r, 0, Math.PI / 2), s.absarc(-a, b, r, Math.PI / 2, Math.PI), s.absarc(-a, -b, r, Math.PI, Math.PI * 1.5), s.absarc(a, -b, r, Math.PI * 1.5, Math.PI * 2);
  const e = Math.min(r, d / 2 - 0.001) * 0.7, g = new THREE.ExtrudeGeometry(s, { depth: d - e * 2, bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelSegments: 2, curveSegments: 3 });
  g.deleteAttribute("uv");
  return g.scale(w / (w + e * 2), h / (h + e * 2), 1).translate(x, y, z - d / 2 + e);
}

/** Objets répétés, dont chaque exemplaire a sa place et sa couleur. */
export function instances(geo, material, n, { cast = true, receive = true, moving = true } = {}) {
  const o = new THREE.InstancedMesh(geo, material, n);
  o.castShadow = cast, o.receiveShadow = receive, o.frustumCulled = false;
  if (moving) o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return o;
}
