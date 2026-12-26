import { test } from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";
const { relief, roomsMaterial } = await import("../public/facade.js");

test("les balcons gardent un rythme et laissent l'enseigne libre", () => {
  const seen = [], g = relief({ w: 83.2, cols: 26, rows: 7, high: 3, seed: 1, free: (i, j) => (seen.push([i, j]), j > 1 || i < 9 || i > 16) });
  assert.equal(seen.length, 26 * 7);
  const out = g.children.filter((o) => o.isGroup), box = new THREE.Box3(), at = [];
  for (const o of out) {
    box.setFromObject(o);
    assert.ok(box.min.x > -0.1 && box.max.x < 83.3 && box.min.z > -0.2 && box.max.z < 1.6);
    const i = Math.floor((o.position.x / 83.2) * 26), j = Math.floor(o.position.y / 3);
    assert.ok(j > 1 || i < 9 || i > 16, `rien devant l'enseigne (${i}, ${j})`);
    if (box.max.z > 1) at.push(`${i}:${j}`);
  }
  assert.ok(at.length > 12 && at.length < 60, `${at.length} balcons`);
  for (const k of at) {
    const [i, j] = k.split(":").map(Number);
    assert.ok(!at.includes(`${i + 1}:${j}`), "jamais deux balcons collés");
  }
  let n = 0;
  g.traverse((o) => o.isMesh && (n += (o.geometry.index ?? o.geometry.attributes.position).count / 3));
  assert.ok(n < 52_000, `${n} triangles`);
});

test("la matière des pièces garde ses coordonnées et s'accroche à three", () => {
  const std = THREE.ShaderLib.standard, m = roomsMaterial({ cols: 4, rows: 2, wide: 3.2, high: 3 }), s = { uniforms: {}, vertexShader: std.vertexShader, fragmentShader: std.fragmentShader };
  m.onBeforeCompile(s);
  assert.equal(m.userData.uv, true);
  for (const word of ["vCase", "vRay"]) assert.ok(s.vertexShader.includes(word));
  for (const word of ["roomAt(spot", "pane * alight", "mix(roughnessFactor"]) assert.ok(s.fragmentShader.includes(word), word);
});
