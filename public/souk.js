// Le souk (mode muslim) : une rue d'étals entre deux portes, ses marchands, ses artisans et ses
// passants. Tout ce qui est fixe est fusionné par rio.js ; les gens sont des silhouettes instanciées.
// Repère local : la rue suit l'axe z, l'entrée côté route est en +z.
import * as THREE from "three";
import { garland } from "./feast.js";
import { GOLD, at, box, crescent, dome, domeTiles, gate, lantern, lazy, mat, mesh, zelligeBandMat } from "./muslim.js";
import { createPeople, hash } from "./people.js";
import { SOLE, actPose, newPose, walkPose } from "./poses.js";

const STEP = 8.3, PER = 6, SIDE = 5.9, HALF = ((PER - 1) / 2) * STEP; // étals : écart, nombre par côté, distance à l'axe
const LANE = 3.2, END = 29; // demi-largeur de la rue, et ses deux bouts
const KINDS = ["epices", "tapis", "poterie", "lanternes", "fruits", "babouches", "tissus", "cuivre", "pain", "vannerie", "menthe", "tissage"];
const CRAFTS = { poterie: "tour", cuivre: "marteau", tissage: "métier" };

const canvasTex = (w, h, draw, repeat) => {
  const c = document.createElement("canvas");
  c.width = w, c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) (t.wrapS = t.wrapT = THREE.RepeatWrapping), t.repeat.set(...repeat);
  return t;
};
const wood = lazy(() => mat(0x8a5f3a, { roughness: 0.8 })), dark = lazy(() => mat(0x5f3f26, { roughness: 0.8 })), clay = lazy(() => mat(0xb5673d, { roughness: 0.85 })), cream = lazy(() => mat(0xf0e4c8));
const plain = new Map();
const tint = (c) => plain.get(c) ?? (plain.set(c, mat(c, { roughness: 0.85 })), plain.get(c));

const AWNINGS = [["#f3ead4", "#2f6b4e"], ["#f3ead4", "#b0563a"], ["#f3ead4", "#c9973a"], ["#efe3c6", "#7c2f2a"]].map(([a, b]) =>
  lazy(() => mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide, map: canvasTex(256, 8, (x) => {
    for (let i = 0; i < 16; i++) (x.fillStyle = i % 2 ? b : a), x.fillRect(i * 16, 0, 16, 8);
  }) })));
/** Tapis berbères : losanges et bandes, sans motif religieux puisqu'on marche dessus. */
const RUGS = [["#8c2f22", "#f0dfb8", "#d99a3d"], ["#22543f", "#efe0bb", "#c98f3a"], ["#efe4c9", "#5a4030", "#a8532f"], ["#a8642c", "#f4e6c4", "#5f2c1e"]].map(([ground, line, accent], n) =>
  lazy(() => mat(0xffffff, { roughness: 1, side: THREE.DoubleSide, map: canvasTex(128, 192, (x, w, h) => {
    x.fillStyle = ground, x.fillRect(0, 0, w, h);
    x.strokeStyle = line, x.lineWidth = 4, x.strokeRect(8, 8, w - 16, h - 16);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2 + (n % 2); c++) {
      const cx = ((c + 0.5) * (w - 24)) / (2 + (n % 2)) + 12, cy = 32 + r * 42;
      for (const [k, s] of [[17, line], [11, accent], [5, line]]) {
        x.fillStyle = s;
        x.beginPath(), x.moveTo(cx, cy - k), x.lineTo(cx + k, cy), x.lineTo(cx, cy + k), x.lineTo(cx - k, cy), x.fill();
      }
    }
  }) })));
const GEO = {
  cone: lazy(() => new THREE.ConeGeometry(0.24, 0.3, 14)), tub: lazy(() => new THREE.CylinderGeometry(0.29, 0.24, 0.24, 14)), ball: lazy(() => new THREE.SphereGeometry(0.105, 9, 7)), small: lazy(() => new THREE.IcosahedronGeometry(0.045, 0)),
  loaf: lazy(() => new THREE.SphereGeometry(0.24, 14, 7).scale(1, 0.36, 1)), tajine: lazy(() => new THREE.LatheGeometry([[0.3, 0], [0.27, 0.05], [0.12, 0.3], [0.06, 0.42], [0.085, 0.47], [0, 0.5]].map((p) => new THREE.Vector2(...p)), 16)),
  dish: lazy(() => new THREE.CylinderGeometry(0.33, 0.26, 0.09, 18)), vase: lazy(() => new THREE.LatheGeometry([[0, 0], [0.16, 0], [0.27, 0.2], [0.25, 0.42], [0.11, 0.62], [0.16, 0.74]].map((p) => new THREE.Vector2(...p)), 16)),
  disc: lazy(() => new THREE.CylinderGeometry(0.42, 0.42, 0.03, 24).rotateX(Math.PI / 2)), roll: lazy(() => new THREE.CylinderGeometry(0.13, 0.13, 1.25, 10)), slipper: lazy(() => new THREE.SphereGeometry(0.1, 10, 7).scale(0.72, 0.6, 1.7)), tip: lazy(() => new THREE.ConeGeometry(0.052, 0.17, 8).rotateX(-Math.PI / 2 + 0.35)),
  bush: lazy(() => new THREE.IcosahedronGeometry(0.17, 2)), basket: lazy(() => new THREE.CylinderGeometry(0.3, 0.21, 0.36, 14, 1, true)), lid: lazy(() => new THREE.ConeGeometry(0.33, 0.34, 14)),
};

/** Marchandises d'un étal. put(objet, x, y, z) ; le comptoir est à y = 0,9, sa façade vers -z. */
const GOODS = {
  epices(put) {
    const C = [0xe2a320, 0xb5371d, 0x9b6a34, 0xe6bb2a, 0xd8bc86, 0x4a3b33, 0x74893f, 0xa9612b, 0xc9502a, 0xcfa15a, 0x7d2a1f, 0xe8d29a];
    C.forEach((c, i) => {
      const x = -2.9 + (i % 6) * 1.16, z = -2.2 + Math.floor(i / 6) * 0.68, y = 0.9 + Math.floor(i / 6) * 0.16;
      put(mesh(GEO.tub(), i % 2 ? wood() : tint(0xd9c08d)), x, y + 0.12, z), put(mesh(GEO.cone(), tint(c)), x, y + 0.37, z);
    });
  },
  tapis(put) {
    [0, 1, 2, 3].forEach((i) => put(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), RUGS[i]()), -2.6 + i * 1.72, 2.02, 1.72).rotateY(Math.PI));
    for (let i = 0; i < 6; i++) put(mesh(GEO.roll(), tint([0x8c2f22, 0x22543f, 0xa8642c, 0xe5d3a8][i % 4])), -2.4 + (i % 3) * 0.3 + (i > 2 ? 0.15 : 0), 1.04 + (i > 2 ? 0.23 : 0), -1.9).rotateX(Math.PI / 2);
    for (let i = 0; i < 5; i++) put(box(1.5, 0.09, 1.05, tint([0xb5482e, 0xe5d3a8, 0x2f6b4e, 0xc9973a, 0x7c2f2a][i])), 1.5, 0.95 + i * 0.095, -1.9);
    const hung = put(new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.8), RUGS[0]()), 0, 0.5, -2.58);
    hung.rotation.y = Math.PI;
  },
  lanternes(put) {
    for (let i = 0; i < 7; i++) put(lantern(0.62 + (i % 3) * 0.16, i), -3 + i, 1.95 + (i % 2) * 0.28, -2.75 + (i % 2) * 0.5);
    for (let i = 0; i < 5; i++) put(lantern(0.6 + (i % 2) * 0.22, i + 1), -2.6 + i * 1.3, 0.9, -1.95);
  },
  poterie(put) {
    for (let i = 0; i < 3; i++) {
      const c = [0xb5673d, 0x2f6b6a, 0xd9a94a][i], x = 0.6 + i * 1.05;
      put(mesh(GEO.dish(), tint(c)), x, 0.95, -2.1), put(mesh(GEO.tajine(), tint(c)), x, 0.99, -2.1);
      put(mesh(GEO.vase(), i % 2 ? cream() : clay()), x + 0.2, 0.9, -1.5);
    }
    for (let i = 0; i < 6; i++) put(mesh(GEO.disc(), tint([0x2f6b6a, 0xf0e4c8, 0xc98f3a][i % 3])), -2.6 + (i % 3) * 0.98, 1.55 + Math.floor(i / 3) * 0.98, 1.7);
    // Le tour du potier, à la place d'une moitié du comptoir.
    put(mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 18), wood()), -1.9, 0.55, -2.15), put(mesh(new THREE.CylinderGeometry(0.09, 0.2, 0.5, 8), dark()), -1.9, 0.27, -2.15), put(mesh(GEO.vase(), clay()), -1.9, 0.58, -2.15).scale.set(0.72, 0.5, 0.72);
  },
  fruits(put) {
    const crate = (x, z, c, big, n = 12) => {
      put(box(1.02, 0.2, 0.72, wood()), x, 1.0, z);
      for (let i = 0; i < n; i++) put(mesh(big ? GEO.ball() : GEO.small(), tint(Array.isArray(c) ? c[i % c.length] : c), big), x - 0.36 + (i % 4) * 0.24 + (i > 11 ? 0.12 : 0), 1.15 + (i > 11 ? 0.13 : 0), z - 0.22 + (Math.floor(i / 4) % 3) * 0.22);
    };
    crate(-2.7, -2.15, 0xe07b1c, true, 18), crate(-1.5, -2.15, 0xc8322a, true, 18), crate(-0.3, -2.15, [0xe4c23a, 0xd9ae2c], true, 16), crate(0.9, -2.15, 0x7a9a3a, true, 16);
    for (const [x, c] of [[2.15, 0x4a2413], [2.95, 0x5b6b2a]]) {
      put(mesh(GEO.tub(), clay()), x, 1.02, -2.15);
      for (let i = 0; i < 16; i++) put(mesh(GEO.small(), tint(c), false), x + Math.cos(i * 2.4) * 0.055 * Math.sqrt(i), 1.17 + (16 - i) * 0.006, -2.15 + Math.sin(i * 2.4) * 0.055 * Math.sqrt(i));
    }
    for (let i = 0; i < 3; i++) put(mesh(new THREE.SphereGeometry(0.27, 14, 10).scale(1.25, 1, 1), tint(i % 2 ? 0x3f6b35 : 0xe0b23c)), -2.4 + i * 0.75, 0.28, -2.85);
  },
  babouches(put) {
    const C = [0xe8c23a, 0xf4ecd8, 0xb0382a, 0x2f6b4e, 0xc9803a, 0x7a4a6a];
    for (let r = 0; r < 3; r++) {
      put(box(6.6, 0.07, 0.42, wood()), 0, 0.94 + r * 0.3, -2.3 + r * 0.46);
      for (let i = 0; i < 9; i++) for (const d of [-0.1, 0.1]) {
        const x = -2.9 + i * 0.725 + d, m = tint(C[(i + r * 2) % 6]);
        put(mesh(GEO.slipper(), m), x, 1.03 + r * 0.3, -2.28 + r * 0.46), put(mesh(GEO.tip(), m), x, 1.05 + r * 0.3, -2.47 + r * 0.46);
      }
    }
  },
  tissus(put) {
    const C = [0x1f6b52, 0xc9973a, 0x9a3a2a, 0xe9ddc0, 0x6a7a3a, 0xb56a3a, 0x54304a, 0xd9b96a];
    C.forEach((c, i) => put(mesh(GEO.roll(), tint(c)), -2.95 + i * 0.36, 1.53, -1.55).rotateX(-0.16));
    for (let i = 0; i < 5; i++) put(box(0.85, 0.12, 0.8, tint(C[(i * 3) % 8])), 1.2, 0.97 + i * 0.125, -1.9), put(box(0.85, 0.12, 0.8, tint(C[(i * 5 + 2) % 8])), 2.35, 0.97 + i * 0.125, -1.9);
    for (let i = 0; i < 5; i++) put(box(0.62, 1.35, 0.02, tint(C[(i + 3) % 8])), -2.4 + i * 1.2, 2.45, 0.6);
  },
  cuivre(put) {
    for (let i = 0; i < 7; i++) put(mesh(GEO.disc(), GOLD()), -2.7 + i * 0.9, 1.75 + (i % 2) * 0.72, 1.7).scale.setScalar(0.8 + (i % 3) * 0.18);
    for (let i = 0; i < 4; i++) {
      const x = 0.5 + i * 0.8, m = i % 2 ? GOLD() : tint(0xcfd3d6);
      put(mesh(new THREE.SphereGeometry(0.19, 12, 9), m), x, 1.08, -2), put(mesh(new THREE.ConeGeometry(0.11, 0.22, 10), m), x, 1.33, -2);
      const beak = put(mesh(new THREE.CylinderGeometry(0.02, 0.04, 0.3, 6), m), x + 0.24, 1.15, -2);
      beak.rotation.z = -0.8;
    }
    put(mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.5, 10), dark()), -1.9, 0.25, -2.15), put(mesh(GEO.disc(), GOLD()), -1.9, 0.53, -2.15).rotateX(Math.PI / 2 - 0.2);
  },
  pain(put) {
    for (let i = 0; i < 15; i++) put(mesh(GEO.loaf(), tint(i % 3 ? 0xd59a50 : 0xc07f38)), -2.8 + (i % 5) * 0.58, 0.98 + Math.floor(i / 10) * 0.14, -2.2 + (Math.floor(i / 5) % 2) * 0.5);
    for (let k = 0; k < 2; k++) {
      put(mesh(GEO.dish(), cream()), 0.75 + k * 1.05, 0.95, -2);
      for (let i = 0; i < 5; i++) put(box(0.4 - i * 0.02, 0.035, 0.4 - i * 0.02, tint(k ? 0xe3b566 : 0xeacb8a)), 0.75 + k * 1.05, 1.02 + i * 0.038, -2).rotation.y = i * 0.35;
    }
    // Four en terre, au fond.
    put(mesh(new THREE.SphereGeometry(0.85, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), clay()), 2.1, 0, 0.9), put(mesh(new THREE.CircleGeometry(0.3, 14), mat(0xff8a3a, { emissive: 0xff6a1a, emissiveIntensity: 0.9 }), false), 2.1, 0.34, 0.05).rotation.y = Math.PI;
  },
  vannerie(put) {
    for (let i = 0; i < 6; i++) put(mesh(GEO.basket(), mat(i % 2 ? 0xd2ab66 : 0xb98a4a, { side: THREE.DoubleSide, roughness: 1 })), -2.8 + i * 1.1, 1.08, -2);
    for (let i = 0; i < 3; i++) put(mesh(GEO.lid(), tint([0xb0382a, 0x2f6b4e, 0xd2ab66][i])), -2.2 + i * 2.2, 1.44, -2);
    for (let i = 0; i < 4; i++) put(mesh(GEO.disc(), tint(i % 2 ? 0xe0c07c : 0xb98a4a)), -2.4 + i * 1.6, 2.1, 1.7);
  },
  menthe(put) {
    for (let i = 0; i < 14; i++) put(mesh(GEO.bush(), tint([0x4f8a3a, 0x3f7a35, 0x6a9a48][i % 3])), -2.8 + (i % 7) * 0.5, 1.02 + Math.floor(i / 7) * 0.14, -2.2 + Math.floor(i / 7) * 0.42).scale.y = 0.75;
    put(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 20), GOLD()), 1.6, 0.93, -2), put(mesh(new THREE.SphereGeometry(0.15, 12, 9), tint(0xcfd3d6)), 1.6, 1.08, -2), put(mesh(new THREE.ConeGeometry(0.09, 0.17, 10), tint(0xcfd3d6)), 1.6, 1.28, -2);
    for (let i = 0; i < 5; i++) put(mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.12, 8), tint(0xb8741f)), 1.6 + Math.cos(i * 1.26) * 0.3, 1.0, -2 + Math.sin(i * 1.26) * 0.3);
    for (let i = 0; i < 6; i++) put(mesh(GEO.cone(), cream()), 2.5 + (i % 3) * 0.24, 1.05, -2.2 + Math.floor(i / 3) * 0.34).scale.set(0.42, 1, 0.42); // pains de sucre
  },
  tissage(put) {
    // Métier à tisser et son tapis à moitié fait.
    for (const x of [-2.95, -0.85]) put(box(0.12, 2.3, 0.12, dark()), x, 1.15, -2.75);
    for (const y of [0.35, 2.2]) put(box(2.2, 0.1, 0.1, dark()), -1.9, y, -2.75);
    put(new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.95), RUGS[1]()), -1.9, 0.85, -2.72);
    for (let i = 0; i < 12; i++) put(box(0.012, 0.9, 0.012, cream(), false), -2.75 + i * 0.155, 1.75, -2.72);
    for (let i = 0; i < 9; i++) put(mesh(new THREE.IcosahedronGeometry(0.19, 2), tint([0xb5482e, 0xe5d3a8, 0x2f6b4e, 0xc9973a][i % 4])), 0.5 + (i % 5) * 0.62, 1.06 + Math.floor(i / 5) * 0.27, -1.9);
    for (let i = 0; i < 2; i++) put(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.2), RUGS[i + 2]()), 0.4 + i * 1.8, 2.02, 1.72).rotation.y = Math.PI;
  },
};

function stall(kind, n) {
  const g = new THREE.Group(), craft = CRAFTS[kind], wall = tint([0xe7cfa6, 0xdcae82, 0xefe0bf, 0xd9a07c][n % 4]);
  const put = (o, x, y, z) => (g.add(at(o, x, y, z)), o);
  put(box(7.5, 3.7, 0.24, wall), 0, 1.85, 1.95);
  for (const x of [-3.72, 3.72]) put(box(0.2, 3.3, 2.5, wall), x, 1.65, 0.75), put(box(0.15, 4.4, 0.15, dark()), x, 2.2, -2.95);
  // Comptoir : entier, ou une moitié seulement quand un artisan travaille devant.
  const w = craft ? 3.5 : 6.9, cx = craft ? 1.7 : 0;
  put(box(w, 0.86, 1.25, wood()), cx, 0.43, -1.95), put(box(w + 0.1, 0.06, 1.4, dark()), cx, 0.88, -1.95), put(box(w, 0.26, 0.02, zelligeBandMat(), false), cx, 0.62, -2.585);
  if (craft) put(mesh(new THREE.CylinderGeometry(0.27, 0.24, 0.33, 12), dark()), -1.9, 0.165, -1.5);
  const cloth = put(new THREE.Mesh(new THREE.PlaneGeometry(7.7, 5.35), AWNINGS[n % 4]()), 0, 3.12, -0.75);
  cloth.castShadow = true;
  cloth.rotation.x = -Math.PI / 2 - 0.17;
  put(new THREE.Mesh(new THREE.PlaneGeometry(7.7, 0.34), AWNINGS[n % 4]()), 0, 2.52, -3.38);
  GOODS[kind](put);
  return g;
}
/** Maison de marchand, derrière les étals. */
function house(i, lights) {
  const g = new THREE.Group(), h = 5 + hash(i * 2.3) * 2.6, wall = tint([0xe9cfa3, 0xdcae82, 0xf1e4c6, 0xd99a78][i % 4]), glow = mat(0x6a4526, { emissive: 0xffc46a, emissiveIntensity: 0 });
  lights.push([glow, 0.9]);
  g.add(at(box(6.6, h, STEP - 0.6, wall), 0, h / 2, 0), at(box(6.9, 0.3, STEP - 0.3, tint(0xe3cfa6)), 0, h, 0));
  // Terrasse : un muret, une petite pièce sur le toit et, pour certaines, du linge ou une treille.
  for (const [w, d, x, z] of [[6.9, 0.25, 0, (STEP - 0.55) / 2], [6.9, 0.25, 0, -(STEP - 0.55) / 2], [0.25, STEP - 0.8, 3.32, 0], [0.25, STEP - 0.8, -3.32, 0]]) g.add(at(box(w, 0.7, d, wall), x, h + 0.45, z));
  if (i % 3 !== 1) g.add(at(box(2.4, 2, 2.6, wall), 1.7, h + 1.1, -2), at(box(2.6, 0.16, 2.8, tint(0xe3cfa6)), 1.7, h + 2.15, -2), at(box(0.06, 1.4, 0.8, dark()), 0.48, h + 0.85, -2), at(box(2.6, 0.05, 2.2, AWNINGS[i % 4]()), -1.4, h + 1.7, 1.6), ...[-2.6, -0.2].flatMap((x) => [0.6, 2.6].map((z) => at(box(0.08, 1.6, 0.08, dark()), x, h + 0.9, z))));
  for (const z of [-2, 2]) g.add(at(box(0.1, 1.3, 0.9, glow, false), -3.32, h - 1.35, z));
  if (i % 3 === 1) g.add(at(dome(1.7, domeTiles()), 0, h + 0.1, 0));
  return g;
}
const paving = lazy(() => mat(0xffffff, { roughness: 0.95, map: canvasTex(256, 256, (x) => {
  x.fillStyle = "#cdb88f", x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) (x.fillStyle = ["#dccaa3", "#d5c097", "#e3d3b0", "#cfb98e"][(r * 3 + c * 5) % 4]), x.fillRect(((c + (r % 2) / 2) * 64) % 288 - 30, r * 32 + 1.5, 61, 29);
}, [3, 14]) }));
function sign() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.95), mat(0xffffff, { roughness: 0.8, map: canvasTex(720, 190, (x, w, h) => {
    x.fillStyle = "#1d4d39", x.fillRect(0, 0, w, h);
    x.strokeStyle = "#e0b765", x.lineWidth = 6, x.strokeRect(9, 9, w - 18, h - 18);
    x.fillStyle = "#f6ead0", x.textAlign = "center", x.textBaseline = "middle";
    x.font = "700 104px 'Noto Naskh Arabic', 'Amiri', serif", x.fillText("السوق", w * 0.71, h / 2 + 2);
    x.font = "600 84px 'Noto Serif', Georgia, serif", x.fillText("Souk", w * 0.28, h / 2 + 4);
  }) }));
  return m;
}

export function createSouk(lights) {
  const root = new THREE.Group(), still = new THREE.Group();
  root.add(still);
  still.add(at(box(2 * SIDE + 4.6, 0.08, 2 * END + 2, paving(), false), 0, 0.03, 0));
  const folk = [], stops = [];
  KINDS.forEach((kind, n) => {
    const side = n % 2 ? 1 : -1, z = Math.floor(n / 2) * STEP - HALF, g = at(stall(kind, n), side * SIDE, 0.07, z);
    g.rotation.y = side * (Math.PI / 2);
    still.add(g);
    stops.push({ side, z });
    // Du repère de l'étal à celui de la rue.
    const seat = (lx, lz) => ({ x: side * (SIDE + lz), z: z - side * lx, a: side * (Math.PI / 2) });
    folk.push({ i: n * 3 + 1, woman: ["tissus", "vannerie", "pain", "tissage"].includes(kind), still: true, ...(CRAFTS[kind] ? { ...seat(-1.9, -1.42), craft: CRAFTS[kind], lift: 0.1 } : { ...seat((hash(n) - 0.5) * 3, -0.75), kind: "chat" }) });
    if (side > 0) still.add(at(house(n, lights), 12.1, 0, z));
  });
  for (const [z, ry] of [[END, 0], [-END, Math.PI]]) {
    const door = at(gate(5, 5.2), 0, 0.05, z), name = at(sign(), 0, 5.05, z + (ry ? -0.18 : 0.18));
    name.rotation.y = ry;
    still.add(door, name, at(crescent(0.3), 0, 6.5, z));
  }
  for (let i = 0; i < 6; i++) {
    const z = i * STEP - HALF, a = z - 3.72, b = z + 3.72;
    still.add(garland([-2.95, 4.35, i % 2 ? a : b], [2.95, 4.35, i % 2 ? b : a], "ramadan", 0.3));
  }

  let s = 41;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const PASS = 18;
  for (let i = 0; i < PASS; i++) {
    const dir = i % 2 ? 1 : -1;
    folk.push({ i: 60 + i * 7, woman: i % 5 < 2, dir, x: -dir * 1.3, z: ((i + 0.5) / PASS) * 2 * END - END, a: dir > 0 ? Math.PI : 0, mode: "walk", until: rnd() * 14, v: 0.95 + rnd() * 0.5, aside: (rnd() - 0.5) * 0.9 });
  }
  const people = createPeople(root, folk, { bare: false }), walkers = folk.filter((p) => !p.still), pose = newPose();
  const base = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let last = null;
  /** visitor = { x, z } de l'utilisateur à pied, dans le repère du souk : les passants le contournent. */
  function tick(t, visitor = null) {
    const dt = last === null ? 0 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    for (const [k, p] of walkers.entries()) {
      let tx = -p.dir * 1.3 + p.aside, tz = p.z + p.dir * 3, moving = true;
      if (p.mode === "walk") {
        if (Math.abs(p.z) > END + 1 && p.z * p.dir > 0) p.dir *= -1; // au bout de la rue, on revient
        else if (t > p.until) {
          // S'arrête devant un étal, un peu plus loin de son côté.
          const near = stops.filter((o) => o.side === -p.dir && (o.z - p.z) * p.dir > 1 && (o.z - p.z) * p.dir < 9)[0];
          if (near && rnd() < 0.7) (p.mode = "go"), (p.tx = near.side * (LANE - 0.45)), (p.tz = near.z + (rnd() - 0.5) * 4.4), (p.side = near.side);
          p.until = t + 6 + rnd() * 10;
        }
      }
      if (p.mode === "go") {
        (tx = p.tx), (tz = p.tz);
        if (Math.hypot(tx - p.x, tz - p.z) < 0.25) (p.mode = "look"), (p.until = t + 6 + rnd() * 11);
        else if (t > p.until + 12) p.mode = "walk"; // place prise : on continue
      }
      if (p.mode === "look") {
        moving = false;
        if (t > p.until) (p.mode = "walk"), (p.until = t + 7 + rnd() * 16);
      }
      const want = moving ? Math.atan2(p.x - tx, p.z - tz) : -p.side * (Math.PI / 2);
      p.a += Math.atan2(Math.sin(want - p.a), Math.cos(want - p.a)) * (1 - Math.exp(-dt * 4));
      if (moving) (p.x -= Math.sin(p.a) * p.v * dt), (p.z -= Math.cos(p.a) * p.v * dt);
      for (let j = 0; j < k; j++) {
        const o = walkers[j], dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 0.95) {
          const push = ((0.95 - d) / d) * 0.5 * Math.min(1, dt * 5);
          (p.x += dx * push), (p.z += dz * push), (o.x -= dx * push), (o.z -= dz * push);
        }
      }
      if (visitor) {
        const dx = p.x - visitor.x, dz = p.z - visitor.z, d = Math.hypot(dx, dz);
        if (d > 0.01 && d < 1.9) (p.x += (dx / d) * (1.9 - d) * Math.min(1, dt * 4)), (p.z += (dz / d) * (1.9 - d) * Math.min(1, dt * 4));
      }
      p.x = Math.max(-LANE + 0.35, Math.min(LANE - 0.35, p.x));
      p.moving = moving;
    }
    folk.forEach((p, k) => {
      if (p.craft) actPose(pose, "craft", t, p.i, p.craft);
      else if (p.moving) walkPose(pose, t * (p.v / 1.75), p.i, true);
      else actPose(pose, "chat", t, p.i);
      base.compose(pos.set(p.x, 0.07 + SOLE, p.z), q.setFromAxisAngle(up, p.a), one);
      people.draw(k, base, pose);
    });
    people.flush();
  }
  tick(0);
  return {
    root,
    still,
    tick,
    /** Peut-on marcher ici (repère du souk) ? La rue et les abords, pas les étals ni les maisons. */
    free: (x, z) => (Math.abs(z) > HALF + 4.3 ? !(Math.abs(Math.abs(z) - END) < 0.5 && Math.abs(x) > 2.3 && Math.abs(x) < 3.2) : Math.abs(x) < LANE || x < -SIDE - 2.8 || x > 16),
    walkers,
  };
}
