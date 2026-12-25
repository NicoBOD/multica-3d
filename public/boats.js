// Barques de pêche tirées sur le sable ou au mouillage, et voiliers au large.
import * as THREE from "three";
import { hash } from "./people.js";
import { SEA_Y, beachAt } from "./sea.js";
import { ball, block, instances, rod, weld } from "./shapes.js";

const PAINT = [0x2f7fb5, 0x2f7fb5, 0x3a93c4, 0x2f7fb5, 0x2f8f6b, 0xc4543a, 0xf0e8d6];
/** Coque : proue relevée et pointue, poupe plus large. band = bandeau du haut, inside = bois. */
function hull(L, B, { deck = 0.62, rise = 0.6 } = {}) {
  const S = 20, P = 10, at = (u, k, thin) => {
    // u : -1 poupe … 1 proue ; k : -1 bord gauche … 1 bord droit, en passant par la quille.
    const w = (u > 0 ? 1 - Math.pow(u, 2.3) : 1 - Math.pow(-u, 4) * 0.42) * (B / 2 - thin), top = deck + rise * Math.pow(Math.max(0, u), 2.4) + 0.12 * u * u, a = k * (Math.PI / 2);
    return [Math.sin(a) * w * (0.84 + 0.16 * Math.abs(k)), top - Math.pow(Math.cos(a), 0.62) * (top + 0.16 * (1 - u * u) - thin), -u * (L / 2 - thin) - Math.max(0, u) * 0.12 * L * (Math.abs(k) - 1) * -0.4];
  };
  const shell = (thin, out) => {
    const pos = [], idx = [], g = new THREE.BufferGeometry();
    for (let i = 0; i <= S; i++) for (let j = 0; j <= P; j++) pos.push(...at((i / S) * 2 - 1, (j / P) * 2 - 1, thin));
    for (let i = 0; i < S; i++) for (let j = 0; j < P; j++) {
      const p = i * (P + 1) + j;
      out ? idx.push(p, p + 1, p + P + 1, p + 1, p + P + 2, p + P + 1) : idx.push(p, p + P + 1, p + 1, p + 1, p + P + 1, p + P + 2);
    }
    // Le tableau arrière ferme la coque.
    const c = pos.length / 3;
    pos.push(0, deck * 0.6, L / 2 - thin);
    for (let j = 0; j < P; j++) out ? idx.push(c, j + 1, j) : idx.push(c, j, j + 1);
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const rim = (r, lift) => [-1, 1].map((k) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => new THREE.Vector3(...at((i / 14) * 2 - 1, k, 0)).add(new THREE.Vector3(0, lift, 0)))), 24, r, 6));
  return { shell, rim };
}

export function createBoats(root) {
  const L = 6.4, form = hull(L, 2.1), paint = new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const outer = form.shell(0, true), inner = weld([
    [form.shell(0.09, false), 0xb98f5d], ...form.rim(0.055, 0.01).map((g) => [g, 0xf5efe0]), ...form.rim(0.04, -0.16).map((g) => [g, 0xc9503a]),
    ...[-1.7, -0.2, 1.3].map((z) => [block(1.62, 0.07, 0.34, 0, 0.42, z), 0x9a7145]), [rod(0.05, 0.05, 0.5, 0.52, 0.2, 3.6).rotateX(Math.PI / 2).translate(0, 0.28, 0), 0xc4a06a],
    [block(0.34, 0.5, 0.3, 0, 0.72, 3.18), 0x2a2d30], [block(0.12, 0.9, 0.16, 0, 0.1, 3.3), 0x3a3d40], [ball(0.5, 0, 0.3, 0.5, 1.1, 0.42, 1.2, 10), 0x4f8f86], [ball(0.13, 0.3, 0.52, 0.8), 0xe8803a], [ball(0.13, -0.24, 0.54, 0.3), 0xe8803a],
  ]);
  // Sur le sable, groupées comme dans un petit port ; les quatre dernières flottent devant.
  const spots = [[-118, 78.6, 2.9], [-111, 77.2, 3.25], [-104, 79, 3.0], [-96, 77.6, 3.35], [-46, 78.8, 3.2], [-40, 77.4, 2.86], [104, 78.4, 3.05], [112, 77.3, 3.3], [119, 79, 2.95], [196, 78, 3.1]];
  const afloat = [[-92, 104, 0.4], [-52, 118, 1.1], [30, 111, -0.5], [126, 107, 0.7], [64, 134, 2.2]];
  const all = [...spots, ...afloat], n = all.length, bodies = instances(outer, paint, n), inside = instances(inner, wood, n), c = new THREE.Color();
  all.forEach((_, i) => bodies.setColorAt(i, c.setHex(PAINT[Math.floor(hash(i * 3.1) * 97) % PAINT.length])));
  root.add(bodies, inside);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const put = (i, x, y, z, ry, rx, rz) => {
    m.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), one);
    bodies.setMatrixAt(i, m), inside.setMatrixAt(i, m);
  };
  spots.forEach(([x, z, r], i) => put(i, x, beachAt(x, z) + 0.1, z, r, 0.05, (hash(i) - 0.5) * 0.26));

  // Voiliers : coque effilée, grand-voile et foc gonflés par le vent.
  const sail = (h, w, belly) => {
    const g = new THREE.PlaneGeometry(1, 1, 8, 12), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const u = a.getX(i) + 0.5, v = a.getY(i) + 0.5, k = u * Math.pow(1 - v, 0.82);
      a.setXYZ(i, Math.sin(k * Math.PI * 0.9) * Math.sin(Math.min(1, v + 0.15) * Math.PI) * belly, v * h, k * w);
    }
    g.computeVertexNormals();
    return g;
  };
  const yacht = hull(8.4, 2.3, { deck: 0.9, rise: 0.35 }), cloth = new THREE.MeshStandardMaterial({ color: 0xfbf7ec, roughness: 0.9, side: THREE.DoubleSide });
  const deck = weld([[yacht.shell(0.05, false), 0xc89d68], ...yacht.rim(0.05, 0).map((g) => [g, 0xf8f4ea]), [block(1.3, 0.5, 2.6, 0, 0.95, 0.4), 0xf4efe2], [rod(0.055, 0.075, 0, 5.6, -0.6, 10), 0xd9d2c2], [rod(0.04, 0.04, 0, 0, 0, 3.9).rotateX(Math.PI / 2).translate(0, 1.5, 1.35), 0xd9d2c2]]);
  const main = sail(8.6, 3.7, 0.7).translate(0, 1.6, -0.5), jib = sail(7, -3, 0.6).translate(0, 1.2, -0.75), shell = yacht.shell(0, true);
  const yachts = [
    { r: 120, cx: 0, cz: -262, speed: 0.02, phase: 0, color: 0xf6f2e8 }, { r: 70, cx: 60, cz: -245, speed: -0.03, phase: 2, color: 0x1c4a63 }, { r: 160, cx: -40, cz: 190, speed: 0.015, phase: 1, color: 0xb8432f },
    { r: 110, cx: 120, cz: 210, speed: -0.02, phase: 4, color: 0xf6f2e8 }, { r: 60, cx: -150, cz: -245, speed: 0.035, phase: 3, color: 0x2f7d5b },
  ].map((b) => {
    const g = new THREE.Group();
    for (const [geo, material] of [[shell, new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.4, side: THREE.DoubleSide })], [deck, wood], [main, cloth], [jib, cloth]]) g.add(new THREE.Mesh(geo, material));
    g.userData.live = true;
    root.add(g);
    return { ...b, g };
  });
  return {
    tick(t) {
      afloat.forEach(([x, z, r], i) => put(spots.length + i, x + Math.sin(t * 0.11 + i) * 1.2, SEA_Y - 0.12 + Math.sin(t * 1.1 + i * 2) * 0.13, z, r + Math.sin(t * 0.17 + i) * 0.12, Math.sin(t * 0.9 + i * 1.7) * 0.05, Math.sin(t * 1.2 + i) * 0.09));
      bodies.instanceMatrix.needsUpdate = inside.instanceMatrix.needsUpdate = true;
      for (const b of yachts) {
        const a = b.phase + t * b.speed, dir = Math.sign(b.speed);
        b.g.position.set(b.cx + Math.cos(a) * b.r, SEA_Y - 0.25 + Math.sin(t * 1.1 + b.phase) * 0.2, b.cz + Math.sin(a) * b.r * 0.42);
        // Le cap suit la tangente de l'ellipse ; la gîte vient du vent.
        b.g.rotation.set(Math.sin(t * 0.8 + b.phase) * 0.03, Math.atan2(Math.sin(a) * b.r * dir, -Math.cos(a) * b.r * 0.42 * dir), Math.sin(t * 0.7 + b.phase) * 0.05 + 0.1, "YXZ");
      }
    },
  };
}
