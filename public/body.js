// Corps des agents : buste, membres, robe et tenues, en tissus continus qui plient aux articulations.
// Chaque forme peut porter userData.weights(x, y, z) → [[os, poids], …], lu par skin() (batch.js).
import * as THREE from "three";
import { RIG } from "./poses.js";

const { smoothstep, clamp } = THREE.MathUtils;
const curve = (list, t) => {
  const n = list.length - 1, x = clamp(t * n, 0, n - 1e-6), i = Math.floor(x), k = x - i, p = (j) => list[clamp(j, 0, n)], a = p(i - 1), b = p(i), c = p(i + 1), d = p(i + 2);
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
};

/**
 * Tube vertical lisse, du bas vers le haut : rows = [y, demi-largeur, demi-profondeur, décalage z]. La couture
 * est dans le dos (u = 0,5 devant, comme les images des tenues). fold(y, a) élargit le tissu, shade(y, a) le
 * fonce ; a = 0 devant, ±π dans le dos. v(y) place l'image en hauteur.
 */
export function tube(rows, { seg = 18, steps = 3, fold = null, shade = null, v = null, from = -Math.PI, to = Math.PI } = {}) {
  const N = (rows.length - 1) * steps, pos = [], uv = [], col = [], idx = [], at = (k, t) => curve(rows.map((r) => r[k] ?? 0), t);
  for (let j = 0; j <= N; j++) {
    const t = j / N, y = at(0, t), w = at(1, t), d = at(2, t), z = at(3, t);
    for (let i = 0; i <= seg; i++) {
      const a = from + ((to - from) * i) / seg, r = 1 + (fold ? fold(y, a) : 0), c = shade ? shade(y, a) : 1;
      pos.push(-Math.sin(a) * w * r, y, z - Math.cos(a) * d * r), uv.push(i / seg, v ? v(y) : t), col.push(c, c, c);
      if (i < seg && j < N) {
        const p = j * (seg + 1) + i;
        idx.push(p, p + 1, p + seg + 1, p + 1, p + seg + 2, p + seg + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)), g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx), g.computeVertexNormals();
  // Couture : les deux bords partagent la même normale.
  if (to - from > 6.28) for (let j = 0, n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3(); j <= N; j++) {
    const p = j * (seg + 1);
    a.fromBufferAttribute(n, p).add(b.fromBufferAttribute(n, p + seg)).normalize(), n.setXYZ(p, a.x, a.y, a.z), n.setXYZ(p + seg, a.x, a.y, a.z);
  }
  return g;
}

// ---------- Buste ----------
const ROBE = [[-0.14, 0.295, 0.28], [0.06, 0.302, 0.284], [0.28, 0.31, 0.28], [0.46, 0.325, 0.264], [0.58, 0.322, 0.24], [0.67, 0.262, 0.19], [0.745, 0.138, 0.13], [0.8, 0.108, 0.11]];
const SHIRT = [[-0.115, 0.276, 0.232], [0.02, 0.268, 0.222], [0.22, 0.274, 0.225], [0.44, 0.314, 0.232], [0.57, 0.318, 0.216], [0.665, 0.256, 0.172], [0.735, 0.14, 0.13], [0.785, 0.112, 0.112]];
/** Hauteur dans l'image d'une tenue, dessinée pour une gélule de rayon 0,3 centrée à 0,34. */
const onCapsule = (y) => {
  const h = clamp(y - 0.34, -0.55, 0.55), arc = Math.asin(clamp((Math.abs(h) - 0.25) / 0.3, 0, 1)) / (Math.PI / 2);
  return h < -0.25 ? (8 / 17) * (1 - arc) : h > 0.25 ? 9 / 17 + (8 / 17) * arc : (8.5 + h * 2) / 17;
};
const creases = (y, a) => 0.012 * Math.sin(a * 5 + y * 9) * smoothstep(0.55 - y, 0, 0.4);
export const robeTorso = () => tube(ROBE, { seg: 26, fold: (y, a) => creases(y, a) * smoothstep(y, 0.2, 0.32), shade: (y, a) => 0.97 + 0.03 * Math.cos(a * 5 + y * 9) });
export const shirtTorso = () => tube(SHIRT, { seg: 26, v: onCapsule, fold: creases, shade: (y) => (y < -0.085 || y > 0.75 ? 0.86 : 1) });
/** Devant du buste en robe, à la hauteur y : pour y coudre une broderie. */
export function front(y) {
  const i = clamp(ROBE.findIndex((r) => r[0] >= y), 1, ROBE.length - 1), [a, b] = [ROBE[i - 1], ROBE[i]];
  return THREE.MathUtils.lerp(a[2], b[2], clamp((y - a[0]) / (b[0] - a[0]), 0, 1));
}

// ---------- Membres ----------
/** Un bras entier, de l'épaule au poignet (repère de l'épaule, bras ballant). */
export const sleeve = (robe) => (robe
  ? tube([[-0.59, 0.112, 0.102], [-0.5, 0.098, 0.092], [-0.31, 0.088, 0.088], [-0.15, 0.1, 0.103], [0, 0.11, 0.12], [0.05, 0.088, 0.1], [0.08, 0.045, 0.055], [0.088, 0.001, 0.001]], { seg: 14, fold: (y, a) => 0.035 * Math.sin(a * 3 + y * 26), shade: (y) => (y < -0.575 ? 0.8 : 1) })
  : tube([[-0.575, 0.052, 0.054], [-0.47, 0.061, 0.064], [-0.31, 0.069, 0.072], [-0.16, 0.08, 0.084], [0, 0.09, 0.098], [0.045, 0.074, 0.082], [0.07, 0.036, 0.045], [0.077, 0.001, 0.001]], { seg: 14, fold: (y, a) => 0.025 * Math.sin(a * 3 + y * 30), shade: (y) => (y < -0.545 ? 0.82 : 1) }));
export const armWeights = (shoulder, elbow, torso) => (x, y) => {
  const k = smoothstep(-y, RIG.upper - 0.075, RIG.upper + 0.075), t = smoothstep(y, 0, 0.1) * 0.55;
  return [[shoulder, (1 - k) * (1 - t)], [elbow, k], [torso, (1 - k) * t]];
};
/** Une jambe de pantalon, de la hanche à la cheville. */
export const trouser = () => tube([[-0.705, 0.084, 0.092], [-0.6, 0.082, 0.09], [-0.36, 0.093, 0.098], [-0.18, 0.112, 0.118], [0, 0.128, 0.138], [0.07, 0.1, 0.12]], { seg: 14, fold: (y, a) => 0.02 * Math.sin(a * 2 + y * 22), shade: (y) => (y < -0.69 ? 0.85 : 1) });
export const legWeights = (hip, knee) => (x, y) => {
  const k = smoothstep(-y, RIG.thigh - 0.085, RIG.thigh + 0.085);
  return [[hip, 1 - k], [knee, k]];
};
export const pelvis = () => tube([[-0.1, 0.16, 0.12], [-0.05, 0.235, 0.175], [0.02, 0.256, 0.198], [0.09, 0.258, 0.2]], { seg: 20 });
/** Le bas de la robe quand on est assis : une étoffe tendue sur les deux jambes (repère du bassin). */
export const lap = () => tube([[-0.715, 0.285, 0.15], [-0.56, 0.278, 0.15], [-0.36, 0.285, 0.163], [-0.18, 0.29, 0.172], [0, 0.292, 0.2], [0.1, 0.27, 0.22], [0.17, 0.2, 0.18]], {
  seg: 28, steps: 4, fold: (y, a) => -0.17 * Math.exp(-((Math.sin(a) / 0.34) ** 2)) * smoothstep(-y, 0.02, 0.3) + 0.018 * Math.sin(a * 7 + y * 6), shade: (y, a) => 1 - 0.1 * Math.exp(-((Math.sin(a) / 0.3) ** 2)) * smoothstep(-y, 0.05, 0.3),
});
export const lapWeights = (person, [l, r]) => (x, y) => {
  const left = 1 - smoothstep(x, -0.09, 0.09), k = smoothstep(-y, RIG.thigh - 0.09, RIG.thigh + 0.09), p = smoothstep(y, -0.09, 0.09);
  return p > 0 ? [[person, p], [l.hip, (1 - p) * left], [r.hip, (1 - p) * (1 - left)]] : [[l.hip, left * (1 - k)], [l.knee, left * k], [r.hip, (1 - left) * (1 - k)], [r.knee, (1 - left) * k]];
};
/** La robe debout suit un peu la jambe qui avance : swing = os gauche et droit, qui basculent avec le pas. */
export const skirtWeights = (skirt, [left, right]) => (x, y) => {
  const down = smoothstep(-y, 0.05, 0.95) * 0.9, l = 1 - smoothstep(x, -0.2, 0.2);
  return [[skirt, 1 - down], [left, down * l], [right, down * (1 - l)]];
};
