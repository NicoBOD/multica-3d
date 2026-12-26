// Herbe autour de la caméra : quelques milliers de touffes qui la suivent, au lieu de millions
// partout. Une carte du terrain, refaite quand un bâtiment bouge, dit où elle peut pousser.
import * as THREE from "three";
import { grid } from "./noise.js";
import { foliage, tuftShape } from "./plants.js";
import { instances } from "./shapes.js";

const SPAN = 60, N = 12000, CELL = 2, X0 = -310, Z0 = -178, COLS = 310, ROWS = 109, STEP = 2.5;

export function createGrass(root) {
  const map = new Float32Array(COLS * ROWS), kinds = [
    { geo: tuftShape(1), share: 0.62 }, { geo: tuftShape(2, { blades: 9, h: 0.26, low: 0x6a8a40, high: 0xb7cc78 }), share: 0.3 },
    { geo: tuftShape(3, { blades: 6, h: 0.42, head: 0xf6e7b4 }), share: 0.11, bloom: true }, { geo: tuftShape(4, { blades: 6, h: 0.4, head: 0xe07a5c }), share: 0.07, bloom: true },
  ].map(({ geo, share, bloom }, k) => {
    const n = Math.round(N * share), mesh = instances(geo, foliage("grass"), n, { cast: false }), c = new THREE.Color();
    for (let i = 0; i < n; i++) mesh.setColorAt(i, c.setScalar(0.8 + grid(i, 3, k) * 0.32));
    mesh.count = 0;
    root.add(mesh);
    return { mesh, n, bloom, seeds: Array.from({ length: n }, (_, i) => [grid(i, 11, k) * SPAN, grid(i, 23, k) * SPAN, grid(i, 5, k) * 6.283, 0.5 + grid(i, 7, k) * 0.45, grid(i, 9, k)]) };
  });
  const look = new THREE.Vector3(), at = { x: 1e9, z: 0, on: false };
  let density = 0.55, stale = true, flowers = 0.45;
  const has = (x, z) => {
    const i = Math.floor((x - X0) / CELL), j = Math.floor((z - Z0) / CELL);
    return i < 0 || j < 0 || i >= COLS || j >= ROWS ? 0 : map[j * COLS + i];
  };
  function sow(cx, cz) {
    for (const { mesh, n, bloom, seeds } of kinds) {
      const a = mesh.instanceMatrix.array;
      let k = 0;
      for (let i = 0, some = n * density * (bloom ? flowers : 1); i < some; i++) {
        const [sx, sz, r, size, luck] = seeds[i], x = sx + SPAN * Math.round((cx - sx) / SPAN), z = sz + SPAN * Math.round((cz - sz) / SPAN), much = has(x, z);
        if (much <= luck * 0.85 + 0.08) continue;
        const d = Math.hypot(x - cx, z - cz) / (SPAN / 2), s = size * Math.min(1, (1 - d) * 4) * (0.7 + much * 0.4);
        if (s <= 0.02) continue;
        const c = Math.cos(r) * s, q = Math.sin(r) * s, o = k++ * 16;
        a[o] = c, a[o + 1] = 0, a[o + 2] = -q, a[o + 3] = 0, a[o + 4] = 0, a[o + 5] = s, a[o + 6] = 0, a[o + 7] = 0, a[o + 8] = q, a[o + 9] = 0, a[o + 10] = c, a[o + 11] = 0, a[o + 12] = x, a[o + 13] = 0, a[o + 14] = z, a[o + 15] = 1;
      }
      mesh.count = k, mesh.visible = k > 0, mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return {
    has,
    /** much(x, z) de 0 à 1 ; holes = rectangles sans herbe (maisons). */
    setGround(much, holes = []) {
      for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) map[j * COLS + i] = much(X0 + (i + 0.5) * CELL, Z0 + (j + 0.5) * CELL);
      for (const { x0, x1, z0, z1 } of holes) for (let j = Math.max(0, Math.floor((z0 - Z0) / CELL)); j <= Math.min(ROWS - 1, Math.floor((z1 - Z0) / CELL)); j++) for (let i = Math.max(0, Math.floor((x0 - X0) / CELL)); i <= Math.min(COLS - 1, Math.floor((x1 - X0) / CELL)); i++) map[j * COLS + i] = 0;
      stale = true;
    },
    /** tint = teinte de la saison ; share = part des fleurs, de 0 à 1. */
    setTone(hex, tint = [1, 1, 1], share = flowers) {
      const c = foliage("grass").color.setHex(hex);
      c.setRGB(c.r * tint[0], c.g * tint[1], c.b * tint[2], THREE.LinearSRGBColorSpace);
      if (share !== flowers) (flowers = share), (stale = true);
    },
    setDetail(d) {
      density = [0, 0.55, 1][d] ?? 0.55, stale = true;
    },
    tick(camera) {
      if (!camera) return;
      camera.getWorldDirection(look);
      const p = camera.position, on = density > 0 && p.y < 42 && look.y < 0.3;
      if (!on) {
        if (at.on) for (const { mesh } of kinds) mesh.visible = false;
        at.on = false, stale = true;
        return;
      }
      // Le tapis d'herbe est centré là où la caméra regarde le sol, sans trop s'éloigner d'elle.
      const flat = Math.hypot(look.x, look.z) || 1, far = Math.min(p.y < 6 ? SPAN * 0.36 : 62, look.y < -0.02 ? (p.y / -look.y) * flat : 62), cx = p.x + (look.x / flat) * far, cz = p.z + (look.z / flat) * far;
      if (!stale && Math.hypot(cx - at.x, cz - at.z) < STEP) return;
      at.x = cx, at.z = cz, at.on = true, stale = false;
      sow(cx, cz);
    },
  };
}
