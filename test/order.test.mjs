import assert from "node:assert/strict";
import test from "node:test";
import { THREE } from "./three.mjs";

const { boxOfQuarters, inOrder, rank, slice } = await import("../public/order.js"), { facing } = await import("../public/shadows.js"), { tidy } = await import("../public/reflections.js");

const eye = new THREE.Vector3(), mesh = (geo, x, z, extra = {}) => {
  const o = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(extra));
  o.position.set(x, 0, z), o.updateMatrixWorld();
  return o;
};
const item = (o, id = o.id) => ({ groupOrder: 0, renderOrder: o.renderOrder, object: o, material: o.material, z: 0, id });

test("le premier plan est dessiné avant le sol, la ville et le ciel", () => {
  const sky = mesh(new THREE.SphereGeometry(1900), 0, 0), floor = mesh(new THREE.PlaneGeometry(80, 40), 0, -10), chair = mesh(new THREE.BoxGeometry(), 0, -9), land = mesh(new THREE.PlaneGeometry(620, 200), 0, -60);
  sky.material.userData.last = true;
  const all = [sky, land, floor, chair];
  for (const o of all) rank(o, eye, true);
  assert.deepEqual(all.map((o) => item(o)).sort(inOrder).map((i) => i.object), [chair, floor, land, sky]);
});

test("un ordre voulu (renderOrder) l'emporte, et une même tranche reste rangée par matière", () => {
  const box = new THREE.BoxGeometry(), a = mesh(box, 0, -10), b = mesh(box, 0.1, -10), c = mesh(box, 0.2, -10), top = mesh(box, 0, -2);
  c.material = a.material, top.renderOrder = 4;
  for (const o of [a, b, c, top]) rank(o, eye, true);
  assert.equal(slice(10, 0.9), slice(10.1, 0.9));
  assert.deepEqual([top, c, b, a].map((o) => item(o)).sort(inOrder).map((i) => i.object), [a, c, b, top]);
});

test("un objet qui bouge ou change de forme change de rang ; un lot suit ses quartiers en vue", () => {
  const o = mesh(new THREE.BoxGeometry(), 0, -5);
  rank(o, eye, true);
  const near = o._rank;
  o.position.z = -200, o.updateMatrixWorld(), rank(o, eye, false);
  assert.equal(o._rank, near, "rien n'est recalculé sans mouvement");
  rank(o, eye, true);
  assert.ok(o._rank > near);
  o.geometry = new THREE.BoxGeometry(900, 1, 900);
  const far = o._rank;
  rank(o, eye, false);
  assert.ok(o._rank > far, "nouvelle forme");
  const at = (x, on) => ({ on, box: new THREE.Box3(new THREE.Vector3(x, 0, 0), new THREE.Vector3(x + 4, 4, 4)) }), list = [at(0, true), at(300, false)];
  rank(o, eye, false, boxOfQuarters(list));
  const seen = o._rank;
  list[1].on = true, rank(o, eye, false, boxOfQuarters(list));
  assert.ok(o._rank > seen);
});

test("les ombres ne sont pas lues sur une face tournée à l'opposé du soleil", () => {
  assert.ok(facing, "three a changé : revoir le texte remplacé dans shadows.js");
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /receiveShadow && dot\( geometryNormal, directLight\.direction \) > 0\.0 \) \? getShadow\( directionalShadowMap/);
});

test("une image de reflets rend sa profondeur et son image de travail, une seule fois", () => {
  const gone = [], kept = { __webglFramebuffer: {}, __webglDepthbuffer: "profondeur" }, made = { depthBuffer: true };
  const gl = { framebufferRenderbuffer() {}, deleteRenderbuffer: (d) => gone.push(d) }, renderer = { properties: { get: () => kept }, state: { bindFramebuffer() {} }, getContext: () => gl }, pmrem = { _pingPongRenderTarget: { dispose: () => gone.push("travail") } };
  assert.equal(tidy(renderer, pmrem, made), made);
  assert.deepEqual(gone, ["travail", "profondeur"]);
  assert.ok(!made.depthBuffer && !("__webglDepthbuffer" in kept));
  tidy(renderer, { _pingPongRenderTarget: null }, made);
  assert.equal(gone.length, 2);
});
