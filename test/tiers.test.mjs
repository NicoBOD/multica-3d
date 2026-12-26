import assert from "node:assert/strict";
import test from "node:test";
import { THREE } from "./three.mjs";

const { FAR, NEAR, createTiers, forms, lighten, setReach, tierAt } = await import("../public/tiers.js");
const { quarter } = await import("../public/quarters.js");
const { createWorld } = await import("../public/world.js");

const triangles = (g) => g.index.count / 3, where = (x, y = 0, z = 0) => new THREE.Matrix4().makeTranslation(x, y, z);

test("le palier dépend de la distance, avec une marge pour ne pas osciller", () => {
  assert.deepEqual([10, 60, 120].map((d) => tierAt(d)), [0, 1, 2]);
  // Quelqu'un qui marche sur la limite garde sa forme.
  for (const [seuil, a, b] of [[NEAR, 0, 1], [FAR, 1, 2]]) {
    assert.equal(tierAt(seuil * 1.03, a), a), assert.equal(tierAt(seuil * 0.97, b), b);
    assert.equal(tierAt(seuil * 1.1, a), b), assert.equal(tierAt(seuil * 0.9, b), a);
  }
  setReach(2);
  assert.equal(tierAt(60), 0, "grand écran : la forme entière se voit de plus loin");
  setReach(1);
});

test("une forme légère garde sa taille, ses couleurs et le sens de ses faces", () => {
  const g = new THREE.SphereGeometry(1, 40, 30), n = g.attributes.position.count;
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => (g.attributes.position.getY(i) > 0 ? [1, 0, 0] : [0, 0, 1])).flat(), 3));
  const l = lighten(g, 0.35), p = l.attributes.position, c = l.attributes.color, a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3();
  assert.ok(triangles(l) < triangles(g) * 0.35 && triangles(l) > 40, `${triangles(l)} triangles`);
  l.computeBoundingBox();
  assert.ok(l.boundingBox.max.y > 0.9 && l.boundingBox.max.y <= 1.001 && l.boundingBox.min.x < -0.9);
  for (let i = 0; i < c.count; i++) assert.ok(c.getX(i) > 0.99 || c.getZ(i) > 0.99, "une couleur franche n'est pas mélangée");
  let out = 0;
  for (let t = 0; t < l.index.count; t += 3) {
    a.fromBufferAttribute(p, l.index.getX(t)), b.fromBufferAttribute(p, l.index.getX(t + 1)), d.fromBufferAttribute(p, l.index.getX(t + 2));
    if (b.clone().sub(a).cross(d.clone().sub(a)).dot(a.add(b).add(d)) > 0) out++;
  }
  assert.ok(out / triangles(l) > 0.97, "les faces regardent toujours dehors");
  assert.equal(lighten(g, 0.35), l, "préparée une seule fois");
});

test("un exemplaire change de lot avec sa place et sa couleur, et ce qui est caché n'est pas dessiné", () => {
  const root = new THREE.Group(), geo = new THREE.SphereGeometry(1, 16, 12), it = createTiers(root, forms(geo), new THREE.MeshStandardMaterial(), 4), [near, mid, far] = it.lots, m = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < 4; i++) it.setColorAt(i, c.setRGB(i, 0, 0)), it.tier(i, 0), it.setMatrixAt(i, where(i * 10));
  it.flush();
  assert.deepEqual([near.count, mid.count, far.count], [4, 0, 0]);
  assert.ok(near.visible && !mid.visible && !far.visible);
  it.tier(1, 2), it.setMatrixAt(1, where(99)), it.tier(0, -1), it.flush();
  assert.deepEqual([near.count, mid.count, far.count], [2, 0, 1]);
  // Les places libérées sont reprises par les derniers, avec leur position et leur couleur.
  const seen = [0, 1].map((s) => (near.getMatrixAt(s, m), near.getColorAt(s, c), [m.elements[12], c.r]));
  assert.deepEqual(seen.sort((a, b) => a[0] - b[0]), [[20, 2], [30, 3]]);
  far.getMatrixAt(0, m), far.getColorAt(0, c);
  assert.deepEqual([m.elements[12], c.r], [99, 1]);
  it.visible = false;
  assert.ok(!near.visible && !far.visible);
  it.tier(0, 1), it.setMatrixAt(0, where(5)), it.flush();
  assert.ok(!mid.visible, "un groupe caché le reste");
  it.visible = true;
  assert.ok(near.visible && mid.visible && far.visible);
});

const stage = () => {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), cam = new THREE.PerspectiveCamera(50, 1, 0.1, 900);
  sun.shadow.camera.position.set(0, 50, 0), sun.shadow.camera.lookAt(0, 0, 0), Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 200 }), sun.shadow.camera.updateProjectionMatrix(), sun.shadow.camera.updateMatrixWorld(true);
  const lot = quarter(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 21));
  for (let i = 0; i < 21; i++) lot.setMatrixAt(i, where((i - 10) * 30, 0, 0)), lot.setColorAt(i, new THREE.Color(i, 0, 0));
  scene.add(lot);
  return { scene, sun, cam, lot, world: createWorld(scene, sun) };
};
const shownIn = (lot) => Array.from({ length: lot.count }, (_, i) => [lot.instanceMatrix.array[i * 16 + 12] / 30 + 10, lot.instanceColor.array[i * 3]]).sort((a, b) => a[0] - b[0]);

test("seuls les quartiers en vue sont dessinés, chacun avec sa couleur", () => {
  const { cam, lot, world } = stage();
  cam.position.set(300, 0, 60), world.update(cam);
  const some = shownIn(lot);
  assert.ok(some.length > 0 && some.length < 8 && some.at(-1)[0] === 20, JSON.stringify(some));
  for (const [i, tint] of some) assert.equal(tint, i);
  cam.position.set(0, 0, 900), cam.far = 2000, cam.updateProjectionMatrix(), world.update(cam);
  assert.equal(lot.count, 21, "tout est en vue");
  cam.position.set(0, 0, -60), cam.lookAt(0, 0, -200), world.update(cam);
  assert.equal(lot.count, 0);
  assert.ok(!lot.layers.isEnabled(0), "rien à dessiner derrière soi");
});

test("un arbre hors du champ garde son ombre, et tourner la tête ne la fait pas redessiner", () => {
  const { cam, lot, world, sun } = stage();
  lot.castShadow = true;
  cam.position.set(300, 0, 60), world.update(cam);
  for (let i = 0; i < 100; i++) world.update(cam);
  const stamp = world.stamp, list = shownIn(lot).map(([i]) => i);
  assert.ok(list.includes(10) && list.includes(20) && !list.includes(3));
  cam.position.set(240, 0, 60), world.update(cam);
  assert.equal(world.stamp, stamp);
  sun.shadow.camera.position.x = -200, sun.shadow.camera.updateMatrixWorld(true), world.update(cam);
  assert.notEqual(world.stamp, stamp, "la zone éclairée a changé de quartier");
  assert.ok(shownIn(lot).some(([i]) => i === 3));
});

test("un exemplaire retiré ou déplacé est pris en compte aussitôt", () => {
  const { cam, lot, world } = stage();
  cam.position.set(0, 0, 200), world.update(cam);
  const before = lot.count;
  lot.setMatrixAt(10, new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0)), (lot.instanceMatrix.needsUpdate = true);
  world.update(cam);
  assert.equal(lot.count, before - 1);
});
