import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELD, createTrack, inLot, lotsOf, march } from "../public/lots.js";

const one = [{ x0: -53, x1: 53, z0: -27, z1: 37 }];
const CASES = {
  "un bâtiment": one,
  "aucun bâtiment encore": [],
  "un petit": [{ x0: -38, x1: 38, z0: -22, z1: 32 }],
  "avec annexe": [...one, { x0: 60, x1: 96, z0: -20, z1: 34 }],
  "une rangée": [{ x0: -150, x1: 20, z0: -27, z1: 37 }, { x0: 44, x1: 150, z0: -27, z1: 37 }],
  "deux rangées": [{ x0: -150, x1: 150, z0: -27, z1: 37 }, { x0: -100, x1: 100, z0: -92, z1: -28 }],
  "très large": [{ x0: -158, x1: 158, z0: -31, z1: 37 }],
  "trois rangées": [{ x0: -158, x1: 158, z0: -31, z1: 37 }, { x0: -158, x1: 158, z0: -101, z1: -33 }, { x0: -45, x1: 45, z0: -170, z1: -103 }],
};
test("le pré, le souk, le jardin et les bâtiments ne se touchent pas", () => {
  for (const [name, masks] of Object.entries(CASES)) {
    const { open, flock, souk, garden } = lotsOf(masks);
    assert.equal(open, name !== "trois rangées", `${name} : place pour le pré`);
    const boxes = [...masks, ...[souk, garden].map((l) => ({ x0: l.x - l.w / 2, x1: l.x + l.w / 2, z0: l.z - l.d / 2, z1: l.z + l.d / 2 }))];
    for (const [i, a] of boxes.entries()) for (const b of boxes.slice(Math.max(i + 1, masks.length))) assert.ok(a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0, name);
    if (open) for (const b of boxes) {
      const x = Math.max(b.x0, Math.min(b.x1, flock.x)), z = Math.max(b.z0, Math.min(b.z1, flock.z));
      assert.ok(((x - flock.x) / FIELD.x) ** 2 + ((z - flock.z) / FIELD.z) ** 2 >= 1, `${name} : le pré`);
    }
    for (const l of [souk, garden]) assert.ok(l.z + l.d / 2 <= 38, `${name} : la route reste libre`);
  }
});

test("la caravane traverse sans passer dans un bâtiment, le souk ni le jardin", () => {
  for (const [name, masks] of Object.entries(CASES)) {
    const { flock, souk, garden, track, open } = lotsOf(masks), way = createTrack(track);
    if (!open) continue; // plus de place : pas de caravane
    let last = way.at(0);
    for (let d = 0; d <= way.length; d += 0.5) {
      const p = way.at(d), what = `${name}, à ${d.toFixed(0)} m (${p.x.toFixed(0)}, ${p.z.toFixed(0)})`;
      assert.ok(!masks.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1), what);
      assert.ok(!inLot(souk, p.x, p.z, 1.5) && !inLot(garden, p.x, p.z, 1.5), what);
      assert.ok(Math.hypot(p.x - last.x, p.z - last.z) < 0.7, `${what} : pas de saut`);
      assert.ok(way.has(p.x, p.z));
      last = p;
    }
    const s = way.at(way.stop);
    assert.ok(Math.hypot(s.x - (flock.x - 12), s.z - (flock.z - 4.4)) < 3.5, `${name} : la halte est devant l'abreuvoir`);
  }
});

test("la caravane avance, s'arrête au puits puis repart, sans à-coup", () => {
  const way = createTrack(lotsOf(one).track);
  let prev = march(0, way), stopped = 0, jumps = 0;
  assert.ok(way.stop - prev.d > 10 && way.stop - prev.d < 60, "elle approche du puits quand on ouvre la page");
  for (let t = 0.1; t < 900; t += 0.1) {
    const m = march(t, way), step = m.d - prev.d;
    if (step < -1) jumps++;
    else assert.ok(step >= -1e-9 && step < 0.17, `à ${t.toFixed(1)} s`);
    if (m.gait === 0) stopped += 0.1;
    prev = m;
  }
  assert.ok(stopped > 60);
  assert.ok(jumps <= 2, "elle ne recommence qu'une fois sortie du paysage");
});
