import { test } from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";
const cozy = await import("../public/cozy.js"), { bent, plate, soft } = await import("../public/shapes.js");

const count = (o) => {
  let n = 0;
  o.traverse((m) => m.isMesh && (n += (m.geometry.index ?? m.geometry.attributes.position).count / 3));
  return n;
};
/** Hauteur du premier objet touché en regardant droit vers le bas depuis (x, 3, z). */
const topAt = (o, x, z) => (o.updateMatrixWorld(true), 3 - (new THREE.Raycaster(new THREE.Vector3(x, 3, z), new THREE.Vector3(0, -1, 0)).intersectObject(o, true)[0]?.distance ?? 9));

test("les assises gardent la hauteur attendue par les poses", () => {
  const chair = cozy.deskChair(0.555, 0.165, { cloth: 0 }), couch = cozy.couch(3, 0.435, { cloth: 0, pillows: [0, 0] });
  for (const x of [-0.12, 0, 0.12]) assert.ok(Math.abs(topAt(chair, x, -0.05) - 0.555) < 0.035, "chaise");
  for (const x of [-0.53, 0.53]) assert.ok(Math.abs(topAt(couch, x, 0.2) - 0.435) < 0.035, "canapé");
  assert.ok(Math.abs(topAt(cozy.workTable(13.2, 0.995, { felt: 0 }), 1, 0.6) - 0.995) < 0.002);
  assert.ok(Math.abs(topAt(cozy.lowTable(1.5, 0.84, 0.34), 0, 0) - 0.34) < 0.001);
  assert.ok(Math.abs(topAt(cozy.roundTable(0.62, 0.72), 0.2, 0) - 0.72) < 0.001);
});

test("rien ne dépasse sous le sol, et les roulettes le touchent", () => {
  for (const o of [cozy.deskChair(0.555, 0.165, { cloth: 0 }), cozy.couch(3, 0.435, { cloth: 0 }), cozy.fridge(), cozy.bookshelf(1.9, 1.75), cozy.counter(4, 1.12), cozy.pottedPlant(1, 1), cozy.floorLamp(1.9, new THREE.MeshStandardMaterial())]) {
    const { min } = new THREE.Box3().setFromObject(o);
    assert.ok(min.y > -0.035, `${min.y}`);
  }
  assert.ok(Math.abs(new THREE.Box3().setFromObject(cozy.deskChair(0.555, 0.165, { cloth: 0 })).min.y - 0.165) < 0.01);
});

test("des meubles légers", () => {
  assert.ok(count(cozy.deskChair(0.555, 0.165, { cloth: 0 })) < 1300);
  assert.ok(count(cozy.deskKit(1, { mug: 0 })) < 1100);
  for (const kind of [0, 1, 2]) assert.ok(count(cozy.pottedPlant(1, kind)) < 800, `plante ${kind}`);
});

test("formes rondes : normales unitaires, tournées vers l'extérieur", () => {
  for (const g of [soft(1, 0.4, 0.6, 0.1, { seg: 2, cuts: [2, 1, 2] }), plate(2, 0.05, 1, 0.3), bent(soft(1, 1, 1, 0.2), (p) => (p.x *= 1.2))]) {
    const { position: P, normal: N } = g.attributes, ix = g.index, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    for (let i = 0; i < ix.count; i += 3) {
      a.fromBufferAttribute(P, ix.getX(i)), b.fromBufferAttribute(P, ix.getX(i + 1)), c.fromBufferAttribute(P, ix.getX(i + 2)), n.fromBufferAttribute(N, ix.getX(i));
      assert.ok(Math.abs(n.length() - 1) < 1e-3);
      const face = b.sub(a).cross(c.sub(a));
      if (face.length() > 1e-6) assert.ok(face.dot(n) > 0, "face à l'envers");
    }
  }
});
