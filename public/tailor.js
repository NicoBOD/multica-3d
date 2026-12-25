// Tenues marocaines : djellaba rayée à capuchon, burnous, caftan brodé et turban. Les pièces du haut
// suivent le buste, celles du bas suivent la jupe : elles s'effacent avec elle quand on s'assoit.
import * as THREE from "three";
import { front, skirtWeights, tube } from "./body.js";
import { hoodShape } from "./features.js";
import { GOLD, at, box, mat, mesh } from "./muslim.js";
import { flare, pleat, slim } from "./robe.js";
import { loft, slab } from "./shapes.js";

const TAU = Math.PI * 2;
// Redéfini ici : muslim.js et ce fichier s'importent l'un l'autre, rien ne peut servir avant la fin du chargement.
const lazy = (make) => {
  let v = null;
  return () => (v ??= make());
};
const lathe = (pts, sides, from = 0, len = TAU) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), sides, from, len);
/** Tissu rayé dans le sens de la hauteur ; la couleur vient du vêtement. */
const stripes = lazy(() => {
  const c = document.createElement("canvas");
  c.width = 512, c.height = 4;
  const x = c.getContext("2d");
  x.fillStyle = "#fff", x.fillRect(0, 0, 512, 4);
  for (let i = 0; i < 32; i++) (x.fillStyle = i % 4 ? "#dcd6cb" : "#a89c88"), x.fillRect(i * 16 + 4, 0, i % 4 ? 3 : 5, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
});
const BACK = 1.75; // demi-ouverture du burnous, en radians à partir du dos (axe +z)
/** Ruban cousu sur le devant du buste, de y0 à y1, puis sur celui de la jupe. */
const ribbon = (w, y0, y1) => loft(Array.from({ length: 9 }, (_, i) => {
  const y = y0 + ((y1 - y0) * i) / 8;
  return [0, y, -front(y) * 1.012 - 0.002, w / 2, 0.007];
}), { seg: 8, steps: 2 });
const low = (w) => loft(Array.from({ length: 9 }, (_, i) => {
  const y = -0.985 + (0.985 * i) / 8;
  return [0, y, -flare(y) * slim(y) * (1 + pleat(y, 0)) - 0.004, w / 2, 0.008];
}), { seg: 8, steps: 2 });
/** Bande qui fait le tour de la jupe et suit ses plis, entre y0 et y1. */
const hoop = (y0, y1) => tube([y0, (y0 + y1) / 2, y1].map((y) => [y, flare(y) * 0.97 + 0.006, flare(y) * slim(y) + 0.006]), { seg: 56, steps: 2, fold: (y, a) => pleat(y, -a) });
const cape = (y, a) => 0.035 * Math.sin(a * 6) * Math.min(1, Math.max(0, (0.75 - y) * 1.6));
const G = {
  cuff: lazy(() => tube([[-0.292, 0.13, 0.12], [-0.22, 0.116, 0.108], [-0.15, 0.1, 0.096]], { seg: 16 })),
  cuffBand: lazy(() => new THREE.TorusGeometry(0.126, 0.012, 6, 22).scale(1, 0.93, 1)),
  cape: lazy(() => tube([[-0.14, 0.41, 0.4], [0.12, 0.475, 0.44], [0.38, 0.515, 0.43], [0.58, 0.535, 0.4], [0.68, 0.475, 0.34], [0.745, 0.335, 0.27], [0.79, 0.21, 0.2], [0.83, 0.17, 0.17]], { seg: 40, from: Math.PI - BACK, to: Math.PI + BACK, fold: cape })),
  belt: lazy(() => tube([[0.095, 0.318, 0.298], [0.11, 0.33, 0.31], [0.2, 0.33, 0.306], [0.215, 0.318, 0.294]], { seg: 30, steps: 1 })),
  buckle: lazy(() => slab(0.17, 0.13, 0.035, 0.035, 0, 0.155, -0.312)),
  tail: lazy(() => tube([[-0.965, 0.49, 0.5], [-0.7, 0.465, 0.47], [-0.4, 0.43, 0.435], [0, 0.395, 0.4], [0.16, 0.385, 0.385]], { seg: 44, from: Math.PI - BACK, to: Math.PI + BACK, fold: (y, a) => 0.03 * Math.sin(a * 6) * Math.min(1, 0.5 - y) })),
  hem: lazy(() => hoop(-0.975, -0.905)), line: lazy(() => hoop(-0.87, -0.85)),
  wrap: lazy(() => new THREE.TorusGeometry(0.226, 0.062, 12, 40)),
  crown: lazy(() => new THREE.SphereGeometry(0.24, 26, 10, 0, TAU, 0, Math.PI / 2)),
  end: lazy(() => loft([[0, 0.12, 0, 0.05, 0.02], [0, 0, 0.02, 0.058, 0.018], [0.01, -0.12, 0.035, 0.055, 0.014], [0.02, -0.22, 0.03, 0.05, 0.01]], { seg: 10, steps: 3 })),
};
const WOOL = [0xe8ddc6, 0xb79a6c, 0x8f7350, 0x9aa083, 0xd9cdb6, 0x6f7a60];
const CLOAK = [0xf2ead8, 0x6a4a2f, 0x3b4a3b, 0x8c6b42];
const SILK = [0x1f6b52, 0x7d2438, 0xb06a2a, 0x5d3a63, 0x2f6d5e, 0x9a4a3a];
const TURBAN = [0xfaf6ea, 0xe7d6ae, 0xc98f3a, 0x6f7f4e, 0xb9793f];

/** Bande de passementerie du col jusqu'en bas, sur le devant. */
function braid(av, m, w = 0.055) {
  av.torso.add(mesh(ribbon(w, -0.12, 0.735), m, false));
  const down = mesh(low(w), m, false);
  down.userData.weights = skirtWeights(av.skirt, av.swing);
  av.skirt.add(down);
}
/** Patte de boutonnage du qamis, sous le col. */
export function placket(av, m) {
  av.torso.add(mesh(ribbon(0.048, 0.3, 0.72), m, false));
  for (const y of [0.4, 0.5, 0.6]) av.torso.add(at(mesh(button(), m, false), 0, y, -front(y) - 0.012));
}
const button = lazy(() => new THREE.SphereGeometry(0.012, 8, 6));
/** Capuchon qui retombe dans le dos ; out = épaisseur de ce qu'il recouvre (voile, cape). */
const hoods = new Map();
function hood(av, m, out = 0) {
  if (!hoods.has(out)) hoods.set(out, hoodShape().clone().scale(1 + out, 1, 1 + out));
  back(av).add(mesh(hoods.get(out), m));
}
/** Ce qui pend dans le dos : une articulation à part, pour l'aplatir contre un dossier. */
const back = (av) => av.back ?? (av.torso.add((av.back = new THREE.Group())), av.back);
function cuffs(av, cloth, trim) {
  for (const { elbow } of av.arms) {
    elbow.add(mesh(G.cuff(), cloth));
    const band = at(mesh(G.cuffBand(), trim, false), 0, -0.285, 0);
    band.rotation.x = Math.PI / 2;
    elbow.add(band);
  }
}

/** Tenue du personnage ; pick(liste, k) choisit une couleur propre à l'agent. Renvoie true si elle a sa patte de col. */
export function sew(av, { wear, outfit }, pick) {
  const woman = wear === "hijab";
  if (outfit === "djellaba") {
    if (!woman) av.color = new THREE.Color(pick(WOOL, 0.29));
    else av.color.offsetHSL(0, 0.04, 0.06);
    av.bodyMat.map = stripes();
    const cloth = mat(av.color, { roughness: 0.95, side: THREE.DoubleSide }), trim = mat(av.color.clone().multiplyScalar(0.55), { roughness: 0.9 });
    braid(av, trim);
    if (!woman) hood(av, cloth); // sous le voile, il dépasserait
    cuffs(av, cloth, trim);
    return true;
  }
  if (outfit === "burnous") {
    const cloth = mat(pick(CLOAK, 0.61), { roughness: 0.95, side: THREE.DoubleSide });
    const tail = mesh(G.tail(), cloth);
    tail.userData.weights = skirtWeights(av.skirt, av.swing);
    back(av).add(mesh(G.cape(), cloth));
    av.skirt.add(tail);
    hood(av, cloth, 0.4);
    av.torso.add(at(box(0.2, 0.035, 0.03, GOLD(), false), 0, 0.7, -0.27)); // agrafe
    return false;
  }
  if (outfit === "caftan") {
    av.color = new THREE.Color(pick(SILK, 0.37));
    const cloth = mat(av.color, { roughness: 0.7, side: THREE.DoubleSide }), gold = mat(0xd7aa48, { roughness: 0.5 });
    braid(av, gold, 0.075);
    av.torso.add(mesh(G.belt(), gold), mesh(G.buckle(), mat(0x9c6f1e), false));
    for (const make of [G.hem, G.line]) {
      const o = mesh(make(), gold, false);
      o.userData.weights = skirtWeights(av.skirt, av.swing);
      av.skirt.add(o);
    }
    cuffs(av, cloth, gold);
    return true;
  }
  return false;
}

/** Turban : quelques tours de tissu, un sommet arrondi et un pan dans le dos. */
export function turban(av, pick) {
  const cloth = mat(pick(TURBAN, 0.81), { roughness: 0.95 }), shade = mat(cloth.color.clone().multiplyScalar(0.88), { roughness: 0.95 });
  const g = at(new THREE.Group(), 0, 0.12, 0.02);
  g.rotation.x = 0.12;
  for (const [y, s, tx, tz, m] of [[0, 1.02, 0.1, 0.09, cloth], [0.055, 1.05, -0.06, -0.12, shade], [0.115, 0.95, 0.05, 0.13, cloth]]) {
    const o = at(mesh(G.wrap(), m), 0, y, 0);
    o.rotation.set(Math.PI / 2 + tx, tz, 0);
    o.scale.setScalar(s);
    g.add(o);
  }
  const top = at(mesh(G.crown(), shade), 0, 0.1, 0);
  top.scale.y = 0.5;
  const end = at(mesh(G.end(), cloth), 0.09, -0.12, 0.26);
  end.rotation.set(-0.16, 0, 0.1);
  end.scale.z = 0.4;
  g.add(top, end);
  av.head.add(g);
}
