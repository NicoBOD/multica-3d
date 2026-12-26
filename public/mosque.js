// La grande mosquée (mode muslim), dessinée d'après une vraie mosquée marocaine récente : un seul minaret
// carré au pied du porche, des murs ocre, du stuc blanc ajouré et des toits en pyramide de tuiles vertes.
// Les petites mosquées et les minarets de la tour sont de la même famille.
//
// Tout tient dans une seule image (stuc, zellige, fenêtres, tuiles) et une seule matière : la mosquée entière
// est une forme, donc un appel de dessin. Repère local : la salle est au fond (-z), l'esplanade devant (+z).
import * as THREE from "three";
import { grain } from "./noise.js";
import { createMason } from "./masonry.js";
import { slabs } from "./paving.js";
import { PALETTES, canvasTex, khatam, lit, zellige } from "./muslim.js";

/** Hauteur de l'esplanade ; elle sert aussi à la prière du vendredi (voir jumua.js). */
export const FLOOR = 1.8;
/** Milieu de la salle et de l'esplanade : le porche et le minaret occupent la gauche. */
export const AXIS = 4;
const OCHRE = 0xa0846a, CREAM = 0xead9b8, STUCCO = 0xf3ecdf, MARBLE = 0xf4f1ea, TILE = 0x2c5f47, WOOD = 0x6e4529;
const TAU = Math.PI * 2, LEAN = 0.36; // LEAN : de combien l'arc outrepassé se referme, en radians

// ---------- L'image ----------
const SIDE = 1024;
/** Place de chaque motif dans l'image : [x, y, largeur, hauteur]. */
const SPOTS = {
  sebka: [0, 0, 236, 900], blind: [240, 0, 200, 230], lantern: [444, 0, 96, 150], frieze: [240, 234, 300, 96], bay: [544, 0, 240, 230], tall: [788, 0, 110, 300],
  side: [902, 0, 120, 220], door: [902, 224, 120, 200], window: [788, 304, 110, 120], lace: [240, 334, 300, 262], porch: [544, 428, 478, 300], script: [240, 736, 782, 66],
  dado: [240, 808, 782, 60], tiles: [240, 876, 400, 140], blank: [980, 980, 20, 20], wash: [930, 980, 20, 20],
};
/** Coordonnées d'un point (s, t) d'un motif, de 0 à 1, t vers le haut. Une petite marge évite les bavures. */
const pin = (name) => {
  const [x, y, w, h] = SPOTS[name], e = 1.5;
  return (s, t) => [(x + e + s * (w - 2 * e)) / SIDE, 1 - (y + e + (1 - t) * (h - 2 * e)) / SIDE];
};
/** Arc outrepassé, posé à la hauteur base, de rayon r et de centre cy. */
function horseshoe(x, cx, base, r, cy) {
  x.beginPath(), x.moveTo(cx - r * Math.cos(LEAN), base), x.arc(cx, cy, r, Math.PI - LEAN, TAU + LEAN), x.lineTo(cx + r * Math.cos(LEAN), base), x.closePath();
}
const fill = (x, c) => ((x.fillStyle = c), x.fill());
const ink = (x, c, w) => ((x.strokeStyle = c), (x.lineWidth = w), x.stroke());
/** Dentelle de stuc : un réseau d'écailles et de petites étoiles, creusé dans le blanc. */
function carved(x, w, h, step) {
  x.fillStyle = "#f3ecdf", x.fillRect(0, 0, w, h);
  for (let j = -1; j * step * 0.5 < h + step; j++) for (let i = -1; i * step < w + step; i++) {
    const cx = i * step + (j % 2 ? step / 2 : 0), cy = j * step * 0.5;
    x.beginPath(), x.moveTo(cx, cy - step * 0.4), x.quadraticCurveTo(cx + step * 0.36, cy - step * 0.1, cx, cy + step * 0.26), x.quadraticCurveTo(cx - step * 0.36, cy - step * 0.1, cx, cy - step * 0.4), fill(x, "#b3946f");
    x.beginPath(), x.arc(cx, cy - step * 0.02, step * 0.08, 0, TAU), fill(x, "#f3ecdf");
  }
}
/** Liseré de petits carreaux bleus et blancs autour d'un cadre. */
function trim(x, a, b, w, h, k = 6) {
  x.strokeStyle = "#dfe6ea", x.lineWidth = k, x.strokeRect(a + k / 2, b + k / 2, w - k, h - k);
  x.strokeStyle = "#5d7f92", x.lineWidth = k * 0.55, x.setLineDash([k * 0.9, k * 0.7]), x.strokeRect(a + k / 2, b + k / 2, w - k, h - k), x.setLineDash([]);
}
/** Fenêtre en arc : vitre sombre le jour, chaude le soir. */
function pane(x, cx, base, r, cy, glow) {
  horseshoe(x, cx, base, r, cy), fill(x, glow ? "#ffc878" : "#33404a");
  if (glow) return;
  ink(x, "#5a3a22", Math.max(2, r * 0.16));
  x.beginPath(), x.moveTo(cx, base), x.lineTo(cx, cy - r), x.moveTo(cx - r, cy), x.lineTo(cx + r, cy), ink(x, "#5a3a22", Math.max(1, r * 0.08));
}
const DRAW = {
  // Grand panneau du minaret : losanges de tuile verte pris dans un réseau de stuc, deux petites baies.
  sebka(x, w, h, glow) {
    x.fillStyle = glow ? "#2b2a1c" : "#f1eadc", x.fillRect(0, 0, w, h);
    const m = 20, cw = (w - m * 2) / 4, ch = 46;
    x.save(), x.beginPath(), x.rect(m, m, w - m * 2, h - m * 2), x.clip(), (x.fillStyle = glow ? "#10160f" : "#eee6d6"), x.fillRect(0, 0, w, h);
    for (let j = -1; j * ch * 0.5 < h; j++) for (let i = -1; i < 5; i++) {
      const cx = m + (i + (j % 2 ? 0.5 : 0) + 0.5) * cw, cy = m + j * ch * 0.5;
      x.beginPath(), x.moveTo(cx, cy - ch * 0.42), x.bezierCurveTo(cx + cw * 0.12, cy - ch * 0.18, cx + cw * 0.42, cy - ch * 0.16, cx + cw * 0.33, cy + ch * 0.06), x.lineTo(cx, cy + ch * 0.4), x.lineTo(cx - cw * 0.33, cy + ch * 0.06), x.bezierCurveTo(cx - cw * 0.42, cy - ch * 0.16, cx - cw * 0.12, cy - ch * 0.18, cx, cy - ch * 0.42);
      fill(x, glow ? "#1d3a2a" : (i + j * 3) % 5 ? "#3f7f64" : "#356f57");
    }
    if (!glow) for (let i = 0; i < 4; i++) x.beginPath(), x.moveTo(m + i * cw, h - m), x.lineTo(m + (i + 0.5) * cw, h - m - 44), x.lineTo(m + (i + 1) * cw, h - m), fill(x, "#2f9088");
    x.restore();
    if (!glow) ink((x.beginPath(), x.rect(m, m, w - m * 2, h - m * 2), x), "#c4a985", 3);
    for (const y of [h * 0.15, h * 0.56]) {
      if (!glow) (x.fillStyle = "#f5efe3"), x.fillRect(w / 2 - 34, y - 16, 68, 78), ink((x.beginPath(), x.rect(w / 2 - 34, y - 16, 68, 78), x), "#b89a76", 3);
      pane(x, w / 2, y + 54, 19, y + 22, glow);
    }
  },
  // Baie aveugle en haut du minaret, à l'arc turquoise.
  blind(x, w, h, glow) {
    if (glow) return pane(x, w / 2, h - 34, 40, h * 0.5, true);
    carved(x, w, h, 20), trim(x, 0, 0, w, h, 8);
    horseshoe(x, w / 2, h - 30, 66, h * 0.48), fill(x, "#2f9088"), horseshoe(x, w / 2, h - 30, 54, h * 0.5), fill(x, "#efe6d4"), pane(x, w / 2, h - 34, 40, h * 0.52, false);
  },
  lantern(x, w, h, glow) {
    if (!glow) carved(x, w, h, 16), trim(x, 0, 0, w, h, 5), horseshoe(x, w / 2, h - 12, 34, h * 0.45), fill(x, "#2f9088");
    pane(x, w / 2, h - 12, 26, h * 0.47, glow);
  },
  // Frise de zellige bleu et blanc, à trois rosaces.
  frieze(x, w, h, glow) {
    if (glow) return (x.fillStyle = "#1c2630"), void x.fillRect(0, 0, w, h);
    zellige(x, w, h, 24, { ground: "#e8ecec", stars: ["#4a7a96", "#d9e2e4"], line: "#3d667c", core: "#dfe7ea" });
    x.fillStyle = "#cdb491", x.fillRect(0, 0, w, 6), x.fillRect(0, h - 6, w, 6);
    for (let i = 0; i < 3; i++) for (const [r, c] of [[34, "#f3f1ea"], [30, "#3f6c84"], [22, "#eef2f2"], [15, "#5d8598"], [7, "#d9b25f"]]) khatam(x, w * (0.18 + i * 0.32), h / 2, r, c);
  },
  // Baie de l'étage : grand arc blanc, puis une fenêtre dans son petit cadre.
  bay(x, w, h, glow) {
    if (!glow) {
      x.fillStyle = "#f4efe5", x.fillRect(0, 0, w, h), trim(x, 0, 0, w, h, 9);
      horseshoe(x, w / 2, h, 92, h * 0.47), fill(x, "#a98867"), ink(x, "#dcc7a8", 4);
      x.save(), x.translate(w / 2 - 46, h - 128), x.beginPath(), x.rect(0, 0, 92, 128), x.clip(), carved(x, 92, 128, 15), x.restore();
      for (const s of [-1, 1]) (x.fillStyle = "#fbf8f1"), x.fillRect(w / 2 + s * 37 - 5, h - 74, 10, 74);
    }
    pane(x, w / 2, h - 2, 28, h - 74, glow);
  },
  // Haute niche des pavillons d'angle : deux fenêtres l'une sur l'autre.
  tall(x, w, h, glow) {
    if (!glow) x.fillStyle = "#f4efe5", x.fillRect(0, 0, w, h), trim(x, 0, 0, w, h, 6), horseshoe(x, w / 2, h - 6, 41, 58), fill(x, "#a98867"), (x.fillStyle = "#f3ecdf"), x.fillRect(w / 2 - 22, 66, 44, h - 78);
    pane(x, w / 2, 158, 15, 100, glow), (x.fillStyle = glow ? "#ffc878" : "#5a3a22"), x.fillRect(w / 2 - 15, 200, 30, 52);
    if (!glow) x.fillStyle = "#33404a", x.fillRect(w / 2 - 11, 204, 9, 44), x.fillRect(w / 2 + 2, 204, 9, 44);
  },
  side(x, w, h, glow) {
    if (glow) return;
    x.fillStyle = "#f4efe5", x.fillRect(0, 0, w, h), trim(x, 6, 6, w - 12, h - 12, 9);
    horseshoe(x, w / 2, h - 34, 30, 74), fill(x, "#a98867"), ink(x, "#d8c3a4", 3);
  },
  door(x, w, h, glow) {
    x.fillStyle = glow ? "#1a0f06" : "#7a4d2d", x.fillRect(0, 0, w, h);
    if (glow) return;
    x.fillStyle = "#5c381f", x.fillRect(w / 2 - 2, 0, 4, h);
    for (let j = 0; j < 4; j++) for (const s of [0, 1]) (x.strokeStyle = "#a9784a"), (x.lineWidth = 3), x.strokeRect(10 + s * 52, 8 + j * 48, 46, 40), khatam(x, 33 + s * 52, 28 + j * 48, 13, "#935f39", "#b98a58", 1.5);
  },
  window(x, w, h, glow) {
    if (!glow) x.fillStyle = "#f3ecdf", x.fillRect(0, 0, w, h);
    pane(x, w / 2, h - 8, 26, 48, glow);
  },
  // Dessus des arcs : la galerie, puis le porche, au dessin plus large.
  lace(x, w, h, glow) { glow ? ((x.fillStyle = "#3b2a18"), x.fillRect(0, 0, w, h)) : (carved(x, w, h, 24), trim(x, 0, 0, w, h, 5)); },
  porch(x, w, h, glow) {
    if (glow) return (x.fillStyle = "#4a3520"), void x.fillRect(0, 0, w, h);
    carved(x, w, h, 30), trim(x, 0, 0, w, h, 9);
    for (const s of [-1, 1]) for (const [r, c] of [[34, "#f6f1e7"], [27, "#c0a27e"], [18, "#f6f1e7"], [9, "#2f9088"]]) khatam(x, w / 2 + s * w * 0.38, 58, r, c);
  },
  script(x, w, h, glow) {
    x.fillStyle = glow ? "#241a10" : "#a07f5e", x.fillRect(0, 0, w, h);
    x.fillStyle = glow ? "#5a4630" : "#f6f0e4", x.fillRect(0, 3, w, 4), x.fillRect(0, h - 7, w, 4);
    x.textAlign = "center", x.textBaseline = "middle", x.direction = "rtl", x.font = `${h * 0.62}px "Amiri","Noto Naskh Arabic","Scheherazade","Traditional Arabic",serif`;
    for (const k of [1 / 6, 0.5, 5 / 6]) x.fillText("بسم الله الرحمن الرحيم", w * k, h * 0.52, w * 0.27);
    for (const k of [0.012, 1 / 3, 2 / 3, 0.988]) khatam(x, w * k, h / 2, 14, x.fillStyle);
  },
  dado(x, w, h, glow) { if (!glow) zellige(x, w, h, 30, { ...PALETTES.zellige, stars: ["#2f6b50", "#5d8598"], line: "#cdb27a" }), (x.fillStyle = "#2f6b50"), x.fillRect(0, 0, w, 6); },
  // Tuiles rondes en rangs, de la gouttière (en bas) au faîte.
  tiles(x, w, h, glow) {
    if (glow) return;
    for (let i = 0; i < 25; i++) {
      const g = x.createLinearGradient(i * 16, 0, i * 16 + 16, 0);
      g.addColorStop(0, "#5f6f66"), g.addColorStop(0.3, "#ffffff"), g.addColorStop(0.62, "#d5ded8"), g.addColorStop(1, "#55655c"), (x.fillStyle = g), x.fillRect(i * 16, 0, 16, h);
    }
    x.fillStyle = "rgba(20,45,34,.35)";
    for (let j = 0; j < 10; j++) x.fillRect(0, j * 14 + 11, w, 3);
  },
  blank(x, w, h, glow) { glow || ((x.fillStyle = "#fff"), x.fillRect(-8, -8, w + 16, h + 16)); },
  wash(x, w, h, glow) { (x.fillStyle = glow ? "#2e1f12" : "#fff"), x.fillRect(-8, -8, w + 16, h + 16); }, // mur éclairé d'en bas le soir
};
const sheet = (glow, size) => canvasTex(size, size, (x) => {
  x.fillStyle = glow ? "#000" : "#e9dcc4", x.fillRect(0, 0, size, size), x.scale(size / SIDE, size / SIDE);
  for (const [name, [a, b, w, h]] of Object.entries(SPOTS)) {
    x.save();
    if (name !== "blank" && name !== "wash") x.beginPath(), x.rect(a, b, w, h), x.clip();
    x.translate(a, b), DRAW[name](x, w, h, glow), x.restore();
  }
});
/** Légère et Très légère : une image quatre fois plus petite. */
const sizeOf = (level) => (level === "eco" || level === "legere" ? 512 : 1024);
let made = null, floor = null, quality = "belle";
const skin = () => (made ??= dye());
function dye() {
  const size = sizeOf(quality), m = grain(new THREE.MeshStandardMaterial({ map: sheet(false, size), emissiveMap: sheet(true, 512), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85, vertexColors: true }), 0.5);
  m.userData.size = size;
  return m;
}
/** Qualité choisie : elle règle la taille de l'image. Si l'image existe déjà, elle est redessinée et l'ancienne rendue. */
export function setMosqueLevel(level) {
  quality = level;
  const m = made, size = sizeOf(level);
  if (!m || m.userData.size === size) return;
  m.map.dispose(), (m.map = sheet(false, size)), (m.userData.size = size);
}

// ---------- Les murs ----------
const [BLANK, WASH] = ["blank", "wash"].map((n) => pin(n)(0.5, 0.5));
const GROUND = { o: [0, 0], u: [1, 0], n: [0, 1] };
/** Les quatre murs d'un bloc : devant, à droite, derrière, à gauche ; len = longueur. */
const sidesOf = (x0, x1, z0, z1) => [
  { o: [x0, z1], u: [1, 0], n: [0, 1], len: x1 - x0 }, { o: [x1, z1], u: [0, -1], n: [1, 0], len: z1 - z0 }, { o: [x1, z0], u: [-1, 0], n: [0, -1], len: x1 - x0 }, { o: [x0, z0], u: [0, 1], n: [-1, 0], len: z1 - z0 },
];
function mason() {
  const m = createMason({ blank: BLANK }), lit4 = [WASH, WASH, WASH, WASH];
  const k = {
    m,
    /** Motif posé sur le mur courant, de u0 à u1 et de y0 à y1, à z du mur. a, b = part du motif, en largeur. */
    show(name, u0, u1, y0, y1, z = 0.05, a = 0, b = 1) {
      const p = pin(name);
      m.paint(0xffffff).quad([u0, y0, z], [u1, y0, z], [u1, y1, z], [u0, y1, z], [0, 0, 1], [p(a, 0), p(b, 0), p(b, 1), p(a, 1)]);
      return k;
    },
    /** Bloc plein ; warm = éclairé d'en bas le soir. */
    block(x0, x1, y0, y1, z0, z1, color, { top = color, warm = false } = {}) {
      for (const s of sidesOf(x0, x1, z0, z1)) m.on(s).paint(color).quad([0, y0, 0], [s.len, y0, 0], [s.len, y1, 0], [0, y1, 0], [0, 0, 1], warm ? lit4 : null);
      if (top !== null) m.on(GROUND).paint(top).quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
      return k;
    },
    /** Toit en pyramide à quatre pans de tuiles, avec son débord et ses trois boules. */
    roof(x0, x1, z0, z1, y, h, over = 0.7, balls = 0.3) {
      const p = pin("tiles"), a = (x0 + x1) / 2, b = (z0 + z1) / 2;
      [x0, x1, z0, z1] = [x0 - over, x1 + over, z0 - over, z1 + over];
      for (const s of sidesOf(x0, x1, z0, z1)) {
        const part = Math.min(1, s.len / 16), deep = (s.n[0] ? x1 - x0 : z1 - z0) / 2, l = Math.hypot(h, deep), n = [0, deep / l, h / l], mid = s.len / 2;
        m.on(s).paint(TILE).quad([0, y, 0], [s.len, y, 0], [mid, y + h, -deep], [mid, y + h, -deep], n, [p(0, 0), p(part, 0), p(part / 2, 1), p(part / 2, 1)]);
        m.paint(0x2f6349).quad([0, y - 0.22, 0], [s.len, y - 0.22, 0], [s.len, y, 0], [0, y, 0], [0, 0, 1]), m.paint(0x8c6f50).quad([0, y - 0.22, 0], [s.len, y - 0.22, 0], [s.len, y - 0.22, -over], [0, y - 0.22, -over], [0, -1, 0]);
      }
      if (balls) k.balls(a, y + h - 0.1, b, balls);
      return k;
    },
    balls(x, y, z, r) {
      m.on(GROUND).paint(0x54493a);
      let at = y;
      for (const s of [1, 0.75, 0.5]) m.blob(x, at + r * s * 1.3, z, r * s, 1.05), (at += r * s * 2.1);
      m.turned([[r * 0.14, 0], [0, r * 2]], x, at, z, 4);
      return k;
    },
    /** Rang de tuiles en pente le long du mur courant : il coiffe un mur ou une galerie. */
    eave(u0, u1, y, out, drop) {
      const p = pin("tiles"), l = Math.hypot(out, drop), n = [0, out / l, drop / l], step = 16;
      for (let u = u0; u < u1 - 0.01; u += step) {
        const e = Math.min(u1, u + step), part = (e - u) / step;
        m.paint(TILE).quad([u, y - drop, out], [e, y - drop, out], [e, y, 0], [u, y, 0], n, [p(0, 0), p(part, 0), p(part, 0.35), p(0, 0.35)]);
      }
      m.paint(0x2f6349).quad([u0, y - drop - 0.2, out], [u1, y - drop - 0.2, out], [u1, y - drop, out], [u0, y - drop, out], [0, 0, 1]);
      m.paint(0x8c6f50).quad([u0, y - drop - 0.2, 0], [u1, y - drop - 0.2, 0], [u1, y - drop - 0.2, out], [u0, y - drop - 0.2, out], [0, -1, 0]);
      for (const [u, s] of [[u0, -1], [u1, 1]]) m.paint(0x2f6349).quad([u, y - drop - 0.2, 0], [u, y - drop - 0.2, out], [u, y - drop, out], [u, y, 0], [s, 0, 0]);
      return k;
    },
    /** Travée ouverte : arc outrepassé percé dans un mur de z0 à z1. name = dentelle dessinée autour. */
    arch(u0, u1, y0, y1, r, z0, z1, name, n = 12) {
      const p = pin(name), c = (u0 + u1) / 2, foot = y0 + r * Math.sin(LEAN), f = (u, y) => p((u - u0) / (u1 - u0), (y - y0) / (y1 - y0));
      const face = (a, b, d, e) => m.paint(0xffffff).quad([...a, z1], [...b, z1], [...d, z1], [...e, z1], [0, 0, 1], [f(...a), f(...b), f(...d), f(...e)]);
      const P = Array.from({ length: n + 1 }, (_, i) => { const t = -LEAN + (i / n) * (Math.PI + 2 * LEAN); return [c + Math.cos(t) * r, foot + Math.sin(t) * r]; });
      for (let i = 0; i < n; i++) {
        const [a, b] = [P[i], P[i + 1]], low = Math.max(a[1], b[1]) <= foot + 0.01, right = a[0] + b[0] > 2 * c;
        if (low) right ? face(a, [u1, a[1]], [u1, b[1]], b) : face([u0, b[1]], b, a, [u0, a[1]]);
        else face(b, a, [a[0], y1], [b[0], y1]);
        m.paint(0xe3d6bf).quad([...a, z0], [...a, z1], [...b, z1], [...b, z0], [c - (a[0] + b[0]) / 2, foot - (a[1] + b[1]) / 2, 0], [WASH, WASH, WASH, WASH]);
      }
      // De part et d'autre du plus large de l'arc.
      face([c + r, foot], [u1, foot], [u1, y1], [c + r, y1]), face([u0, foot], [c - r, foot], [c - r, y1], [u0, y1]);
      return k;
    },
    /** Colonne de marbre, socle et chapiteau. */
    column(u, z, y0, h, r = 0.26) {
      m.paint(MARBLE).turned([[r * 1.7, 0], [r * 1.7, 0.18], [r, 0.32], [r * 0.92, h - 0.62], [r * 1.1, h - 0.56], [r * 1.75, h - 0.14], [r * 1.75, h]], u, y0, z, 8);
      return k;
    },
    build(warm = true) {
      const g = new THREE.Mesh(m.build(), skin());
      g.castShadow = g.receiveShadow = true, (g.userData.warm = warm);
      return g;
    },
    get triangles() { return m.triangles; },
  };
  return k;
}

/** Minaret carré, posé en (x, z) : corps uni, panneau de losanges sur chaque face, frise bleue et lanternon. h = hauteur du corps. */
function tower(k, x, z, y, w, h, color) {
  const { m } = k, a = w / 2, p = w * 0.31, top = y + h, l = w * 0.24, lh = w * 0.82;
  k.block(x - a, x + a, y, top, z - a, z + a, color, { top: 0xcdb491, warm: true });
  for (const s of sidesOf(x - a, x + a, z - a, z + a)) {
    m.on(s);
    k.show("sebka", a - p, a + p, y + h * 0.05, y + h * 0.71), k.show("blind", a - p, a + p, y + h * 0.735, y + h * 0.735 + p * 2.15), k.show("frieze", 0, w, top - w * 0.36, top - w * 0.05);
    m.paint(STUCCO).bar(-0.12, w + 0.12, top - w * 0.05, top + w * 0.03, 0, w * 0.045);
    for (let i = 0; i < 7; i++) m.paint(STUCCO).bar((i + 0.22) * (w / 7), (i + 0.78) * (w / 7), top + w * 0.03, top + w * 0.1, -0.12, w * 0.03, { under: false });
  }
  k.block(x - l, x + l, top, top + lh, z - l, z + l, color, { warm: true });
  for (const s of sidesOf(x - l, x + l, z - l, z + l)) m.on(s), k.show("lantern", l * 0.45, l * 1.55, top + lh * 0.12, top + lh * 0.72), k.show("frieze", 0, l * 2, top + lh * 0.78, top + lh * 0.95), m.paint(STUCCO).bar(-0.06, l * 2 + 0.06, top + lh * 0.95, top + lh * 1.02, 0, w * 0.03);
  const r = l * 0.92, dome = Array.from({ length: 6 }, (_, i) => { const t = (i / 5) * (Math.PI / 2); return [r * Math.cos(t), r * 0.95 * Math.sin(t)]; });
  m.on(GROUND).paint(0xd8bd97).turned(dome, x, top + lh * 1.02, z, 12), k.balls(x, top + lh * 1.02 + r * 0.9, z, w * 0.06);
}
/** Minaret seul, de hauteur totale h : aux angles de la tour. */
export function minaret(h, w, lights) {
  const k = mason();
  return tower(k, 0, 0, 0, w, h - w * 1.75, CREAM), lit(lights, skin(), 1.15), k.build();
}

const HALL = { x0: AXIS - 25, x1: AXIS + 25, z0: -42, z1: -10, h: 15 }, PORCH = { x0: -45, x1: -21, z0: -10, z1: 0 }, EDGE = 45, DEEP = 42;
const FOUNTAIN = { z: 19, r: 3 }, GATEWAY = 4;

/** Dattiers plantés dans les massifs de l'esplanade. */
export const PALMS = [[42.9, 4], [42.9, 20], [42.9, 36], [-42.9, 14], [-42.9, 32], [-24, 39.9], [30, 39.9]];

/** Grande mosquée : un groupe de deux formes, les murs et le dallage. */
export function grandMosque(lights) {
  const k = mason(), { m } = k, F = FLOOR, H = HALL, top = F + H.h, mid = AXIS;
  // La salle : quatre pavillons d'angle, un étage de grandes baies, un toit central plus haut.
  k.block(H.x0 + 1, H.x1 - 1, F, top - 1, H.z0 + 1, H.z1, OCHRE, { top: 0xcdb491, warm: true });
  const P = 9;
  for (const x of [H.x0, H.x1 - P]) for (const z of [H.z0, H.z1 - P + 1]) {
    k.block(x, x + P, F, top, z, z + P, OCHRE, { warm: true });
    for (const s of sidesOf(x, x + P, z, z + P)) m.on(s), k.show("tall", 2.3, P - 2.3, F + 1, F + 12.6), m.paint(STUCCO).bar(-0.1, P + 0.1, top - 0.75, top - 0.35, 0, 0.14);
    k.roof(x, x + P, z, z + P, top, 4.2, 0.8, 0.24);
  }
  for (const [i, s] of sidesOf(H.x0 + 1, H.x1 - 1, H.z0 + 1, H.z1).entries()) {
    const a = P - 1, b = s.len - P + 1, n = Math.round((b - a) / 6.2), w = (b - a) / n;
    m.on(s), k.eave(a, b, top, 0.9, 0.7), m.paint(STUCCO).bar(a, b, top - 1.5, top - 1.2, 0, 0.12);
    for (let j = 0; j < n; j++) {
      const c = a + (j + 0.5) * w;
      k.show("bay", c - 2.45, c + 2.45, F + 8.1, F + 13);
      if (i) k.show("window", c - 1, c + 1, F + 1.4, F + 3.7), k.show("window", c - 1, c + 1, F + 4.7, F + 7);
    }
  }
  k.block(mid - 13, mid + 13, top - 1, top + 2.6, -33.5, -18.5, OCHRE, { warm: true });
  for (const s of sidesOf(mid - 13, mid + 13, -33.5, -18.5)) { m.on(s); const n = Math.round(s.len / 3.2); for (let j = 0; j < n; j++) k.show("window", ((j + 0.5) * s.len) / n - 0.75, ((j + 0.5) * s.len) / n + 0.75, top + 0.35, top + 2.05); }
  k.roof(mid - 13, mid + 13, -33.5, -18.5, top + 2.6, 7.6, 1, 0.42);

  // La galerie : sept arcs blancs sur leurs colonnes, sous un auvent de tuiles.
  const g0 = H.x0 + P, g1 = H.x1 - P, front = sidesOf(g0, g1, H.z1, H.z1 + 4.6)[0], len = g1 - g0, step = len / 7, spring = F + 3.5, high = F + 7;
  m.on(front);
  for (let i = 0; i < 7; i++) k.arch(i * step, (i + 1) * step, spring, high, step * 0.4, -0.55, 0, "lace");
  for (let i = 0; i <= 7; i++) { const u = Math.max(0.3, Math.min(len - 0.3, i * step)); m.paint(STUCCO).bar(u - 0.34, u + 0.34, spring - 0.3, spring, -0.55, 0.02), k.column(u, -0.28, F + 0.2, 3.02, 0.2); }
  m.paint(STUCCO).bar(0, len, high, high + 0.45, -0.55, 0.1), k.eave(0, len, high + 1.7, 0.75, 1.3), m.paint(OCHRE).quad([0, high + 1.7, 0], [len, high + 1.7, 0], [len, high + 1.7, -4.6], [0, high + 1.7, -4.6], [0, 1, 0]);
  m.paint(0xd9cbb2).quad([0, high, -4.6], [len, high, -4.6], [len, high, -0.5], [0, high, -0.5], [0, -1, 0], [WASH, WASH, WASH, WASH]);
  m.paint(MARBLE).bar(0, len, F, F + 0.2, -4.6, 0.7), m.paint(STUCCO).quad([0, F, -4.55], [len, F, -4.55], [len, high, -4.55], [0, high, -4.55], [0, 0, 1], [WASH, WASH, WASH, WASH]);
  for (let i = 0; i < 7; i++) { const c = (i + 0.5) * step; i % 2 ? k.show("dado", c - step / 2, c + step / 2, F + 0.2, F + 1.6, -4.5, 0, 0.3) : k.show("door", c - 1.25, c + 1.25, F + 0.2, F + 4.4, -4.5); }

  // Le porche : trois arcs sous un toit en pyramide, deux ailes plus basses, un perron de marbre.
  const Q = PORCH, pc = (Q.x0 + Q.x1) / 2, pw = 8, ph = F + 9.4, wing = F + 7;
  k.block(Q.x0 + 1, Q.x1, F, F + 8.5, -24, Q.z0, OCHRE, { top: 0xcdb491, warm: true });
  for (const [x0, x1] of [[Q.x0, pc - pw], [pc + pw, Q.x1]]) {
    k.block(x0, x1, F, wing, Q.z0, Q.z1 - 1, OCHRE, { warm: true });
    for (const [i, s] of sidesOf(x0, x1, Q.z0, Q.z1 - 1).entries()) { m.on(s); if (i !== 2) k.show("side", s.len / 2 - 1.35, s.len / 2 + 1.35, F + 1, F + 5.9), k.eave(0, s.len, wing + 0.7, 0.6, 0.7), m.paint(STUCCO).bar(0, s.len, wing - 0.7, wing - 0.4, 0, 0.1); }
  }
  const p = sidesOf(pc - pw, pc + pw, Q.z0, Q.z1)[0], bays = [[0, 4.6, 1.72], [4.6, 11.4, 2.75], [11.4, 16, 1.72]], cap = F + 3.6;
  m.on(p);
  for (const [a, b, r] of bays) k.arch(a, b, cap, ph, r, -0.9, 0, "porch", 14);
  for (const u of [0.32, 4.6, 11.4, 15.68]) m.paint(STUCCO).bar(u - 0.55, u + 0.55, cap - 0.35, cap, -0.9, 0.05), k.column(u - 0.2, -0.45, F + 0.5, 2.8, 0.22), k.column(u + 0.28, -0.45, F + 0.5, 2.8, 0.22);
  k.show("script", 0, 16, ph, ph + 1.35, 0.02), m.paint(OCHRE).bar(0, 16, ph + 1.35, ph + 1.8, -1, 0.05);
  for (const [i, s] of sidesOf(pc - pw, pc + pw, Q.z0, Q.z1).entries()) { m.on(s); if (i) m.paint(OCHRE).quad([0, i === 2 ? F + 8 : wing, 0], [s.len, i === 2 ? F + 8 : wing, 0], [s.len, ph + 1.8, 0], [0, ph + 1.8, 0], [0, 0, 1], [WASH, WASH, WASH, WASH]); k.eave(0, s.len, ph + 2.5, 0.8, 0.7); }
  k.block(pc - pw, pc + pw, ph + 1.8, ph + 2.5, Q.z0, Q.z1, OCHRE), k.roof(pc - 4, pc + 4, Q.z0 + 1.4, Q.z1 + 0.3, ph + 2.5, 3.6, 0.7, 0.26);
  // Dedans : murs de stuc, soubassement de zellige, la grande porte.
  const inside = { o: [pc - pw, Q.z0 + 0.1], u: [1, 0], n: [0, 1] };
  m.on(inside).paint(STUCCO).quad([0, F, 0], [16, F, 0], [16, ph, 0], [0, ph, 0], [0, 0, 1], [WASH, WASH, WASH, WASH]), k.show("dado", 0, 16, F + 0.5, F + 2.1, 0.05), k.show("door", 5.6, 10.4, F + 0.5, F + 6.6, 0.1), k.show("blind", 1, 3.8, F + 2.6, F + 6, 0.06), k.show("blind", 12.2, 15, F + 2.6, F + 6, 0.06);
  m.on(GROUND).paint(0xd9cbb2).quad([pc - pw, ph, Q.z0], [pc + pw, ph, Q.z0], [pc + pw, ph, Q.z1 - 0.9], [pc - pw, ph, Q.z1 - 0.9], [0, -1, 0], [WASH, WASH, WASH, WASH]);
  for (let i = 0; i < 3; i++) m.on(p).paint(i % 2 ? 0xe4dfd4 : MARBLE).bar(-0.6 - (2 - i) * 0.5, 16.6 + (2 - i) * 0.5, F + i * 0.17, F + (i + 1) * 0.17, -9.8, 2.4 - i * 0.7);

  tower(k, pc, -16.6, F, 8.8, 48, OCHRE);

  // L'esplanade : son bord, son muret, ses massifs, ses lanternes et sa fontaine.
  for (const [i, s] of sidesOf(-EDGE - 1, EDGE + 1, -DEEP, DEEP).entries()) {
    m.on(s).paint(0xb9a184).quad([0, 0, 0], [s.len, 0, 0], [s.len, F, 0], [0, F, 0], [0, 0, 1]);
    const gap = mid + EDGE + 1, runs = i ? [[0, s.len]] : [[0, gap - GATEWAY], [gap + GATEWAY, s.len]];
    for (const [a, b] of runs) m.paint(OCHRE).bar(a, b, F, F + 0.8, -0.5, 0, { back: true }), m.paint(MARBLE).bar(a, b, F + 0.8, F + 0.95, -0.6, 0.1, { back: true });
    if (!i) for (let j = 0; j < 5; j++) m.paint(j % 2 ? 0xdcd5c6 : MARBLE).bar(gap - GATEWAY, gap + GATEWAY, 0, F - (j + 1) * 0.3, 0, (j + 1) * 0.5);
  }
  m.on(GROUND);
  for (const x of [mid - GATEWAY - 0.6, mid + GATEWAY + 0.6]) k.block(x - 0.6, x + 0.6, F, F + 3, DEEP - 0.95, DEEP + 0.15, OCHRE), k.roof(x - 0.6, x + 0.6, DEEP - 0.95, DEEP + 0.15, F + 3, 0.8, 0.25, 0.12);
  // Massifs taillés le long du muret.
  for (const [x0, x1, z0, z1] of [[41.4, 44.4, -6, 39], [-44.4, -41.4, 6, 39], [-41.4, mid - 9, 38.6, 41.2], [mid + 9, 41.4, 38.6, 41.2]]) {
    k.block(x0, x1, F, F + 0.35, z0, z1, MARBLE, { top: 0x6b4d38 }), k.block(x0 + 0.4, x1 - 0.4, F + 0.35, F + 1.05, z0 + 0.4, z1 - 0.4, 0x5b7f45, { top: 0x6d9350 });
  }
  m.on(GROUND).paint(MARBLE).turned([[FOUNTAIN.r, 0], [FOUNTAIN.r, 0.5], [FOUNTAIN.r * 0.93, 0.62], [FOUNTAIN.r * 0.86, 0.55], [FOUNTAIN.r * 0.84, 0.3]], mid, F, FOUNTAIN.z, 16).turned([[0.55, 0.2], [0.3, 0.5], [0.24, 1], [1.3, 1.45], [1.36, 1.6], [1.15, 1.56], [0.2, 1.4]], mid, F, FOUNTAIN.z, 16);
  m.paint(0x5fb9c4).turned([[FOUNTAIN.r * 0.86, 0], [0, 0.001]], mid, F + 0.42, FOUNTAIN.z, 16).turned([[1.2, 0], [0, 0.001]], mid, F + 1.52, FOUNTAIN.z, 12);
  const pave = new THREE.Mesh(new THREE.PlaneGeometry(EDGE * 2 + 2, DEEP * 2).rotateX(-Math.PI / 2).translate(0, F, 0), stone());
  pave.receiveShadow = true;
  const g = new THREE.Group();
  lit(lights, skin(), 1.15), g.add(k.build(), pave);
  return g;
}
const stone = () => (floor ??= slabs(grain(new THREE.MeshStandardMaterial({ color: 0x9d9a92, roughness: 0.8 }), 0.7), { w: 2.4, d: 2.4, joint: 0.09, line: 1.3, mix: 0.16 }));

/** Où l'on marche sur l'esplanade (repère local de la mosquée) ; null = dehors. */
export function walkable(x, z) {
  if (Math.abs(x) > EDGE + 2 || z < -DEEP - 1 || z > DEEP + 3) return null;
  if (z > DEEP - 1.2) return Math.abs(x - AXIS) < GATEWAY - 0.6 || z > DEEP + 2.7;
  if (z < HALL.z1 + 5.6 || (x < PORCH.x1 + 0.8 && z < PORCH.z1 + 2.8)) return false;
  return Math.abs(x) < 40.8 && z < 38 && Math.hypot(x - AXIS, z - FOUNTAIN.z) > FOUNTAIN.r + 0.6;
}
/** Hauteur du sol : l'esplanade, puis les marches de l'entrée. */
export const heightOn = (x, z) => (Math.abs(x) > EDGE + 1 || z < -DEEP ? 0 : z < DEEP ? FLOOR : Math.abs(x - AXIS) < GATEWAY && z < DEEP + 2.5 ? Math.max(0, FLOOR - Math.ceil((z - DEEP) / 0.5) * 0.3) : 0);

/** Petite mosquée de quartier : une salle blanche, son toit vert et son minaret. */
export function smallMosque(lights) {
  const k = mason(), { m } = k;
  k.block(-10, 10, 0, 9, -9, 9, CREAM, { warm: true });
  for (const [i, s] of sidesOf(-10, 10, -9, 9).entries()) {
    const n = 3, w = s.len / n;
    m.on(s), k.eave(0, s.len, 9.6, 0.8, 0.6), m.paint(STUCCO).bar(0, s.len, 8.1, 8.35, 0, 0.1), k.show("dado", 0, s.len, 0, 1, 0.04, 0, 0.7);
    for (let j = 0; j < n; j++) !i && j === 1 ? k.show("door", (j + 0.5) * w - 1.5, (j + 0.5) * w + 1.5, 0, 4.9, 0.08) : k.show("bay", (j + 0.5) * w - 2.3, (j + 0.5) * w + 2.3, 2, 7.2);
  }
  k.block(-6, 6, 9, 10.8, -5.5, 5.5, CREAM), k.roof(-6, 6, -5.5, 5.5, 10.8, 4.6, 0.7, 0.26);
  tower(k, 12, 6, 0, 4, 28, CREAM);
  return lit(lights, skin(), 1.15), k.build();
}
