import { test } from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";
const { FLOOR_MATTER, matter } = await import("../public/matter.js"), { bake } = await import("../public/batch.js"), cozy = await import("../public/cozy.js");

const compiled = (m) => {
  const std = THREE.ShaderLib.standard, s = { uniforms: {}, vertexShader: std.vertexShader, fragmentShader: std.fragmentShader };
  m.onBeforeCompile(s);
  return s;
};

test("chaque matière s'accroche à three, une seule fois, avec son propre programme", () => {
  const keys = new Set();
  for (const kind of new Set([...Object.values(FLOOR_MATTER), "tissu", "zellige"])) {
    const m = matter(new THREE.MeshStandardMaterial(), kind), s = compiled(m);
    assert.ok(s.vertexShader.includes("vMatter = (modelMatrix"));
    assert.equal(s.fragmentShader.split("if (matterOn > 0.5)").length, 3, `${kind} : teinte et relief`);
    assert.ok(s.uniforms.tMatter && s.uniforms.matterOn);
    keys.add(m.customProgramCacheKey());
  }
  assert.equal(keys.size, 5);
});

test("les meubles fondus gardent bois et tissus à part", () => {
  const g = new THREE.Group();
  for (const x of [0, 2]) {
    const c = cozy.couch(3, 0.435, { cloth: 0x7f9c8a });
    c.position.x = x * 2, g.add(c);
  }
  bake(g, { rough: 0.2 });
  assert.deepEqual(g.children.filter((o) => o.userData.baked).map((o) => o.material.userData.matter).sort(), ["bois", "tissu"]);
});
