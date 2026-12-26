// Les styles de façade. Chacun donne la forme de ses fenêtres, l'appareillage de son mur et son dessin d'huisserie (en
// GLSL, calculés par facade.js), puis ses reliefs : relief (toujours), fine (de près) et crown (au-dessus des bureaux).
import * as THREE from "three";
import { FACADES } from "./facade-prefs.js";

/** Couleur 0xrrggbb pour un calcul de lumière. */
const rgb = (hex) => { const c = new THREE.Color(hex); return `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(4)).join(", ")})`; };

// ---------- moulures : [saillie, hauteur], du haut vers le bas ----------
const CORNICE = [[0, 0.72], [0.82, 0.72], [0.82, 0.54], [0.62, 0.46], [0.46, 0.22], [0.24, 0.12], [0.16, -0.12], [0, -0.12]];
const BAND = [[0, 0.26], [0.27, 0.26], [0.27, 0.10], [0.13, 0], [0, -0.05]];
const LEDGE = [[0, 0.2], [0.5, 0.2], [0.5, 0], [0, 0]];

/** Verre des lampes, et vitres des portes : ce qui s'allume le soir. */
export const LAMP = 0xe2cfa6;
const PANE = 0x51605e;

// ---------- pièces communes ----------
const GREENS = [0x5c8f55, 0x74a563, 0x4b7d4a, 0x86b26a], BLOOM = [0xe58f78, 0xf0c766, 0xd9a3b8, 0xf6eee2];
/** Buissons serrés le long de u. */
function hedge(k, u0, u1, y, z, r, seed, tall = 1) {
  const n = Math.max(1, Math.round((u1 - u0) / (r * (k.rich ? 1.5 : 2.3))));
  for (let i = 0; i < n; i++) {
    const q = (k.rich ? 0.75 : 1) + k.rnd(seed, i) * 0.55;
    k.m.paint(GREENS[Math.floor(k.rnd(i, seed + 5) * 4)]).blob(u0 + ((i + 0.5) * (u1 - u0)) / n, y + r * 0.5 * q, z, r * q, tall, i, 1.05);
  }
}
/** Fleurs d'une jardinière, vues de près seulement. */
function flowers(k, u0, u1, y, z, r, seed) {
  const n = Math.round((u1 - u0) / 0.3);
  for (let i = 0; i < n; i++) if (k.rnd(seed, i + 40) < 0.7) k.m.paint(BLOOM[(seed + i) % 4]).blob(u0 + ((i + 0.5) * (u1 - u0)) / n, y + r * (1 + k.rnd(i, seed) * 0.5), z + r * (0.2 + k.rnd(seed, i) * 0.6), 0.075, 0.8, i);
}
const trough = (k, u0, u1, y, z, color, seed) => (k.m.paint(color).bar(u0, u1, y, y + 0.26, z, z + 0.3), hedge(k, u0 + 0.05, u1 - 0.05, y + 0.2, z + 0.16, 0.2, seed));
/** Dalle de balcon et ses trois grilles. */
function balcony(k, u0, u1, y, out, kind, color, { rail = 0x8a7a5e, slab = 0.16, brackets = 0 } = {}) {
  k.m.paint(color).run([[0, 0], [out, 0], [out, -slab * 0.6], [out - 0.08, -slab], [0, -slab]], u0, u1, y);
  const f = k.iron(kind), z = out - 0.06, h = 1.0;
  f.quad([u0, y, z], [u1, y, z], [u1, y + h, z], [u0, y + h, z], [0, 0, 1], [[0, 0], [u1 - u0, 0], [u1 - u0, h], [0, h]]);
  for (const [u, s] of [[u0 + 0.03, -1], [u1 - 0.03, 1]]) f.quad([u, y, 0], [u, y, z], [u, y + h, z], [u, y + h, 0], [s, 0, 0], [[0, 0], [z, 0], [z, h], [0, h]]);
  if (rail != null) k.m.paint(rail).bar(u0 - 0.03, u1 + 0.03, y + h - 0.01, y + h + 0.05, z - 0.05, z + 0.05);
  for (let i = 0; i < brackets; i++) {
    const u = u0 + ((i + 0.5) * (u1 - u0)) / brackets;
    k.m.paint(color, 0.94).run([[0, 0], [out * 0.8, 0], [out * 0.72, -0.16], [out * 0.34, -0.34], [0.12, -0.62], [0, -0.66]], u - 0.11, u + 0.11, y - slab);
  }
}
/** Store rayé au-dessus d'une vitrine. */
function awning(k, u0, u1, y, out, drop, a, b) {
  const n = Math.max(3, Math.round((u1 - u0) / 0.42)), w = (u1 - u0) / n;
  for (let i = 0; i < n; i++) {
    const l = u0 + i * w, r = l + w;
    k.m.paint(i % 2 ? a : b).quad([l, y, 0.02], [r, y, 0.02], [r, y - drop, out], [l, y - drop, out], [0, 1, 1]);
    k.m.quad([l, y - drop, out], [r, y - drop, out], [r, y - drop - 0.22, out], [l, y - drop - 0.22, out], [0, 0, 1]);
    k.m.paint(i % 2 ? a : b, 0.5).quad([l, y - 0.03, 0.02], [r, y - 0.03, 0.02], [r, y - drop - 0.03, out], [l, y - drop - 0.03, out], [0, -1, -1]);
  }
}
/** Applique murale : bras et globe allumé le soir. */
function sconce(k, u, y, color, z = 0.05) {
  k.m.paint(color).bar(u - 0.05, u + 0.05, y - 0.35, y - 0.05, z, z + 0.08).bar(u - 0.03, u + 0.03, y - 0.1, y - 0.05, z, z + 0.32);
  k.glow.blob(u, y + 0.12, z + 0.3, 0.17, 1.2);
}
/** Lanterne ciselée. */
function lantern(k, u, y, z, color, r = 0.2) {
  k.glow.turned([[r * 0.5, 0], [r, r * 0.8], [r * 0.9, r * 2.2], [r * 0.3, r * 2.8]], u, y, z, 6);
  k.m.paint(color).turned([[r * 0.4, -r * 0.4], [r * 0.6, 0.0]], u, y, z, 6).turned([[r * 1.15, r * 2.1], [r * 0.5, r * 2.8], [0.02, r * 3.7]], u, y, z, 6);
}
/** Pilastre cannelé, avec sa base et son chapiteau. */
function pilaster(k, u, w, y0, y1, z, color, cap = color) {
  k.m.paint(color).bar(u - w / 2, u + w / 2, y0, y1, 0, z, { under: false });
  k.m.paint(cap).run([[0, 0.5], [z + 0.16, 0.5], [z + 0.16, 0.3], [z + 0.02, 0.08], [0, 0]], u - w / 2 - 0.08, u + w / 2 + 0.08, y1 - 0.5);
  k.m.paint(color, 0.96).run([[0, 0.55], [z + 0.03, 0.55], [z + 0.14, 0.4], [z + 0.14, 0], [0, 0]], u - w / 2 - 0.08, u + w / 2 + 0.08, y0);
}
/** Entrée : deux montants, un linteau et des portes vitrées. Les styles y ajoutent leur décor. */
function doorway(k, { w = 7, h = 4.4, out = 0.55, jamb = 0.7, color, dark = 0x2c3331, wood = 0x7a4f2c, arch = false }) {
  const a = k.mid - w / 2, b = k.mid + w / 2;
  k.m.paint(dark).bar(a, b, 0, h, 0, 0.12, { ends: false });
  for (const [u0, u1] of [[a - jamb, a], [b, b + jamb]]) k.m.paint(color).bar(u0, u1, 0, h, 0, out);
  if (!arch) k.m.paint(color).run([[0, 0.7], [out + 0.18, 0.7], [out + 0.18, 0.5], [out, 0.4], [out, 0], [0, 0]], a - jamb - 0.05, b + jamb + 0.05, h);
  // Quatre battants : cadre de bois, lumière chaude derrière.
  const n = 4, dw = (w - 0.4) / n;
  for (let i = 0; i < n; i++) {
    const l = a + 0.2 + i * dw;
    k.m.paint(wood).bar(l + 0.05, l + dw - 0.05, 0.05, h - 1.0, 0.12, 0.22), k.m.paint(wood).bar(l + 0.05, l + dw - 0.05, h - 0.85, h - 0.15, 0.12, 0.18);
    k.glow.paint(PANE).quad([l + 0.2, 0.75, 0.235], [l + dw - 0.2, 0.75, 0.235], [l + dw - 0.2, h - 1.2, 0.235], [l + 0.2, h - 1.2, 0.235], [0, 0, 1]);
    k.m.paint(0xd6b26a).bar(l + (i % 2 ? 0.1 : dw - 0.16), l + (i % 2 ? 0.16 : dw - 0.1), 1.0, 1.9, 0.22, 0.3);
  }
  k.glow.paint(LAMP);
}
const isDoor = (k, u, w = 5.2) => k.street && Math.abs(u - k.mid) < w;
/** Marquise : dalle fine portée par deux tirants. */
function canopy(k, w, y, out, color, edge, posts = null) {
  k.m.paint(color).run([[0, 0.16], [out, 0.16], [out, -0.14], [0, -0.14]], k.mid - w / 2, k.mid + w / 2, y);
  k.m.paint(edge).bar(k.mid - w / 2 - 0.04, k.mid + w / 2 + 0.04, y - 0.18, y + 0.22, out, out + 0.09);
  if (posts != null) for (const s of [-1, 1]) k.m.paint(posts).turned([[0.2, 0], [0.13, 0.25], [0.12, y - 0.4], [0.2, y - 0.15]], k.mid + s * (w / 2 - 0.5), 0, out - 0.45);
}
const every = (n, f) => { for (let i = 0; i < n; i++) f(i); };

/** Point et normale d'un côté qui tourne l'angle : au bout du mur, th va de 0 à π/2 autour d'un cercle de rayon c. */
const around = (k, c, u, th, y, z) => (th == null ? [u, y, z] : [k.len - c + (c + z) * Math.sin(th), y, (c + z) * Math.cos(th) - c]);
/**
 * Ruban aux bords arrondis, filé le long du mur puis autour de l'angle suivant : les quatre côtés se rejoignent.
 * swells = morceaux [de, à] où il s'épaissit ; at = hauteurs données point par point ; inner = garde un dos (au bord d'un toit).
 */
function ribbon(m, k, { bot, top, out, swells = [], at = null, c, seg, inner = null, turn = true }) {
  const list = at ?? [{ u: c }, ...swells.sort((a, b) => a[0] - b[0]).flatMap(([a, b]) => [{ u: a }, { u: a + 0.9, more: 1 }, { u: b - 0.9, more: 1 }, { u: b }]), { u: k.len - c }];
  const st = list.map((s) => ({ bot, out: out + (s.more ? 0.22 : 0), top: top + (s.more ? 0.42 : 0), ...s })), end = st.at(-1);
  if (turn) for (let i = 1; i <= seg; i++) st.push({ ...end, more: 0, bot: end.bot, top: at ? end.top : top, out: at ? end.out : out, th: (i / seg) * Math.PI * 0.5 });
  // Profil : [saillie, hauteur, normale vers la rue, normale vers le haut], du mur vers le nez, puis dessous.
  const shape = (s) => { const r = Math.min(0.24, (s.top - s.bot) * 0.3), b = inner ?? 0, p = [[b, s.top, 0, 1], [s.out - r, s.top, 0, 1], [s.out, s.top - r, 1, 0.25], [s.out, s.bot + r, 1, -0.25], [s.out - r, s.bot, 0, -1], [b, s.bot, 0, -1]]; return inner == null ? p : [[b, s.bot, -1, 0], [b, s.top, -1, 0], ...p]; };
  for (let i = 1; i < st.length; i++) {
    const a = st[i - 1], b = st[i], pa = shape(a), pb = shape(b), tb = b.th ?? null, ta = tb == null ? null : a.th ?? 0;
    for (let q = 1; q < pa.length; q++) {
      if (inner != null && q === 2) continue;
      const v = (s, th, [z, y]) => around(k, c, s.u, th, y, z), n = (th, [, , o, up]) => (th == null ? [0, up, o] : [Math.sin(th) * o, up, Math.cos(th) * o]);
      const ns = [n(ta, pa[q - 1]), n(tb, pb[q - 1]), n(tb, pb[q]), n(ta, pa[q])];
      m.quad(v(a, ta, pa[q - 1]), v(b, tb, pb[q - 1]), v(b, tb, pb[q]), v(a, ta, pa[q]), ns.reduce((s, x) => s.map((w, d) => w + x[d]), [0, 0, 0]), null, ns);
    }
  }
}
/** Bras oblique entre deux rubans, évasé à ses deux bouts ; lean = décalage du haut par rapport au milieu. */
function arm(m, u, lean, y0, y1, z) {
  const T = [0, 0.1, 0.25, 0.75, 0.9, 1], at = (t) => { const x = u - lean * (2 * t - 1), w = 0.4 + 0.75 * Math.abs(2 * t - 1) ** 5; return [x - w, x + w, y0 + (y1 - y0) * t]; };
  for (let i = 1; i < T.length; i++) {
    const [a, b, y] = at(T[i - 1]), [c, d, h] = at(T[i]);
    m.quad([a, y, z], [b, y, z], [d, h, z], [c, h, z], [0, 0, 1]), m.quad([a, y, 0], [a, y, z], [c, h, z], [c, h, 0], [-1, 0, 0]), m.quad([b, y, z], [b, y, 0], [d, h, 0], [d, h, z], [1, 0, 0]);
  }
}
/** Touffe de longues feuilles (agave, dragonnier). */
function tuft(k, u, y, z, r, seed) {
  const n = k.rich ? 7 : 4;
  every(n, (i) => {
    const a = (i / n) * Math.PI * 2 + seed, c = Math.cos(a), s = Math.sin(a), w = r * 0.09, tip = [u + c * r * 0.62, y + r * (0.75 + 0.35 * k.rnd(seed, i + 60)), z + s * r * 0.5];
    for (const q of [1, -1]) k.m.paint(GREENS[(i + seed) % 4], q > 0 ? 1 : 0.8).quad([u - s * w, y, z + c * w], [u + s * w, y, z - c * w], [tip[0] + s * w * 0.3, tip[1], tip[2] - c * w * 0.3], [tip[0] - s * w * 0.3, tip[1], tip[2] + c * w * 0.3], [-c * q, 0.6 * q, -s * q]);
  });
}

// ---------- fenêtres ----------
const SHOP = (y0, y1, gap) => `if (row < 0.0) return pane(p, vec2(0.0, ${((y0 + y1) / 2).toFixed(2)}), vec2(wide * 0.5 - ${gap.toFixed(2)}, ${((y1 - y0) / 2).toFixed(2)}), 0.05);`;
/** Croisée : cadre d'épaisseur t, une barre au milieu, et des petits bois à ces hauteurs. */
const CROSS = (t, bars = [], mids = "g.x") => `float a = line_(dg + ${(t / 2).toFixed(3)}, ${(t / 2).toFixed(3)}, px); a = max(a, line_(${mids}, ${(t * 0.42).toFixed(3)}, px)); ${bars.map((b) => `a = max(a, line_(g.y - ${b}, 0.024, px));`).join(" ")} return a;`;

// =====================================================================================================================
export const STYLES = {
  balcons: {
    label: "Balcons fleuris", note: "Enduit crème, bois et jardinières", floors: 6, bay: 3.7, iron: 0xf3ead9, metal: { metal: 0, rough: 0.7 },
    color: rgb(0xe2d3b8), sash: rgb(0xb07a45), casing: ["0.13", rgb(0xf1e8d5)], reveal: rgb(0xe9dcc4), deep: 0.32, entry: { y: 6.0, w: 11, h: 2.0, z: 0.75 },
    // Une fenêtre sur trois est une porte de balcon (même calcul que porch() plus bas).
    glsl: "float isBalcony(float n, float row) { return row > 0.5 ? step(mod(n * 2.0 + row * 3.0, 5.0), 0.5) : 0.0; }",
    open: `${SHOP(0.55, 3.75, 0.34)} float b = isBalcony(n, row); return pane(p, vec2(0.0, mix(1.80, 1.52, b)), vec2(1.28, mix(1.06, 1.36, b)), 0.24);`,
    frame: `if (row < 0.0) { ${CROSS(0.1, ["2.9"], "abs(g.x) - 0.75")} } ${CROSS(0.1, [])}`,
    wall: `// Lattes de bois entre certaines fenêtres, et soubassement de pierre.
      float slat = step(1.42, abs(p.x)) * step(0.55, p.y) * step(p.y, 2.95) * step(0.0, row) * step(mod(n + row * 2.0, 3.0), 0.5), f = fract(p.y * 5.0), see = 1.0 - smoothstep(0.04, 0.12, px);
      wall = mix(wall, ${rgb(0xb98650)} * (1.0 - 0.35 * (1.0 - smoothstep(0.06, 0.2, f)) * see) * (0.9 + 0.2 * cell(vec2(floor(p.y * 5.0), n))), slat); h += slat * smoothstep(0.0, 0.2, f) * 0.02;
      if (row < 0.0) { float own, j = courses(M, vec2(1.1, 0.5), 0.012, thin, own); wall = mix(${rgb(0xd8c7a8)} * (0.94 + own * 0.12), ${rgb(0xb5a383)}, j * 0.7); h -= j * 0.02; }`,
    relief(k) {
      const { m } = k;
      m.paint(0xf1e7d4).run(BAND, 0, k.len, k.socle - 0.1, { mitre: true });
      every(k.floors - 1, (j) => m.run([[0, 0.12], [0.2, 0.12], [0.2, -0.08], [0, -0.12]], 0, k.len, k.floor(j + 1), { mitre: true }));
      m.run(CORNICE, 0, k.len, k.H - 0.75, { mitre: true });
      if (!k.back) every(k.n, (i) => {
        const u = k.bay(i), w = k.wide;
        if (!isDoor(k, u)) awning(k, u - w / 2 + 0.3, u + w / 2 - 0.3, 4.25, 1.15, 0.62, [0x5f8a78, 0xc9775a][i % 2], 0xf1e7d4);
        every(k.floors, (j) => {
          const y = k.floor(j);
          if (j > 0 && (i * 2 + j * 3) % 5 === 0) {
            balcony(k, u - 1.62, u + 1.62, y + 0.12, 1.15, "barreaux", 0xf1e7d4, { rail: 0xb07a45, brackets: 2 });
            trough(k, u - 1.4, u + 1.4, y + 0.14, 0.72, 0xc07f5c, i * 7 + j);
          } else if (!(j === 0 && isDoor(k, u, 7.5))) {
            m.paint(0xb07a45).bar(u - 1.42, u + 1.42, y + 0.58, y + 0.68, 0, 0.24);
            if (k.rnd(i, j) > 0.62) trough(k, u - 1.15, u + 1.15, y + 0.68, 0.02, 0xc07f5c, i * 5 + j);
          }
        });
      });
      if (!k.street) return;
      doorway(k, { color: 0xf1e7d4, wood: 0xa8703f }), canopy(k, 12.5, 5.0, 3.2, 0xb98650, 0xa8703f, 0xf1e7d4);
      for (const s of [-1, 1]) sconce(k, k.mid + s * 4.5, 3.2, 0x5d4630, 0.05);
    },
    fine(k) {
      if (!k.back) every(k.n, (i) => every(k.floors, (j) => {
        const u = k.bay(i), y = k.floor(j);
        if (j > 0 && (i * 2 + j * 3) % 5 === 0) flowers(k, u - 1.4, u + 1.4, y + 0.42, 0.95, 0.2, i + j);
        else if (!(j === 0 && isDoor(k, u, 7.5)) && k.rnd(i, j) > 0.62) flowers(k, u - 1.15, u + 1.15, y + 0.95, 0.25, 0.2, i + j);
      }));
    },
    crown(k) {
      // Pergola de bois en bordure de toit, et jardinières.
      if (k.back) return;
      const { m } = k, y = k.roof, half = k.street ? 14 : 0;
      for (const [a, b] of half ? [[1, k.mid - half], [k.mid + half, k.len - 1]] : [[1, k.len - 1]]) {
        const n = Math.max(2, Math.round((b - a) / 3));
        every(n + 1, (i) => { const u = a + (i * (b - a)) / n; m.paint(0xa8703f).bar(u - 0.09, u + 0.09, y, y + 2.3, -0.5, -0.32, { back: true }), m.bar(u - 0.06, u + 0.06, y + 2.4, y + 2.55, -2.2, 0.2, { back: true }); });
        m.paint(0xb98650).bar(a - 0.3, b + 0.3, y + 2.25, y + 2.42, -0.5, -0.3, { back: true });
        m.paint(0xc07f5c).bar(a, b, y, y + 0.5, -0.2, 0.3), hedge(k, a, b, y + 0.45, 0.05, 0.42, 3);
      }
    },
  },

  haussmann: {
    label: "Haussmannien", note: "Pierre de taille, balcons filants et toit de zinc", floors: 6, bay: 3.4, iron: 0x23282b,
    color: rgb(0xd0bd95), sash: rgb(0xf4efe4), casing: ["0.22", rgb(0xe4d6b4)], reveal: rgb(0xe9dcc0), deep: 0.38, entry: { y: 5.55, w: 9.5, h: 1.5, z: 1.0 },
    open: `if (row < 0.0) return round_(p, 0.35, 2.95, min(1.18, wide * 0.5 - 0.42));
      if (row > FLOORS - 1.5) return round_(p, 0.75, 2.05, 0.62);
      return pane(p, vec2(0.0, 1.62), vec2(0.72, 1.40), 0.02);`,
    frame: `if (row < 0.0) { ${CROSS(0.11, ["2.95", "0.85"], "abs(g.x) - 0.55")} } ${CROSS(0.09, ["0.72", "1.35", "1.98", "2.5"])}`,
    wall: `if (row > FLOORS - 1.5) {
        // Dernier étage : brisis de zinc à joints debout, avec ses lucarnes.
        float seam = abs(fract(M.x / 0.62) - 0.5) * 0.62, see = 1.0 - smoothstep(0.05, 0.2, px);
        wall = ${rgb(0x8296a0)} * (0.94 + 0.12 * cell(vec2(floor(M.x / 0.62), 3.0))) * (1.0 + (slow.g - 0.5) * 0.2); wall *= 1.0 - 0.3 * (1.0 - smoothstep(0.02, 0.05 + px, seam)) * see; h += (1.0 - smoothstep(0.0, 0.05, seam)) * 0.03; gloss = 0.5; glint = 0.3;
      } else {
        vec2 size = row < 0.5 ? vec2(1.7, 0.625) : vec2(1.15, 0.4375); float own, j = courses(M, size, row < 0.5 ? 0.028 : 0.008, thin, own);
        wall *= 0.93 + own * 0.14; wall *= 1.0 - j * (row < 0.5 ? 0.42 : 0.26); h -= j * (row < 0.5 ? 0.05 : 0.012);
      }`,
    relief(k) {
      const { m } = k, stone = 0xdfcfab, last = k.floors - 1;
      m.paint(stone).run(BAND, 0, k.len, k.socle - 0.12, { mitre: true });
      m.run([[0, 0.12], [0.18, 0.12], [0.18, -0.06], [0, -0.1]], 0, k.len, k.floor(1), { mitre: true });
      // Corniche sous le toit, sur modillons.
      m.run(CORNICE, 0, k.len, k.floor(last) - 0.55, { mitre: true });
      m.paint(0x6f838e).run([[0, 0.5], [0.5, 0.5], [0.42, 0.2], [0, 0]], 0, k.len, k.H - 0.5, { mitre: true });
      if (k.back) return;
      const long = (j, out) => {
        for (const [a, b] of [[0.6, k.len - 0.6]]) balcony(k, a, b, k.floor(j) + 0.06, out, "volutes", stone, { rail: null, brackets: 0 });
        every(k.n + 1, (i) => m.paint(stone, 0.95).run([[0, 0], [out * 0.8, 0], [out * 0.7, -0.18], [0.2, -0.5], [0, -0.6]], Math.min(k.len - 0.8, Math.max(0.6, i * k.wide - 0.12)), Math.min(k.len - 0.56, Math.max(0.84, i * k.wide + 0.12)), k.floor(j) - 0.1));
      };
      long(1, 0.95), long(last - 1, 0.75);
      every(k.n, (i) => {
        const u = k.bay(i);
        for (let j = 0; j < last; j++) {
          const y = k.floor(j);
          if (j === 1) {
            // Étage noble : frontons, un sur deux arrondi.
            m.paint(stone).run([[0, 0.16], [0.3, 0.16], [0.24, 0], [0, 0]], u - 1.12, u + 1.12, y + 3.1);
            i % 2 ? m.quad([u - 1.12, y + 3.26, 0.24], [u + 1.12, y + 3.26, 0.24], [u + 0.02, y + 3.62, 0.24], [u - 0.02, y + 3.62, 0.24], [0, 0, 1]) : m.arc(u, y + 2.62, 0.9, 1.12, 0, 0.26, { a0: 0.72, a1: Math.PI - 0.72, n: 5 });
          } else m.paint(stone).run([[0, 0.14], [0.24, 0.14], [0.18, 0], [0, 0]], u - 1.0, u + 1.0, y + 3.1);
          if (j !== 1 && j !== last - 1 && !(j === 0 && isDoor(k, u, 5.5))) balcony(k, u - 0.95, u + 0.95, y + 0.14, 0.42, "volutes", stone, { rail: null });
        }
        // Lucarnes : elles avancent sur le toit.
        const y = k.floor(last);
        m.paint(stone).arc(u, y + 2.05, 0.64, 0.94, 0, 0.5, { n: 7 }).bar(u - 0.94, u - 0.64, y + 0.35, y + 2.05, 0, 0.5).bar(u + 0.64, u + 0.94, y + 0.35, y + 2.05, 0, 0.5).bar(u - 1.08, u + 1.08, y + 0.3, y + 0.5, 0, 0.6);
        if (!isDoor(k, u)) m.paint(stone).run([[0, 0.55], [0.26, 0.55], [0.12, 0], [0, 0]], u - 0.16, u + 0.16, 4.05);
      });
      if (!k.street) return;
      doorway(k, { color: stone, w: 6.4, wood: 0x2f4d45, jamb: 1.0, out: 0.8, h: 4.3 }), canopy(k, 10, 5.2, 1.6, 0x39474a, 0x23282b);
      for (const s of [-1, 1]) sconce(k, k.mid + s * 4.65, 3.3, 0x23282b);
    },
    fine(k) {
      const { m } = k;
      if (k.back) return;
      // Modillons sous la corniche, clefs sculptées, pots d'étage.
      const y = k.floor(k.floors - 1) - 0.62;
      every(Math.round(k.len / 0.85), (i) => m.paint(0xdfcfab).bar(i * 0.85 + 0.3, i * 0.85 + 0.55, y - 0.24, y, 0, 0.5));
      every(k.n, (i) => { const u = k.bay(i); if (k.rnd(i, 1) > 0.5) trough(k, u - 0.7, u + 0.7, k.floor(1) + 0.08, 0.5, 0x8d5a41, i), flowers(k, u - 0.7, u + 0.7, k.floor(1) + 0.36, 0.7, 0.2, i); });
    },
    crown(k) {
      const { m } = k, y = k.roof;
      m.paint(0x7d919b).run([[0, 0.5], [0.35, 0.5], [0.35, 0.36], [0, 0]], -0.6, k.len + 0.6, y - 0.45);
      if (k.back) return;
      // Balustrade de pierre, interrompue derrière l'enseigne, et cheminées.
      const part = (a, b) => {
        m.paint(0xdfcfab).bar(a, b, y, y + 0.22, -0.1, 0.4, { back: true }), m.bar(a, b, y + 0.92, y + 1.1, -0.12, 0.42, { back: true });
        const n = Math.round((b - a) / 0.62);
        every(n, (i) => m.turned([[0.07, 0.22], [0.15, 0.42], [0.07, 0.72], [0.12, 0.92]], a + ((i + 0.5) * (b - a)) / n, y, 0.15, 5));
        for (const u of [a, (a + b) / 2, b]) m.bar(u - 0.3, u + 0.3, y, y + 1.25, -0.18, 0.48, { back: true }), m.turned([[0.12, 0], [0.36, 0.4], [0.4, 0.62], [0.12, 0.74], [0.02, 1.05]], u, y + 1.25, 0.15, 7);
      };
      if (k.street) part(0.3, k.mid - 13.5), part(k.mid + 13.5, k.len - 0.3);
      else part(0.3, k.len - 0.3);
      for (const f of k.street ? [0.13, 0.87] : [0.5]) {
        const u = k.len * f;
        m.paint(0xc99b78).bar(u - 1.5, u + 1.5, y, y + 3.0, -4.4, -3.5, { back: true }), m.paint(0xdfcfab).bar(u - 1.65, u + 1.65, y + 3.0, y + 3.2, -4.55, -3.35, { back: true });
        every(4, (i) => m.paint(0xb9664a).turned([[0.2, 0], [0.15, 0.7], [0.19, 0.75]], u - 1.1 + i * 0.73, y + 3.2, -3.95, 7));
      }
    },
  },

  artdeco: {
    label: "Art déco", note: "Blanc et or, géométrie des années 1930", floors: 6, bay: 3.9, iron: 0x2a3a3a, wash: "vec3(1.0, 0.78, 0.5)",
    color: rgb(0xe0d8c6), sash: rgb(0x2f5550), casing: null, reveal: rgb(0xe8dfca), deep: 0.35, entry: { y: 6.15, w: 11, h: 2.1, z: 1.05 },
    open: `if (row < 0.0) return max(pane(p, vec2(0.0, 2.05), vec2(wide * 0.5 - 0.5, 1.85), 0.7), 0.0 - p.y + 0.35);
      if (mod(n, 5.0) > 1.5 && mod(n, 5.0) < 2.5) return row > FLOORS - 1.5 ? length(p - vec2(0.0, 1.75)) - 0.85 : pane(p, vec2(0.0, 1.75), vec2(0.62, 1.5), 0.3);
      return pane(p, vec2(0.0, 1.78), vec2(1.32, 1.02), 0.05);`,
    frame: `${CROSS(0.085, ["1.25", "2.3"], "abs(g.x) - 0.48")}`,
    wall: `float see = 1.0 - smoothstep(0.03, 0.10, px), five = mod(n, 5.0);
      if (row < 0.0) { float own, j = courses(M, vec2(1.3, 0.9), 0.012, thin, own); wall = ${rgb(0x35514c)} * (0.85 + own * 0.3) * (1.0 + (mid.r - 0.5) * 0.5); wall = mix(wall, ${rgb(0xc9a24f)}, j * 0.8); gloss = 0.3; h -= j * 0.006; }
      else {
        // Bandeaux d'or sous les fenêtres et chevrons dans les allèges.
        float all_ = step(p.y, 0.62) * step(0.1, p.y), zig = abs(fract(M.x * 1.6) - 0.5) * 0.5, chev = abs(fract((p.y + zig) * 4.0) - 0.5);
        wall = mix(wall, mix(${rgb(0xe4d3ab)}, ${rgb(0x4d7d74)}, smoothstep(0.22, 0.28, chev) * see + 0.5 * (1.0 - see)), all_ * step(1.5, abs(five - 2.0))); h += all_ * chev * 0.02;
        float gold = line_(p.y - 0.68, 0.035, px); wall = mix(wall, ${rgb(0xc9a24f)}, gold); glint = gold * 0.8; gloss = mix(gloss, 0.35, gold);
        // La travée centrale est cannelée.
        float flute = step(abs(five - 2.0), 0.5) * step(0.72, abs(p.x)); wall *= 1.0 - flute * 0.22 * see * smoothstep(0.2, 0.5, abs(fract(p.x * 4.0) - 0.5)); h += flute * abs(fract(p.x * 4.0) - 0.5) * 0.06;
      }`,
    relief(k) {
      const { m } = k, white = 0xece4d2, gold = 0xc9a24f;
      m.paint(gold).run([[0, 0.16], [0.16, 0.16], [0.16, 0], [0, 0]], 0, k.len, k.socle - 0.05, { mitre: true });
      m.paint(white).run([[0, 0.8], [0.62, 0.8], [0.62, 0.6], [0.44, 0.6], [0.44, 0.38], [0.26, 0.38], [0.26, 0.14], [0, 0.14]], 0, k.len, k.H - 0.8, { mitre: true });
      if (k.back) return;
      const stop = k.street ? 5.4 : 0;
      every(k.n, (i) => {
        const u = k.bay(i), five = i % 5, w = k.wide;
        if (five === 2) {
          // Tour de travée : deux lames qui montent au-dessus du toit, et des balcons ronds.
          for (const s of [-1, 1]) m.paint(white).bar(u + s * w * 0.46 - 0.2, u + s * w * 0.46 + 0.2, stop && Math.abs(u - k.mid) < stop ? k.socle : 0, k.H + 0.3, 0, 0.62, { under: false }), m.paint(gold).bar(u + s * w * 0.46 - 0.07, u + s * w * 0.46 + 0.07, k.socle + 0.4, k.H - 0.4, 0.62, 0.7);
          for (let j = 1; j < k.floors - 1; j++) balcony(k, u - 1.3, u + 1.3, k.floor(j) + 0.16, 0.9, "eventail", white, { rail: gold });
        } else {
          for (let j = 0; j < k.floors; j++) m.paint(white).run([[0, 0.12], [0.55, 0.12], [0.55, 0], [0, 0]], u - w / 2 + (five === 3 ? 0.35 : 0), u + w / 2 - (five === 1 ? 0.35 : 0), k.floor(j) + 2.86);
        }
        if (!isDoor(k, u)) sconce(k, u + w / 2, 3.4, gold);
      });
      if (!k.street) return;
      doorway(k, { color: 0x24403b, w: 6.6, wood: 0x2a3a3a, jamb: 0.9, out: 0.9, h: 4.35 });
      // Marquise en trois gradins, soulignée de lumière.
      for (const [w, y, z] of [[13, 4.95, 2.6], [11.4, 5.2, 2.0], [9.8, 5.45, 1.4]]) m.paint(white).run([[0, 0.24], [z, 0.24], [z, 0], [0, 0]], k.mid - w / 2, k.mid + w / 2, y), m.paint(gold).bar(k.mid - w / 2, k.mid + w / 2, y + 0.09, y + 0.15, z, z + 0.04);
      k.glow.bar(k.mid - 6.4, k.mid + 6.4, 4.88, 4.94, 0.2, 2.5);
    },
    fine(k) {
      if (k.back) return;
      every(k.n, (i) => { if (i % 5 === 2) for (let j = 1; j < k.floors - 1; j++) k.m.paint(0x4d7d74).turned([[0.16, 0], [0.24, 0.42]], k.bay(i) + 0.8, k.floor(j) + 0.18, 0.5, 7), hedge(k, k.bay(i) + 0.55, k.bay(i) + 1.05, k.floor(j) + 0.55, 0.5, 0.3, i + j, 1.3); });
    },
    crown(k) {
      const { m } = k, y = k.roof, white = 0xece4d2, gold = 0xc9a24f;
      if (k.back) return;
      m.paint(white).bar(-0.5, k.len + 0.5, y, y + 0.7, 0.1, 0.55, { back: true });
      if (!k.street) return;
      // Fronton à gradins derrière l'enseigne, ailettes et deux flèches.
      for (const [w, h, z] of [[33, 1.7, 0], [30, 3.4, -0.3], [27, 5.3, -0.6], [9, 6.9, -0.9], [4, 8.3, -1.2]]) m.paint(white).bar(k.mid - w / 2, k.mid + w / 2, y, y + h, z - 1.0, z - 0.5, { back: true }), m.paint(gold).bar(k.mid - w / 2 - 0.05, k.mid + w / 2 + 0.05, y + h - 0.16, y + h, z - 1.05, z - 0.42, { back: true });
      for (const s of [-1, 1]) every(3, (i) => m.paint(white).bar(k.mid + s * (14 + i * 0.9) - 0.14, k.mid + s * (14 + i * 0.9) + 0.14, y, y + 4.6 - i * 1.2, -0.4, 0.2, { back: true }));
      m.paint(gold).turned([[0.16, 0], [0.12, 2.4], [0.03, 4.2]], k.mid, y + 8.3, -1.9, 6), k.glow.blob(k.mid, y + 12.6, -1.9, 0.24);
    },
  },

  brique: {
    label: "Brique et acier", note: "Atelier rénové, grandes verrières", floors: 5, bay: 4.6, iron: 0x24282a, metal: { metal: 0.5, rough: 0.55 },
    color: rgb(0x9c5a45), sash: rgb(0x23282a), casing: null, reveal: rgb(0x9a4d36), deep: 0.42, entry: { y: 5.75, w: 11, h: 2.1, z: 0.7 },
    open: `if (row < 0.0) return pane(p, vec2(0.0, 2.2), vec2(wide * 0.5 - 0.42, 1.95), 0.02);
      float top_ = row > FLOORS - 1.5 ? 1.0 : 0.0; if (top_ > 0.5) return round_(p, 0.65, 2.0, 1.55);
      // Linteau à peine cintré.
      return max(max(abs(p.x) - 1.7, 0.7 - p.y), length(vec2(p.x, p.y + 2.6)) - 6.15);`,
    frame: `float a = line_(dg + 0.05, 0.05, px); vec2 c = row < 0.0 ? vec2(0.94, 0.78) : vec2(0.68, 0.62); a = max(a, line_((fract(g.x / c.x + 0.5) - 0.5) * c.x, 0.026, px)); a = max(a, line_((fract(g.y / c.y) - 0.5) * c.y, 0.024, px)); return max(a, row < 0.0 ? 0.0 : line_(abs(g.x) - 0.68, 0.045, px));`,
    wall: `float own, j = courses(M, vec2(0.46, 0.16), 0.011, thin, own); vec3 mortar = ${rgb(0xcdb9a2)};
      wall *= 0.74 + own * 0.5; wall = mix(wall, ${rgb(0x6e3a30)}, step(0.86, own) * 0.6); wall = mix(wall, mortar, j * 0.75); h -= j * 0.014; if (px > 0.12) wall = mix(wall, mortar, 0.10);
      // Pilastres entre les travées : même brique, un peu en avant, une arête claire et une à l'ombre.
      float side_ = wide * 0.5 - 0.36 - abs(p.x), pil = step(side_, 0.0); wall *= 1.0 + pil * 0.10 - 0.42 * (1.0 - pil) * exp(-side_ / 0.10) * step(0.0, p.x) - 0.2 * line_(side_, 0.02, px); h += pil * 0.05;
      // Briques debout au-dessus des fenêtres.
      float ring = step(d, 0.42) * step(row < 0.0 ? 9.0 : 2.0, p.y); if (ring > 0.5) { float a = fract(M.x / 0.17), see = 1.0 - smoothstep(0.05, 0.1, px); wall = mix(${rgb(0x8d4531)} * (0.85 + 0.35 * cell(vec2(floor(M.x / 0.17), n)) * see), mortar, (1.0 - smoothstep(0.06, 0.12, min(a, 1.0 - a))) * see * 0.7); }`,
    relief(k) {
      const { m } = k, steel = 0x2b3032, stone = 0xd9cbb4, brick = 0x9a4d36;
      // Poutres en I entre les étages.
      const beam = (y) => m.paint(steel).run([[0, 0.5], [0.3, 0.5], [0.3, 0.42], [0.1, 0.42], [0.1, 0.08], [0.3, 0.08], [0.3, 0], [0, 0]], 0, k.len, y, { mitre: true });
      beam(k.socle - 0.25), beam(k.floor(k.floors - 1) - 0.25);
      m.paint(brick).run([[0, 0.9], [0.55, 0.9], [0.55, 0.7], [0.4, 0.7], [0.4, 0.45], [0.25, 0.45], [0.25, 0.2], [0, 0.2]], 0, k.len, k.H - 0.95, { mitre: true });
      m.paint(stone).run([[0, 0.14], [0.68, 0.14], [0.68, 0], [0, 0]], 0, k.len, k.H - 0.06, { mitre: true });
      if (k.back) return;
      every(k.n, (i) => {
        const u = k.bay(i), last = k.floors - 1;
        for (let j = 0; j < last; j++) if (!(j === 0 && isDoor(k, u, 7))) m.paint(stone).bar(u - 1.85, u + 1.85, k.floor(j) + 0.54, k.floor(j) + 0.7, 0, 0.2);
        m.paint(stone).bar(u - 1.7, u + 1.7, k.floor(last) + 0.5, k.floor(last) + 0.65, 0, 0.2);
        if (!isDoor(k, u)) m.paint(steel).bar(u - 0.3, u + 0.3, 4.32, 4.4, 0, 0.7), k.glow.turned([[0.1, 0.26], [0.26, 0.0]], u, 4.04, 0.6, 7), m.paint(steel).turned([[0.29, 0.02], [0.12, 0.3], [0.04, 0.34]], u, 4.06, 0.6, 7);
      });
      // Escalier de secours : paliers, volées et garde-corps, sur une travée de chaque côté.
      const b = k.street ? 2 : Math.floor(k.n / 2), u = k.bay(b), w = 1.9;
      for (let j = 0; j < k.floors; j++) {
        const y = k.floor(j) + 0.42;
        balcony(k, u - w, u + w, y, 1.45, "cables", steel, { rail: steel, slab: 0.1 });
        if (j) {
          const s = j % 2 ? 1 : -1, y0 = k.floor(j - 1) + 0.42;
          for (const z of [0.55, 1.2]) m.paint(steel).quad([u - s * 1.5, y0, z], [u - s * 1.5, y0 + 0.28, z], [u + s * 1.2, y, z], [u + s * 1.2, y - 0.28, z], [0, 0, 1]), m.quad([u - s * 1.5, y0, z - 0.02], [u - s * 1.5, y0 + 0.28, z - 0.02], [u + s * 1.2, y, z - 0.02], [u + s * 1.2, y - 0.28, z - 0.02], [0, 0, -1]);
          every(12, (i) => { const q = (i + 0.5) / 12; m.paint(0x3a4144).bar(u + s * (-1.5 + 2.7 * q) - 0.13, u + s * (-1.5 + 2.7 * q) + 0.13, y0 + (y - y0) * q, y0 + (y - y0) * q + 0.04, 0.55, 1.2); });
        }
      }
      if (!k.street) return;
      doorway(k, { color: steel, w: 7, wood: 0x2b3032, jamb: 0.5, out: 0.6, h: 4.4 }), canopy(k, 12, 5.1, 2.6, 0x3a4144, 0x24282a);
      for (const s of [-1, 1]) m.paint(steel).quad([k.mid + s * 5.6, 5.3, 2.4], [k.mid + s * 5.7, 5.3, 2.4], [k.mid + s * 5.7, 7.9, 0.2], [k.mid + s * 5.6, 7.9, 0.2], [0, 1, 1]);
    },
    fine(k) {
      // Rivets des poutres et bacs à plantes de l'escalier.
      if (k.back) return;
      for (const y of [k.socle - 0.25, k.floor(k.floors - 1) - 0.25]) every(Math.round(k.len / 0.7), (i) => k.m.paint(0x3f474a).bar(i * 0.7 + 0.3, i * 0.7 + 0.37, y + 0.21, y + 0.28, 0.1, 0.13, { under: false }));
      const u = k.bay(k.street ? 2 : Math.floor(k.n / 2));
      for (let j = 1; j < k.floors; j++) trough(k, u - 1.7, u - 0.7, k.floor(j) + 0.44, 0.1, 0x7a4f2c, j), flowers(k, u - 1.7, u - 0.7, k.floor(j) + 0.72, 0.28, 0.2, j);
    },
    crown(k) {
      const { m } = k, y = k.roof;
      if (k.back) return;
      m.paint(0x9a4d36).bar(-0.5, k.len + 0.5, y, y + 0.75, 0.0, 0.5, { back: true }), m.paint(0xd9cbb4).bar(-0.6, k.len + 0.6, y + 0.75, y + 0.9, -0.08, 0.58, { back: true });
      if (!k.street) return;
      // Château d'eau en bois sur ses pieds, et deux sheds vitrés.
      const u = k.len * 0.84, z = -6;
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.paint(0x2b3032).bar(u + a * 1.5 - 0.1, u + a * 1.5 + 0.1, y, y + 3.2, z + b * 1.5 - 0.1, z + b * 1.5 + 0.1, { back: true });
      m.paint(0x3a4144).bar(u - 1.9, u + 1.9, y + 3.1, y + 3.3, z - 1.9, z + 1.9, { back: true });
      m.paint(0x9b6a40).turned([[2.0, 0], [2.0, 3.6]], u, y + 3.3, z, 14);
      for (const h of [0.3, 1.3, 2.3, 3.3]) m.paint(0x2b3032).turned([[2.05, h], [2.05, h + 0.1]], u, y + 3.3, z, 14);
      m.paint(0x4b5559).turned([[2.35, 3.55], [0.05, 5.0]], u, y + 3.3, z, 14);
      every(3, (i) => { const a = k.len * 0.08 + i * 4.4; m.paint(0x3a4144).quad([a, y, -3], [a, y, -9], [a + 3.6, y + 2.2, -9], [a + 3.6, y + 2.2, -3], [-1, 1, 0]), k.glow.paint(PANE).quad([a + 3.6, y, -3], [a + 3.6, y, -9], [a + 3.6, y + 2.2, -9], [a + 3.6, y + 2.2, -3], [1, 0, 0]).paint(LAMP), m.paint(0x9a4d36).quad([a, y, -3], [a + 3.6, y, -3], [a + 3.6, y + 2.2, -3], [a + 0.01, y + 0.01, -3], [0, 0, 1]); });
    },
  },

  jardin: {
    label: "Jardin suspendu", note: "Terrasses plantées et bois clair", floors: 6, bay: 3.6, iron: 0xd9c9a8, metal: { metal: 0, rough: 0.7 },
    color: rgb(0xc99c68), sash: rgb(0x6d4a2b), casing: null, reveal: rgb(0xb98a58), deep: 0.25, entry: { y: 5.85, w: 11, h: 2.0, z: 1.0 },
    open: `if (row < 0.0) return pane(p, vec2(0.0, 2.1), vec2(wide * 0.5 - 0.22, 2.0), 0.04); return pane(p, vec2(0.0, 1.5), vec2(wide * 0.5 - (mod(n + row, 3.0) < 0.5 ? 0.95 : 0.30), 1.42), 0.04);`,
    frame: `${CROSS(0.08, [], "g.x")}`,
    wall: `// Bardage de bois vertical.
      float q = M.x / 0.16, f = fract(q), own = cell(vec2(floor(q), 2.0)), see = 1.0 - smoothstep(0.04, 0.11, px), gap = (1.0 - smoothstep(0.05, 0.16, min(f, 1.0 - f))) * see;
      vec4 vein = texture2D(tNoise, vec2(M.x * 2.6, M.y * 0.16) + own); wall *= mix(1.0, 0.82 + own * 0.36, see) * (1.0 + (vein.g - 0.5) * 0.35 * see); wall *= 1.0 - gap * 0.6; h -= gap * 0.02;`,
    relief(k) {
      const { m } = k, pale = 0xf2ead9;
      const out = (u, j) => 1.15 + 0.75 * Math.sin(u * 0.16 + j * 1.7) + 0.2 * Math.sin(u * 0.41 + j);
      for (let j = 0; j <= k.floors; j++) {
        const y = j === k.floors ? k.H - 0.1 : k.floor(j), step = 1.8, n = Math.round(k.len / step);
        if (k.back) { m.paint(pale).run([[0, 0.14], [0.3, 0.14], [0.3, -0.2], [0, -0.2]], 0, k.len, y); continue; }
        // Une dalle qui ondule, tournée par petites facettes ; la grille et la haie suivent son bord.
        let z0 = 0.3, u0 = 0;
        for (let i = 1; i <= n; i++) {
          const u1 = (i * k.len) / n, z1 = i === n ? 0.3 : out(u1, j), slope = (z0 - z1) / (u1 - u0);
          m.paint(pale).quad([u0, y + 0.12, 0], [u1, y + 0.12, 0], [u1, y + 0.12, z1], [u0, y + 0.12, z0], [0, 1, 0]);
          m.paint(pale).quad([u0, y - 0.22, z0], [u1, y - 0.22, z1], [u1, y + 0.12, z1], [u0, y + 0.12, z0], [slope, 0, 1]);
          m.paint(0xb98a58, 0.62).quad([u0, y - 0.22, 0], [u1, y - 0.22, 0], [u1, y - 0.22, z1], [u0, y - 0.22, z0], [0, -1, 0]);
          if (j < k.floors) {
            const mid = (u0 + u1) / 2, z = (z0 + z1) / 2, q = k.rnd(i, j), a = [z0 - 0.08, z1 - 0.08];
            k.iron("cables").quad([u0, y + 0.12, a[0]], [u1, y + 0.12, a[1]], [u1, y + 1.12, a[1]], [u0, y + 1.12, a[0]], [slope, 0, 1], [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]);
            if (!(j === 0 && isDoor(k, mid, 6.5)) && z > 0.75) {
              // Haies débordantes, et des petits arbres là où la terrasse est profonde.
              m.paint(GREENS[Math.floor(q * 4)]).blob(mid - 0.2, y + 0.5, z - 0.32, 0.6 + q * 0.3, 0.75, i, 1.25), m.paint(GREENS[Math.floor(q * 7) % 4], 1.05).blob(mid + 0.6, y + 0.45, z - 0.2, 0.42 + q * 0.2, 0.9, i + 1);
              if (q > 0.55) m.paint(GREENS[Math.floor(k.rnd(j, i) * 4)], 0.92).blob(mid + 0.4, y - 0.12, z - 0.02, 0.48, 1.3, i);
              if (z > 1.5 && q < 0.42) m.paint(0x7a5a3c).bar(mid - 0.06, mid + 0.06, y + 0.2, y + 1.8, z - 0.8, z - 0.68, { under: false }), m.paint(GREENS[(i + j) % 4], 1.06).blob(mid, y + 2.05, z - 0.74, 0.78, 0.95, i * 2), m.paint(GREENS[(i + j + 1) % 4]).blob(mid + 0.45, y + 1.7, z - 0.5, 0.48, 1, i);
            }
          }
          u0 = u1, z0 = z1;
        }
      }
      if (k.back) return;
      every(k.n + 1, (i) => { const u = Math.min(k.len - 0.3, Math.max(0.3, i * k.wide)); if (!isDoor(k, u)) m.paint(0xb98a58).turned([[0.22, 0], [0.17, 4.85]], u, 0, 0.9, 7); });
      if (!k.street) return;
      doorway(k, { color: 0xb98a58, w: 7, wood: 0x8a6038, out: 0.5 });
      for (const s of [-1, 1]) m.paint(0xe6dcc8).bar(k.mid + s * 5.6 - 0.7, k.mid + s * 5.6 + 0.7, 0, 0.8, 1.2, 2.4), hedge(k, k.mid + s * 5.6 - 0.7, k.mid + s * 5.6 + 0.7, 0.9, 1.8, 0.7, 4, 1.2);
    },
    fine(k) {
      if (!k.back) every(Math.round(k.len / 1.8), (i) => { for (let j = 0; j < k.floors; j++) if (k.rnd(i, j + 60) > 0.55) { const u = (i + 0.5) * 1.8, z = 1.0 + 0.75 * Math.sin(u * 0.16 + j * 1.7); if (z > 0.7 && !(j === 0 && isDoor(k, u, 6.5))) flowers(k, u - 0.8, u + 0.8, k.floor(j) + 0.75, z - 0.05, 0.25, i + j); } });
    },
    crown(k) {
      const { m } = k, y = k.roof;
      if (k.back) return;
      m.paint(0xe6dcc8).bar(-0.5, k.len + 0.5, y, y + 0.55, -0.9, 0.45, { back: true });
      const step = 2.6, n = Math.round(k.len / step);
      every(n, (i) => {
        const u = (i + 0.5) * (k.len / n), q = k.rnd(i, 90), hide = k.street && Math.abs(u - k.mid) < 13;
        m.paint(GREENS[i % 4]).blob(u, y + 0.8, -0.1, 0.85, 0.6, i, 1.5), m.paint(GREENS[(i + 1) % 4], 0.92).blob(u + 0.8, y + 0.3, 0.45, 0.6, 1.1, i);
        if (!hide && q > 0.4) m.paint(0x7a5a3c).turned([[0.12, 0], [0.08, 2.2]], u, y + 0.4, -0.8, 5), m.paint(GREENS[(i + 2) % 4], 1.05).blob(u, y + 3.1, -0.8, 1.25, 0.95, i), m.paint(GREENS[i % 4]).blob(u + 0.7, y + 2.6, -0.4, 0.75, 1, i + 1);
      });
    },
  },

  verre: {
    label: "Verre et laiton", note: "Tour contemporaine, lames dorées", floors: 6, bay: 2.9, iron: 0xb48a45, wash: "vec3(1.0, 0.7, 0.4)",
    color: rgb(0x4a5357), sash: rgb(0x2a3033), casing: null, reveal: rgb(0x2f3639), deep: 0.08, mirror: 0.34, entry: { y: 5.9, w: 11, h: 2.0, z: 0.8 },
    open: `if (row < 0.0) return pane(p, vec2(0.0, 2.35), vec2(wide * 0.5 - 0.05, 2.3), 0.01); return pane(p, vec2(0.0, 1.98), vec2(wide * 0.5 - 0.05, 1.42), 0.01);`,
    frame: `float a = line_(dg + 0.03, 0.03, px); return row < 0.0 ? max(a, line_(g.y - 3.6, 0.04, px)) : max(a, line_(g.y - 1.0, 0.03, px));`,
    wall: `gloss = 0.35; glint = 0.4; wall = mix(wall, ${rgb(0x39464b)}, step(p.y, 0.5) * 0.6);`,
    relief(k) {
      const { m } = k, brass = 0xc2934a, dark = 0x343c40;
      for (let j = 0; j <= k.floors; j++) m.paint(j === k.floors ? brass : dark).run([[0, 0.12], [0.16, 0.12], [0.16, -0.12], [0, -0.12]], 0, k.len, Math.min(k.H - 0.12, k.floor(j)), { mitre: true });
      m.paint(brass).run([[0, 0.5], [0.7, 0.5], [0.7, 0.3], [0, 0.16]], 0, k.len, k.H - 0.5, { mitre: true });
      if (k.back) return;
      // Lames verticales, plus ou moins saillantes : la façade ondule quand on passe devant.
      every(k.n * 2 + 1, (i) => {
        const u = Math.min(k.len - 0.05, Math.max(0.05, (i * k.wide) / 2)), out = 0.42 + 0.34 * Math.sin(i * 0.42), door = isDoor(k, u, 6.2);
        m.paint(brass, 0.82 + 0.22 * ((i * 7) % 5) / 5).bar(u - 0.05, u + 0.05, door ? 8.6 : i % 2 ? k.socle : 0, k.H - 0.4, 0, out);
      });
      if (!k.street) return;
      doorway(k, { color: brass, w: 7, wood: 0x343c40, jamb: 0.25, out: 0.7, h: 4.45 }), canopy(k, 13, 5.1, 3.4, 0x343c40, brass);
      k.glow.bar(k.mid - 6.2, k.mid + 6.2, 4.9, 4.95, 0.3, 3.2);
    },
    crown(k) {
      if (k.back) return;
      const { m } = k, y = k.roof, brass = 0xc2934a, n = Math.round(k.len / 1.3);
      // Écran de lames qui dessine une vague au-dessus du toit.
      every(n + 1, (i) => { const u = (i * k.len) / n, hide = k.street ? THREE.MathUtils.smoothstep(Math.abs(u - k.mid), 13, 20) : 1, h = 0.7 + hide * (1.3 + 1.1 * Math.sin(u * 0.13 + 1)); m.paint(brass, 0.84 + 0.2 * ((i * 7) % 5) / 5).bar(u - 0.06, u + 0.06, y, y + h, -0.1, 0.45, { back: true }); });
      m.paint(0x343c40).bar(-0.5, k.len + 0.5, y, y + 0.25, -0.2, 0.5, { back: true });
    },
  },

  // ---------- mode muslim ----------
  orchidees: {
    label: "Les Orchidées", note: "Rubans blancs, verre sombre et terrasses plantées", floors: 5, bay: 4.4, round: 3.6,
    color: rgb(0xe2ddd2), sash: rgb(0x20262a), casing: null, reveal: rgb(0x3a4246), deep: 0.1, mirror: 0.36, tint: "vec3(0.34, 0.47, 0.58)", entry: { y: 5.98, w: 11, h: 2.0, z: 0.95 },
    // En bas, une vitrine ou un rideau de fer ajouré ; aux angles, toujours du verre. En haut, le verre file d'un bout à l'autre.
    glsl: "float isShut(float n) { return step(vBay.y, 900.0) * step(cell(vec2(n * 1.7 + 3.0, floor(vBay.y + 0.5))), 0.52); }",
    open: `if (row < 0.0) return isShut(n) > 0.5 ? 9.0 : pane(p, vec2(0.0, 2.3), vec2(wide * 0.5 - (vBay.y > 900.0 ? 0.05 : 0.42), 2.15), 0.01);
      return pane(p, vec2(0.0, tall * 0.5 + 0.1), vec2(wide, tall * 0.5 - 0.3), 0.0);`,
    // Panneaux étroits ; un sur deux est coupé en travers, jamais tous à la même hauteur.
    frame: `float w = wide / max(1.0, floor(wide / 1.1 + 0.5)), q = (g.x + wide * 0.5) / w, c = cell(vec2(floor(q) + n * 5.0 + floor(vBay.y + 0.5), row + 2.0));
      float a = line_((0.5 - abs(fract(q) - 0.5)) * w, row < 0.0 ? 0.045 : 0.035, px);
      return max(a, row < 0.0 ? line_(g.y - 3.3, 0.04, px) : step(c, 0.55) * line_(g.y - (c < 0.3 ? 1.75 : 2.6), 0.03, px));`,
    wall: `if (row < 0.0 && isShut(n) > 0.5) {
        float in_ = step(abs(p.x), wide * 0.5 - 0.42) * step(0.12, p.y) * step(p.y, 4.45), slat = abs(fract(p.y * 7.0) - 0.5), see = 1.0 - smoothstep(0.03, 0.09, px);
        vec2 q = fract(vec2(p.x * 9.0 + 0.5 * mod(floor(p.y * 7.0), 2.0), p.y * 7.0)) - 0.5; float holes = step(max(abs(q.x) * 0.8, abs(q.y)), 0.2) * step(0.9, p.y) * step(p.y, 3.7);
        wall = mix(wall, ${rgb(0xb9b4a8)} * (1.0 - see * (0.22 * smoothstep(0.34, 0.5, slat) + 0.5 * holes) - (1.0 - see) * 0.09), in_); gloss = mix(gloss, 0.5, in_);
      }`,
    relief(k) {
      const { m } = k, white = 0xe7e3d9, c = k.cut;
      // Un ruban par étage : il s'épaissit par endroits, et un bras oblique le relie au ruban du dessus.
      const arms = [];
      for (let j = 0; j < k.floors && !k.back; j++) {
        const count = Math.max(1, Math.round((k.len - 2 * c) / 25)), step = (k.len - 2 * c) / count;
        every(count, (i) => {
          const dir = (i * 2 + j) % 3 === 1 ? -1 : 1;
          let u = c + (i + ((0.24 + j * 0.37 + i * 0.13) % 1) * 0.8 + 0.06) * step;
          if (k.street && j === 0 && Math.abs(u - k.mid) < 9) u = k.mid + (u < k.mid ? -10 : 10);
          arms.push({ j, u: Math.min(k.len - c - 2.6, Math.max(c + 2.6, u)), dir });
        });
      }
      for (let j = 0; j <= k.floors; j++) {
        const first = j === 0, last = j === k.floors, y = k.floor(j), bot = y - (first ? 0.5 : last ? 1.0 : 0.34), top = y + (first ? 0.8 : last ? 0.32 : 0.62), out = first ? 1.05 : last ? 1.5 : 0.62;
        const swells = arms.filter((a) => a.j === j && !last && !(first && k.street && Math.abs(a.u - k.mid) < 16)).map((a) => (a.dir > 0 ? [a.u - 6.4, a.u + 0.7] : [a.u - 0.7, a.u + 6.4])).filter(([a, b]) => a > c + 0.2 && b < k.len - c - 0.2);
        ribbon(m.paint(white), k, { bot, top, out, swells, c, seg: k.rich ? 6 : 4 });
      }
      for (const { j, u, dir } of arms) arm(m.paint(white), u, dir * 1.25, k.floor(j) + (j ? 0.5 : 0.7), k.floor(j + 1) - (j + 1 === k.floors ? 0.9 : 0.25), 0.5);
      // Rez-de-chaussée : piliers blancs sur un socle noir.
      every(k.n + 1, (i) => {
        const u = c + i * k.wide;
        if (isDoor(k, u, 5.0)) return;
        m.paint(white, 0.97).bar(u - 0.36, u + 0.36, 0.34, k.socle - 0.45, 0, 0.5, { under: false }), m.paint(0x23282b).bar(u - 0.4, u + 0.4, 0, 0.36, 0, 0.56, { under: false });
      });
      if (k.back) return;
      // Une ligne de lumière sous le premier ruban, et la terrasse plantée au pied des bureaux.
      k.glow.bar(c, k.len - c, k.socle - 0.53, k.socle - 0.5, 0.55, 0.68, { ends: false });
      every(Math.floor((k.len - 2 * c) / 7), (i) => { if (k.rnd(i, 21) < 0.72) { const u = c + 0.6 + i * 7; hedge(k, u, u + 2.4 + k.rnd(i, 22) * 3.2, k.H + 0.3, 0.72, 0.26, i + 9), tuft(k, u + 1 + k.rnd(i, 23) * 2.4, k.H + 0.3, 0.78, 0.75 + k.rnd(i, 24) * 0.45, i); } });
      if (k.street) doorway(k, { color: white, dark: 0x23282b, wood: 0x2b3236, w: 7.4, h: 4.1, out: 0.7, jamb: 0.5 });
    },
    fine(k) {
      if (k.back) return;
      // Quelques fenêtres basculées vers la rue, et les grandes poignées en « S » de l'entrée.
      every(k.n * 4, (i) => every(k.floors, (j) => {
        if (k.rnd(i, j + 50) > 0.07) return;
        const w = k.wide / 4, a = k.cut + i * w + 0.05, b = a + w - 0.1, y = k.floor(j) + 2.65, t = k.floor(j) + 3.68;
        for (const [n, hex] of [[1, 0x46565f], [-1, 0x262d31]]) k.m.paint(hex).quad([a, t, 0.04], [b, t, 0.04], [b, y + 0.06, 0.42], [a, y + 0.06, 0.42], [0, n * 0.4, n]);
      }));
      if (k.street) every(4, (i) => { const u = k.mid - 2.62 + i * 1.75; k.m.paint(0xcfd3d2).arc(u, 1.95, 0.27, 0.34, 0.24, 0.3, { a0: 0.2, a1: 4.71, n: 8 }).arc(u, 1.34, 0.27, 0.34, 0.24, 0.3, { a0: -2.94, a1: 1.57, n: 8 }); });
    },
    crown(k) {
      const { m } = k, white = 0xe7e3d9, y = k.roof, c = 2.2, seg = k.rich ? 6 : 4, side = k.side.name;
      ribbon(m.paint(white), k, { bot: y - 0.35, top: y + 0.75, out: 1.8, c, seg, inner: -0.7 });
      if (k.back || k.len < 40 && k.street) return;
      // Au-dessus des angles sur la rue, le ruban se soulève et abrite un salon vitré.
      const up = 2.75, wings = { rue: [[c, k.mid - 21, 0, 1], [k.mid + 21, k.len - c, 1, 0]], droite: [[c, Math.min(12, k.len * 0.4), 0, 1]], gauche: [[Math.max(k.len - 12, k.len * 0.6), k.len - c, 1, 0]] }[side];
      for (const [a, b, rise, fall] of wings) {
        const at = [], lift = (u, t) => at.push({ u, bot: y + 0.45 + t * up, top: y + 1.05 + t * up + Math.sin(t * Math.PI) * 0.12, out: 1.5 - (1 - t) * 0.2 }), ease = [0, 0.12, 0.5, 0.88, 1];
        if (rise) ease.forEach((t, i) => lift(a - 4 + i, t));
        else lift(a, 1);
        if (fall) ease.toReversed().forEach((t, i) => lift(b + i, t));
        else lift(b, 1);
        ribbon(m.paint(white), k, { at, c, seg, inner: -0.9, turn: !fall });
        const l = rise ? a + 0.6 : a, r = fall ? b - 0.6 : b;
        k.glow.paint(PANE).quad([l, y + 0.7, 0.1], [r, y + 0.7, 0.1], [r, y + up + 0.5, 0.1], [l, y + up + 0.5, 0.1], [0, 0, 1]).paint(LAMP);
        const n = Math.max(2, Math.round((r - l) / 1.3));
        every(n + 1, (i) => { const u = l + (i * (r - l)) / n; m.paint(0x20262a).bar(u - 0.04, u + 0.04, y + 0.7, y + up + 0.5, 0.08, 0.18, { under: false }); });
        hedge(k, l + 0.5, r - 0.5, y + 0.7, 1.05, 0.3, 4), every(3, (i) => tuft(k, l + 1 + i * 2.6, y + 0.72, 1.1, 0.9, i));
      }
    },
  },
  medina: {
    label: "Arcades de la médina", note: "Enduit sable, tuiles vertes et moucharabiehs", floors: 6, bay: 3.6, iron: 0x8a5a32, metal: { metal: 0, rough: 0.7 }, glow: 0xffb45e, wash: "vec3(1.6, 1.08, 0.62)",
    color: rgb(0xdcc79c), sash: rgb(0x6b4526), casing: ["0.16", rgb(0xf0e4c8)], reveal: rgb(0xe2cfa8), deep: 0.42, entry: { y: 6.0, w: 10, h: 1.9, z: 0.9 },
    open: "if (row < 0.0) return shoe(p, 0.0, 2.55, 1.15, 1.32); float b = step(mod(n * 2.0 + row, 5.0), 0.5); return b > 0.5 ? shoe(p, 0.35, 1.95, 0.78, 0.92) : min(shoe(vec2(abs(p.x) - 0.72, p.y), 0.75, 2.0, 0.42, 0.52), 9.0);",
    frame: "float a = line_(dg + 0.045, 0.045, px); if (g.y > 1.95 && row > -0.5 || g.y > 2.6) { float k = khatam(g, 0.36); a = max(a, 1.0 - smoothstep(0.022 - px * 0.5, 0.022 + px * 0.5, k)); } return max(a, line_(row < 0.0 ? abs(g.x) - 0.4 : abs(g.x) - 0.72, 0.03, px));",
    wall: `float see = 1.0 - smoothstep(0.05, 0.16, px);
      // Bandeau de zellige sous chaque corniche, et soubassement carrelé.
      float strip = row < 0.0 ? step(p.y, 1.15) * step(0.12, p.y) : step(tall - 0.62, p.y) * step(p.y, tall - 0.2);
      if (strip > 0.5) { float s = row < 0.0 ? 0.52 : 0.42, k = khatam(vec2(M.x, p.y - (row < 0.0 ? 0.12 : tall - 0.62)), s), own = cell(floor(vec2(M.x, p.y) / s)); vec2 q = abs(fract(vec2(M.x, p.y - (row < 0.0 ? 0.12 : tall - 0.62)) / s) - 0.5) * s;
        float star = min(max(q.x, q.y), (q.x + q.y) * 0.7071) - s * 0.27; vec3 z = star < 0.0 ? mix(${rgb(0x1f6a52)}, ${rgb(0x2d6f8e)}, step(0.5, own)) : ${rgb(0xf3ead2)}; z = mix(z, ${rgb(0xd9a441)}, step(length(q), s * 0.10)); z = mix(z, ${rgb(0x14392f)}, 1.0 - smoothstep(0.012, 0.012 + px, k)); wall = mix(${rgb(0x7d9f86)}, z, see); gloss = 0.35; }`,
    relief(k) {
      const { m } = k, cap = 0xecddbb, green = 0x2f7257, wood = 0x8a5a32;
      m.paint(cap).run(BAND, 0, k.len, k.socle - 0.1, { mitre: true });
      // Petits auvents de tuiles vernissées tous les deux étages, et sous la terrasse.
      for (const j of [2, 4]) m.paint(cap).run([[0, 0.05], [0.3, 0.05], [0.2, -0.16], [0, -0.2]], 0, k.len, k.floor(j) - 0.02, { mitre: true });
      m.paint(green).run([[0, 0.7], [0.12, 0.7], [0.95, 0.18], [0.95, 0.1], [0, 0.1]], 0, k.len, k.H - 0.62, { mitre: true });
      m.paint(cap).run([[0, 0.1], [0.62, 0.1], [0.5, -0.12], [0.2, -0.3], [0, -0.34]], 0, k.len, k.H - 0.62, { mitre: true });
      if (k.back) return;
      every(k.n, (i) => {
        const u = k.bay(i);
        for (let j = 0; j < k.floors; j++) {
          if ((i * 2 + j) % 5 !== 0) continue;
          if (j === 0 && isDoor(k, u, 7)) continue;
          j % 2 ? oriel(k, u, k.floor(j) + 0.2, 2.1, wood, green) : balcony(k, u - 1.05, u + 1.05, k.floor(j) + 0.3, 0.6, "etoiles", cap, { rail: wood, brackets: 2 });
        }
        if (!isDoor(k, u + k.wide / 2)) lantern(k, u + k.wide / 2, 3.0, 0.4, 0x5d3f25), m.paint(0x5d3f25).bar(u + k.wide / 2 - 0.03, u + k.wide / 2 + 0.03, 3.7, 3.76, 0, 0.44);
      });
      if (k.street) portal(k, { color: cap, tile: 0x1f6a52, wood, roof: green });
    },
    fine(k) {
      // Abouts des tuiles.
      if (!k.back) every(Math.round(k.len / 0.42), (i) => k.m.paint(0x3b8467).quad([i * 0.42 + 0.04, k.H + 0.09, 0.14], [i * 0.42 + 0.2, k.H + 0.09, 0.14], [i * 0.42 + 0.2, k.H - 0.41, 0.98], [i * 0.42 + 0.04, k.H - 0.41, 0.98], [0, 1, 1]));
    },
    crown(k) { merlons(k, 0xecddbb, 0x2f7257); },
  },

  andalou: {
    label: "Palais andalou", note: "Stuc blanc ciselé, arcs festonnés", floors: 5, bay: 4.4, iron: 0x9a6a3e, metal: { metal: 0, rough: 0.7 }, glow: 0xffb45e, wash: "vec3(1.6, 1.08, 0.62)",
    color: rgb(0xdccfb4), sash: rgb(0x7a4f2c), casing: ["0.12", rgb(0xeadfc8)], reveal: rgb(0xefe2c8), deep: 0.5, entry: { y: 6.1, w: 10, h: 1.9, z: 0.9 },
    // Arc à festons : le rayon ondule autour du centre.
    glsl: "float lobes(vec2 p, float y0, float y1, float w) { vec2 q = p - vec2(0.0, y1); float a = atan(q.x, q.y); return q.y > 0.0 ? length(q) - w * (0.90 + 0.12 * abs(cos(a * 4.5))) : max(abs(p.x) - w * 0.92, y0 - p.y); }",
    open: "if (row < 0.0) return lobes(p, 0.0, 2.5, 1.5); if (row > FLOORS - 1.5) return shoe(vec2(abs(abs(p.x) - 0.78) - 0.0, p.y), 0.8, 2.1, 0.30, 0.38); return lobes(vec2(abs(p.x) - 0.80, p.y), 0.45, 2.05, 0.66);",
    frame: "float a = line_(dg + 0.04, 0.04, px); if (g.y > (row < 0.0 ? 2.4 : 2.0)) { float k = khatam(g, 0.34); a = max(a, 1.0 - smoothstep(0.02 - px * 0.5, 0.02 + px * 0.5, k)); } return a;",
    wall: `float see = 1.0 - smoothstep(0.05, 0.18, px);
      if (row < 0.0 && p.y < 1.3) { float s = 0.46; vec2 c = vec2(M.x, p.y); float k = khatam(c, s), own = cell(floor(c / s)); vec2 q = abs(fract(c / s) - 0.5) * s; float star = min(max(q.x, q.y), (q.x + q.y) * 0.7071) - s * 0.27;
        vec3 z = star < 0.0 ? mix(${rgb(0x245f8c)}, mix(${rgb(0x1f6a52)}, ${rgb(0xb4552f)}, step(0.8, own)), step(0.45, own)) : ${rgb(0xf7f0de)}; z = mix(z, ${rgb(0x1b2f3a)}, 1.0 - smoothstep(0.011, 0.011 + px, k)); wall = mix(${rgb(0x8a9a94)}, z, see); gloss = 0.3; }
      else {
        // Panneau de sebka (losanges entrelacés) au-dessus des arcs, creusé dans le stuc.
        float box = max(abs(p.x) - (wide * 0.5 - 0.35), abs(p.y - (row < 0.0 ? 4.15 : 3.35)) - (row < 0.0 ? 0.38 : 0.52)); vec2 q = vec2(p.x * 2.4 + 0.5, p.y * 1.7); float w1 = abs(fract(q.x + q.y + 0.06 * sin(q.y * 12.0)) - 0.5), w2 = abs(fract(q.x - q.y + 0.06 * sin(q.y * 12.0)) - 0.5), net = 1.0 - smoothstep(0.08, 0.14 + px, min(w1, w2));
        float on = step(box, 0.0); wall = mix(wall, mix(${rgb(0xd9bd8a)}, wall, mix(0.6, net, see)), on); h += on * (net - 1.0) * 0.045; float rim = line_(box - 0.05, 0.04, px); wall = mix(wall, ${rgb(0xc9a24f)}, rim * 0.8);
      }`,
    relief(k) {
      const { m } = k, white = 0xeadfc8, green = 0x2f7257, wood = 0x8a5a32;
      m.paint(white).run(BAND, 0, k.len, k.socle - 0.1, { mitre: true });
      for (let j = 1; j < k.floors; j++) m.paint(white).run([[0, 0.12], [0.16, 0.12], [0.16, -0.04], [0, -0.1]], 0, k.len, k.floor(j), { mitre: true });
      // Avant-toit de tuiles, porté par des corbeaux de cèdre.
      m.paint(green).run([[0, 0.95], [0.1, 0.95], [1.35, 0.25], [1.35, 0.15], [0, 0.15]], 0, k.len, k.H - 0.85, { mitre: true });
      m.paint(wood).run([[0, 0.15], [1.2, 0.15], [1.2, 0.0], [0, 0.0]], 0, k.len, k.H - 0.85, { mitre: true });
      if (k.back) return;
      every(Math.round(k.len / 1.1), (i) => m.paint(wood).run([[0, 0], [1.05, 0], [0.95, -0.2], [0.4, -0.36], [0, -0.5]], i * 1.1 + 0.45, i * 1.1 + 0.62, k.H - 0.86));
      every(k.n, (i) => {
        const u = k.bay(i), last = k.floors - 1;
        for (let j = 0; j < last; j++) {
          // Colonnettes jumelles entre les deux arcs, et de chaque côté.
          if (j === 0 && isDoor(k, u, 7)) continue;
          for (const du of [-1.52, 0, 1.52]) m.paint(white).turned([[0.13, 0], [0.13, 0.14], [0.075, 0.2], [0.075, 1.45], [0.15, 1.6], [0.17, 1.8]], u + du, k.floor(j) + 0.42, 0.1, 7);
          if ((i + j) % 3 === 1) balcony(k, u - 1.75, u + 1.75, k.floor(j) + 0.36, 0.75, "etoiles", white, { rail: wood, brackets: 3 });
          else m.paint(white).bar(u - 1.75, u + 1.75, k.floor(j) + 0.28, k.floor(j) + 0.42, 0, 0.26);
        }
        if (!isDoor(k, u + k.wide / 2)) m.paint(white).turned([[0.3, 0], [0.3, 0.3], [0.2, 0.42], [0.19, 2.3], [0.3, 2.55], [0.36, 2.9]], u + k.wide / 2, 0, 0.2, 9), lantern(k, u, 4.0, 0.7, 0x7a5a2c, 0.22);
      });
      if (k.street) portal(k, { color: white, tile: 0x245f8c, wood, roof: green });
    },
    fine(k) { if (!k.back) every(Math.round(k.len / 0.45), (i) => k.m.paint(0x3b8467).quad([i * 0.45 + 0.05, k.H + 0.1, 0.12], [i * 0.45 + 0.22, k.H + 0.1, 0.12], [i * 0.45 + 0.22, k.H - 0.58, 1.38], [i * 0.45 + 0.05, k.H - 0.58, 1.38], [0, 1, 1])); },
    crown(k) { merlons(k, 0xeadfc8, 0x245f8c, true); },
  },

  kasbah: {
    label: "Kasbah", note: "Terre ocre, frises de brique et tours d’angle", floors: 6, bay: 3.9, iron: 0x5d3f25, metal: { metal: 0.1, rough: 0.7 }, glow: 0xffa64d, wash: "vec3(1.0, 0.55, 0.25)",
    color: rgb(0xc98a5e), sash: rgb(0x5d3f25), casing: ["0.20", rgb(0xf0e0c4)], reveal: rgb(0xb87a50), deep: 0.6, entry: { y: 6.2, w: 10, h: 1.9, z: 0.9 },
    open: "if (row < 0.0) return point_(p, 0.0, 2.2, 0.95, 0.5); if (mod(n + row, 2.0) > 0.5) return pane(p, vec2(0.0, 1.75), vec2(0.42, 0.72), 0.02); return point_(p, 0.7, 1.85, 0.52, 0.25);",
    frame: "float a = line_(dg + 0.05, 0.05, px); a = max(a, line_((fract(g.x / 0.24 + 0.5) - 0.5) * 0.24, 0.018, px)); return max(a, line_((fract(g.y / 0.36) - 0.5) * 0.36, 0.016, px));",
    wall: `float lift = fract(M.y / 0.85), see = 1.0 - smoothstep(0.05, 0.2, px); vec4 straw = texture2D(tNoise, M * vec2(0.9, 2.2));
      // Banchées de pisé, puis les frises de brique des deux derniers étages.
      wall *= 0.90 + 0.18 * cell(vec2(floor(M.y / 0.85), 4.0)) + (straw.b - 0.5) * 0.22 * see + (slow.g - 0.5) * 0.26; wall *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.05, min(lift, 1.0 - lift))) * see; h += straw.g * 0.03;
      if (row > FLOORS - 2.5 && d > 0.24) { vec2 c = vec2(M.x / 0.98, p.y / 0.875); vec2 q = abs(fract(c) - 0.5); float dia = q.x + q.y, step_ = floor(dia * 8.0) / 8.0, cut = step(0.24, step_) * step(step_, 0.40) + step(step_, 0.13); float b = row > FLOORS - 1.5 ? cut : step(0.5, fract(M.x / 0.49 + 0.5 * floor(p.y / 0.4375))) * step(tall - 0.875, p.y); wall *= 1.0 - 0.34 * mix(0.4, b, see); h -= b * 0.07; }`,
    relief(k) {
      const { m } = k, earth = 0xc98a5e, pale = 0xe6b98c, wood = 0x6b4526;
      m.paint(earth, 1.05).run([[0, 0.5], [0.16, 0.5], [0.34, 0], [0, 0]], 0, k.len, 0, { mitre: true });
      m.paint(pale).run([[0, 0.3], [0.2, 0.3], [0.2, 0], [0, 0]], 0, k.len, k.floor(k.floors - 2) - 0.15, { mitre: true });
      m.paint(pale).run([[0, 0.5], [0.45, 0.5], [0.45, 0.26], [0.22, 0.1], [0, 0]], 0, k.len, k.H - 0.5, { mitre: true });
      // Tours d'angle, plus étroites en haut.
      if (!k.back) for (const [a, b] of [[-0.7, 5.2], [k.len - 5.2, k.len + 0.7]]) {
        const t = 0.45, z0 = 1.5, z1 = 0.95, y1 = k.H + 0.02;
        m.paint(earth).quad([a - 0.1, 0, z0], [b + 0.1, 0, z0], [b - t, y1, z1], [a + t, y1, z1], [0, 0.03, 1]), m.quad([a - 0.1, 0, 0], [a - 0.1, 0, z0], [a + t, y1, z1], [a + t, y1, 0], [-1, 0, 0]), m.quad([b + 0.1, 0, z0], [b + 0.1, 0, 0], [b - t, y1, 0], [b - t, y1, z1], [1, 0, 0]);
        m.quad([a + t, y1, z1], [b - t, y1, z1], [b - t, y1, 0], [a + t, y1, 0], [0, 1, 0]);
        // Losanges de brique et meurtrières.
        const c = (a + b) / 2, at = (y) => z0 + ((z1 - z0) * y) / y1 + 0.03;
        for (const y of [20.4, 22.6]) every(3, (i) => { const u = c + (i - 1) * 1.35; m.paint(0x9c6440).quad([u - 0.5, y, at(y)], [u, y - 0.75, at(y - 0.75)], [u + 0.5, y, at(y)], [u, y + 0.75, at(y + 0.75)], [0, 0, 1]); });
        for (const y of [7.5, 11, 14.5]) m.paint(0x3a2416).quad([c - 0.22, y, at(y)], [c + 0.22, y, at(y)], [c + 0.22, y + 1.5, at(y + 1.5)], [c - 0.22, y + 1.5, at(y + 1.5)], [0, 0, 1]), m.paint(0xf0e0c4).bar(c - 0.42, c + 0.42, y + 1.5, y + 1.68, at(y) - 0.12, at(y) + 0.08), m.bar(c - 0.42, c + 0.42, y - 0.16, y, at(y) - 0.12, at(y) + 0.1);
        for (const y of [17.6]) m.paint(pale).bar(a + 0.1, b - 0.1, y, y + 0.28, 0, at(y) + 0.14);
      }
      if (k.back) return;
      // Bouts de poutres et auvents de roseau.
      every(Math.round(k.len / 1.3), (i) => { for (const j of [1, 3]) m.paint(wood).bar(i * 1.3 + 0.5, i * 1.3 + 0.68, k.floor(j) - 0.12, k.floor(j) + 0.06, 0, 0.6); });
      every(k.n, (i) => {
        const u = k.bay(i);
        if (u < 5.6 || u > k.len - 5.6) return;
        if (i % 3 === 1 && !isDoor(k, u, 7)) balcony(k, u - 1.2, u + 1.2, k.floor(2) + 0.3, 0.8, "etoiles", wood, { rail: wood, brackets: 2 });
        if (!isDoor(k, u + k.wide / 2)) lantern(k, u + k.wide / 2, 2.8, 0.42, 0x3a2416), m.paint(0x3a2416).bar(u + k.wide / 2 - 0.03, u + k.wide / 2 + 0.03, 3.5, 3.56, 0, 0.45);
      });
      if (k.street) portal(k, { color: pale, tile: 0xb4552f, wood, roof: wood });
    },
    crown(k) {
      merlons(k, 0xd79c6e, 0xc98a5e, true);
      if (k.back) return;
      for (const [a, b] of [[-0.4, 4.9], [k.len - 4.9, k.len + 0.4]]) {
        const { m } = k, y = k.H, top = k.roof + 2.2;
        m.paint(0xc98a5e).bar(a, b, y, top, -4.6, 0.98, { back: true }), m.paint(0xe6b98c).bar(a - 0.1, b + 0.1, top - 0.75, top - 0.5, -4.7, 1.08, { back: true });
        for (const du of [0.35, 1.8, 3.25, 4.7]) for (const z of [-4.3, 0.62]) m.paint(0xd79c6e).bar(a + du - 0.35, a + du + 0.35, top, top + 0.6, z - 0.35, z + 0.35, { back: true }).bar(a + du - 0.18, a + du + 0.18, top + 0.6, top + 1.05, z - 0.25, z + 0.25, { back: true });
      }
    },
  },

  etoiles: {
    label: "Dentelle d’étoiles", note: "Pierre claire et résille contemporaine", floors: 6, bay: 3.5, iron: 0xb08a4e, metal: { metal: 0.45, rough: 0.45 }, glow: 0xffb45e, wash: "vec3(1.0, 0.72, 0.42)",
    color: rgb(0xd9ccb0), sash: rgb(0x4a4034), casing: null, reveal: rgb(0xd9ccb0), deep: 0.2, mirror: 0.16, entry: { y: 6.0, w: 11, h: 2.0, z: 0.8 },
    open: "if (row < 0.0) return point_(p, 0.0, 2.7, wide * 0.5 - 0.38, 0.9); return pane(p, vec2(0.0, 1.75), vec2(wide * 0.5 - 0.16, 1.52), 0.02);",
    frame: "float a = line_(dg + 0.035, 0.035, px); return max(a, line_(g.x, 0.03, px));",
    wall: `float own, j = courses(M, vec2(1.75, 0.875), 0.010, thin, own); wall *= 0.95 + own * 0.10; wall *= 1.0 - j * 0.3; h -= j * 0.012; if (row < 0.0 && p.y < 0.9) { wall = mix(${rgb(0x1f6a52)} * (0.8 + own * 0.4), ${rgb(0xc9a24f)}, j * 0.5); gloss = 0.35; }`,
    relief(k) {
      const { m } = k, stone = 0xe8dcc1, bronze = 0xb08a4e;
      m.paint(stone).run([[0, 0.3], [0.7, 0.3], [0.7, 0], [0, 0]], 0, k.len, k.socle - 0.1, { mitre: true });
      m.paint(stone).run([[0, 0.7], [0.9, 0.7], [0.9, 0.4], [0.6, 0.1], [0, 0.1]], 0, k.len, k.H - 0.7, { mitre: true });
      for (let j = 1; j < k.floors; j++) m.paint(stone, 0.96).run([[0, 0.1], [0.3, 0.1], [0.3, -0.1], [0, -0.1]], 0, k.len, k.floor(j), { mitre: true });
      if (k.back) return;
      // Résille : de grands panneaux décalés devant les fenêtres, avec des vides en escalier.
      const lace = k.iron("grandes"), z = 0.62, w = k.wide;
      every(k.n, (i) => {
        const u = k.bay(i), a = u - w / 2, b = u + w / 2;
        for (let j = 0; j < k.floors; j++) {
          if ((i + j * 2) % 6 < 2 || (j === 0 && isDoor(k, u, 7))) continue;
          const y0 = k.floor(j) + (j ? 0 : 0.25), y1 = Math.min(k.H - 0.6, k.floor(j + 1));
          lace.quad([a, y0, z], [b, y0, z], [b, y1, z], [a, y1, z], [0, 0, 1], [[a, y0], [b, y0], [b, y1], [a, y1]]);
          const open = (n, r) => n < 0 || n >= k.n || (n + r * 2) % 6 < 2;
          for (const [edge, n] of [[a, i - 1], [b, i + 1]]) if (open(n, j)) m.paint(bronze).bar(edge - 0.05, edge + 0.05, y0, y1, z - 0.07, z + 0.05, { back: true });
          if (j === k.floors - 1 || open(i, j + 1)) m.paint(bronze).bar(a, b, y1 - 0.08, y1, z - 0.07, z + 0.05, { back: true });
          if (!j || open(i, j - 1)) m.paint(bronze).bar(a, b, y0, y0 + 0.08, z - 0.07, z + 0.05, { back: true });
        }
        if (!isDoor(k, a)) pilaster(k, a < 0.4 ? 0.4 : a, 0.55, 0, k.socle - 0.12, 0.32, stone);
        for (let j = 1; j < k.floors; j++) if ((i + j * 2) % 6 === 0) balcony(k, a + 0.1, a + w * 2 - 0.1 > k.len ? b - 0.1 : a + w * 2 - 0.1, k.floor(j) + 0.1, 1.0, "etoiles", stone, { rail: bronze });
      });
      if (k.street) portal(k, { color: stone, tile: 0x1f6a52, wood: 0x6b4526, roof: bronze });
    },
    fine(k) {
      if (!k.back) every(k.n, (i) => { for (let j = 1; j < k.floors; j++) if ((i + j * 2) % 6 === 0) { const u = k.bay(i) + 0.4; k.m.paint(0x1f6a52).turned([[0.2, 0], [0.32, 0.5]], u, k.floor(j) + 0.12, 0.5, 7), hedge(k, u - 0.3, u + 0.3, k.floor(j) + 0.6, 0.5, 0.42, i + j, 1.3); } });
    },
    crown(k) {
      if (k.back) return;
      const { m } = k, y = k.roof, half = k.street ? 13.5 : 0, lace = k.iron("grandes");
      m.paint(0xe8dcc1).bar(-0.5, k.len + 0.5, y, y + 0.45, -0.1, 0.5, { back: true });
      for (const [a, b] of half ? [[0, k.mid - half], [k.mid + half, k.len]] : [[0, k.len]]) lace.quad([a, y + 0.45, 0.2], [b, y + 0.45, 0.2], [b, y + 2.77, 0.2], [a, y + 2.77, 0.2], [0, 0, 1], [[a, 0], [b, 0], [b, 2.32], [a, 2.32]]), m.paint(0xb08a4e).bar(a, b, y + 2.74, y + 2.86, 0.13, 0.27, { back: true });
    },
  },
};

/** Moucharabieh : avancée de bois ajouré, sous un petit toit de tuiles. */
function oriel(k, u, y, w, wood, roof) {
  const { m } = k, d = 0.95, h = 2.6, a = u - w / 2, b = u + w / 2, f = k.iron("etoiles");
  m.paint(0x4a2f1a).bar(a + 0.08, b - 0.08, y + 0.1, y + h, 0, d - 0.12);
  m.paint(wood).run([[0, 0.12], [d + 0.08, 0.12], [d + 0.08, -0.05], [d * 0.6, -0.3], [0, -0.62]], a - 0.06, b + 0.06, y);
  for (const [y0, y1] of [[y + 0.95, y + 1.07], [y + h - 0.12, y + h]]) m.paint(wood).bar(a - 0.04, b + 0.04, y0, y1, 0, d + 0.04);
  for (const s of [a, b - 0.1]) m.paint(wood).bar(s, s + 0.1, y + 0.1, y + h, 0, d);
  f.quad([a, y + 0.1, d - 0.03], [b, y + 0.1, d - 0.03], [b, y + h, d - 0.03], [a, y + h, d - 0.03], [0, 0, 1], [[0, 0], [w, 0], [w, h], [0, h]]);
  for (const [s, n] of [[a + 0.02, -1], [b - 0.02, 1]]) f.quad([s, y + 0.1, 0], [s, y + 0.1, d], [s, y + h, d], [s, y + h, 0], [n, 0, 0], [[0, 0], [d, 0], [d, h], [0, h]]);
  m.paint(roof).run([[0, 0.62], [0.1, 0.62], [d + 0.3, 0.1], [d + 0.3, 0], [0, 0]], a - 0.2, b + 0.2, y + h);
}
/** Grande porte à arc outrepassé, encadrée de zellige, avec son auvent. */
function portal(k, { color, tile, wood, roof }) {
  const { m } = k, u = k.mid, w = 4.6, r = 1.75, cy = 2.5, z = 0.75, a = u - w, b = u + w, top = 5.0;
  // Le mur du portail, percé : montants, puis l'arc rempli par bandes.
  m.paint(color).bar(a, u - r, 0, top, 0, z).bar(u + r, b, 0, top, 0, z);
  every(12, (i) => {
    const p = (q) => { const t = Math.PI * (1 - q / 12); return [u + Math.cos(t) * r, cy + Math.sin(t) * r]; }, [x0, y0] = p(i), [x1, y1] = p(i + 1);
    m.paint(color).quad([x0, y0, z], [x1, y1, z], [x1, top, z], [x0, top, z], [0, 0, 1]), m.paint(color, 0.7).quad([x0, y0, 0], [x0, y0, z], [x1, y1, z], [x1, y1, 0], [u - x0, cy - y0, 0]);
  });
  m.paint(color).quad([u - r, top, 0], [u + r, top, 0], [u + r, top, z], [u - r, top, z], [0, 1, 0]);
  m.paint(tile).arc(u, cy, r, r + 0.3, z, z + 0.08, { n: 14 }), m.paint(0xc9a24f).arc(u, cy, r + 0.3, r + 0.4, z, z + 0.12, { n: 14 });
  for (const s of [-1, 1]) {
    const x = u + s * (w + r + 0.4) / 2, q = (w - r - 1.1) / 2;
    m.paint(tile).bar(x - q, x + q, 0.2, 1.5, z, z + 0.05), m.paint(0xc9a24f).bar(x - q - 0.08, x + q + 0.08, 1.5, 1.6, z, z + 0.08), m.paint(tile, 1.2).bar(x - q, x + q, 1.9, 4.2, z, z + 0.04);
    k.iron("etoiles").quad([x - q, 1.9, z + 0.07], [x + q, 1.9, z + 0.07], [x + q, 4.2, z + 0.07], [x - q, 4.2, z + 0.07], [0, 0, 1], [[0, 0], [q * 2, 0], [q * 2, 2.3], [0, 2.3]]);
    lantern(k, u + s * (w + 0.55), 3.0, 0.7, 0x5d3f25, 0.26);
  }
  // Vantaux cloutés et lumière au-dessus.
  m.paint(wood).bar(u - r, u + r, 0, 2.7, 0.1, 0.25), m.paint(wood, 0.5).bar(u - 0.03, u + 0.03, 0, 2.7, 0.25, 0.27);
  k.glow.paint(PANE).quad([u - r, 2.7, 0.14], [u + r, 2.7, 0.14], [u + r * 0.72, 4.0, 0.14], [u - r * 0.72, 4.0, 0.14], [0, 0, 1]).paint(LAMP), k.iron("etoiles").quad([u - r, 2.7, 0.2], [u + r, 2.7, 0.2], [u + r * 0.72, 4.0, 0.2], [u - r * 0.72, 4.0, 0.2], [0, 0, 1], [[0, 0], [2 * r, 0], [1.72 * r, 1.3], [0.28 * r, 1.3]]);
  every(4, (j) => every(6, (i) => m.paint(0xc9a24f).bar(u - 1.5 + i * 0.6 - 0.04, u - 1.5 + i * 0.6 + 0.04, 0.4 + j * 0.62, 0.48 + j * 0.62, 0.25, 0.29, { under: false })));
  m.paint(roof).run([[0, 0.75], [0.15, 0.75], [z + 1.0, 0.15], [z + 1.0, 0.02], [0, 0.02]], a - 0.4, b + 0.4, top);
  m.paint(wood).run([[0, 0], [z + 0.85, 0], [z + 0.85, -0.12], [0, -0.12]], a - 0.3, b + 0.3, top + 0.02);
}
/** Merlons à degrés en bordure de toit. */
function merlons(k, color, base, tall = false) {
  if (k.back) return;
  const { m } = k, y = k.roof, step = 1.45, n = Math.round(k.len / step);
  m.paint(base).bar(-0.5, k.len + 0.5, y, y + 0.35, 0.0, 0.5, { back: true }), m.paint(color).bar(-0.5, k.len + 0.5, y + 0.35, y + 0.6, 0.05, 0.45, { back: true });
  every(n, (i) => {
    const u = ((i + 0.5) * k.len) / n;
    if (k.street && Math.abs(u - k.mid) < 12.6) return;
    m.paint(color).bar(u - 0.46, u + 0.46, y + 0.6, y + 0.95, 0.08, 0.42, { back: true }), m.bar(u - 0.28, u + 0.28, y + 0.95, y + (tall ? 1.45 : 1.3), 0.08, 0.42, { back: true });
    if (tall) m.bar(u - 0.12, u + 0.12, y + 1.45, y + 1.75, 0.08, 0.42, { back: true });
  });
}

/** Styles d'un mode, dans l'ordre où on les propose. */
export const stylesOf = (muslim) => FACADES[muslim ? "muslim" : "normal"].map((id) => ({ id, label: STYLES[id].label, note: STYLES[id].note }));
