import test from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";

const { MOVING, STILL, createWorld } = await import("../public/world.js");
const { createGang, createTwins } = await import("../public/gang.js");
const { HIDDEN_LAYER, bake, skin } = await import("../public/batch.js");

const camera = () => {
  const c = new THREE.PerspectiveCamera(50, 1, 0.1, 500);
  c.position.set(0, 0, 30);
  return c;
};
function stage() {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(), cam = camera();
  sun.shadow.camera.position.set(0, 0, 50), sun.shadow.camera.updateMatrixWorld(true);
  return { scene, sun, cam, world: createWorld(scene, sun) };
}
const cube = (material = new THREE.MeshStandardMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
const on = (o, layer) => o.layers.isEnabled(layer);

test("les positions sont les mêmes que celles calculées par three", () => {
  const { scene, cam, world } = stage(), a = new THREE.Group(), b = new THREE.Group(), c = cube();
  scene.add(a), a.add(b), b.add(c);
  a.position.x = 3, b.rotation.y = 1, c.scale.setScalar(2);
  world.update(cam);
  a.position.x = 5, c.position.z = 1;
  world.update(cam);
  const got = c.matrixWorld.clone();
  scene.updateMatrixWorld(true);
  assert.deepEqual(got.elements, c.matrixWorld.elements);
});

test("un groupe masqué est remis à jour quand il revient", () => {
  const { scene, cam, world } = stage(), g = new THREE.Group(), c = cube();
  scene.add(g), g.add(c);
  world.update(cam);
  g.visible = false, g.position.x = 7;
  world.update(cam);
  g.visible = true;
  world.update(cam);
  assert.equal(c.matrixWorld.elements[12], 7);
});

test("l'ombre d'un objet posé devient fixe, puis mobile dès qu'il bouge", () => {
  const { scene, cam, world } = stage(), c = cube();
  c.castShadow = true, scene.add(c);
  world.update(cam);
  assert.ok(on(c, MOVING) && !on(c, STILL));
  for (let i = 0; i < 100; i++) world.update(cam);
  assert.ok(on(c, STILL) && !on(c, MOVING));
  const stamp = world.stamp;
  c.position.x = 1, world.update(cam);
  assert.ok(on(c, MOVING) && !on(c, STILL));
  assert.notEqual(world.stamp, stamp, "les ombres gardées doivent être refaites");
});

test("un lot hors du champ n'est pas dessiné, mais garde son ombre s'il est éclairé", () => {
  const { scene, cam, world } = stage(), lot = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 2);
  lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(300, 0, 0)), lot.setMatrixAt(1, new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0));
  scene.add(lot);
  world.update(cam);
  assert.equal(on(lot, 0), false);
  lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 0)), (lot.instanceMatrix.needsUpdate = true);
  world.update(cam);
  assert.equal(on(lot, 0), true);
});

test("un lot posé reçoit son ombre dès que la zone éclairée l'atteint", () => {
  const { scene, cam, world, sun } = stage(), lot = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 1);
  lot.castShadow = true, lot.setMatrixAt(0, new THREE.Matrix4().makeTranslation(40, 0, 0)), scene.add(lot);
  world.update(cam);
  assert.equal(on(lot, MOVING), false);
  sun.shadow.camera.position.x = 40, sun.shadow.camera.updateMatrixWorld(true);
  world.update(cam);
  assert.equal(on(lot, MOVING), true);
});

test("une matière partagée entre un lot et un objet simple est dédoublée, et reste réglable d'un seul coup", () => {
  const { scene, cam, world } = stage(), m = new THREE.MeshStandardMaterial({ color: 0x112233 }), a = cube(m), lot = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, 1);
  lot.setMatrixAt(0, new THREE.Matrix4());
  scene.add(a, lot);
  world.update(cam);
  assert.notEqual(a.material, lot.material);
  assert.notEqual(a.material.id, lot.material.id);
  m.color.set(0xff0000), (m.opacity = 0.4);
  assert.equal(lot.material.color.getHex(), 0xff0000);
  assert.equal(lot.material.opacity, 0.4);
});

test("les objets jumeaux sont dessinés ensemble, chacun à sa place et de sa couleur", () => {
  const { scene, cam, world } = stage(), room = new THREE.Group(), beds = [0, 5, 10].map((x) => {
    const g = new THREE.Group(), c = cube(new THREE.MeshStandardMaterial({ color: 0x00ff00 }));
    g.position.x = x, g.add(c), room.add(g);
    return g;
  });
  room.position.y = 3, scene.add(room);
  const draw = createTwins(room, beds);
  beds[1].visible = false;
  world.update(cam), draw();
  const lot = room.children.find((o) => o.isInstancedMesh), m = new THREE.Matrix4(), k = new THREE.Color();
  assert.equal(lot.count, 2);
  assert.equal(lot.matrixWorld.elements[13], 3, "à sa place dès la première image");
  lot.getMatrixAt(1, m), lot.getColorAt(1, k);
  assert.equal(m.elements[12], 10);
  assert.equal(k.getHex(), 0x00ff00);
  assert.ok(!on(beds[0].children[0], 0) && on(beds[0].children[0], HIDDEN_LAYER), "l'original reste cliquable");
});

test("un groupe d'objets jumeaux s'agrandit sans perdre les premiers", () => {
  const { scene, cam, world } = stage(), gang = createGang(scene, { fade: true }), list = Array.from({ length: 20 }, (_, i) => {
    const c = cube(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.1 + i / 100 }));
    c.position.x = i, scene.add(c);
    return c;
  });
  world.update(cam), gang.begin(), list.forEach(gang.put), gang.end();
  const lots = scene.children.filter((o) => o.isInstancedMesh), m = new THREE.Matrix4();
  assert.equal(lots.length, 1);
  assert.equal(lots[0].count, 20);
  for (const i of [0, 7, 8, 19]) lots[0].getMatrixAt(i, m), assert.equal(m.elements[12], i), assert.equal(lots[0].geometry.attributes.aFade.array[i], Math.fround(0.1 + i / 100));
});

/** Ce que fait three juste après avoir envoyé une forme à la carte graphique. */
const upload = (g) => [...Object.values(g.attributes), g.index].forEach((a) => a.onUploadCallback());

test("une forme envoyée à la carte graphique libère sa copie, sans gêner les clics", () => {
  const { scene, cam, world } = stage(), g = new THREE.Group(), a = cube(), b = cube();
  b.position.x = 2, g.add(a, b), scene.add(g), bake(g), world.update(cam);
  const block = g.children.find((o) => o.userData.baked);
  upload(block.geometry);
  assert.equal(block.geometry.attributes.position.array, null);
  assert.equal(block.geometry.index.count, 72, "le nombre de triangles reste connu");
  const ray = new THREE.Raycaster(new THREE.Vector3(2, 0, 10), new THREE.Vector3(0, 0, -1));
  assert.equal(ray.intersectObject(block).length, 0);
  assert.equal(ray.intersectObject(new THREE.Mesh(block.geometry, block.material)).length, 0, "même réutilisée ailleurs (les livres)");
});

test("cliquer sur un agent marche sans relire ses triangles", () => {
  const root = new THREE.Group(), body = cube(), g = new THREE.Group();
  root.add(body);
  const mesh = skin(root, [root]);
  g.position.x = 4, g.add(mesh), g.updateMatrixWorld(true);
  upload(mesh.geometry);
  const hit = (x, y) => new THREE.Raycaster(new THREE.Vector3(x, y, 10), new THREE.Vector3(0, 0, -1)).intersectObject(mesh).length;
  assert.equal(hit(4, 1), 1);
  assert.equal(hit(6, 1), 0);
  assert.equal(hit(4, 3), 0);
});
