// Autour de chaque immeuble : un parvis dallé qui rejoint le trottoir de l'avenue, un passage tout autour des murs,
// et le dallage du toit. Une forme et une matière par sol : les dalles sont calculées (voir paving.js).
import * as THREE from "three";
import { createMason } from "./masonry.js";
import { grain } from "./noise.js";
import { slabs } from "./paving.js";

/** Profondeur du parvis, largeur du passage sur les côtés et derrière, hauteur du sol. */
export const DEPTH = 14, ASIDE = 7.6, BEHIND = 3.6, LEVEL = 0.13;
/** Où commence le trottoir de l'avenue, en z (voir street.js). */
export const PAVEMENT = 34.9;
const LOOKS = {
  rio: { field: 0xb9b2a4, band: 0x8d877b, carpet: 0xa98a6c, kerb: 0xd8d2c5, bed: 0xe4dccb, hedge: 0x5f8a4a, blooms: [0xe8739a, 0xf3c14b, 0xf6efe4], roof: 0xb3aea3 },
  islam: { field: 0xcbb28c, band: 0x9c6a4c, carpet: 0xdfcfae, kerb: 0xe6d8bb, bed: 0xe9dcc0, hedge: 0x6c8a4e, blooms: [0xb77fc0, 0xe06a7f, 0xf4ead6], roof: 0xb9835f },
};
const kept = new Map();
const ground = (name, make) => kept.get(name) ?? (kept.set(name, make()), kept.get(name));
const dressed = (layout, rough) => slabs(grain(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, vertexColors: true }), rough), layout);

/** Dalles du toit : grandes et claires, ou carreaux de terre cuite. */
export const roofing = (muslim) => ground(`toit${muslim}`, () => slabs(grain(new THREE.MeshStandardMaterial({ color: LOOKS[muslim ? "islam" : "rio"].roof, roughness: 0.95 }), 1), muslim ? { w: 1.6, d: 0.8, joint: 0.07, bond: 0.5, line: 0.72, mix: 0.3 } : { w: 2.4, d: 2.4, joint: 0.08, line: 0.74, mix: 0.16 }));

/**
 * Sol autour d'un immeuble de W × D posé en (0, 0), la rue du côté +z. beds = faux pour un bâtiment sans entrée fleurie ;
 * depth = profondeur du parvis, pour rejoindre le trottoir.
 */
export function forecourt(W, D, muslim, { beds = true, depth = DEPTH } = {}) {
  const C = LOOKS[muslim ? "islam" : "rio"], g = new THREE.Group(), m = createMason(), flat = { o: [0, 0], u: [1, 0], n: [0, 1] }, x0 = -ASIDE, x1 = W + ASIDE, z1 = D + depth, mid = W / 2;
  const plate = (a, b, c, d, color) => b > a && d > c && m.on(flat).paint(color).quad([a, LEVEL, d], [b, LEVEL, d], [b, LEVEL, c], [a, LEVEL, c], [0, 1, 0]);
  // Le champ, deux bandes de pierre foncée le long de l'immeuble et du trottoir, et l'allée de l'entrée.
  const rows = [[D, D + 0.9, 1], [D + 0.9, z1 - 1.5, 0], [z1 - 1.5, z1 - 0.7, 1], [z1 - 0.7, z1, 0]], way = beds ? 4.6 : 0;
  for (const [a, b, band] of rows) for (const [l, r] of way ? [[x0, mid - way - 0.7], [mid + way + 0.7, x1]] : [[x0, x1]]) plate(l, r, a, b, band ? C.band : C.field);
  if (way) plate(mid - way, mid + way, D, z1, C.carpet), plate(mid - way - 0.7, mid - way, D, z1, C.band), plate(mid + way, mid + way + 0.7, D, z1, C.band);
  plate(x0, 0, -BEHIND, D, C.field), plate(W, x1, -BEHIND, D, C.field), plate(0, W, -BEHIND, 0, C.field);
  const floor = new THREE.Mesh(m.build(), ground(`parvis${muslim}`, () => dressed(muslim ? { w: 1.5, d: 0.75, joint: 0.045, bond: 0.5, line: 0.7, mix: 0.2 } : { w: 1.2, d: 1.2, joint: 0.04, line: 0.7, mix: 0.18 }, 1)));
  floor.receiveShadow = true;

  // Bordure, massifs fleuris et bornes.
  const k = createMason();
  for (const [a, b, c, d] of [[x0 - 0.3, x0, -BEHIND - 0.3, z1], [x1, x1 + 0.3, -BEHIND - 0.3, z1], [x0, x1, -BEHIND - 0.3, -BEHIND]]) k.on(flat).paint(C.kerb).bar(a, b, 0, LEVEL + 0.05, c, d, { under: false, back: true });
  if (beds) {
    const room = mid - way - 2.2, long = Math.min(10.5, (room - 9) / 2);
    if (long > 3) for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
      const c = mid + s * (way + 2 + long / 2 + i * (long + (room - long * 2) * 0.6)), z = D + 8.2, a = c - long / 2, b = c + long / 2, y = LEVEL;
      k.paint(C.bed).bar(a, b, y, y + 0.5, z - 0.95, z + 0.95, { under: false, back: true }), k.paint(0x5a4232).quad([a + 0.18, y + 0.505, z + 0.77], [b - 0.18, y + 0.505, z + 0.77], [b - 0.18, y + 0.505, z - 0.77], [a + 0.18, y + 0.505, z - 0.77], [0, 1, 0]);
      const n = Math.round(long / 0.95);
      for (let j = 0; j < n; j++) {
        const u = a + 0.55 + (j * (long - 1.1)) / (n - 1), t = (j * 7 + i * 3) % 3;
        k.paint(C.hedge, 0.9 + t * 0.08).blob(u, y + 0.78, z - 0.22, 0.52, 0.8, j), k.paint(C.blooms[t]).blob(u + 0.2, y + 0.7, z + 0.46, 0.25, 0.8, j * 2);
      }
      // Banc de bois du côté de la rue.
      k.paint(0xa87a4e).bar(c - 1.6, c + 1.6, y + 0.42, y + 0.5, z + 1.0, z + 1.5, { back: true });
      for (const u of [c - 1.3, c + 1.3]) k.paint(0x3b3f3c).bar(u - 0.05, u + 0.05, y, y + 0.42, z + 1.05, z + 1.45, { back: true });
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.paint(muslim ? 0x2f6b4e : 0x3a4442).turned([[0.13, 0], [0.11, 0.75], [0.15, 0.8], [0, 0.92]], mid + s * (way + 0.35 + i * 1.7), LEVEL, z1 - 1.1, 6);
  }
  const trim = new THREE.Mesh(k.build(), ground("bords", () => grain(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }), 0.8)));
  trim.castShadow = trim.receiveShadow = true;
  g.add(floor, trim);
  return g;
}

/** Sur un toit en mode normal : des panneaux solaires et leurs châssis, entre x0 et x1. */
export function solar(x0, x1, z, y) {
  const m = createMason(), n = Math.floor((x1 - x0) / 3.5);
  m.on({ o: [0, 0], u: [1, 0], n: [0, 1] });
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) {
    const a = x0 + i * 3.5, b = a + 3.2, c = z + r * 4.4, up = [0, 0.86, 0.5];
    m.paint(0xdfe3e6).quad([a, y + 0.35, c + 2.2], [b, y + 0.35, c + 2.2], [b, y + 1.6, c], [a, y + 1.6, c], up);
    m.paint(0x1e3350).quad([a + 0.07, y + 0.43, c + 2.13], [b - 0.07, y + 0.43, c + 2.13], [b - 0.07, y + 1.62, c + 0.06], [a + 0.07, y + 1.62, c + 0.06], up);
    for (const u of [a + 1.05, a + 2.1]) m.paint(0x8fa3b8).quad([u, y + 0.44, c + 2.12], [u + 0.05, y + 0.44, c + 2.12], [u + 0.05, y + 1.63, c + 0.06], [u, y + 1.63, c + 0.06], up);
    m.paint(0x8f979d).quad([a, y, c], [b, y, c], [b, y + 1.6, c], [a, y + 1.6, c], [0, 0, -1]);
  }
  const o = new THREE.Mesh(m.build(), ground("solaire", () => new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.2, vertexColors: true })));
  o.castShadow = o.receiveShadow = true;
  return o;
}
