// Intérieur du mode muslim : sols unis, séparations, galerie du pourtour et oliviers.
// Le sol (FLOOR) et les séparations (WALL) se choisissent à part : toutes les combinaisons marchent.
import * as THREE from "three";
import { interior } from "./interior.js";
import { at, box, mat, mesh } from "./muslim.js";

const every = (kind) => Object.fromEntries(["deck", "work", "workOff", "copa", "reception", "conf", "pend", "off", "dorm", "patio"].map((k) => [k, kind]));
/** rug = tapis des salles ; salon = grand tapis [fond, liseré] ; seat = [banquette, coussin, coussin]. */
const FLOOR = {
  riad: { floors: every("chaux"), carpet: "tapisVert", prayer: [["#2d5a45", "#d9c391"], ["#8a7d55", "#efe3c2"]], salon: ["#4d6b52", "#e6d6ac"], rug: 0x7d8a68, pot: 0xc49468, seat: [0xe3d3aa, 0x3f6a52, 0xb0683f] },
  bois: { floors: { ...every("parquet"), deck: "pierre", patio: "pierre" }, carpet: "tapisSauge", prayer: [["#3f5f4a", "#e0cfa2"], ["#c9b58a", "#6b5433"]], salon: ["#ddd0ae", "#6f8a68"], rug: 0xe4dac0, pot: 0xe4dac0, seat: [0x5a7a60, 0xe6d6ac, 0xb0683f] },
  kasbah: { floors: every("terre"), carpet: "tapisCreme", prayer: [["#8c4a2f", "#f0dfb8"], ["#5d6b45", "#f0dfb8"]], salon: ["#e6d9b9", "#7c4a30"], rug: 0xeee4cf, pot: 0xe9d8b8, seat: [0x9c5637, 0xefe3c4, 0x66764c], berber: true },
  andalou: { floors: every("marbre"), carpet: "tapisVert", prayer: [["#2d5a45", "#d9c391"], ["#2d5a45", "#d9c391"]], salon: ["#2f5a45", "#d9c391"], rug: 0x4a6f59, pot: 0xf3efe4, seat: [0xeee4c8, 0x2c5e48, 0xc79c4c] },
};
/** cap = dessus des murets ; base = bas du mur de prière ; wood = meubles et cadres. */
const WALL = {
  riad: { wall: 0xefe4cb, cap: 0x8f6237, base: "#dccfb2", arch: 0xeadfc8, trim: 0x8a6a45, desk: 0x7d8a68, wood: 0x8f6237 },
  bois: { wall: 0xe9e0cc, cap: 0x8a5d36, base: "#a9794c", arch: 0x8a5d36, trim: 0x6f4a2b, desk: 0x8a5d36, wood: 0x8a5d36 },
  kasbah: { wall: 0xc79a70, cap: 0xb07c50, base: "#c08c62", arch: 0xc48f63, trim: 0x8b5a3a, desk: 0x8b5a3a, wood: 0x7d4f31 },
  andalou: { wall: 0xf3efe4, cap: 0xf3efe4, base: "#e6dfce", arch: 0xf3efe4, trim: 0x2c5e48, desk: 0x2c5e48, wood: 0x80552f },
};
let tried = null; // style essayé le temps d'une vignette
const chosen = () => tried ?? interior();
export const floorStyle = () => FLOOR[chosen().floor];
export const wallStyle = () => WALL[chosen().walls];
/** Construit des objets dans un autre style que celui du bureau. */
export function inStyle(style, make) {
  tried = { ...interior(), ...style };
  try {
    return make();
  } finally {
    tried = null;
  }
}

// ---------------- Sols unis ----------------
let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const shade = (hex, d) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v + d)))).join(",")})`;
};
/** Enduit ciré : des nuances très douces, qui se raccordent aux bords. */
function plaster(x, base) {
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const cx = rnd() * 256, cy = rnd() * 256, r = 40 + rnd() * 70, tint = rnd() > 0.5 ? "rgba(255,250,235,.1)" : "rgba(120,90,50,.07)";
    for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
      const g = x.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, r);
      g.addColorStop(0, tint);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(cx + dx - r, cy + dy - r, r * 2, r * 2);
    }
  }
}
function slabs(x, base, w, h, joint, spread, shift = 0) {
  x.fillStyle = joint;
  x.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 256 / h; j++) {
    const tones = Array.from({ length: 256 / w }, () => shade(base, (rnd() - 0.5) * spread));
    for (let i = -1; i < tones.length; i++) {
      x.fillStyle = tones[(i + tones.length) % tones.length]; // la dalle coupée au bord reprend sa couleur de l'autre côté
      x.fillRect(i * w + (j % 2) * shift + 1, j * h + 1, w - 2, h - 2);
    }
  }
}
function wool(x, base, w = 256, h = 256, n = 3000) {
  x.fillStyle = base;
  x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    x.fillStyle = shade(base, (rnd() - 0.5) * 16);
    x.fillRect(rnd() * w, rnd() * h, 2, 2);
  }
}
const DRAW = {
  chaux: (x) => plaster(x, "#d3bd93"),
  pierre: (x) => slabs(x, "#d2c19d", 128, 128, "#c0ae88", 6),
  terre: (x) => slabs(x, "#8f5c3e", 64, 32, "#825236", 9, 32),
  marbre(x) {
    slabs(x, "#d9ccb0", 256, 256, "#c4b592", 0);
    x.strokeStyle = "rgba(176,166,142,.18)";
    for (let i = 0; i < 5; i++) {
      let a = rnd() * 256, b = rnd() * 256;
      x.lineWidth = 0.7 + rnd();
      x.beginPath();
      x.moveTo(a, b);
      for (let k = 0; k < 5; k++) x.lineTo((a += (rnd() - 0.3) * 60), (b += (rnd() - 0.5) * 60));
      x.stroke();
    }
  },
  parquet(x) {
    slabs(x, "#a5743f", 256, 32, "#875a30", 14);
    for (let j = 0; j < 8; j++) {
      x.fillStyle = "rgba(90,58,28,.45)";
      x.fillRect((j * 103) % 256, j * 32, 1.5, 32);
      x.fillStyle = "rgba(110,72,36,.1)";
      for (let k = 0; k < 6; k++) x.fillRect(rnd() * 256, j * 32 + 4 + rnd() * 24, 40 + rnd() * 80, 1.4);
    }
  },
  tapisVert: (x) => wool(x, "#3b6350"),
  tapisSauge: (x) => wool(x, "#7f9070"),
  tapisCreme: (x) => wool(x, "#ddcba6"),
};
/** Dessine un sol sur un canvas 256×256. Renvoie false si le nom est inconnu. */
export function drawPlain(kind, x) {
  if (!DRAW[kind]) return false;
  seed = 11;
  DRAW[kind](x);
  return true;
}
/** Grand tapis uni à liseré, pour marquer un espace ouvert. */
export function salonRug(w, d) {
  const { salon: [ground, edge], berber } = floorStyle(), c = document.createElement("canvas"), H = Math.round((512 * d) / w);
  c.width = 512;
  c.height = H;
  const x = c.getContext("2d");
  seed = 5;
  wool(x, ground, 512, H, 6000);
  x.strokeStyle = edge;
  x.lineWidth = 7;
  x.strokeRect(18, 18, 476, H - 36);
  x.lineWidth = 2;
  x.strokeRect(30, 30, 452, H - 60);
  if (berber) {
    x.lineWidth = 4;
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const cx = 76 + i * 90, cy = 60 + ((H - 120) * (j + 0.5)) / 3;
      x.beginPath();
      x.moveTo(cx, cy - 30), x.lineTo(cx + 38, cy), x.lineTo(cx, cy + 30), x.lineTo(cx - 38, cy);
      x.closePath();
      x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return box(w, 0.025, d, new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), false);
}

// ---------------- Séparations ----------------
const cache = new Map();
const once = (key, make) => (cache.has(key) || cache.set(key, make()), cache.get(key));
const paint = (color, extra) => once(`${color}:${JSON.stringify(extra ?? null)}`, () => mat(color, { roughness: 0.85, ...extra }));
const wallMat = () => paint(wallStyle().wall);
const capMat = () => paint(wallStyle().cap, { roughness: 0.55 });

/** Treillis de moucharabieh : un seul motif, transparent entre les lames. */
const lattice = () => once("lattice", () => {
  const c = document.createElement("canvas"), wood = "#8a5d36";
  c.width = c.height = 128;
  const x = c.getContext("2d");
  x.strokeStyle = x.fillStyle = wood;
  x.lineWidth = 9;
  x.lineCap = "square";
  for (const [a, b, d, e] of [[0, 0, 128, 128], [128, 0, 0, 128]]) x.beginPath(), x.moveTo(a, b), x.lineTo(d, e), x.stroke();
  x.strokeRect(0, 0, 128, 128);
  x.beginPath();
  for (let i = 0; i < 16; i++) {
    const r = i % 2 ? 24 : 33, a = (i * Math.PI) / 8;
    x[i ? "lineTo" : "moveTo"](64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  x.fill();
  x.globalCompositeOperation = "destination-out";
  x.beginPath();
  x.arc(64, 64, 15, 0, 7);
  x.fill();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
});
export function latticePanel(w, h, cell = 0.62) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, nx = Math.max(1, Math.round(w / cell)), ny = Math.max(1, Math.round(h / cell));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * nx, uv.getY(i) * ny);
  return mesh(g, lattice(), false);
}
/** Ouverture en arc brisé : largeur w, hauteur h, posée en cx. */
function archHole(cx, w, h) {
  const p = new THREE.Path(), r = w / 2, b = h - w * 0.62;
  p.moveTo(cx - r, 0);
  p.lineTo(cx - r, b);
  p.bezierCurveTo(cx - r * 1.05, b + w * 0.32, cx - r * 0.45, b + w * 0.52, cx, h);
  p.bezierCurveTo(cx + r * 0.45, b + w * 0.52, cx + r * 1.05, b + w * 0.32, cx + r, b);
  p.lineTo(cx + r, 0);
  p.closePath();
  return p;
}
/** Mur percé d'arcades, d'un seul tenant : une tous les `step`, piles de largeur `pier`, muret `sill`. */
export function arcade(len, H, { step, pier, open, depth, sill = 0, material = wallMat() }) {
  const n = Math.max(1, Math.round(len / step)), w = len / n, s = new THREE.Shape();
  s.moveTo(-len / 2, 0), s.lineTo(-len / 2, H), s.lineTo(len / 2, H), s.lineTo(len / 2, 0), s.closePath();
  // Une ouverture n'est jamais plus large que haute : les petits murs gardent de beaux arcs.
  for (let i = 0; i < n; i++) s.holes.push(archHole(-len / 2 + (i + 0.5) * w, Math.min(w - pier, open * 1.3), open));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 });
  geo.translate(0, 0.001, -depth / 2);
  const g = new THREE.Group();
  g.add(mesh(geo, material));
  if (sill) g.add(at(box(len, sill, depth * 0.8, material), 0, sill / 2, 0));
  return g;
}
const PARTITION = {
  riad(g, len) {
    g.add(at(box(len + 0.2, 0.92, 0.22, wallMat()), 0, 0.46, 0), at(box(len + 0.28, 0.07, 0.34, capMat()), 0, 0.95, 0));
  },
  kasbah(g, len) {
    g.add(at(box(len + 0.3, 0.8, 0.34, wallMat()), 0, 0.4, 0));
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i++) g.add(at(box(0.42, 0.24, 0.34, wallMat()), -len / 2 + (i * len) / n, 0.92, 0));
  },
  bois(g, len, front) {
    const h = front ? 1.05 : 1.9, n = Math.max(1, Math.round(len / 2.4));
    g.add(at(latticePanel(len, h - 0.2), 0, h / 2, 0), at(box(len + 0.1, 0.12, 0.12, capMat()), 0, h, 0), at(box(len + 0.1, 0.16, 0.12, capMat()), 0, 0.08, 0));
    for (let i = 0; i <= n; i++) g.add(at(box(0.11, h, 0.13, capMat()), -len / 2 + (i * len) / n, h / 2, 0));
  },
  andalou(g, len, front) {
    if (!front) return void g.add(arcade(len, 2.75, { step: 2.1, pier: 0.24, open: 2.4, depth: 0.22 }));
    g.add(at(box(len, 0.5, 0.2, wallMat()), 0, 0.25, 0), at(box(len + 0.08, 0.07, 0.3, paint(wallStyle().trim, { roughness: 0.5 })), 0, 0.53, 0));
  },
};
/** Séparation d'une salle, le long de x (w grand) ou de z (d grand). front = côté porte, plus bas pour laisser voir. */
export function partition(w, d, front = false) {
  const g = new THREE.Group();
  PARTITION[chosen().walls](g, Math.max(w, d), front);
  if (d > w) g.rotation.y = Math.PI / 2;
  return g;
}

/** Pourtour de l'étage : une galerie d'arcades à la place des vitres. */
export function gallery(len, H) {
  const g = new THREE.Group(), kind = chosen().walls, n = Math.max(1, Math.round(len / 4.6));
  if (kind === "bois") {
    g.add(arcade(len, H, { step: 4.6, pier: 0.7, open: H - 0.75, depth: 0.4 }));
    for (let i = 0; i < n; i++) g.add(at(latticePanel(len / n - 0.7, 1.15), -len / 2 + ((i + 0.5) * len) / n, 0.58, 0));
  } else g.add(arcade(len, H, { step: 4.6, pier: kind === "andalou" ? 0.42 : 0.9, open: H - 0.75, depth: 0.45, sill: 0.85 }));
  g.add(at(box(len + 0.5, 0.2, 0.7, kind === "kasbah" ? wallMat() : capMat()), 0, H, 0));
  if (kind === "kasbah") for (let i = 0, k = Math.round(len / 1.5); i <= k; i++) g.add(at(box(0.7, 0.5, 0.45, wallMat()), -len / 2 + (i * len) / k, H + 0.32, 0));
  return g;
}

// ---------------- Oliviers : peu de plantes, mais belles ----------------
const JAR = [[0, 0], [0.3, 0], [0.46, 0.28], [0.5, 0.5], [0.42, 0.74], [0.36, 0.82], [0.41, 0.88], [0.34, 0.88], [0.3, 0.8], [0, 0.8]];
const LEAF = [0x7f9068, 0x8d9d76, 0x6f825b];
const CROWN = [[0, 2.35, 0, 0.55], [0.38, 2.15, 0.12, 0.4], [-0.36, 2.2, -0.1, 0.42], [0.04, 2.62, -0.12, 0.38], [-0.08, 2.05, 0.36, 0.34]];
/** Olivier dans sa jarre. */
export function olive(k = 1) {
  const g = new THREE.Group();
  g.add(mesh(once("jar", () => new THREE.LatheGeometry(JAR.map(([a, b]) => new THREE.Vector2(a, b)), 24)), paint(floorStyle().pot, { roughness: 0.7 })));
  g.add(at(mesh(once("trunk", () => new THREE.CylinderGeometry(0.05, 0.08, 1.2, 7)), paint(0x7a6650)), 0, 1.35, 0));
  CROWN.forEach(([x, y, z, r], i) => g.add(at(mesh(once(`crown${r}`, () => new THREE.IcosahedronGeometry(r, 2)), paint(LEAF[i % 3], { roughness: 1 })), x, y, z)));
  g.scale.setScalar(k);
  return g;
}
