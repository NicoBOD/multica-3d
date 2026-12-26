// Atelier du maçon : pose directement des faces dans une seule forme, au lieu d'assembler des centaines d'objets.
// Une corniche entière coûte une douzaine de triangles, et toute une façade ne fait qu'un appel de dessin.
//
// Chaque côté du bâtiment a son repère : u le long du mur (de gauche à droite, vu de la rue), y la hauteur, z la saillie.
import * as THREE from "three";

const tone = new THREE.Color();
/** Repères des quatre côtés d'un bâtiment de W × D, posé en (0, 0). */
export const sidesOf = (W, D) => [
  { name: "rue", len: W, o: [0, D], u: [1, 0], n: [0, 1] },
  { name: "droite", len: D, o: [W, D], u: [0, -1], n: [1, 0] },
  { name: "arriere", len: W, o: [W, 0], u: [-1, 0], n: [0, -1] },
  { name: "gauche", len: D, o: [0, 0], u: [0, 1], n: [-1, 0] },
];

/**
 * Forme que l'on remplit face par face. uv = garder des coordonnées d'image (grilles) au lieu de couleurs ;
 * coarse = objets ronds à moins de facettes (qualités légères) ; blank = [u, v] : la forme garde à la fois ses
 * couleurs et des coordonnées d'image, et une face sans image prend ce point (blanc) de l'image.
 */
export function createMason({ uv = false, coarse = false, blank = null } = {}) {
  const pos = [], nor = [], extra = [], idx = [], pins = [];
  let side = sidesOf(1, 1)[0], color = [1, 1, 1], shade = 1;
  const at = (u, y, z) => [side.o[0] + side.u[0] * u + side.n[0] * z, y, side.o[1] + side.u[1] * u + side.n[1] * z];
  const turn = (u, y, z) => [side.u[0] * u + side.n[0] * z, y, side.u[1] * u + side.n[1] * z];
  function vertex(p, n, a, b) {
    pos.push(...at(...p)), nor.push(...turn(...n));
    if (blank) pins.push(a, b);
    uv ? extra.push(a, b) : extra.push(color[0] * shade, color[1] * shade, color[2] * shade);
    return pos.length / 3 - 1;
  }
  /** Face à quatre coins, tournée du côté de n. uvs = coordonnées des coins. ns = normale propre à chaque coin. */
  function quad(a, b, c, d, n, uvs = null, ns = null) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const x = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], flip = x[0] * n[0] + x[1] * n[1] + x[2] * n[2] < 0;
    const [i, j, k, l] = [a, b, c, d].map((p, q) => vertex(p, ns?.[q] ?? n, uvs?.[q][0] ?? blank?.[0] ?? p[0], uvs?.[q][1] ?? blank?.[1] ?? p[1]));
    flip ? idx.push(i, k, j, i, l, k) : idx.push(i, j, k, i, k, l);
  }
  const m = {
    /** Change de côté, de couleur (0xrrggbb) ou d'éclairement. */
    on(s) { return (side = s), m; },
    paint(hex, k = 1) { return tone.setHex(hex), (color = [tone.r * k, tone.g * k, tone.b * k]), m; },
    get triangles() { return idx.length / 3; },
    quad(...a) { return quad(...a), m; },
    /** Bloc de u0 à u1, y0 à y1, z0 à z1. La face contre le mur n'existe pas ; le dessous est plus sombre. */
    bar(u0, u1, y0, y1, z0, z1, { ends = true, under = true, back = false } = {}) {
      quad([u0, y0, z1], [u1, y0, z1], [u1, y1, z1], [u0, y1, z1], [0, 0, 1]);
      quad([u0, y1, z1], [u1, y1, z1], [u1, y1, z0], [u0, y1, z0], [0, 1, 0]);
      if (under) (shade = 0.62), quad([u0, y0, z0], [u1, y0, z0], [u1, y0, z1], [u0, y0, z1], [0, -1, 0]), (shade = 1);
      if (ends) quad([u0, y0, z0], [u0, y0, z1], [u0, y1, z1], [u0, y1, z0], [-1, 0, 0]), quad([u1, y0, z1], [u1, y0, z0], [u1, y1, z0], [u1, y1, z1], [1, 0, 0]);
      if (back) quad([u0, y0, z0], [u1, y0, z0], [u1, y1, z0], [u0, y1, z0], [0, 0, -1]);
      return m;
    },
    /**
     * Moulure : le profil [[saillie, hauteur], …], du haut vers le bas, filé de u0 à u1. mitre = les deux bouts
     * sont coupés d'onglet et rejoignent la moulure du côté voisin ; sinon ils sont fermés.
     */
    run(profile, u0, u1, y = 0, { mitre = false } = {}) {
      const g = mitre ? 1 : 0;
      for (let i = 1; i < profile.length; i++) {
        const [z0, h0] = profile[i - 1], [z1, h1] = profile[i], l = Math.hypot(z1 - z0, h1 - h0) || 1, n = [0, (z1 - z0) / l, -(h1 - h0) / l];
        shade = n[1] < -0.3 ? 0.66 : 1;
        quad([u0 - z0 * g, y + h0, z0], [u1 + z0 * g, y + h0, z0], [u1 + z1 * g, y + h1, z1], [u0 - z1 * g, y + h1, z1], n);
      }
      shade = 1;
      if (!mitre) for (const [u, s] of [[u0, -1], [u1, 1]]) for (let i = 1; i < profile.length; i++) {
        const [z0, h0] = profile[i - 1], [z1, h1] = profile[i];
        quad([u, y + h0, 0], [u, y + h0, z0], [u, y + h1, z1], [u, y + h1, 0], [s, 0, 0]);
      }
      return m;
    },
    /** Arc en relief autour de (u, y) : rayons r0 à r1, angles a0 à a1 (0 à droite, π/2 en haut). */
    arc(u, y, r0, r1, z0, z1, { a0 = 0, a1 = Math.PI, n = 8 } = {}) {
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
        const p = (r, c, s, z) => [u + c * r, y + s * r, z];
        quad(p(r0, ca, sa, z1), p(r1, ca, sa, z1), p(r1, cb, sb, z1), p(r0, cb, sb, z1), [0, 0, 1]);
        quad(p(r1, ca, sa, z0), p(r1, cb, sb, z0), p(r1, cb, sb, z1), p(r1, ca, sa, z1), [ca + cb, sa + sb, 0], null, [[ca, sa, 0], [cb, sb, 0], [cb, sb, 0], [ca, sa, 0]]);
        (shade = 0.7), quad(p(r0, ca, sa, z0), p(r0, cb, sb, z0), p(r0, cb, sb, z1), p(r0, ca, sa, z1), [-ca - cb, -sa - sb, 0]), (shade = 1);
      }
      return m;
    },
    /** Objet tourné, debout en (u, z) : profil [[rayon, hauteur], …] du bas vers le haut. */
    turned(profile, u, y, z, seg = 8) {
      if (coarse) seg = Math.max(4, Math.round(seg * 0.6));
      for (let i = 1; i < profile.length; i++) {
        const [r0, h0] = profile[i - 1], [r1, h1] = profile[i], l = Math.hypot(h1 - h0, r1 - r0) || 1, ny = (r0 - r1) / l, nr = (h1 - h0) / l;
        for (let k = 0; k < seg; k++) {
          const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2, [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
          const na = [ca * nr, ny, sa * nr], nb = [cb * nr, ny, sb * nr];
          quad([u + ca * r0, y + h0, z + sa * r0], [u + cb * r0, y + h0, z + sb * r0], [u + cb * r1, y + h1, z + sb * r1], [u + ca * r1, y + h1, z + sa * r1], [na[0] + nb[0], na[1] * 2 + 1e-6, na[2] + nb[2]], null, [na, nb, nb, na]);
        }
      }
      return m;
    },
    /** Petite masse ronde (feuillage, boule, dôme) : 24 triangles, ou 10, aux normales douces. */
    blob(u, y, z, r, k = 1, spin = 0, wide = 1) {
      const seg = coarse ? 5 : 6, rings = coarse ? [[0, 1], [1, 0], [0, -1]] : [[0, 1], [0.86, 0.5], [0.86, -0.5], [0, -1]], last = rings.length - 1;
      for (let i = 1; i < rings.length; i++) for (let j = 0; j < seg; j++) {
        const p = ([w, h], q) => { const a = spin + (q / seg) * Math.PI * 2; return [Math.cos(a) * w, h, Math.sin(a) * w]; };
        const ps = [p(rings[i - 1], j), p(rings[i - 1], j + 1), p(rings[i], j + 1), p(rings[i], j)];
        const o = ps.map((v) => [u + v[0] * r * wide, y + v[1] * r * k, z + v[2] * r]);
        const n = ps.reduce((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
        shade = 0.8 + 0.2 * (1 - i / last) + (i === last ? -0.18 : 0);
        i === 1 || i === last ? tri(i === 1 ? [o[0], o[2], o[3]] : [o[0], o[1], o[2]], n, i === 1 ? [ps[0], ps[2], ps[3]] : [ps[0], ps[1], ps[2]]) : quad(...o, n, null, ps);
      }
      shade = 1;
      return m;
    },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)), g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute(uv ? "uv" : "color", new THREE.Float32BufferAttribute(extra, uv ? 2 : 3)), g.setIndex(idx);
      if (blank) g.setAttribute("uv", new THREE.Float32BufferAttribute(pins, 2));
      return g;
    },
  };
  function tri([a, b, c], n, ns) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const flip = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] < 0;
    const [i, j, k] = [a, b, c].map((p, q) => vertex(p, ns[q], blank?.[0] ?? p[0], blank?.[1] ?? p[1]));
    flip ? idx.push(i, k, j) : idx.push(i, j, k);
  }
  return m;
}
