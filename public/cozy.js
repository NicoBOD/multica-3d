// Meubles tout doux, dans le style des personnages : arêtes rondes, coussins gonflés, tissus et bois
// clair. Les cotes dont dépendent les poses (assises, plateaux) sont données par office3d.js.
import * as THREE from "three";
import { bent, loft, plate, soft, turned } from "./shapes.js";

const kept = new Map();
const once = (key, make) => (kept.has(key) || kept.set(key, make()), kept.get(key));
/** Matières en commun, pour que bake() les fonde en quelques blocs. */
const mat = (color, roughness, extra) => once(`m${color}:${roughness}:${JSON.stringify(extra ?? 0)}`, () => new THREE.MeshStandardMaterial({ color, roughness, ...extra }));
/** La surface est ajoutée par bake() : voir matter.js. */
const of = (m, kind) => ((m.userData.matter = kind), m);
const fabric = (c) => of(mat(c, 0.95), "tissu"), wool = (c) => of(mat(c, 1), "tapis"), wood = (c = WOOD) => of(mat(c, 0.6), "bois"), glaze = (c) => mat(c, 0.4), metal = (c = 0xb9bfbd) => mat(c, 0.4, { metalness: 0.5 });
export const WOOD = 0xb98650, CREAM = 0xf4ecdd;
const mesh = (key, make, m, cast = true) => {
  const o = new THREE.Mesh(once(key, make), m);
  o.castShadow = cast, o.receiveShadow = true;
  return o;
};
const at = (o, x = 0, y = 0, z = 0) => (o.position.set(x, y, z), o);
const turn = (o, x = 0, y = 0, z = 0) => (o.rotation.set(x, y, z), o);
const block = (w, h, d, r, m, cast = true, opt) => mesh(`s${[w, h, d, r].map((v) => v.toFixed(3))}${opt?.seg ?? 1}${opt?.cuts ?? ""}`, () => soft(w, h, d, r, opt), m, cast);
/** Plateau aux coins très arrondis, posé à plat ; y = 0 au milieu de l'épaisseur. */
const top = (w, h, d, r, m, cast = true) => mesh(`t${[w, h, d, r].map((v) => v.toFixed(3))}`, () => plate(w, h, d, r), m, cast);
/** Petit bloc droit : livres, touches, tout ce qui est trop fin pour montrer un arrondi. */
const chip = (w, h, d, m) => mesh(`c${[w, h, d].map((v) => v.toFixed(3))}`, () => new THREE.BoxGeometry(w, h, d), m, false);
const post = (r0, r1, h, m, seg = 8, cast = true) => mesh(`p${r0}:${r1}:${h.toFixed(3)}:${seg}`, () => new THREE.CylinderGeometry(r0, r1, h, seg).translate(0, h / 2, 0), m, cast);

/** Coussin d'assise : gonflé au milieu, un peu creusé là où l'on s'assoit. Dessus à y = 0 sur les bords du creux. */
const seatPad = (w, h, d, puff = 0.03) => bent(soft(w, h, d, h * 0.46, { seg: 2, cuts: [2, 1, 2] }), (p) => {
  const k = Math.max(0, 1 - (2 * p.x / w) ** 2) * Math.max(0, 1 - (2 * p.z / d) ** 2);
  p.y += Math.sign(p.y) * puff * k * (Math.abs(p.y) / (h / 2));
}).translate(0, -h / 2 - puff, 0);
/** Coussin de dossier, gonflé devant ; curl le referme autour du dos. Centre à l'origine, face vers +z. */
const backPad = (w, h, d, { puff = 0.04, curl = 0 } = {}) => bent(soft(w, h, d, d * 0.46, { cuts: [curl ? 4 : 2, 2, 1] }), (p) => {
  const k = Math.max(0, 1 - (2 * p.x / w) ** 2) * Math.max(0, 1 - (2 * p.y / h) ** 2);
  p.z += (p.z > 0 ? 1 : -0.4) * puff * k * (Math.abs(p.z) / (d / 2)) + curl * p.x * p.x;
});
/** Petit coussin carré, aux coins pincés. */
export function pillow(size, color) {
  return mesh(`pillow${size}`, () => bent(soft(size, size, size * 0.34, size * 0.16, { cuts: [2, 2, 1] }), (p) => {
    const x = (2 * p.x) / size, y = (2 * p.y) / size, k = 1 - 0.75 * Math.max(x * x, y * y) ** 2;
    p.z *= Math.max(0.2, k), p.x *= 1 - 0.1 * (1 - y * y), p.y *= 1 - 0.1 * (1 - x * x);
  }), fabric(color));
}

// ---------- Bureaux ----------

/**
 * Chaise de bureau, tournée vers -z. seat = dessus du coussin, floor = hauteur du sol sous les roulettes.
 * colors = { cloth, frame }.
 */
export function deskChair(seat, floor, { cloth, frame = CREAM } = {}) {
  const g = new THREE.Group(), f = fabric(cloth), m = glaze(frame), h = seat - floor;
  g.add(at(mesh("chairSeat", () => seatPad(0.6, 0.13, 0.56), f), 0, seat, 0.0));
  // Dossier : un galet rembourré qui entoure le dos, porté par une lame.
  g.add(turn(at(mesh("chairBack", () => backPad(0.58, 0.5, 0.12, { puff: 0.02, curl: -0.28 }), f), 0, seat + 0.34, 0.3), 0.1));
  g.add(turn(at(block(0.09, 0.42, 0.035, 0.016, m), 0, seat + 0.06, 0.345), 0.12));
  // Accoudoirs : un ruban rond, plus bas que le plateau du bureau.
  for (const s of [-1, 1]) g.add(at(mesh("chairArm", () => loft([[0, -0.07, 0.1, 0.022, 0.022], [0, 0.03, 0.15, 0.024, 0.024], [0, 0.17, 0.12, 0.028, 0.024], [0, 0.19, 0, 0.034, 0.024], [0, 0.18, -0.12, 0.03, 0.02]], { seg: 6, steps: 2 }), m), s * 0.35, seat, 0.04));
  g.add(at(post(0.035, 0.045, h - 0.16, m), 0, floor + 0.07, 0));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3, leg = turn(at(mesh("chairLeg", () => new THREE.CylinderGeometry(0.02, 0.032, 0.27, 5).rotateZ(-Math.PI / 2).translate(0.135, 0, 0), m), 0, floor + 0.085, 0), 0, a, -0.06);
    g.add(leg, at(mesh("chairWheel", () => new THREE.SphereGeometry(0.036, 6, 3), mat(0x4a4f4d, 0.6), false), Math.cos(a) * 0.255, floor + 0.034, -Math.sin(a) * 0.255));
  }
  return g;
}

/** Table de travail : plateau clair, chant de bois, pieds ronds et séparation en feutre. up = dessus du plateau. */
export function workTable(len, up, { felt, wood: w = WOOD, lamp = CREAM } = {}) {
  const g = new THREE.Group(), oak = wood(w), pale = glaze(0xe8dfcf);
  g.add(at(top(len, 0.05, 2, 0.2, pale), 0, up - 0.025), at(top(len + 0.05, 0.05, 2.05, 0.22, oak, false), 0, up - 0.07));
  for (const x of [-len / 2 + 0.42, len / 2 - 0.42]) {
    for (const s of [-1, 1]) g.add(turn(at(post(0.075, 0.05, up - 0.06, oak, 10), x, 0, s * 0.72), s * -0.05));
    g.add(at(block(0.07, 0.07, 1.4, 0.03, oak), x, up - 0.2, 0));
  }
  // Feutre en panneaux arrondis, deux tons, posés dans une barre de bois.
  const n = Math.max(2, Math.round((len - 0.5) / 2)), step = (len - 0.5) / n, tone = new THREE.Color(felt).lerp(new THREE.Color(0xffffff), 0.22).getHex();
  for (let i = 0; i < n; i++) g.add(at(block(step - 0.05, 0.38, 0.06, 0.028, fabric(i % 2 ? tone : felt)), -len / 2 + 0.25 + (i + 0.5) * step, up + 0.21));
  g.add(at(block(len - 0.44, 0.04, 0.1, 0.018, oak, false), 0, up + 0.02));
  // Suspension : une longue barre ronde, claire dessous.
  const light = once("led", () => new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0cf, emissiveIntensity: 1.4 }));
  g.add(at(block(len * 0.8, 0.09, 0.17, 0.04, glaze(lamp)), 0, 4.3), at(mesh(`led${len}`, () => new THREE.BoxGeometry(len * 0.78, 0.02, 0.1), light, false), 0, 4.25));
  for (const x of [-len * 0.35, len * 0.35]) g.add(at(post(0.008, 0.008, 0.8, metal(), 5, false), x, 4.32));
  return g;
}

/** Écran, clavier, souris et tasse d'un poste ; face vers +z, posés à up. L'image de l'écran est ajoutée par office3d.js. */
export function deskKit(up, { shell = CREAM, keys = 0xb9c9bd, mug = null } = {}) {
  const g = new THREE.Group(), m = glaze(shell);
  g.add(at(block(1.04, 0.64, 0.05, 0.024, m), 0, up + 0.5, -0.305), at(block(0.97, 0.57, 0.012, 0.005, mat(0x23282a, 0.4), false), 0, up + 0.5, -0.284));
  g.add(at(block(0.07, 0.34, 0.04, 0.018, m), 0, up + 0.17, -0.34), at(mesh("screenFoot", () => turned([[0, 0], [0.16, 0], [0.17, 0.012], [0.15, 0.024], [0, 0.028]], 16), m), 0, up, -0.32));
  g.add(at(block(0.62, 0.028, 0.23, 0.012, m, false), 0, up + 0.014, 0.13));
  for (let i = 0; i < 3; i++) g.add(at(chip(0.55, 0.014, 0.05, mat(keys, 0.6)), 0, up + 0.031, 0.065 + i * 0.062));
  g.add(at(mesh("mouse", () => new THREE.SphereGeometry(0.055, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.75, 0.6, 1.15), m, false), 0.46, up, 0.13));
  if (mug !== null) g.add(at(cup(mug), 0.62, up, 0.22));
  return g;
}
export function cup(color) {
  const g = new THREE.Group(), m = glaze(color);
  g.add(mesh("cup", () => turned([[0, 0], [0.045, 0], [0.058, 0.02], [0.06, 0.12], [0.052, 0.125], [0.05, 0.03]], 12), m));
  g.add(turn(at(mesh("cupEar", () => new THREE.TorusGeometry(0.032, 0.01, 5, 8, Math.PI), m, false), 0.056, 0.065, 0), 0, 0, -Math.PI / 2));
  g.add(at(mesh("coffee", () => new THREE.CircleGeometry(0.052, 12).rotateX(-Math.PI / 2), mat(0x6b4630, 0.4), false), 0, 0.108, 0));
  return g;
}

// ---------- Salon ----------

/**
 * Canapé à deux places, tourné vers +z. seat = dessus de l'assise ; le dossier s'arrête derrière les reins
 * (z = -0,06), comme la banquette. pillows = couleurs des petits coussins, aux deux bouts.
 */
export function couch(w, seat, { cloth, pillows = [] }) {
  const g = new THREE.Group(), f = fabric(cloth), dark = fabric(new THREE.Color(cloth).multiplyScalar(0.9).getHex()), arm = 0.27, inner = w - arm * 2, n = Math.max(1, Math.round(inner / 1.15)), step = inner / n;
  g.add(at(block(w - 0.1, 0.2, 0.86, 0.07, dark), 0, seat - 0.24, 0));
  for (const x of [-1, 1]) for (const z of [-0.3, 0.32]) g.add(turn(at(post(0.035, 0.022, seat - 0.3, wood(), 7), x * (w / 2 - 0.24), 0, z), 0, 0, x * 0.1));
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + (i + 0.5) * step;
    g.add(at(mesh(`couchSeat${step.toFixed(3)}`, () => seatPad(step - 0.02, 0.19, 0.76, 0.025), f), x, seat, 0.08));
    g.add(turn(at(mesh(`couchBack${step.toFixed(3)}`, () => backPad(step - 0.02, 0.48, 0.19, { puff: 0.035 }), f), x, seat + 0.24, -0.27), -0.12));
  }
  g.add(at(block(w - 0.16, 0.62, 0.16, 0.075, dark), 0, seat + 0.05, -0.38));
  for (const s of [-1, 1]) g.add(at(mesh("couchArm", () => soft(arm, 0.42, 0.88, 0.125, { seg: 2 }), f), s * (w / 2 - arm / 2), seat - 0.1, 0.0));
  pillows.forEach((c, i) => {
    const s = i % 2 ? 1 : -1;
    g.add(turn(at(pillow(0.38, c), s * (inner / 2 - 0.15), seat + 0.16, -0.05), -0.32, s * -0.3, s * 0.14));
  });
  return g;
}

/** Table basse : plateau galet et quatre pieds ronds. up = dessus. */
export function lowTable(w, d, up, color = WOOD) {
  const g = new THREE.Group(), m = wood(color);
  g.add(at(top(w, 0.07, d, d * 0.42, m), 0, up - 0.035), at(top(w * 0.8, 0.03, d * 0.72, d * 0.3, m), 0, up * 0.42));
  for (const x of [-1, 1]) for (const z of [-1, 1]) g.add(turn(at(post(0.034, 0.024, up - 0.05, m, 7), x * w * 0.33, 0, z * d * 0.27), z * -0.09, 0, x * 0.09));
  return g;
}
/** Table ronde haute sur un pied tourné. */
export function roundTable(r, up, color = CREAM, foot = WOOD) {
  const g = new THREE.Group();
  g.add(mesh(`round${r}:${up}`, () => turned([[r - 0.12, up - 0.07], [r - 0.02, up - 0.055], [r, up - 0.03], [r - 0.02, up - 0.006], [r - 0.06, up], [0, up]], 28), glaze(color)));
  g.add(mesh(`foot${r}:${up}`, () => turned([[0, 0], [r * 0.52, 0], [r * 0.54, 0.025], [r * 0.4, 0.05], [0.09, 0.09], [0.06, 0.2], [0.055, up * 0.6], [0.12, up - 0.07], [0, up - 0.07]], 16), wood(foot)));
  return g;
}
/** Pouf haut : bois tourné et coussin. up = dessus du coussin. */
export function stool(up, cloth) {
  const g = new THREE.Group();
  g.add(mesh(`stool${up}`, () => turned([[0, up - 0.12], [0.18, up - 0.12], [0.215, up - 0.09], [0.22, up - 0.04], [0.19, up - 0.008], [0, up]], 16), fabric(cloth)));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    g.add(turn(at(post(0.026, 0.02, up - 0.1, wood(), 6), Math.cos(a) * 0.14, 0, -Math.sin(a) * 0.14), -Math.sin(a) * -0.12, 0, Math.cos(a) * 0.12));
  }
  return g;
}
/** Tapis aux coins ronds avec un liseré, posé à plat. */
export function rug(w, d, color, edge, r = 0.6) {
  const g = new THREE.Group();
  g.add(top(w, 0.02, d, r, wool(edge), false), at(top(w - 0.24, 0.02, d - 0.24, Math.max(0.1, r - 0.1), wool(color), false), 0, 0.006));
  return g;
}

// ---------- Coin café, bibliothèque, lampes ----------

/** Comptoir de cuisine : portes à cadre rond, plan de travail épais. */
export function counter(len, up, { front = 0xa9bfae, slabColor = 0xeae2d3 } = {}) {
  const g = new THREE.Group(), n = Math.max(2, Math.round(len / 0.95)), step = (len - 0.08) / n;
  g.add(at(block(len - 0.06, up - 0.16, 0.74, 0.04, wood()), 0, (up - 0.16) / 2 + 0.08, -0.02), at(block(len - 0.2, 0.1, 0.62, 0.02, mat(0x6e5a46, 0.8), false), 0, 0.05, -0.04));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 0.04 + (i + 0.5) * step;
    g.add(at(block(step - 0.06, up - 0.3, 0.05, 0.022, glaze(front)), x, (up - 0.16) / 2 + 0.08, 0.365), at(mesh("knob", () => new THREE.SphereGeometry(0.028, 8, 6), metal(0xd6b26a), false), x + (i % 2 ? -1 : 1) * (step / 2 - 0.12), up * 0.68, 0.41));
  }
  g.add(at(top(len + 0.1, 0.08, 0.92, 0.12, glaze(slabColor)), 0, up - 0.04, 0.02));
  return g;
}
/** Machine à café ronde, avec sa tasse. */
export function coffeeMachine(color = 0xd98c6a) {
  const g = new THREE.Group(), m = glaze(color), dark = mat(0x3a3f3d, 0.4);
  g.add(at(block(0.5, 0.1, 0.5, 0.045, m), 0, 0.05, 0.02), at(block(0.48, 0.62, 0.24, 0.09, m), 0, 0.33, -0.12), at(block(0.5, 0.22, 0.5, 0.09, m), 0, 0.58, 0.02));
  g.add(at(post(0.05, 0.035, 0.07, dark, 10, false), 0, 0.41, 0.12), at(block(0.3, 0.02, 0.2, 0.008, dark, false), 0, 0.105, 0.14), at(cup(CREAM), 0, 0.115, 0.13));
  for (const x of [-0.1, 0, 0.1]) g.add(at(mesh("button", () => new THREE.SphereGeometry(0.022, 8, 6), glaze(CREAM), false), x, 0.6, 0.265));
  return g;
}
/** Réfrigérateur rétro, avec trois mots aimantés. */
export function fridge(color = 0xbfd3cb) {
  const g = new THREE.Group(), m = glaze(color), bar = metal();
  g.add(at(block(1.0, 1.36, 0.82, 0.13, m, true, { seg: 2 }), 0, 0.78, 0), at(block(1.0, 0.68, 0.82, 0.13, m, true, { seg: 2 }), 0, 1.81, 0));
  for (const [y, h] of [[1.22, 0.4], [1.62, 0.24]]) g.add(at(block(0.05, h, 0.05, 0.022, bar), -0.36, y, 0.46));
  for (const x of [-0.36, 0.36]) for (const z of [-0.28, 0.28]) g.add(at(post(0.05, 0.04, 0.12, bar, 8, false), x, 0, z));
  for (const [x, y, c, a] of [[0.16, 1.2, 0xf3d47c, 0.1], [0.3, 0.98, 0xe9a58c, -0.12], [0.12, 1.86, 0xffffff, 0.06]]) g.add(turn(at(mesh("note", () => new THREE.PlaneGeometry(0.15, 0.15), mat(c, 0.95), false), x, y, 0.414), 0, 0, a));
  return g;
}
const BOOKS = [0xc9775a, 0x7f9c8a, 0xe2b45e, 0x6f86a6, 0xf0e6d2, 0xa8656a];
/** Bibliothèque basse : montants ronds, livres penchés, un pot et une boule. */
export function bookshelf(w, h, { wood: c = WOOD } = {}) {
  const g = new THREE.Group(), m = wood(c), rows = 4, gap = (h - 0.12) / rows, D = 0.42;
  for (const s of [-1, 1]) g.add(at(block(0.07, h, D, 0.03, m), s * (w / 2 - 0.035), h / 2));
  for (let j = 0; j <= rows; j++) g.add(at(block(w - 0.08, 0.05, D, 0.02, m), 0, 0.06 + j * gap));
  g.add(at(block(w - 0.1, h - 0.1, 0.03, 0.012, mat(new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.35).getHex(), 0.6), false), 0, h / 2, -D / 2 + 0.03));
  let s = 3;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let j = 0; j < rows; j++) {
    const end = w / 2 - 0.12 - (j % 2 ? 0.34 : 0), y = 0.085 + j * gap;
    let x = -w / 2 + 0.1;
    while (x < end) {
      const t = 0.05 + Math.floor(rnd() * 3) * 0.015, k = 0.24 + Math.floor(rnd() * 3) * 0.045;
      if (rnd() < 0.12) x += 0.1;
      const b = chip(t, k, 0.26, mat(BOOKS[Math.floor(rnd() * 6)], 0.8));
      if (x + t > end) turn(b, 0, 0, 0.2);
      g.add(at(b, x + t / 2, y + k / 2, 0.02)), (x += t + 0.006);
    }
    if (j % 2) g.add(at(j === 1 ? pot(0.24, BOOKS[0]) : mesh("globe", () => new THREE.SphereGeometry(0.1, 14, 10).translate(0, 0.1, 0), glaze(0x8fb3c4)), w / 2 - 0.24, y, 0.04));
  }
  return g;
}
/** Lampadaire à abat-jour en tissu ; glow = matière qui s'allume le soir. */
export function floorLamp(h, glow, c = WOOD) {
  const g = new THREE.Group(), m = wood(c);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    g.add(turn(at(post(0.02, 0.028, h - 0.3, m, 6), Math.cos(a) * 0.05, 0, -Math.sin(a) * 0.05), Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12).translateY(0));
  }
  g.add(at(mesh("shade", () => turned([[0.34, 0], [0.36, 0.02], [0.24, 0.42], [0.22, 0.42]], 20), glow), 0, h - 0.42));
  return g;
}

// ---------- Plantes ----------

/** Pot rond en céramique, sa terre comprise ; h = hauteur. */
export function pot(h, color) {
  const g = new THREE.Group();
  g.add(mesh(`pot${h.toFixed(2)}`, () => turned([[0, 0], [0.32, 0], [0.38, 0.06], [0.48, 0.55], [0.52, 0.95], [0.49, 1], [0.44, 0.98], [0.43, 0.86], [0, 0.86]].map(([r, y]) => [r * h, y * h]), 12), glaze(color)));
  return g;
}
const LEAF = [0x4c8449, 0x669a50, 0x3d7145, 0x78a862];
/** Feuille : un galet pointu et galbé, plein (visible des deux côtés). len, large, bend = courbure. */
const leafShape = (len, wide, bend, steps = 1) => loft([[0, 0, 0, 0.012, 0.008], [0, len * 0.3, bend * 0.1, wide * 0.75, 0.014], [0, len * 0.62, bend * 0.42, wide, 0.014], [0, len, bend, 0.004, 0.004]], { seg: 4, steps });
/** Plante en pot ; kind = 0 langues dressées, 1 grandes feuilles rondes, 2 fougère. Hauteur d'environ 1,7 pour k = 1. */
export function pottedPlant(k = 1, kind = 0, color = CREAM) {
  const g = new THREE.Group(), leaves = [], H = 0.62;
  g.add(pot(H, color));
  const add = (key, shape, tone, a, tilt, y = H * 0.84, r = 0.1) => {
    const o = new THREE.Mesh(once(key, shape), mat(LEAF[tone % 4], 0.8));
    o.castShadow = o.receiveShadow = true, o.rotation.order = "YXZ", o.rotation.set(tilt, a, 0);
    leaves.push(at(o, Math.sin(a) * r, y, Math.cos(a) * r));
  };
  if (kind === 0) for (let i = 0; i < 9; i++) add(`tongue${i % 3}`, () => leafShape([1.12, 0.92, 0.74][i % 3], 0.085, 0.1), i, i * 2.4, 0.1 + (i % 3) * 0.13, H * 0.84, 0.05 + (i % 3) * 0.05);
  else if (kind === 1) for (let i = 0; i < 9; i++) {
    const a = i * 2.4, up = 0.95 - (i % 5) * 0.13, lean = 0.3 + (i % 5) * 0.2;
    const stem = turn(at(post(0.012, 0.016, up, mat(0x6f8f55, 0.8), 5), 0, H * 0.8, 0), 0, 0, 0);
    stem.rotation.order = "YXZ", stem.rotation.set(lean, a, 0), leaves.push(stem);
    add(`round${i % 2}`, () => leafShape(i % 2 ? 0.46 : 0.54, i % 2 ? 0.17 : 0.2, 0.16), i, a, lean + 0.75, H * 0.8 + Math.cos(lean) * up - 0.05, Math.sin(lean) * up - 0.05);
  } else for (let i = 0; i < 13; i++) add(`frond${i % 3}`, () => leafShape([0.95, 0.8, 0.66][i % 3], 0.075, [0.6, 0.5, 0.26][i % 3]), i, i * 2.4, [0.55, 0.32, 0.12][i % 3], H * 0.82, 0.08);
  for (const o of leaves) g.add(o);
  g.scale.setScalar(k);
  return g;
}

// ---------- Dortoir ----------

/** Lit douillet (largeur 1,5), tête vers -z : le matelas s'arrête à 0,62. Sans la couverture, qui prend la couleur de l'agent. */
export function bedFrame({ wood: c = WOOD } = {}) {
  const g = new THREE.Group(), m = wood(c);
  g.add(at(block(1.5, 0.28, 2.86, 0.1, m), 0, 0.28, 0), at(mesh("mattress", () => seatPad(1.4, 0.26, 2.7, 0.02), fabric(0xfaf5ea)), 0, 0.64, 0.02));
  g.add(at(block(1.62, 0.86, 0.16, 0.075, m, true, { seg: 2 }), 0, 0.6, -1.4), at(mesh("bedBack", () => backPad(1.42, 0.5, 0.12, { puff: 0.03 }), fabric(0xe7d9bf)), 0, 0.78, -1.3), at(block(1.56, 0.42, 0.13, 0.06, m), 0, 0.36, 1.42));
  g.add(turn(at(mesh("bedPillow", () => backPad(0.98, 0.46, 0.2, { puff: 0.05 }), fabric(0xffffff)), 0, 0.71, -0.86), -Math.PI / 2 + 0.16));
  for (const x of [-0.62, 0.62]) for (const z of [-1.25, 1.25]) g.add(at(post(0.05, 0.035, 0.16, m, 7, false), x, 0, z));
  return g;
}
/** Couverture gonflée, au même endroit que l'ancienne (centre à l'origine). */
export const quilt = () => once("quilt", () => bent(soft(1.46, 0.24, 1.9, 0.1, { cuts: [6, 1, 6] }), (p) => {
  const x = Math.min(1, Math.abs(p.x) / 0.73), z = Math.min(1, Math.abs(p.z) / 0.95);
  // Elle retombe sur les côtés, bombe sur le dormeur, avec des petits creux de couture.
  if (p.y > 0) p.y += 0.12 * (1 - x * x) * (1 - z ** 4) + 0.018 * Math.cos((p.x * Math.PI * 2) / 0.44) * Math.cos((p.z * Math.PI * 2) / 0.6);
  p.y -= 0.2 * Math.max(0, x - 0.8) / 0.2;
}));
/** Table de nuit à un tiroir ; dessus à up. */
export function nightstand(up, c = WOOD) {
  const g = new THREE.Group(), m = wood(c);
  g.add(at(block(0.52, up - 0.14, 0.44, 0.06, m), 0, (up - 0.14) / 2 + 0.14), at(block(0.4, 0.17, 0.03, 0.013, glaze(CREAM), false), 0, up - 0.17, 0.215), at(mesh("knob", () => new THREE.SphereGeometry(0.028, 8, 6), metal(0xd6b26a), false), 0, up - 0.17, 0.24));
  for (const x of [-0.18, 0.18]) for (const z of [-0.14, 0.14]) g.add(at(post(0.03, 0.02, 0.16, m, 6, false), x, 0, z));
  return g;
}

// ---------- Réunion et accueil ----------

/** Grande table ovale sur deux pieds tournés. rx, rz = demi-axes, up = dessus. */
export function ovalTable(rx, rz, up, color = WOOD) {
  const g = new THREE.Group(), m = wood(color), k = rz / rx;
  const plate = mesh(`oval${rx}:${rz}`, () => turned([[0, -0.09], [rx - 0.3, -0.09], [rx - 0.06, -0.06], [rx, -0.035], [rx - 0.03, -0.01], [rx - 0.12, 0], [0, 0]], 44).scale(1, 1, k), m);
  g.add(at(plate, 0, up));
  for (const s of [-1, 1]) g.add(at(mesh(`ovalFoot${up}`, () => turned([[0, 0], [0.42, 0], [0.44, 0.03], [0.34, 0.07], [0.13, 0.16], [0.1, 0.4], [0.13, up - 0.2], [0.3, up - 0.09], [0, up - 0.09]], 16), m), s * rx * 0.52));
  return g;
}
/** Table longue aux coins ronds, sur deux pieds pleins. */
export function longTable(len, d, up, color = WOOD) {
  const g = new THREE.Group(), m = wood(color);
  g.add(at(top(len, 0.1, d, Math.min(len, d) * 0.4, m), 0, up - 0.05));
  for (const s of [-1, 1]) g.add(at(block(0.34, up - 0.1, d * 0.5, 0.12, m, true, { seg: 2 }), s * len * 0.28, (up - 0.1) / 2));
  return g;
}
/** Comptoir d'accueil : bouts ronds, lattes de bois devant, plateau clair. */
export function receptionDesk(len, up, d, { front, wood: c = WOOD }) {
  const g = new THREE.Group(), m = wood(c), r = d * 0.48;
  g.add(at(top(len - 0.14, up - 0.12, d - 0.14, r - 0.05, mat(front, 0.8)), 0, (up - 0.12) / 2 + 0.06), at(top(len - 0.3, 0.1, d - 0.3, r - 0.12, mat(0x5b5146, 0.8), false), 0, 0.05));
  const slat = () => new THREE.CylinderGeometry(0.045, 0.045, up - 0.2, 6);
  for (let x = -len / 2 + r + 0.05; x <= len / 2 - r - 0.02; x += 0.13) g.add(at(mesh(`slat${up}`, slat, m, false), x, (up - 0.12) / 2 + 0.06, d / 2 - 0.07));
  g.add(at(top(len, 0.09, d, r, glaze(0xeae2d3)), 0, up - 0.045));
  return g;
}
/** Sonnette de comptoir. */
export function bell() {
  const g = new THREE.Group(), m = metal(0xe0b965);
  g.add(mesh("bell", () => turned([[0, 0.02], [0.085, 0.02], [0.08, 0.05], [0.055, 0.085], [0, 0.1]], 14), m), mesh("bellBase", () => turned([[0, 0], [0.1, 0], [0.1, 0.018], [0, 0.02]], 14), mat(0x5a4a3a, 0.6)), at(mesh("bellTop", () => new THREE.SphereGeometry(0.016, 6, 5), m, false), 0, 0.108, 0));
  return g;
}
/** Bac carré aux bords ronds pour les arbres du patio ; h = hauteur, terre comprise. */
export function treeBox(w, h, color) {
  const g = new THREE.Group();
  g.add(at(bentBox(w, h, color)), at(mesh(`soil${w}`, () => plate(w * 0.76, 0.04, w * 0.76, w * 0.18), mat(0x5d4735, 1), false), 0, h - 0.012));
  return g;
}
const bentBox = (w, h, color) => mesh(`tub${w}:${h}`, () => bent(soft(w, h, w, w * 0.14, { seg: 2, cuts: [1, 2, 1] }), (p) => {
  const k = 0.84 + 0.16 * (p.y / h + 0.5);
  p.x *= k, p.z *= k;
}).translate(0, h / 2, 0), mat(color, 0.6));
/** Banc de jardin à lattes rondes, assise face au patio. */
export function gardenBench(color = WOOD) {
  const g = new THREE.Group(), m = wood(color);
  for (const z of [-0.2, 0.02, 0.24]) g.add(at(block(2.4, 0.07, 0.19, 0.03, m), 0, 0.5, z));
  for (const x of [-0.9, 0.9]) g.add(at(block(0.1, 0.1, 0.62, 0.04, m), x, 0.42, 0.02), turn(at(post(0.045, 0.035, 0.42, m, 7), x, 0, -0.18), -0.08), turn(at(post(0.045, 0.035, 0.42, m, 7), x, 0, 0.22), 0.08));
  return g;
}
/** Tableau blanc à cadre de bois, avec ses notes collées ; face vers +z, centre à l'origine. */
export function noteBoard(w, h, { wood: c = WOOD, paper = 0xe9e4d8 } = {}) {
  const g = new THREE.Group();
  g.add(block(w, h, 0.08, 0.036, wood(c)), at(block(w - 0.14, h - 0.14, 0.03, 0.013, mat(paper, 0.6), false), 0, 0, 0.035), at(block(w * 0.3, 0.05, 0.12, 0.022, wood(c)), 0, -h / 2 + 0.02, 0.09));
  const tones = [0xf0cd6d, 0xe39a7d, 0xa9c4b2, 0x9fbcd0];
  for (let i = 0; i < 9; i++) {
    const x = ((i % 5) - 2) * w * 0.17 + (i > 4 ? w * 0.08 : 0), y = i > 4 ? -h * 0.16 : h * 0.17;
    g.add(turn(at(chip(0.34, 0.34, 0.012, mat(tones[(i * 3) % 4], 0.95)), x, y, 0.06), 0, 0, Math.sin(i * 7) * 0.1));
  }
  return g;
}
