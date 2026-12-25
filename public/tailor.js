// Tenues marocaines : djellaba rayée à capuchon, burnous, caftan brodé et turban. Les pièces du haut
// suivent le buste, celles du bas suivent la jupe : elles s'effacent avec elle quand on s'assoit.
import * as THREE from "three";
import { GOLD, at, box, mat, mesh } from "./muslim.js";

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
const G = {
  hood: lazy(() => new THREE.ConeGeometry(0.21, 0.56, 14)),
  fold: lazy(() => new THREE.TorusGeometry(0.205, 0.062, 8, 26)),
  cuff: lazy(() => new THREE.CylinderGeometry(0.1, 0.135, 0.17, 14, 1, true)),
  cuffBand: lazy(() => new THREE.TorusGeometry(0.128, 0.014, 6, 18)),
  cape: lazy(() => lathe([[0.4, -0.12], [0.45, 0.12], [0.475, 0.38], [0.46, 0.58], [0.38, 0.73], [0.24, 0.83], [0.17, 0.86]], 26, -BACK, BACK * 2)),
  tail: lazy(() => lathe([[0.5, -0.965], [0.43, -0.4], [0.385, 0], [0.37, 0.16]], 26, -BACK, BACK * 2)),
  belt: lazy(() => new THREE.CylinderGeometry(0.338, 0.345, 0.1, 28, 1, true)),
  hem: lazy(() => new THREE.CylinderGeometry(0.376, 0.379, 0.055, 14, 1, true)),
  wrap: lazy(() => new THREE.TorusGeometry(0.222, 0.062, 9, 28)),
  crown: lazy(() => new THREE.SphereGeometry(0.235, 22, 9, 0, TAU, 0, Math.PI / 2)),
  end: lazy(() => new THREE.CapsuleGeometry(0.045, 0.2, 3, 8)),
};
const WOOL = [0xe8ddc6, 0xb79a6c, 0x8f7350, 0x9aa083, 0xd9cdb6, 0x6f7a60];
const CLOAK = [0xf2ead8, 0x6a4a2f, 0x3b4a3b, 0x8c6b42];
const SILK = [0x1f6b52, 0x7d2438, 0xb06a2a, 0x5d3a63, 0x2f6d5e, 0x9a4a3a];
const TURBAN = [0xfaf6ea, 0xe7d6ae, 0xc98f3a, 0x6f7f4e, 0xb9793f];

/** Bande de passementerie du col jusqu'en bas, sur le devant. */
function braid(av, m, w = 0.055) {
  av.torso.add(at(box(w, 0.66, 0.016, m, false), 0, 0.33, -0.299));
  const low = at(box(w, 0.98, 0.018, m, false), 0, -0.49, -0.352);
  low.rotation.x = 0.054;
  av.skirt.add(low);
}
/** Capuchon pointu qui retombe dans le dos, et son col roulé. */
function hood(av, m, z) {
  const back = at(mesh(G.hood(), m), 0, 0.5, z);
  back.rotation.x = Math.PI - 0.12;
  back.scale.z = 0.42;
  const fold = at(mesh(G.fold(), m), 0, 0.76, 0.035);
  fold.rotation.x = Math.PI / 2 - 0.22;
  av.torso.add(back, fold);
}
function cuffs(av, cloth, trim) {
  for (const { elbow } of av.arms) {
    elbow.add(at(mesh(G.cuff(), cloth), 0, -0.2, 0));
    const band = at(mesh(G.cuffBand(), trim, false), 0, -0.28, 0);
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
    hood(av, cloth, woman ? 0.4 : 0.31);
    cuffs(av, cloth, trim);
    return true;
  }
  if (outfit === "burnous") {
    const cloth = mat(pick(CLOAK, 0.61), { roughness: 0.95, side: THREE.DoubleSide });
    av.torso.add(mesh(G.cape(), cloth));
    av.skirt.add(mesh(G.tail(), cloth));
    hood(av, cloth, 0.46);
    av.torso.add(at(box(0.2, 0.035, 0.03, GOLD(), false), 0, 0.7, -0.27)); // agrafe
    return false;
  }
  if (outfit === "caftan") {
    av.color = new THREE.Color(pick(SILK, 0.37));
    const cloth = mat(av.color, { roughness: 0.7, side: THREE.DoubleSide }), gold = mat(0xd7aa48, { roughness: 0.5 });
    braid(av, gold, 0.075);
    av.torso.add(at(mesh(G.belt(), gold), 0, 0.1, 0), at(box(0.17, 0.14, 0.04, mat(0x9c6f1e), false), 0, 0.1, -0.345));
    av.skirt.add(at(mesh(G.hem(), gold, false), 0, -0.93, 0));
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
