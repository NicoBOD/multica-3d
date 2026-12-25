// Mode muslim : tenues (barbe, kufi, qamis, hijab), tapis, salle de prière et décor islamique.
// Règles suivies ici : tout le monde prie dans la même direction (le mihrab), les rangs de
// femmes sont derrière ceux des hommes, aucun texte sacré au sol ni sur les tapis.
import * as THREE from "three";
import { circlePlaces } from "./circle.js";
import { createJumua } from "./jumua.js";
import { sew, turban } from "./tailor.js";
import { clothesOf } from "./wardrobe.js";

export const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
export const at = (o, x, y, z) => (o.position.set(x, y, z), o);
export const mesh = (geo, m, cast = true) => {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
};
export const box = (w, h, d, m, cast = true) => mesh(new THREE.BoxGeometry(w, h, d), m, cast);
export const lazy = (make) => {
  let v = null;
  return () => (v ??= make());
};
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
export const GOLD = lazy(() => mat(0xd9a93f, { roughness: 0.32, metalness: 0.75, emissive: 0x6b4a10, emissiveIntensity: 0.35 }));
export const CREAM = 0xf3ead7;

// ---------------- Réglages ----------------

export const isMuslim = () => localStorage.getItem("painel-muslim") === "oui";
export const setMuslim = (on) => localStorage.setItem("painel-muslim", on ? "oui" : "non");
/** Répartition : "mixte" (par défaut), "barbe" ou "hijab" pour tout le monde. */
export const wearMode = () => {
  const v = localStorage.getItem("painel-muslim-tenue");
  return v === "barbe" || v === "hijab" ? v : "mixte";
};
export const setWearMode = (v) => localStorage.setItem("painel-muslim-tenue", v);
function choices() {
  try {
    return JSON.parse(localStorage.getItem("painel-muslim-agents")) ?? {};
  } catch {
    return {};
  }
}
/** Tenue d'un agent : son choix propre, sinon la répartition générale (stable d'une visite à l'autre). */
export function wearOf(agent) {
  const own = choices()[agent.id];
  if (own) return own;
  const mode = wearMode();
  if (mode !== "mixte") return mode;
  let h = 7;
  for (const c of String(agent.id ?? agent.name)) h = (h * 33 + c.codePointAt(0)) >>> 0;
  return (h >>> 3) % 2 ? "barbe" : "hijab";
}
export function setWear(agentId, wear) {
  localStorage.setItem("painel-muslim-agents", JSON.stringify({ ...choices(), [agentId]: wear }));
}

/** Tout ce que porte un agent : { wear, outfit, hat }. */
export const dressOf = (agent) => clothesOf(agent, wearOf(agent));

// ---------------- Tenues ----------------

const QAMIS = [0xf4f1ea, 0xe9dfc8, 0xd2cbbb, 0xc9d3b8, 0xb9c8b0, 0xd8c3a0, 0x6b6a58, 0x3f5a48];
const BEARDS = [0x15110e, 0x2b1b0e, 0x3d2817, 0x0f0f0f, 0x77736d];
const G = {
  beard: lazy(() => new THREE.SphereGeometry(0.287, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.235)),
  long: lazy(() => new THREE.SphereGeometry(0.14, 18, 14)),
  stache: lazy(() => new THREE.CapsuleGeometry(0.017, 0.085, 3, 8)),
  kufi: lazy(() => new THREE.CylinderGeometry(0.205, 0.262, 0.14, 28)),
  kufiTop: lazy(() => new THREE.SphereGeometry(0.205, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2)),
  kufiBand: lazy(() => new THREE.TorusGeometry(0.262, 0.012, 6, 32)),
  hood: lazy(() => new THREE.SphereGeometry(0.31, 32, 20, 0, Math.PI * 2, Math.PI * 0.275, Math.PI * 0.725)),
  hem: lazy(() => new THREE.TorusGeometry(0.31 * Math.sin(Math.PI * 0.275), 0.017, 8, 36)),
  // Voile qui retombe sur les épaules et la poitrine.
  drape: lazy(() => new THREE.LatheGeometry([[0.17, 0.9], [0.26, 0.82], [0.37, 0.72], [0.44, 0.6], [0.45, 0.48], [0.43, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)), 28)),
};

/** Habille un personnage de avatar.js : dress = { wear, outfit, hat }, h = nombre de 0 à 1 propre à l'agent. */
export function dressMuslim(av, dress, h) {
  const { wear, hat = "kufi" } = dress;
  const pick = (arr, k) => arr[Math.floor(((h * 997 + k) % 1) * arr.length) % arr.length];
  if (wear === "hijab") {
    const robe = new THREE.Color().setHSL(h, 0.32, 0.3);
    const cloth = mat(new THREE.Color().setHSL(h, 0.42, 0.66), { roughness: 0.95, side: THREE.DoubleSide });
    const trim = mat(new THREE.Color().setHSL(h, 0.42, 0.5), { roughness: 0.95 });
    av.color = robe;
    av.hair.visible = false;
    const hood = mesh(G.hood(), cloth);
    hood.rotation.x = -Math.PI / 2 - 0.06;
    const hem = mesh(G.hem(), trim, false);
    hem.position.set(0, 0.31 * Math.cos(Math.PI * 0.275), 0);
    hem.rotation.x = Math.PI / 2;
    hood.add(hem);
    av.head.add(hood);
    const drape = mesh(G.drape(), cloth);
    drape.scale.z = 0.86;
    av.torso.add(drape);
    sew(av, dress, pick);
  } else {
    av.color = new THREE.Color(pick(QAMIS, 0.29));
    const beardMat = mat(pick(BEARDS, 0.53), { roughness: 1 });
    av.hairMat.color.copy(beardMat.color);
    const beard = mesh(G.beard(), beardMat);
    beard.rotation.x = -2.32;
    beard.scale.set(1.04, 1.03, 1);
    av.head.add(beard);
    const style = Math.floor(h * 991) % 3;
    if (style) {
      // Barbe plus longue pour deux personnages sur trois.
      const long = mesh(G.long(), beardMat);
      at(long, 0, style === 1 ? -0.27 : -0.24, -0.15);
      long.rotation.x = -0.2;
      long.scale.set(1, style === 1 ? 1.25 : 0.85, 0.72);
      av.head.add(long);
    }
    const stache = at(mesh(G.stache(), beardMat, false), 0, -0.045, -0.272);
    stache.rotation.z = Math.PI / 2;
    av.head.add(stache);
    av.smile.position.set(0, -0.075, -0.292);
    av.smile.scale.setScalar(0.75);
    if (hat === "turban") turban(av, pick);
    if (hat === "kufi") {
      const cap = mat(pick([0xfbfaf5, 0xf0e6d0, 0x2d4a3e, 0x3b2f2a], 0.81), { roughness: 0.95 });
      const kufi = at(mesh(G.kufi(), cap), 0, 0.2, 0.015);
      kufi.rotation.x = 0.1;
      const top = at(mesh(G.kufiTop(), cap), 0, 0.07, 0);
      top.scale.y = 0.28;
      const band = at(mesh(G.kufiBand(), GOLD(), false), 0, -0.05, 0);
      band.rotation.x = Math.PI / 2;
      kufi.add(top, band);
      av.head.add(kufi);
    }
    // Patte de boutonnage du qamis.
    const trim = mat(av.color.clone().multiplyScalar(0.72), { roughness: 0.9 });
    if (!sew(av, dress, pick)) av.torso.add(at(box(0.05, 0.3, 0.02, trim, false), 0, 0.46, -0.295));
  }
  av.bodyMat.color.copy(av.color);
}

// ---------------- Motifs géométriques ----------------

/** Étoile à huit branches (khatam) : deux carrés superposés. */
function khatam(x, cx, cy, r, fill, stroke, lw = 2) {
  x.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i * Math.PI) / 8, rr = i % 2 ? r * 0.765 : r;
    x[i ? "lineTo" : "moveTo"](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  x.closePath();
  if (fill) (x.fillStyle = fill), x.fill();
  if (stroke) (x.strokeStyle = stroke), (x.lineWidth = lw), x.stroke();
}
function zellige(x, w, h, step, { ground, stars, line, core }) {
  x.fillStyle = ground;
  x.fillRect(0, 0, w, h);
  for (let j = 0; j <= h / step; j++)
    for (let i = 0; i <= w / step; i++) {
      const cx = i * step, cy = j * step;
      khatam(x, cx, cy, step * 0.52, stars[(i + j) % stars.length], line, step / 40);
      khatam(x, cx, cy, step * 0.27, core, line, step / 60);
    }
}
const PALETTES = {
  zellige: { ground: "#f4ecd9", stars: ["#2f6b50", "#8fa677"], line: "#d2b061", core: "#f4ecd9" },
  zelligeSable: { ground: "#e9dcc0", stars: ["#d9c39a", "#e0cda8"], line: "#c9ae79", core: "#ecdfc4" },
  zelligeNuit: { ground: "#c9b98f", stars: ["#5f7f5d", "#a9ad7c"], line: "#e3d6b2", core: "#d8c9a0" },
  zelligeTerre: { ground: "#ead9bb", stars: ["#b0754a", "#4f7a5c"], line: "#d9b35a", core: "#f1e4ca" },
  moquette: { ground: "#33604a", stars: ["#2d5742", "#3a6a51"], line: "#55805f", core: "#33604a" },
};
/** Dessine un sol islamique sur un canvas 256×256. Renvoie false si le motif est inconnu. */
export function drawFloor(kind, x) {
  if (!PALETTES[kind]) return false;
  zellige(x, 256, 256, 128, PALETTES[kind]);
  return true;
}
export const MUSLIM_FLOORS = { deck: "zelligeSable", work: "zelligeNuit", workOff: "zelligeNuit", copa: "zellige", reception: "zellige", conf: "zelligeTerre", pend: "zelligeTerre", off: "zelligeSable", dorm: "zelligeSable" };

/** Contour d'un arc brisé (ouverture de largeur w, hauteur h), sur un Path/Shape ou un canvas. */
function arch(p, cx, y0, w, h, up = 1) {
  const r = w / 2, s = h - w * 0.72;
  p.moveTo(cx - r, y0);
  p.lineTo(cx - r, y0 + up * s);
  p.bezierCurveTo(cx - r * 1.06, y0 + up * (s + w * 0.36), cx - r * 0.45, y0 + up * (s + w * 0.6), cx, y0 + up * h);
  p.bezierCurveTo(cx + r * 0.45, y0 + up * (s + w * 0.6), cx + r * 1.06, y0 + up * (s + w * 0.36), cx + r, y0 + up * s);
  p.lineTo(cx + r, y0);
}

// ---------------- Objets ----------------

const crescentGeo = lazy(() => {
  const a = 0.7, c = 0.45, r2 = Math.hypot(Math.cos(a) - c, Math.sin(a)), b = Math.atan2(Math.sin(a), Math.cos(a) - c);
  const s = new THREE.Shape();
  s.absarc(0, 0, 1, a, Math.PI * 2 - a, false);
  s.absarc(c, 0, r2, -b, b - Math.PI * 2, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: false, curveSegments: 24 });
  g.translate(0, 0, -0.09);
  g.rotateZ(Math.PI / 2);
  return g;
});
export function crescent(r) {
  const m = mesh(crescentGeo(), GOLD());
  m.scale.setScalar(r);
  return m;
}

const RUGS = [["#7c1f2b", "#e2b866"], ["#14523f", "#e6c375"], ["#6f7a3f", "#efe0b4"], ["#2f5d3f", "#e6c27a"], ["#8a4b1c", "#f0d9a0"], ["#9a7a45", "#f3e6c2"]];
const rugMats = new Map();
const rugGeo = lazy(() => new THREE.BoxGeometry(1.12, 0.03, 2.2));
/** Tapis de prière ; l'arche du motif pointe vers l'avant (z négatif). */
export function prayerRug(i) {
  const k = ((i % RUGS.length) + RUGS.length) % RUGS.length;
  if (!rugMats.has(k)) {
    const [base, gold] = RUGS[k];
    const tex = canvasTex(256, 512, (x, w, h) => {
      x.fillStyle = base;
      x.fillRect(0, 0, w, h);
      x.fillStyle = "#f3ead7";
      x.fillRect(0, 0, w, 14);
      x.fillRect(0, h - 14, w, 14);
      x.strokeStyle = gold;
      x.lineWidth = 6;
      x.strokeRect(14, 26, w - 28, h - 52);
      x.lineWidth = 2;
      x.strokeRect(38, 50, w - 76, h - 100);
      for (let y = 38; y < h - 30; y += 24) for (const px of [26, w - 26]) khatam(x, px, y, 8, gold);
      for (let px = 50; px < w - 40; px += 24) for (const y of [38, h - 38]) khatam(x, px, y, 8, gold);
      x.beginPath();
      arch(x, w / 2, h - 60, 148, 372, -1);
      x.closePath();
      x.fillStyle = "rgba(0,0,0,.28)";
      x.fill();
      x.strokeStyle = gold;
      x.lineWidth = 5;
      x.stroke();
      khatam(x, w / 2, 290, 44, gold);
      khatam(x, w / 2, 290, 30, base);
      khatam(x, w / 2, 290, 14, gold);
      x.fillRect(w / 2 - 1.5, 112, 3, 60); // lampe suspendue
      khatam(x, w / 2, 186, 17, gold);
    });
    const side = mat(base, { roughness: 1 });
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 1 });
    rugMats.set(k, [side, side, top, side, side, side]);
  }
  const m = new THREE.Mesh(rugGeo(), rugMats.get(k));
  m.receiveShadow = true;
  return m;
}

const LGEO = {
  glass: lazy(() => new THREE.CylinderGeometry(0.2, 0.15, 0.42, 6)),
  cap: lazy(() => new THREE.ConeGeometry(0.27, 0.26, 6)),
  base: lazy(() => new THREE.CylinderGeometry(0.17, 0.22, 0.09, 6)),
};
const GLASS = [0xffc163, 0x4fd6c4, 0xff8a5c, 0x7fb4ff].map((c) => lazy(() => mat(c, { emissive: c, emissiveIntensity: 1.1, roughness: 0.3 })));
/** Lanterne (fanous) posée sur son socle. */
export function lantern(scale = 1, tint = 0) {
  const g = new THREE.Group();
  g.add(at(mesh(LGEO.base(), GOLD()), 0, 0.05, 0), at(mesh(LGEO.glass(), GLASS[tint % GLASS.length]()), 0, 0.3, 0), at(mesh(LGEO.cap(), GOLD()), 0, 0.64, 0), at(crescent(0.08), 0, 0.87, 0));
  g.scale.setScalar(scale);
  return g;
}
/** Lanterne sur pied, pour les bords de la terrasse. */
export function lanternPost(tint = 0) {
  const g = new THREE.Group();
  g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.7, 8), GOLD()), 0, 0.85, 0), at(lantern(1.25, tint), 0, 1.7, 0));
  return g;
}

export const zelligeBandMat = lazy(() => new THREE.MeshStandardMaterial({ map: canvasTex(512, 64, (x, w, h) => zellige(x, w, h, 32, PALETTES.zellige), [2, 1]), roughness: 0.45 }));
/** Portique en arc brisé, posé devant une porte. */
export function gate(w = 2.2, h = 2.9) {
  const s = new THREE.Shape();
  const W = w + 0.9, H = h + 0.75;
  s.moveTo(-W / 2, 0);
  s.lineTo(-W / 2, H);
  s.lineTo(W / 2, H);
  s.lineTo(W / 2, 0);
  s.closePath();
  const hole = new THREE.Path();
  arch(hole, 0, 0.001, w, h);
  s.holes.push(hole);
  const g = new THREE.Group();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false, curveSegments: 16 });
  geo.translate(0, 0, -0.11);
  g.add(mesh(geo, mat(CREAM)));
  g.add(at(box(W + 0.16, 0.14, 0.34, GOLD()), 0, H, 0));
  const zel = zelligeBandMat();
  g.add(at(box(W, 0.34, 0.26, zel), 0, H - 0.25, 0));
  g.add(at(crescent(0.2), 0, H + 0.32, 0));
  return g;
}

/** Arc léger au-dessus d'une porte : il ne cache pas la salle derrière lui. */
export function doorArch(w = 2.2, h = 2.7) {
  const s = new THREE.Shape();
  arch(s, 0, 0, w + 0.44, h + 0.34);
  s.closePath();
  const hole = new THREE.Path();
  arch(hole, 0, 0.001, w, h);
  s.holes.push(hole);
  const g = new THREE.Group();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -0.1);
  g.add(mesh(geo, mat(0x2c6249, { roughness: 0.45 })), at(crescent(0.17), 0, h + 0.56, 0));
  for (const x of [-1, 1]) g.add(at(box(0.3, 0.22, 0.3, GOLD()), x * (w / 2 + 0.11), 0.11, 0), at(box(0.3, 0.1, 0.3, GOLD()), x * (w / 2 + 0.11), h - w * 0.72, 0));
  return g;
}

/** Fontaine octogonale. Appeler userData.tick(t) pour animer l'eau. */
export function fountain() {
  const g = new THREE.Group();
  const tiles = zelligeBandMat();
  const stone = mat(CREAM, { roughness: 0.5 });
  const water = mat(0x4fb8d8, { roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.85 });
  g.add(at(mesh(new THREE.CylinderGeometry(1.5, 1.55, 0.5, 8, 1, true), tiles), 0, 0.25, 0));
  const rim = at(mesh(new THREE.TorusGeometry(1.45, 0.09, 8, 8), stone), 0, 0.5, 0);
  rim.rotation.set(Math.PI / 2, 0, Math.PI / 8);
  g.add(rim, at(mesh(new THREE.CylinderGeometry(1.42, 1.42, 0.04, 8), water, false), 0, 0.42, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 10), stone), 0, 0.6, 0));
  g.add(at(mesh(new THREE.CylinderGeometry(0.52, 0.2, 0.16, 16), stone), 0, 1.08, 0));
  const N = 60, drops = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 6, 5), mat(0xdff6ff, { emissive: 0x9fdcf0, emissiveIntensity: 0.35, roughness: 0.1 }), N);
  drops.frustumCulled = false;
  const m = new THREE.Matrix4();
  g.add(drops);
  g.userData.tick = (t) => {
    for (let i = 0; i < N; i++) {
      const k = (t * 0.9 + i / N) % 1, a = (i % 10) * (Math.PI / 5), high = i % 3 === 0;
      const r = high ? 0.12 + k * 0.32 : 0.45 + k * 0.6;
      const y = high ? 1.2 + 1.9 * k * (1 - k) * 1.6 : 1.12 + 0.5 * k - 1.2 * k * k;
      drops.setMatrixAt(i, m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  g.userData.tick(0);
  return g;
}

/** Plateau de thé : théière et verres. */
export function teaTray() {
  const g = new THREE.Group();
  const silver = mat(0xd7dadd, { metalness: 0.8, roughness: 0.25 });
  g.add(at(mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.03, 24), GOLD()), 0, 0, 0));
  const pot = at(mesh(new THREE.SphereGeometry(0.13, 16, 12), silver), 0, 0.13, 0);
  pot.scale.y = 1.1;
  const spout = at(mesh(new THREE.CylinderGeometry(0.018, 0.03, 0.2, 8), silver), 0.17, 0.17, 0);
  spout.rotation.z = -0.8;
  g.add(pot, spout, at(mesh(new THREE.ConeGeometry(0.08, 0.13, 12), silver), 0, 0.31, 0));
  const tea = mat(0xa86a1e, { emissive: 0x5a3408, emissiveIntensity: 0.4, roughness: 0.2 });
  for (let i = 0; i < 4; i++) g.add(at(mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.1, 10), tea), Math.cos(i * 1.57 + 0.8) * 0.29, 0.06, Math.sin(i * 1.57 + 0.8) * 0.29));
  return g;
}

// ---------------- Salle de prière ----------------

const RUG_DX = 1.3; // un tapis par personne, épaule contre épaule
const ROW_DZ = 2.35;
const IMAM_Z = 2.95;
const FIRST_ROW = 5.05;

/**
 * Rangs nécessaires. L'imam (un homme) est devant, seul ; les femmes occupent les derniers rangs.
 * prev = plan actuel : il est gardé tant que tout le monde y tient, pour ne pas rebâtir la salle
 * à chaque agent qui part ou revient.
 */
export function prayerPlan(agents, prev = null) {
  const women = agents.filter((a) => wearOf(a) === "hijab").length;
  const men = agents.length - women;
  const need = (per) => ({ menRows: Math.max(1, Math.ceil((men - 1) / per)), womenRows: Math.max(wearMode() === "barbe" ? 0 : 1, Math.ceil(women / per)) });
  if (prev) {
    const { menRows, womenRows } = need(prev.per);
    const fits = menRows <= prev.menRows && womenRows <= prev.rows - prev.menRows;
    if (fits && prev.rows - menRows - womenRows <= 1) return prev;
  }
  const per = agents.length > 16 ? 9 : agents.length > 8 ? 7 : 6;
  const { menRows, womenRows } = need(per);
  const rows = Math.max(2, menRows + womenRows);
  return { kind: "rest", prayer: true, per, rows, menRows: rows - womenRows, w: per * RUG_DX + 2.6, d: FIRST_ROW + (rows - 1) * ROW_DZ + 1.35 };
}

const wallMats = new Map(); // largeur → fresque
const mihrabTiles = lazy(() => new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (x) => zellige(x, 256, 256, 64, { ...PALETTES.zellige, stars: ["#14523f", "#8fa677"] }), [0.8, 0.8]), roughness: 0.45 }));
const nicheTiles = lazy(() => new THREE.MeshStandardMaterial({ map: canvasTex(512, 256, (x, a, b) => zellige(x, a, b, 32, { ground: "#103d33", stars: ["#1f5540", "#14523f"], line: "#d9b35a", core: "#d9b35a" })), side: THREE.BackSide, roughness: 0.4, emissive: 0x2a1c08, emissiveIntensity: 1 }));
/** Mur du mihrab : fresque dessinée, niche en relief, minbar, lanternes. */
export function qiblaWall(w, { minbar: steps = true } = {}) {
  const g = new THREE.Group();
  const H = 4.4, PX = 128;
  const paint = (glow) => (x, cw, ch) => {
    const u = (v) => v * PX;
    x.fillStyle = glow ? "#000" : "#f3ead7";
    x.fillRect(0, 0, cw, ch);
    const n = Math.max(2, Math.floor((w / 2 - 1.6) / 1.5));
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const cx = cw / 2 + side * u(2.1 + i * 1.5);
        x.beginPath();
        arch(x, cx, ch - u(1.15), u(1), u(1.75), -1);
        x.closePath();
        x.save();
        x.clip();
        x.fillStyle = glow ? "#c98a35" : "#5a3a20";
        x.fillRect(0, 0, cw, ch);
        // Moucharabieh : treillis de bois devant une lumière chaude.
        x.strokeStyle = glow ? "#000" : "#c79a5a";
        x.lineWidth = 5;
        for (let d = -ch; d < cw + ch; d += 22) {
          x.beginPath();
          x.moveTo(d, 0), x.lineTo(d + ch, ch);
          x.moveTo(d, ch), x.lineTo(d + ch, 0);
          x.stroke();
        }
        x.restore();
        if (glow) continue;
        x.beginPath();
        arch(x, cx, ch - u(1.15), u(1), u(1.75), -1);
        x.strokeStyle = "#c99a3a";
        x.lineWidth = 8;
        x.stroke();
      }
    if (glow) return;
    // Soubassement en zellige et frise calligraphiée, haut sur le mur.
    x.save();
    x.translate(0, ch - u(1));
    x.beginPath();
    x.rect(0, 0, cw, u(1));
    x.clip();
    zellige(x, cw, u(1), 64, PALETTES.zellige);
    x.restore();
    x.fillStyle = "#c99a3a";
    x.fillRect(0, ch - u(1) - 8, cw, 8);
    x.fillStyle = "#14523f";
    x.fillRect(0, u(0.16), cw, u(0.72));
    x.fillStyle = "#c99a3a";
    x.fillRect(0, u(0.12), cw, 6);
    x.fillRect(0, u(0.88), cw, 6);
    x.fillStyle = "#f0cf7f";
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.direction = "rtl";
    x.font = `${u(0.48)}px "Amiri","Noto Naskh Arabic","Scheherazade","Traditional Arabic",serif`;
    x.fillText("بسم الله الرحمن الرحيم", cw / 2, u(0.52), cw * 0.6);
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) khatam(x, cw / 2 + side * (cw / 2 - 40 - i * 70), u(0.52), 24, null, "#f0cf7f", 3);
  };
  const cw = Math.min(4096, Math.round(w * PX));
  const side = mat(CREAM);
  if (!wallMats.has(cw)) wallMats.set(cw, new THREE.MeshStandardMaterial({ map: canvasTex(cw, H * PX, paint(false)), emissiveMap: canvasTex(cw, H * PX, paint(true)), emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.8 }));
  const face = wallMats.get(cw);
  g.add(at(mesh(new THREE.BoxGeometry(w, H, 0.3), [side, side, side, side, face, side]), 0, H / 2, 0));
  g.add(at(box(w + 0.2, 0.16, 0.5, GOLD()), 0, H, 0));
  for (let x = -w / 2 + 0.4; x < w / 2; x += 0.8) g.add(at(box(0.42, 0.34, 0.3, side), x, H + 0.24, 0)); // merlons

  // Mihrab : cadre en arc et niche en demi-cylindre.
  const s = new THREE.Shape();
  s.moveTo(-1.25, 0), s.lineTo(-1.25, 3.05), s.lineTo(1.25, 3.05), s.lineTo(1.25, 0), s.closePath();
  const hole = new THREE.Path();
  arch(hole, 0, 0.001, 1.5, 2.55);
  s.holes.push(hole);
  const frame = new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 18 });
  g.add(at(mesh(frame, mihrabTiles()), 0, 0, 0.62));
  const niche = nicheTiles();
  const shell = at(mesh(new THREE.CylinderGeometry(0.86, 0.86, 2, 24, 1, true, Math.PI / 2, Math.PI), niche, false), 0, 1, 0.66);
  const vault = at(mesh(new THREE.SphereGeometry(0.86, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), niche, false), 0, 2, 0.66);
  shell.scale.z = vault.scale.z = 0.55;
  g.add(shell, vault);
  for (const dx of [-1.25, 1.25]) g.add(at(box(0.1, 3.1, 0.18, GOLD()), dx, 1.55, 0.7));
  g.add(at(box(2.6, 0.12, 0.2, GOLD()), 0, 3.1, 0.7)); // sous la frise : rien ne doit masquer la calligraphie
  g.add(at(lantern(0.8, 0), 0, 1.75, 0.72));

  // Minbar : quelques marches et un petit dais.
  const wood = mat(0x7a4a26, { roughness: 0.55 });
  const minbar = at(new THREE.Group(), 2.35, 0, 0.35);
  for (let i = 0; i < 4; i++) minbar.add(at(box(0.8, 0.28 * (4 - i), 0.42, wood), 0, 0.14 * (4 - i), 0.2 + i * 0.42));
  for (const dx of [-0.42, 0.42]) minbar.add(at(box(0.06, 1.5, 0.5, wood), dx, 1.7, 0.2));
  minbar.add(at(mesh(new THREE.ConeGeometry(0.55, 0.6, 8), mat(0x2c6249, { roughness: 0.4 })), 0, 2.75, 0.2), at(crescent(0.11), 0, 3.16, 0.2));
  if (steps) g.add(minbar);
  return g;
}

/** Meuble à chaussures : on se déchausse avant le tapis. */
function shoeRack() {
  const g = new THREE.Group(), wood = mat(0x9b6a3c);
  for (const y of [0.08, 0.42, 0.76]) g.add(at(box(0.5, 0.05, 1.5, wood), 0, y, 0));
  for (const z of [-0.74, 0.74]) g.add(at(box(0.5, 0.8, 0.05, wood), 0, 0.4, z));
  const shoe = new THREE.BoxGeometry(0.28, 0.09, 0.1), tones = [0x2a2a2a, 0x7a4a26, 0xd9c7a0, 0x3b4a63];
  for (let i = 0; i < 10; i++) g.add(at(mesh(shoe, mat(tones[i % 4])), 0.02, (i % 2 ? 0.51 : 0.17), -0.58 + Math.floor(i / 2) * 0.26 + (i % 2) * 0.05));
  return g;
}

/** Remplit la salle et renvoie les places : { x, z, rot, kind, row, col, zone, entry }, imam compris. */
export function buildPrayerRoom(L, g) {
  g.add(at(qiblaWall(L.w - 0.4), L.w / 2, 0.1, 0.35));
  const spots = [];
  const aisle = L.w - 0.6; // allée latérale : on ne passe pas devant les gens qui prient
  const put = (x, z, extra) => {
    g.add(at(prayerRug(spots.length * 5 + (extra.row ?? 0)), x, 0.175, z - 0.75));
    const back = z + 0.72;
    spots.push({ x: L.x + x, z: L.z + z, rot: 0, kind: "pray", path: [[aisle, L.d + 0.6], [aisle, back], [x, back]].map(([px, pz]) => [L.x + px, L.z + pz]), ...extra });
  };
  put(L.w / 2, IMAM_Z, { zone: "imam", row: -1, lag: 0 });
  const mid = (L.per - 1) / 2;
  for (let r = 0; r < L.rows; r++) {
    // Un rang se remplit depuis le milieu, derrière l'imam.
    const cols = Array.from({ length: L.per }, (_, c) => c).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || b - a);
    for (const c of cols) put(L.w / 2 + (c - mid) * RUG_DX, FIRST_ROW + r * ROW_DZ, { zone: r < L.menRows ? "barbe" : "hijab", row: r, lag: 0.45 + r * 0.12 + ((c * 7 + r * 3) % 5) * 0.07 });
  }
  // Places du cercle de science : on y va par l'allée latérale, comme aux tapis.
  const { teacher, places } = circlePlaces({ w: L.w, end: FIRST_ROW + (L.menRows - 1) * ROW_DZ + 0.7, n: L.menRows * L.per });
  const seat = (s, kind) => ({ ...s, x: L.x + s.x, z: L.z + s.z, kind, path: [[aisle, L.d + 0.6], [aisle, s.z]].map(([px, pz]) => [L.x + px, L.z + pz]) });
  L.circle = { teacher: seat(teacher, "teach"), places: places.map((s) => seat(s, "study")) };
  g.add(at(shoeRack(), 0.5, 0.12, L.d - 1.1));
  g.add(at(lanternPost(0), 0.55, 0.1, 1.5), at(lanternPost(1), L.w - 0.55, 0.1, 1.5));
  return spots;
}

/**
 * Donne une place à chacun et la garde. seats = Map agent → place, conservée entre deux lectures.
 * Les rangs restent serrés : quand une place se libère, une seule personne vient la combler.
 */
export function assignPrayer(agents, spots, seats) {
  const taken = new Map(), out = new Map();
  const people = agents.map((a) => ({ id: a.id, wear: wearOf(a) }));
  const lead = people.length > 1 ? people.find((p) => p.wear === "barbe") : null;
  // Places de chaque groupe, de la meilleure à la moins bonne : les hommes depuis l'avant,
  // les femmes depuis l'arrière, toujours du milieu vers les côtés.
  const order = (wear) => spots.map((_, i) => i).filter((i) => spots[i].zone === wear).sort((a, b) => (wear === "hijab" ? spots[b].row - spots[a].row : spots[a].row - spots[b].row) || a - b);
  const ranks = { barbe: order("barbe"), hijab: order("hijab") };
  const sit = (p, i) => {
    if (out.has(p.id)) taken.delete(seats.get(p.id));
    taken.set(i, p);
    seats.set(p.id, i);
    out.set(p.id, spots[i]);
  };
  for (const p of people) {
    const i = seats.get(p.id), zone = spots[i]?.zone;
    if (zone && !taken.has(i) && (zone === "imam" ? lead && p.wear === "barbe" : zone === p.wear)) sit(p, i);
  }
  if (lead && !taken.has(0)) sit(lead, 0);
  for (const p of people) {
    if (out.has(p.id)) continue;
    const i = ranks[p.wear].find((k) => !taken.has(k));
    if (i !== undefined) sit(p, i);
  }
  for (const list of Object.values(ranks)) {
    for (;;) {
      const gap = list.findIndex((i) => !taken.has(i));
      const last = list.findLastIndex((i) => taken.has(i));
      if (gap < 0 || last < gap) break;
      sit(taken.get(list[last]), list[gap]);
    }
  }
  for (const id of seats.keys()) if (!out.has(id)) seats.delete(id);
  return out;
}

// ---------------- Architecture ----------------

/** Coupole légèrement en bulbe, avec son croissant doré. */
export function dome(r, material, { finial = true } = {}) {
  const pts = [];
  for (let i = 0; i <= 26; i++) {
    const a = (i / 26) * (Math.PI / 2);
    pts.push(new THREE.Vector2(r * Math.cos(a) * (1 + 0.14 * Math.sin(2 * a)), r * (1.08 * Math.sin(a) + 0.2 * Math.sin(a) ** 9)));
  }
  const g = new THREE.Group();
  g.add(mesh(new THREE.LatheGeometry(pts, 36), material));
  if (finial) {
    for (const [y, s] of [[1.32, 0.09], [1.45, 0.065], [1.55, 0.045]]) g.add(at(mesh(new THREE.SphereGeometry(r * s, 12, 10), GOLD()), 0, r * y, 0));
    g.add(at(crescent(r * 0.13), 0, r * 1.72, 0));
  }
  return g;
}
export const domeTiles = lazy(() => new THREE.MeshStandardMaterial({
  map: canvasTex(512, 256, (x, w, h) => zellige(x, w, h, 32, { ground: "#2c7a58", stars: ["#246a4b", "#3f8d68"], line: "#e0bd68", core: "#e0bd68" }), [3, 1]),
  roughness: 0.35, metalness: 0.1, emissive: 0x0b3a36, emissiveIntensity: 0.35,
}));

/** Textures (jour + lumières de nuit) d'un mur percé d'arcs. */
const wallPair = (w, h, draw, repeat) => [canvasTex(w, h, draw(false), repeat), canvasTex(w, h, draw(true), repeat)];
const minaretTex = lazy(() => wallPair(256, 1024, (glow) => (x, w, h) => {
  x.fillStyle = glow ? "#1a1208" : "#e8d4ad";
  x.fillRect(0, 0, w, h);
  if (!glow) {
    x.strokeStyle = "#cfae75";
    x.lineWidth = 5;
    // Réseau de losanges (sebka) au milieu du fût.
    for (let y = 250; y < 620; y += 46)
      for (let i = -1; i < 7; i++) {
        x.beginPath();
        x.moveTo(20 + i * 46, y), x.quadraticCurveTo(43 + i * 46, y + 8, 43 + i * 46, y + 23), x.quadraticCurveTo(43 + i * 46, y + 40, 66 + i * 46, y + 46);
        x.moveTo(66 + i * 46, y), x.quadraticCurveTo(43 + i * 46, y + 8, 43 + i * 46, y + 23), x.quadraticCurveTo(43 + i * 46, y + 40, 20 + i * 46, y + 46);
        x.stroke();
      }
    x.fillStyle = "#e8d4ad";
    x.fillRect(0, 230, 22, 420), x.fillRect(w - 22, 230, 22, 420);
    x.save();
    x.translate(0, 40);
    x.beginPath(), x.rect(0, 0, w, 128), x.clip();
    zellige(x, w, 128, 42, { ...PALETTES.zellige, stars: ["#2c6b4c", "#2c7a58"] });
    x.restore();
  }
  for (const [y, aw, ah] of [[236, 84, 0], [780, 70, 120], [980, 80, 150]]) {
    if (!ah) continue;
    x.beginPath();
    arch(x, w / 2, y, aw, ah, -1);
    x.closePath();
    x.fillStyle = glow ? "#ffcf80" : "#4a3420";
    x.fill();
    if (!glow) (x.strokeStyle = "#2c7a58"), (x.lineWidth = 8), x.stroke();
  }
}));
/** Ajoute une matière à la liste de celles qui s'allument la nuit (une seule fois). */
const known = new Set();
function lit(lights, material, max) {
  if (!known.has(material)) lights.push([material, max]);
  known.add(material);
  return material;
}
const minaretMat = lazy(() => {
  const [map, glow] = minaretTex();
  return new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 });
});
const lampMat = lazy(() => mat(0xffe2a0, { emissive: 0x3ce0a0, emissiveIntensity: 0 }));
/** Minaret carré de style maghrébin. lights = liste des matériaux qui s'allument la nuit. */
export function minaret(h, w, lights) {
  const m = lit(lights, minaretMat(), 1.2), lamp = lit(lights, lampMat(), 1.6), plain = mat(0xe8d4ad);
  const g = new THREE.Group(), s = h * 0.76, w2 = w * 0.52, h2 = h * 0.13;
  g.add(at(mesh(new THREE.BoxGeometry(w, s, w), [m, m, plain, plain, m, m]), 0, s / 2, 0));
  g.add(at(box(w * 1.14, h * 0.018, w * 1.14, plain), 0, s, 0));
  for (let i = -2; i <= 2; i++) for (const e of [-1, 1]) {
    g.add(at(box(w * 0.13, h * 0.03, w * 0.08, plain, false), i * w * 0.245, s + h * 0.022, e * w * 0.52));
    g.add(at(box(w * 0.08, h * 0.03, w * 0.13, plain, false), e * w * 0.52, s + h * 0.022, i * w * 0.245));
  }
  g.add(at(box(w2, h2, w2, plain), 0, s + h2 / 2, 0), at(box(w2 * 1.03, h2 * 0.3, w2 * 1.03, lamp, false), 0, s + h2 * 0.62, 0), at(box(w2 * 1.16, h * 0.012, w2 * 1.16, GOLD()), 0, s + h2, 0));
  g.add(at(dome(w2 * 0.5, domeTiles()), 0, s + h2, 0));
  return g;
}

const arcadeTex = lazy(() => wallPair(512, 256, (glow) => (x, w, h) => {
  x.fillStyle = glow ? "#120c05" : "#f0e2c4";
  x.fillRect(0, 0, w, h);
  if (!glow) {
    x.fillStyle = "#2c7a58";
    x.fillRect(0, 0, w, 14);
    zelligeBand(x, 18, w, 26);
  }
  for (let i = 0; i < 4; i++) {
    x.beginPath();
    arch(x, 64 + i * 128, h, 84, 186, -1);
    x.closePath();
    x.fillStyle = glow ? "#ffb95e" : "#5b4128";
    x.fill();
    if (!glow) (x.strokeStyle = "#c99a3a"), (x.lineWidth = 6), x.stroke();
  }
}, [1, 1]));
function zelligeBand(x, y, w, h) {
  x.save();
  x.beginPath(), x.rect(0, y, w, h), x.clip();
  x.translate(0, y);
  zellige(x, w, h, h, PALETTES.zellige);
  x.restore();
}
const arcades = new Map();
function arcade(w, h, lights, floors = 1) {
  const n = Math.max(1, Math.round(w / (h * 2))), key = `${n}:${floors}`;
  if (!arcades.has(key)) {
    const [map, glow] = arcadeTex().map((t) => t.clone());
    map.repeat.set(n, floors);
    glow.repeat.set(n, floors);
    arcades.set(key, new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 }));
  }
  return lit(lights, arcades.get(key), 1.3);
}
/** Façade à étages d'arcades pour la tour du bureau. */
export const towerFacade = (w, floors, lights) => arcade(w, 7, lights, floors);
function hall(w, h, d, lights) {
  const f = arcade(w, h, lights), s = arcade(d, h, lights), top = mat(0xe3d3b0);
  return mesh(new THREE.BoxGeometry(w, h, d), [s, s, top, top, f, f]);
}

/** Grande mosquée : salle de prière à coupoles, cour à arcades, fontaine et minarets. */
export function grandMosque(lights) {
  const g = new THREE.Group();
  const tiles = domeTiles(), green = mat(0x35694f, { roughness: 0.5 });
  g.add(at(box(92, 1.6, 84, mat(0xe6dac0)), 0, 0.8, 0));
  g.add(at(hall(64, 16, 34, lights), 0, 9.6, -20));
  g.add(at(box(66, 1.2, 36, green), 0, 18.2, -20));
  g.add(at(hall(30, 9, 30, lights), 0, 22.6, -20));
  const drum = mesh(new THREE.CylinderGeometry(13, 13, 5, 32), arcade(82, 5, lights));
  g.add(at(drum, 0, 29.6, -20), at(dome(13, tiles), 0, 32, -20));
  for (const [x, z] of [[-24, -10], [24, -10], [-24, -30], [24, -30]]) g.add(at(dome(5, tiles), x, 18.8, z));
  // Cour entourée d'arcades.
  for (const [w, d, x, z] of [[8, 38, -32, 16], [8, 38, 32, 16], [64, 7, 0, 38]]) {
    g.add(at(hall(w, 9, d, lights), x, 6, z), at(box(w + 1, 0.8, d + 1, green), x, 10.9, z));
  }
  const court = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (x) => drawFloor("zellige", x), [7, 4]), roughness: 0.4 });
  g.add(at(mesh(new THREE.BoxGeometry(56, 0.2, 34), court, false), 0, 1.7, 16));
  g.add(at(mesh(new THREE.CylinderGeometry(5, 5.4, 1.4, 8), mat(CREAM)), 0, 2.4, 16), at(mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.2, 8), mat(0x4fb8d8, { roughness: 0.1 }), false), 0, 3.1, 16));
  const porch = gate(5, 9);
  porch.scale.setScalar(1.5);
  g.add(at(porch, 0, 1.6, 42));
  g.add(at(minaret(84, 8.5, lights), -38, 1.6, 36), at(minaret(84, 8.5, lights), 38, 1.6, 36), at(minaret(62, 6.5, lights), -36, 1.6, -34), at(minaret(62, 6.5, lights), 36, 1.6, -34));
  return g;
}
/** Petite mosquée de quartier. */
export function smallMosque(lights) {
  const g = new THREE.Group();
  g.add(at(hall(20, 9, 18, lights), 0, 4.5, 0), at(box(21, 0.7, 19, mat(0x35694f)), 0, 9.3, 0), at(dome(6.4, domeTiles()), 0, 9.6, 0), at(minaret(34, 4, lights), 11.5, 0, 6));
  return g;
}

const medinaTex = lazy(() => wallPair(256, 256, (glow) => (x, w, h) => {
  x.fillStyle = glow ? "#000" : "#ffffff";
  x.fillRect(0, 0, w, h);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const lit = (i * 5 + j * 3) % 4 !== 1;
      x.beginPath();
      arch(x, 43 + i * 85, 78 + j * 85, 30, 46, -1);
      x.closePath();
      x.fillStyle = glow ? (lit ? "#ffc56b" : "#000") : "#6b5138";
      x.fill();
      if (!glow) (x.strokeStyle = (i + j) % 3 ? "#c9b48c" : "#2c7a58"), (x.lineWidth = 4), x.stroke();
    }
}));

/**
 * Ville islamique : maisons de médina aux emplacements donnés, coupoles, mosquées de quartier,
 * grande mosquée au bord de la baie et croissant de lune. masked(x, z, pad) = zone à laisser libre.
 */
export function createMedina({ spots, lights, masked }) {
  const root = new THREE.Group();
  const [map, glow] = medinaTex();
  const wall = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.95 });
  lights.push([wall, 1]);
  const roof = mat(0xe9dcc0);
  const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [wall, wall, roof, roof, wall, wall], spots.length);
  const attic = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [wall, wall, roof, roof, wall, wall], spots.length);
  const cups = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff, { roughness: 0.5 }), spots.length);
  const tones = [0xf5ead2, 0xe9cfa3, 0xdcae82, 0xf8f3e6, 0xd99a78, 0xeedcb8], tops = [0x2c7a58, 0xf6f1e4, 0xd9a93f, 0x7d9a5a];
  const c = new THREE.Color();
  spots.forEach((_, i) => {
    houses.setColorAt(i, c.setHex(tones[(i * 7) % tones.length]));
    attic.setColorAt(i, c.setHex(tones[(i * 7 + 2) % tones.length]));
    cups.setColorAt(i, c.setHex(tops[(i * 3) % tops.length]));
  });
  houses.receiveShadow = true;
  root.add(houses, attic, cups);

  const grand = at(grandMosque(lights), -112, 0, -118);
  grand.rotation.y = 0.32;
  root.add(grand);
  const small = [[150, -60], [205, -130], [-205, -20], [-255, -120], [118, -145]].map(([x, z], i) => {
    const m = at(smallMosque(lights), x, 0, z);
    m.rotation.y = 0.2 * i;
    root.add(m);
    return { x, z };
  });
  // Mosquée au sommet de la colline, visible de loin.
  const summit = at(grandMosque(lights), -330, 128, -620);
  summit.scale.setScalar(0.5);
  summit.rotation.y = 0.5;
  root.add(summit);

  const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const moon = new THREE.Mesh(crescentGeo(), moonMat);
  moon.position.set(165, 370, -1200);
  moon.scale.setScalar(46);
  moon.rotation.z = -0.9;
  root.add(moon);

  const jumua = createJumua();
  jumua.root.userData.live = true;
  grand.add(jumua.root);

  const rects = [{ x0: -166, x1: -58, z0: -170, z1: -64 }, ...small.map(({ x, z }) => ({ x0: x - 14, x1: x + 18, z0: z - 13, z1: z + 13 }))];
  const inRects = (x, z, pad) => rects.some((r) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad);
  /** Position dans le repère de la grande mosquée (elle est tournée). */
  const inGrand = (x, z) => {
    const dx = x - grand.position.x, dz = z - grand.position.z, c = Math.cos(grand.rotation.y), k = Math.sin(grand.rotation.y);
    return [dx * c - dz * k, dx * k + dz * c];
  };
  const m4 = new THREE.Matrix4(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), q = new THREE.Quaternion();
  const put = (im, i, show, x, y, z, w, h, d) => im.setMatrixAt(i, m4.compose(show ? pos.set(x, y, z) : pos.set(0, -80, 0), q, show ? scl.set(w, h, d) : scl.setScalar(1e-4)));
  return {
    root,
    rects,
    inRects,
    /** Prière du vendredi et de l'Aïd, dans la cour de la grande mosquée. */
    jumua,
    /** Mosquées où vivent des chats : { x, z }. */
    mosques: small,
    /** La cour et le parvis se visitent, pas les murs. */
    canWalk(x, z) {
      if (small.some((m) => Math.abs(x - m.x) < 12 && Math.abs(z - m.z) < 11)) return false;
      const [lx, lz] = inGrand(x, z);
      if (Math.abs(lx) > 47 || Math.abs(lz) > 43) return true;
      const court = Math.abs(lx) < 27 && lz > -2 && lz < 33.5 && Math.hypot(lx, lz - 16) > 5.8;
      return court || (Math.abs(lx) < 3.4 && lz >= 33.5) || lz > 42.2;
    },
    groundAt(x, z) {
      const [lx, lz] = inGrand(x, z);
      return Math.abs(lx) < 46 && Math.abs(lz) < 42 ? 1.8 : 0;
    },
    /** Replace les maisons selon les zones à laisser libres. */
    place() {
      spots.forEach((p, i) => {
        const show = !masked(p.x, p.z, 10) && !inRects(p.x, p.z, 7);
        const h = 5 + p.h * 0.42, w = p.w * 1.15, d = p.d * 1.15;
        put(houses, i, show, p.x, h / 2, p.z, w, h, d);
        put(attic, i, show && i % 3 === 0, p.x + w * 0.16, h + 1.6, p.z - d * 0.12, w * 0.55, 3.2, d * 0.6);
        const r = Math.min(w, d) * 0.32;
        put(cups, i, show && i % 3 === 1, p.x, h, p.z, r, r * 1.1, r);
      });
      for (const im of [houses, attic, cups]) im.instanceMatrix.needsUpdate = true;
    },
    /** night = 0 le jour, 1 la nuit. */
    setNight(night) {
      moonMat.opacity = Math.max(0, night * 1.2 - 0.2);
      moon.visible = moonMat.opacity > 0.02;
    },
  };
}
