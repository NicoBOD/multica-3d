// L'objet de métier d'un personnage : tenu dans la main gauche quand il marche ou bavarde, posé sur un petit
// socle devant lui quand il travaille, rangé pendant la prière, les ablutions, les repas et le sommeil.
// Il est cousu dans le personnage (voir skin dans batch.js) : aucun appel de dessin en plus.
// Le choix de l'objet, d'après le métier, est dans trade.js.
import * as THREE from "three";
import { ball, block, loft, rod, weld } from "./shapes.js";
import { ease } from "./poses.js";

const INK = 0x2b3038, WOOD = 0xb98452, GOLD = 0xd9a93f, STEEL = 0xa9b4bf, PAPER = 0xfbf8ef, RED = 0xd9533f, BLUE = 0x3f7fc4, GREEN = 0x4f9a5e, SUN = 0xf2b63c;
/** Contour plat, épaissi : pts = [[x, y], …] ou une THREE.Shape. */
const plate = (shape, d, bevel = 0.008, seg = 7) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: seg });
  return g.deleteAttribute("uv").translate(0, 0, -d / 2 + bevel);
};
/** Bloc aux coins ronds, plus léger que slab() : quatre-vingt-douze triangles. */
function slab(w, h, d, r = 0.01, x = 0, y = 0, z = 0) {
  const e = Math.min(r * 0.5, d / 2 - 0.0005, 0.008), k = Math.min(r, w / 2 - 0.001, h / 2 - 0.001), a = w / 2 - k, b = h / 2 - k, s = new THREE.Shape();
  [[a, b], [-a, b], [-a, -b], [a, -b]].forEach(([cx, cy], i) => s.absarc(cx, cy, k - e, (i * Math.PI) / 2, ((i + 1) * Math.PI) / 2));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0005, d - e * 2), bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelSegments: 1, curveSegments: 2 });
  return g.deleteAttribute("uv").translate(x, y, z - d / 2 + e);
}
const lathe = (pts, sides) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sides).deleteAttribute("uv");
const ring = (r, tube, seg = 18, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, 6, seg, arc);
/** Le même dessin sur les deux faces d'un objet plat : l'objet se lit de devant comme de derrière. */
const both = (parts) => [...parts(1), ...parts(-1)];

/**
 * Formes, debout, base à y = 0, face vers -z. grip = hauteur où la main la tient ; bare = se pose sans socle.
 * Environ 0,45 de haut : assez gros pour être reconnu depuis la vue d'ensemble.
 */
const SHAPES = {
  loupe: { grip: 0.1, make: () => [
    [rod(0.024, 0.03, 0, 0.1, 0, 0.2, 10), WOOD], [rod(0.021, 0.021, 0, 0.215, 0, 0.05, 8), GOLD], [ring(0.125, 0.021).translate(0, 0.36, 0), GOLD],
    [new THREE.CylinderGeometry(0.115, 0.115, 0.014, 18).rotateX(Math.PI / 2).translate(0, 0.36, 0), 0xcfe9f2],
    ...both((s) => [[slab(0.018, 0.075, 0.004, 0.009, 0, 0, 0).rotateZ(-0.7).translate(-0.045 * s, 0.4, s * 0.009), 0xffffff]]),
  ] },
  palette: { grip: 0.05, make: () => {
    const s = new THREE.Shape(), hole = new THREE.Path();
    s.absellipse(0, 0, 0.2, 0.15, 0, Math.PI * 2), hole.absellipse(0.1, -0.075, 0.032, 0.026, 0, Math.PI * 2, true), s.holes.push(hole);
    const blobs = [[-0.13, 0.03, RED], [-0.075, 0.095, SUN], [0.01, 0.112, GREEN], [0.095, 0.08, BLUE], [-0.1, -0.055, 0x8d5bb0]];
    return [[plate(s, 0.03, 0.008, 13).rotateZ(0.25).translate(0, 0.17, 0), 0xe0b27a], ...both((z) => blobs.map(([x, y, c]) => [ball(0.03, x, y + 0.17, z * 0.017, 1, 0.9, 0.5, 7), c])),
      [rod(0.008, 0.011, 0, 0, 0, 0.34, 6).rotateZ(-0.5).translate(0.075, 0.26, -0.035), WOOD], [ball(0.018, 0.166, 0.425, -0.035, 1, 1.9, 1, 7).translate(0, 0, 0), RED]];
  } },
  ordinateur: { grip: 0.03, bare: true, make: () => [
    [slab(0.36, 0.02, 0.22, 0.01, 0, 0.012, -0.02), STEEL], [slab(0.3, 0.005, 0.1, 0.002, 0, 0.025, -0.045), INK],
    // L'écran s'ouvre vers celui qui s'en sert, assis de l'autre côté du clavier.
    [slab(0.36, 0.24, 0.018, 0.018).rotateX(-0.2).translate(0, 0.15, -0.155), STEEL], [slab(0.32, 0.2, 0.006, 0.01).rotateX(-0.2).translate(0, 0.152, -0.144), 0x24313d],
    ...[[-0.07, 0.045, 0.12, 0x8fd3a0], [-0.03, 0.01, 0.16, SUN], [-0.06, -0.025, 0.1, 0x8cc3ee], [-0.02, -0.06, 0.14, 0xe6e9ec]].map(([x, y, w, c]) => [block(w, 0.016, 0.004, x, y, 0.005).rotateX(-0.2).translate(0, 0.152, -0.143), c]),
    [ball(0.022, 0, 0, 0, 1, 1, 0.25, 8).translate(0, 0.16, -0.167), 0xf4f6f8],
  ] },
  enveloppe: { grip: 0.04, make: () => [
    [slab(0.36, 0.24, 0.04, 0.02, 0, 0.14, 0), PAPER],
    ...both((s) => [[plate(new THREE.Shape([[-0.165, 0.1], [0, -0.03], [0.165, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))), 0.012, 0.003).translate(0, 0.145, s * 0.021), 0xe6dcc4], [ball(0.03, 0, 0.12, s * 0.026, 1, 1, 0.4, 9), RED]]),
  ] },
  crayon: { grip: 0.12, make: () => [
    [new THREE.CylinderGeometry(0.046, 0.046, 0.27, 6).translate(0, 0.205, 0).toNonIndexed(), SUN], [new THREE.CylinderGeometry(0.014, 0.046, 0.085, 6).translate(0, 0.382, 0), 0xf0d2a4], [new THREE.ConeGeometry(0.0155, 0.035, 6).translate(0, 0.44, 0), INK],
    [rod(0.048, 0.048, 0, 0.06, 0, 0.035, 10), STEEL], [rod(0.044, 0.044, 0, 0.022, 0, 0.044, 10), 0xe88f8f],
  ] },
  camera: { grip: 0.05, bare: true, make: () => [
    [slab(0.34, 0.2, 0.12, 0.03, 0, 0.105, 0), 0x353c46], [slab(0.345, 0.06, 0.125, 0.01, 0, 0.13, 0), WOOD], [slab(0.13, 0.05, 0.08, 0.015, 0, 0.22, 0), 0x353c46],
    [rod(0.078, 0.085, 0, 0, 0, 0.07, 16).rotateX(Math.PI / 2).translate(0, 0.105, -0.085), STEEL], [rod(0.062, 0.062, 0, 0, 0, 0.012, 16).rotateX(Math.PI / 2).translate(0, 0.105, -0.122), 0x1c2836], [ball(0.018, -0.022, 0.128, -0.127, 1, 1, 0.3, 6), 0xffffff],
    [rod(0.02, 0.02, 0.125, 0.216, 0, 0.022, 8), RED], [slab(0.15, 0.09, 0.006, 0.008, -0.04, 0.095, 0.062), 0x7fb4d6],
  ] },
  cle: { grip: 0.13, make: () => {
    const s = new THREE.Shape();
    s.moveTo(-0.03, 0), s.lineTo(0.03, 0), s.lineTo(0.03, 0.27);
    s.absarc(0, 0.35, 0.095, -0.95, 0.95, false), s.lineTo(0.036, 0.36), s.lineTo(-0.036, 0.36), s.absarc(0, 0.35, 0.095, Math.PI - 0.95, Math.PI + 0.95, false), s.lineTo(-0.03, 0.27), s.closePath();
    return [[plate(s, 0.05, 0.01), STEEL], [slab(0.074, 0.17, 0.06, 0.02, 0, 0.11, 0), RED]];
  } },
  globe: { grip: 0.06, bare: true, make: () => {
    const g = new THREE.SphereGeometry(0.135, 18, 13), p = g.attributes.position, c = new Float32Array(p.count * 3), sea = new THREE.Color(0x4d9fd6), land = new THREE.Color(0x6fb35f), ice = new THREE.Color(0xf6fafc);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.135, y = p.getY(i) / 0.135, a = Math.atan2(p.getZ(i), x), k = Math.sin(a * 2 + 0.6 + y * 1.8) + 0.7 * Math.sin(a * 3 - y * 4.1);
      (Math.abs(y) > 0.93 ? ice : k > 0.35 ? land : sea).toArray(c, i * 3);
    }
    g.deleteAttribute("uv"), g.setAttribute("color", new THREE.BufferAttribute(c, 3)), g.rotateZ(-0.4);
    return [[g.translate(0, 0.265, 0), null], [ring(0.158, 0.011, 16, Math.PI * 1.1).rotateZ(-Math.PI * 0.55 - 0.4).rotateY(Math.PI).translate(0, 0.265, 0), GOLD], [rod(0.014, 0.02, 0, 0.065, 0, 0.09, 8), GOLD], [rod(0.055, 0.085, 0, 0.018, 0, 0.036, 16), WOOD]];
  } },
  graphique: { grip: 0.03, make: () => [
    [slab(0.4, 0.3, 0.03, 0.02, 0, 0.17, 0), 0x3b4550], [slab(0.36, 0.26, 0.036, 0.012, 0, 0.17, 0), PAPER],
    ...both((s) => [[-0.115, 0.08, BLUE], [-0.035, 0.125, GREEN], [0.045, 0.1, SUN], [0.125, 0.175, RED]].map(([x, h, c]) => [block(0.055, h, 0.01, x * s, 0.065 + h / 2, s * 0.021), c])),
  ] },
  porteVoix: { grip: 0.07, make: () => [
    [lathe([[0.035, 0], [0.045, 0.1], [0.085, 0.2], [0.135, 0.27], [0.143, 0.262], [0.09, 0.185]], 18).rotateX(-Math.PI / 2).translate(0, 0.22, 0.09), RED], [rod(0.052, 0.052, 0, 0, 0, 0.07, 14).rotateX(Math.PI / 2).translate(0, 0.22, 0.11), PAPER], [ring(0.139, 0.011, 18).translate(0, 0.22, -0.178), PAPER],
    [ball(0.04, 0, 0.22, -0.06, 1, 1, 1, 9), SUN], [slab(0.045, 0.16, 0.06, 0.018, 0, 0.1, 0.06), INK],
  ] },
  bouclier: { grip: 0.08, make: () => {
    const outline = (k) => {
      const s = new THREE.Shape();
      s.moveTo(0, 0.2 * k), s.quadraticCurveTo(0.08 * k, 0.15 * k, 0.165 * k, 0.145 * k), s.bezierCurveTo(0.175 * k, -0.03 * k, 0.11 * k, -0.14 * k, 0, -0.2 * k), s.bezierCurveTo(-0.11 * k, -0.14 * k, -0.175 * k, -0.03 * k, -0.165 * k, 0.145 * k), s.quadraticCurveTo(-0.08 * k, 0.15 * k, 0, 0.2 * k);
      return s;
    };
    const check = new THREE.Shape([[-0.075, 0.005], [-0.05, 0.03], [-0.018, 0], [0.058, 0.075], [0.082, 0.05], [-0.018, -0.052]].map(([x, y]) => new THREE.Vector2(x, y)));
    return [[plate(outline(1), 0.04).translate(0, 0.205, 0), GOLD], [plate(outline(0.84), 0.052).translate(0, 0.205, 0), BLUE], ...both((s) => [[plate(check, 0.012, 0.002).rotateY(s < 0 ? Math.PI : 0).translate(0, 0.205, s * 0.03), 0xffffff]])];
  } },
  fiole: { grip: 0.05, bare: true, make: () => [
    [lathe([[0, 0], [0.13, 0], [0.142, 0.02], [0.092, 0.145], [0, 0.146]], 18), 0x5cc28a], [lathe([[0.094, 0.142], [0.046, 0.26], [0.042, 0.35], [0.056, 0.362], [0.056, 0.38], [0.036, 0.38]], 18), 0xdcf0f2], [rod(0.04, 0.034, 0, 0.395, 0, 0.045, 10), WOOD],
    [ball(0.026, 0.045, 0.15, -0.03, 1, 1, 1, 7), 0x9fe3bd], [ball(0.018, -0.03, 0.165, 0.03, 1, 1, 1, 7), 0x9fe3bd], [ball(0.013, -0.055, 0.1, -0.098, 1, 2.2, 0.5, 6), 0xffffff],
  ] },
  balance: { grip: 0.1, bare: true, make: () => [
    [rod(0.07, 0.09, 0, 0.018, 0, 0.036, 14), WOOD], [rod(0.014, 0.018, 0, 0.2, 0, 0.34, 8), GOLD], [ball(0.028, 0, 0.385, 0, 1, 1, 1, 9), GOLD], [slab(0.38, 0.022, 0.022, 0.01, 0, 0.345, 0), GOLD],
    ...[-1, 1].flatMap((s) => [[-1, 1], [1, 1], [0, -1]].map(([x, z]) => [rod(0.0035, 0.0035, 0, 0, 0, 0.17, 4).rotateZ(x * 0.38).rotateX(-z * 0.2).translate(s * 0.175 + x * 0.032, 0.262, z * 0.017), INK]).concat([[lathe([[0.003, 0], [0.05, 0.012], [0.074, 0.036], [0.066, 0.036], [0.003, 0.02]], 14).translate(s * 0.175, 0.15, 0), GOLD]])),
  ] },
  calculette: { grip: 0.03, make: () => [
    [slab(0.25, 0.35, 0.045, 0.03, 0, 0.18, 0), 0xf1ead9], ...both((s) => [[slab(0.19, 0.075, 0.008, 0.01, 0, 0.295, s * 0.023), 0x9fc6a4], ...[0, 1, 2].flatMap((r) => [0, 1, 2].map((k) => [block(0.05, 0.045, 0.014, (k - 1) * 0.068, 0.06 + r * 0.062, s * 0.024), r === 0 && k * s === (s > 0 ? 2 : 0) ? RED : 0x59636e]))]),
  ] },
  boite: { grip: 0.02, bare: true, make: () => [
    [slab(0.34, 0.2, 0.24, 0.012, 0, 0.1, 0), 0xc99a62], [slab(0.37, 0.07, 0.27, 0.014, 0, 0.225, 0), 0xdcb27e], ...both((s) => [[slab(0.15, 0.075, 0.006, 0.008, 0, 0.095, s * 0.121), PAPER], [block(0.1, 0.012, 0.004, 0, 0.107, s * 0.125), INK], [block(0.06, 0.012, 0.004, -0.02 * s, 0.083, s * 0.125), STEEL]]),
  ] },
  calendrier: { grip: 0.03, make: () => [
    [slab(0.32, 0.32, 0.04, 0.025, 0, 0.17, 0), PAPER], [slab(0.325, 0.085, 0.048, 0.02, 0, 0.292, 0), RED], ...[-0.08, 0.08].map((x) => [rod(0.013, 0.013, x, 0.335, 0, 0.06, 7), INK]),
    ...both((s) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((k) => [block(0.04, 0.034, 0.008, (k - 1.5) * 0.066 * s, 0.065 + r * 0.06, s * 0.021), r === 1 && k === 2 ? GREEN : 0xcfd3cf]))),
  ] },
  jumelles: { grip: 0.08, make: () => [
    ...[-1, 1].flatMap((s) => [[rod(0.052, 0.068, s * 0.078, 0.11, 0, 0.2, 14), 0x3f4a44], [rod(0.044, 0.048, s * 0.07, 0.25, 0, 0.09, 12), 0x2b3330], [rod(0.05, 0.05, s * 0.07, 0.3, 0, 0.022, 12), GOLD], [rod(0.07, 0.07, s * 0.078, 0.012, 0, 0.024, 14), GOLD]]), [rod(0.022, 0.022, 0, 0.19, 0, 0.15, 8), GOLD], [slab(0.1, 0.045, 0.045, 0.01, 0, 0.13, 0), 0x2b3330],
  ] },
  journal: { grip: 0.03, make: () => [
    [slab(0.3, 0.38, 0.035, 0.012, 0, 0.19, 0), 0xf2eee2], [slab(0.29, 0.37, 0.05, 0.01, 0.012, 0.187, 0), 0xe7e1d0],
    ...both((s) => [[block(0.23, 0.045, 0.006, 0.01, 0.33, s * 0.026), INK], [block(0.1, 0.1, 0.006, 0.01 - 0.06 * s, 0.235, s * 0.026), 0x8fb0c4], ...[0.27, 0.235, 0.2].map((y) => [block(0.1, 0.014, 0.006, 0.01 + 0.065 * s, y, s * 0.026), 0x8b8b86]), ...[0.15, 0.12, 0.09, 0.06].map((y) => [block(0.23, 0.014, 0.006, 0.01, y, s * 0.026), 0x8b8b86])]),
  ] },
  livre: { grip: 0.03, make: () => [
    [slab(0.27, 0.35, 0.026, 0.014, 0, 0.18, -0.036), 0x2f6b57], [slab(0.27, 0.35, 0.026, 0.014, 0, 0.18, 0.036), 0x2f6b57], [slab(0.036, 0.35, 0.098, 0.014, -0.122, 0.18, 0), 0x2a5f4d], [block(0.23, 0.32, 0.052, 0.006, 0.18, 0), PAPER],
    ...both((s) => [[slab(0.15, 0.05, 0.006, 0.006, 0.015, 0.265, s * 0.05), GOLD], [slab(0.09, 0.014, 0.006, 0.003, 0.015, 0.21, s * 0.05), GOLD]]), [block(0.024, 0.06, 0.008, 0.06, 0.03, 0), RED],
  ] },
  parapluie: { grip: 0.06, make: () => {
    const N = 8, pos = [], col = [], tones = [new THREE.Color(RED), new THREE.Color(PAPER)], R = 0.235, H = 0.15, up = (k) => [Math.sin(k * Math.PI / 2) * R, 0.32 + Math.cos(k * Math.PI / 2) * H];
    // Huit pans bombés, au bord festonné.
    for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) for (const [u, v] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) {
      const k = (j + v) / 4, [r, y] = up(k), w = ((i + u) / N) * Math.PI * 2;
      pos.push(Math.sin(w) * r, y, Math.cos(w) * r), tones[i % 2].toArray(col, col.length);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)), g.computeVertexNormals();
    return [[g, null], [rod(0.01, 0.01, 0, 0.26, 0, 0.44, 7), WOOD], [ball(0.016, 0, 0.485, 0, 1, 1.5, 1, 7), GOLD], [loft([[0, 0.05, 0, 0.014, 0.014], [0, 0.015, 0, 0.014, 0.014], [0.018, -0.008, 0, 0.014, 0.014], [0.045, 0.004, 0, 0.014, 0.014], [0.05, 0.028, 0, 0.013, 0.013]], { seg: 7, steps: 2 }).translate(0, 0.012, 0), RED]];
  } },
};
/** Casque d'accueil : un arceau par-dessus la coiffe, deux écouteurs et un petit micro. tall = turban ou voile. */
const headset = (tall) => {
  const r = 0.315, up = tall ? 1.16 : 1.04;
  return weld([
    [new THREE.TorusGeometry(r, 0.02, 7, 22, Math.PI).scale(1, up, 1), INK], [new THREE.TorusGeometry(r + 0.004, 0.024, 7, 10, 1).rotateZ(Math.PI / 2 - 0.5).scale(1, up, 1), 0x59636e],
    ...[-1, 1].flatMap((s) => [[rod(0.076, 0.076, 0, 0, 0, 0.05, 16).rotateZ(Math.PI / 2).translate(s * 0.315, -0.005, 0), INK], [rod(0.056, 0.062, 0, 0, 0, 0.022, 14).rotateZ(-s * Math.PI / 2).translate(s * 0.35, -0.005, 0), 0x46b08a]]),
    [loft([[-0.32, -0.05, -0.02, 0.01, 0.01], [-0.285, -0.13, -0.13, 0.01, 0.01], [-0.2, -0.155, -0.235, 0.01, 0.01], [-0.13, -0.15, -0.285, 0.01, 0.01]], { seg: 6, steps: 3 }), INK], [ball(0.024, -0.115, -0.149, -0.292, 1.4, 1, 1, 8), 0x46b08a],
  ]);
};
const stand = () => weld([[rod(0.085, 0.1, 0, 0.014, 0, 0.028, 18), WOOD], [rod(0.07, 0.08, 0, 0.034, 0, 0.012, 18), 0xd6a672]]);

const kept = new Map();
const shape = (key, make) => (kept.has(key) || kept.set(key, make()), kept.get(key));
/** Forme d'un objet, posé debout sur y = 0 (portraits, essais). */
export const toolShape = (id) => (id === "casque" ? shape("casque", () => headset(false)) : shape(id, () => weld(SHAPES[id].make())));

/**
 * Où l'objet se pose devant quelqu'un, dans son repère (sol à 0, il regarde vers -z) : à gauche du clavier, devant les autres
 * petites choses du bureau, ou sur la table de réunion et celle des bloqués. Hauteurs des plateaux de office3d.js.
 */
export const LAID = { desk: [-0.66, 0.875, -0.68, 0.35], meet: [-0.3, 0.825, -1.06, 0.2], meeting: [-0.36, 0.855, -0.86, 0.25] };
/** Gestes où l'on garde l'objet à la main. Tous les autres (prière, ablutions, repas, sommeil…) le rangent. */
export const HELD = new Set(["walk", "chat", "idle", "sofa"]);
/** Où est l'objet pendant ce geste : "main", "pose" ou "range". */
export const placeOf = (kind) => (HELD.has(kind) ? "main" : LAID[kind] ? "pose" : "range");

const SHOW = 0.22; // secondes pour ranger l'objet, puis pour le sortir ailleurs
const TINY = 0.001;
const pop = (k) => { // sort en rebondissant un peu
  const x = Math.min(1, Math.max(0, k));
  return Math.max(TINY, ease(x) + Math.sin(x * Math.PI) * 0.16);
};

/**
 * Donne son objet à un personnage en cours de fabrication (avatar.js), avant skin().
 * Renvoie { bones, tick(kind, p, t) } ; tick lève le bras gauche quand il tient l'objet.
 */
export function giveTool(av, id, { material, tall = false }) {
  if (id !== "casque" && !SHAPES[id]) return null;
  const onHead = id === "casque", hand = av.arms[0].hand, bone = new THREE.Group();
  const part = (geo, parent) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
  };
  part(onHead ? shape(`casque${tall}`, () => headset(tall)) : toolShape(id), bone);
  const base = !onHead && !SHAPES[id].bare ? new THREE.Group() : null;
  (onHead ? av.head : av.person).add(bone);
  if (base) av.person.add(base), part(shape("socle", stand), base);
  const grip = SHAPES[id]?.grip ?? 0;
  let at = null, shown = 0, last = null; // at = où l'objet se trouve ; shown = de rangé (0) à sorti (1)

  function put(where, kind, p) {
    if (onHead) return;
    if (where === "main") {
      if (bone.parent !== hand) hand.add(bone);
      // Dans le poing, le manche passe du petit doigt à l'index : le haut de l'objet suit le pouce.
      bone.rotation.set(-Math.PI / 2, 0, 0);
      bone.position.set(0.022, -0.066, grip);
    } else if (where === "pose") {
      if (bone.parent !== av.person) av.person.add(bone);
      const [x, y, z, turn] = LAID[kind], lift = base ? 0.04 : 0;
      bone.rotation.set(0, turn, 0), bone.position.set(x, y + lift - p.y, z - p.z);
      if (base) base.position.set(x, y - p.y, z - p.z);
    }
  }
  return {
    id,
    /** Vrai quand la place est prise (le chat dort là) : l'objet reste rangé. */
    shy: false,
    bones: base ? [bone, base] : [bone],
    /** Part du bras gauche qui tient l'objet, de 0 à 1. */
    get held() {
      return !onHead && at === "main" ? ease(shown) : 0;
    },
    tick(kind, p, t) {
      const want = onHead ? (placeOf(kind) === "range" ? "range" : "tete") : this.shy ? "range" : placeOf(kind), dt = last === null ? 9 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      const same = want === at && (at !== "pose" || this.kind === kind);
      if (!same && shown > 0 && dt < 9) shown = Math.max(0, shown - dt / SHOW); // on range d'abord
      else if (!same) (at = want), (this.kind = kind), (shown = dt >= 9 ? 1 : 0);
      else if (shown < 1) shown = Math.min(1, shown + dt / SHOW);
      const k = at === "range" || !at ? TINY : pop(shown);
      bone.scale.setScalar(k);
      base?.scale.setScalar(at === "pose" ? k : TINY);
      put(at, this.kind, p);
      const h = this.held;
      if (h > 0.01) {
        // Avant-bras vers l'avant, à hauteur de taille ; il garde un peu du balancement de la marche.
        p.lx += (-0.31 - p.lx) * h, p.ly += (0.33 + (p.ly - 0.07) * 0.12 - p.ly) * h, p.lz += (-0.36 + (p.lz + 0.05) * 0.2 - p.lz) * h;
        p.cl *= 1 - h;
      }
    },
  };
}
