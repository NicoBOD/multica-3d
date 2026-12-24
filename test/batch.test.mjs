import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const three = new URL("../public/vendor/three/three.module.min.js", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { return s === "three" ? { url: ${JSON.stringify(three)}, shortCircuit: true } : next(s, c); }`));
const THREE = await import(three);
const { HIDDEN_LAYER, bake, skin } = await import("../public/batch.js");

const cube = (color, x, extra = {}) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color, ...extra }));
  m.position.x = x;
  return m;
};
const blocks = (g) => g.children.filter((c) => c.userData.baked);

test("le décor fixe devient un seul bloc, au même endroit et aux mêmes couleurs", () => {
  const g = new THREE.Group();
  g.position.set(100, 5, 0);
  const red = cube(0xff0000, 0), blue = cube(0x0000ff, 4);
  g.add(red, blue);
  bake(g);
  assert.equal(blocks(g).length, 1);
  const geo = blocks(g)[0].geometry;
  geo.computeBoundingBox();
  assert.deepEqual([geo.boundingBox.min.x, geo.boundingBox.max.x], [-0.5, 4.5]);
  const colors = new Set();
  for (let i = 0; i < geo.attributes.color.count; i++) colors.add([...new THREE.Vector3().fromBufferAttribute(geo.attributes.color, i)].map(Math.round).join());
  assert.deepEqual([...colors].sort(), ["0,0,1", "1,0,0"]);
  // Les objets d'origine servent encore aux clics, mais ne sont plus dessinés.
  assert.ok(red.layers.isEnabled(HIDDEN_LAYER) && !red.layers.isEnabled(0));
});

test("ce qui bouge et ce qui s'allume la nuit reste à part", () => {
  const g = new THREE.Group();
  const live = cube(0x00ff00, 0), lamp = cube(0xffffff, 2, { emissive: 0xffd27a, emissiveIntensity: 0 });
  live.userData.live = true;
  g.add(live, lamp, cube(0x111111, 4), cube(0x222222, 6));
  bake(g);
  assert.ok(live.layers.isEnabled(0) && lamp.layers.isEnabled(0));
  assert.equal(blocks(g).length, 1);
});

test("un personnage devient une seule pièce qui suit ses articulations", () => {
  const person = new THREE.Group(), arm = new THREE.Group();
  arm.position.set(1, 2, 0);
  const hand = cube(0xffccaa, 0);
  hand.position.set(0, -1, 0);
  arm.add(hand);
  person.add(cube(0x333333, 0), arm);
  const mesh = skin(person, [person, arm]);
  assert.ok(mesh.isSkinnedMesh);
  arm.rotation.z = Math.PI / 2; // le bras se lève sur le côté : la main passe de (1,1) à (2,2)
  person.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);
  mesh.skeleton.update();
  const at = mesh.geometry.attributes, c = new THREE.Vector3(), v = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < at.position.count; i++) if (at.skinIndex.getX(i) === 1) c.add(mesh.applyBoneTransform(i, v.fromBufferAttribute(at.position, i))), n++;
  c.divideScalar(n);
  assert.ok(Math.abs(c.x - 2) < 1e-6 && Math.abs(c.y - 2) < 1e-6, `${c.x}, ${c.y}`);
});

test("une articulation portée par un objet (les yeux sur la tête) suit toujours le corps", () => {
  const person = new THREE.Group(), head = cube(0xffccaa, 0), eye = cube(0x000000, 0);
  head.position.y = 2;
  eye.position.z = -0.5;
  head.add(eye);
  person.add(head);
  const mesh = skin(person, [person, eye]);
  const scene = new THREE.Group();
  scene.add(person, mesh);
  scene.position.x = 10; // le personnage marche
  scene.updateMatrixWorld(true);
  const p = new THREE.Vector3().setFromMatrixPosition(eye.matrixWorld);
  assert.deepEqual([p.x, p.y, p.z], [10, 2, -0.5]);
});
