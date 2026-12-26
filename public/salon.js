// Mobilier marocain du mode muslim : banquettes, comptoir à thé, lanternes suspendues et cadres en bois.
import * as THREE from "three";
import { arcade, floorStyle, wallStyle } from "./decor.js";
import { GOLD, at, box, lit, mat, mesh, teaTray } from "./muslim.js";

const cache = new Map();
const once = (key, make) => (cache.has(key) || cache.set(key, make()), cache.get(key));
/** La trame et le veinage sont ajoutés par bake() : voir matter.js. */
const of = (m, kind) => ((m.userData.matter = kind), m);
const cloth = (color) => once(`cloth${color}`, () => of(mat(color, { roughness: 0.95 }), "tissu"));
const wood = () => once(`wood${wallStyle().wood}`, () => of(mat(wallStyle().wood, { roughness: 0.55 }), "bois"));

/** Coussin : bloc aux bords arrondis, largeur w, hauteur h, épaisseur d, centré. */
const cushion = (w, h, d) => once(`cushion${w}:${h}:${d}`, () => {
  const r = Math.min(h, d) * 0.32, s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r, c = r * 0.9;
  s.moveTo(-x, -y - c), s.lineTo(x, -y - c), s.quadraticCurveTo(x + c, -y - c, x + c, -y);
  s.lineTo(x + c, y), s.quadraticCurveTo(x + c, y + c, x, y + c);
  s.lineTo(-x, y + c), s.quadraticCurveTo(-x - c, y + c, -x - c, y);
  s.lineTo(-x - c, -y), s.quadraticCurveTo(-x - c, -y - c, -x, -y - c);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - r * 2, bevelThickness: r, bevelSize: r * 0.1, bevelSegments: 2, curveSegments: 4 });
  g.translate(0, 0, -(d - r * 2) / 2);
  return g;
});

/**
 * Longue banquette de salon, tournée vers +z. seat = dessus de l'assise. Le dossier s'arrête derrière
 * les reins (z = -0.06) : on s'assoit 0,2 devant le milieu du meuble.
 */
export function banquette(w, seat) {
  const g = new THREE.Group(), [main, a, b] = floorStyle().seat;
  g.add(at(box(w, seat - 0.19, 0.84, wood()), 0, (seat - 0.19) / 2, -0.02), at(box(w + 0.04, 0.04, 0.88, GOLD()), 0, seat - 0.2, -0.02));
  g.add(at(mesh(cushion(w, 0.2, 0.86), cloth(main)), 0, seat - 0.1, 0));
  const n = Math.max(2, Math.round(w / 1.05)), step = w / n;
  for (let i = 0; i < n; i++) {
    const back = at(mesh(cushion(step - 0.03, 0.44, 0.2), cloth(main)), -w / 2 + (i + 0.5) * step, seat + 0.2, -0.29);
    back.rotation.x = -0.14;
    g.add(back);
  }
  // Petits coussins aux deux bouts, là où personne ne s'assoit.
  for (const side of [-1, 1]) for (const [k, color] of [[0, a], [1, b]]) {
    const c = at(mesh(cushion(0.36, 0.36, 0.14), cloth(color)), side * (w / 2 - 0.2 - k * 0.13), seat + 0.17, -0.12 + k * 0.17);
    c.rotation.set(-0.3, side * -0.35, side * 0.12);
    g.add(c);
  }
  return g;
}

const glassGeo = () => once("glass", () => new THREE.CylinderGeometry(0.045, 0.035, 0.11, 8));
const TEA = [0x3f8a5c, 0xb8741f, 0xb8433a, 0x3f7f9a];
/** Théière en argent, posée. */
function teapot(k = 1) {
  const g = new THREE.Group(), silver = once("silver", () => mat(0xd7dadd, { metalness: 0.8, roughness: 0.25 }));
  const spout = at(mesh(once("spout", () => new THREE.CylinderGeometry(0.018, 0.03, 0.2, 8)), silver), 0.17, 0.17, 0);
  spout.rotation.z = -0.8;
  g.add(at(mesh(once("belly", () => new THREE.SphereGeometry(0.13, 14, 10)), silver), 0, 0.13, 0), spout, at(mesh(once("lid", () => new THREE.ConeGeometry(0.08, 0.13, 12)), silver), 0, 0.31, 0));
  g.scale.setScalar(k);
  return g;
}
/** Samovar en laiton. */
function samovar() {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.1, 16), GOLD()), 0, 0.05, 0), at(mesh(new THREE.SphereGeometry(0.25, 18, 14), GOLD()), 0, 0.34, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.13, 0.17, 0.14, 16), GOLD()), 0, 0.6, 0), at(mesh(new THREE.ConeGeometry(0.13, 0.2, 14), GOLD()), 0, 0.77, 0), at(box(0.05, 0.05, 0.16, GOLD()), 0, 0.22, 0.28));
  return g;
}
/** Comptoir à thé en bois et laiton, tourné vers +z : arcs sculptés devant, étagère derrière. tea = le thé est servi. */
export function teaCounter(len, tea = true) {
  const g = new THREE.Group(), dark = once(`dark${wallStyle().wood}`, () => mat(new THREE.Color(wallStyle().wood).multiplyScalar(0.55), { roughness: 0.7 }));
  g.add(at(box(len, 0.9, 0.62, dark), 0, 0.47, 0), at(arcade(len, 0.94, { step: 0.85, pier: 0.16, open: 0.76, depth: 0.07, material: wood() }), 0, 0, 0.35));
  g.add(at(box(len + 0.16, 0.07, 0.86, wood()), 0, 0.97, 0.03), at(box(len + 0.18, 0.03, 0.04, GOLD()), 0, 0.96, 0.47), at(box(len + 0.04, 0.05, 0.05, GOLD()), 0, 0.09, 0.42));
  // Étagère : verres de couleur, bocaux d'herbes et théières.
  const back = -0.62;
  g.add(at(box(len, 2.05, 0.06, wood()), 0, 1.03, back - 0.16), at(box(len + 0.12, 0.08, 0.42, wood()), 0, 2.08, back));
  for (const x of [-len / 2, len / 2]) g.add(at(box(0.08, 2.05, 0.36, wood()), x, 1.03, back));
  g.add(at(box(len, 0.05, 0.32, wood()), 0, 1.56, back), at(box(len, 0.02, 0.02, GOLD()), 0, 1.6, back + 0.16));
  const jar = once("jarGeo", () => new THREE.CylinderGeometry(0.1, 0.1, 0.26, 12)), herbs = [0x6f8a4f, 0xa8703a, 0xd9b25a, 0x8c3f2f];
  for (let i = 0, x = -len / 2 + 0.32; x < len / 2 - 0.2; x += 0.34, i++) {
    if (i % 5 === 4) g.add(at(teapot(1.05), x, 1.59, back));
    else g.add(at(mesh(jar, once(`herb${i % 4}`, () => mat(herbs[i % 4], { roughness: 0.4 }))), x, 1.72, back), at(mesh(once("jarLid", () => new THREE.CylinderGeometry(0.105, 0.105, 0.04, 12)), GOLD()), x, 1.87, back));
  }
  // Sur le comptoir : samovar, plateaux et verres de thé (rien pendant le jeûne).
  g.add(at(samovar(), -len / 2 + 0.55, 1.0, 0));
  if (tea) for (const x of len > 5 ? [-0.4, len / 2 - 0.8] : [len / 2 - 0.8]) g.add(at(teaTray(), x, 1.03, 0.05));
  for (let i = 0; tea && i < 8; i++) g.add(at(mesh(glassGeo(), once(`tea${i % 4}`, () => mat(TEA[i % 4], { roughness: 0.15 }))), -len / 2 + 1.15 + (i % 4) * 0.15, 1.06, i < 4 ? -0.08 : 0.1));
  return g;
}

const lampGlass = () => once("lamp", () => mat(0xffdfa6, { emissive: 0xffb45a, emissiveIntensity: 0, roughness: 0.35 }));
/** Lanterne suspendue en laiton ajouré : éteinte le jour, allumée le soir. top = hauteur de l'attache. */
export function hangingLantern(lights, bottom = 2.7, top = 5) {
  const g = new THREE.Group(), glass = lit(lights, lampGlass(), 1.5);
  const body = at(new THREE.Group(), 0, bottom, 0), six = (a, b, h) => once(`six${a}:${b}:${h}`, () => new THREE.CylinderGeometry(a, b, h, 6));
  body.add(at(mesh(six(0.05, 0.02, 0.1), GOLD()), 0, 0, 0), at(mesh(six(0.26, 0.09, 0.14), GOLD()), 0, 0.11, 0), at(mesh(six(0.25, 0.21, 0.4), glass, false), 0, 0.38, 0));
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3, bar = at(box(0.025, 0.42, 0.025, GOLD(), false), Math.sin(a) * 0.235, 0.38, Math.cos(a) * 0.235);
    body.add(bar);
  }
  body.add(at(mesh(six(0.27, 0.27, 0.04), GOLD()), 0, 0.59, 0), at(mesh(six(0.05, 0.27, 0.24), GOLD()), 0, 0.73, 0));
  g.add(body, at(mesh(once("chain", () => new THREE.CylinderGeometry(0.012, 0.012, 1, 5)), GOLD(), false), 0, (bottom + 0.84 + top) / 2, 0));
  g.children[1].scale.y = top - bottom - 0.84;
  return g;
}

/** Cadre en bois à filet de laiton, autour d'un tableau w × h dont la face est en z = 0. */
export function woodFrame(w, h) {
  const g = new THREE.Group(), b = 0.26;
  g.add(at(box(w + b * 2, h + b * 2, 0.16, wood()), 0, 0, -0.09)); // dos plein : on le voit depuis le patio
  for (const s of [-1, 1]) {
    g.add(at(box(w + b * 2, b, 0.14, wood()), 0, s * (h / 2 + b / 2), 0.04), at(box(b, h, 0.14, wood()), s * (w / 2 + b / 2), 0, 0.04));
    g.add(at(box(w + 0.04, 0.04, 0.06, GOLD()), 0, s * (h / 2 + 0.01), 0.05), at(box(0.04, h, 0.06, GOLD()), s * (w / 2 + 0.01), 0, 0.05));
  }
  g.add(at(box(w + b * 2 + 0.3, 0.1, 0.34, wood()), 0, h / 2 + b + 0.05, 0));
  return g;
}
