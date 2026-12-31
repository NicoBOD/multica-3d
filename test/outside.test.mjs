// Façades et enseignes de plusieurs bâtiments, dans le faux navigateur (voir scripts/faux-navigateur.mjs).
import assert from "node:assert/strict";
import test from "node:test";
import { THREE } from "./three.mjs";
import { install } from "../scripts/faux-navigateur.mjs";
await install({});
const { createOutside } = await import("../public/outside.js"), { setFacade, setSignImage } = await import("../public/facade-prefs.js");

const make = document.createElement, pictured = new WeakSet();
document.createElement = (tag) => {
  const c = make(tag);
  if (tag === "canvas") c.getContext("2d").drawImage = () => pictured.add(c);
  return c;
};
let redraws = 0;
const street = (n) => {
  const fronts = createOutside({ lights: [], night: () => 0, walls: { exterior: [], roof: [] }, level: () => "legere", muslim: () => false, hide: () => false, roofAt: 31, base: 26, redraw: () => redraws++ });
  const list = Array.from({ length: n }, (_, i) => ({ title: `Machine ${i}`, count: 2, p: { W: 60, D: 30 }, ox: i * 80, oz: 0, tower: new THREE.Group() }));
  for (const s of list) fronts.dress(s);
  return { fronts, list };
};
const meshes = (s) => { const out = []; s.tower.traverse((o) => o.isMesh && out.push(o)); return out; };
/** Empreinte des façades : les fenêtres allumées sont écrites dans leurs formes. */
const looks = (s) => meshes(s).map((o) => Object.values(o.geometry.attributes).reduce((h, a) => a.array.reduce((k, v) => (k * 31 + Math.round(v * 1000)) | 0, h), 7)).join();
const signs = (s) => meshes(s).filter((o) => o.material.emissiveMap && o.material.map === o.material.emissiveMap);

test("l'image de l'enseigne arrive sur tous les bâtiments, en une seule réfection chacun", async () => {
  setFacade({ sign: { logo: "image" } }), setSignImage("data:image/png;base64,iVBORw0KGgo=");
  const { list } = street(3);
  assert.deepEqual(list.map((s) => signs(s).filter((o) => pictured.has(o.material.map.image)).length), [0, 0, 0]);
  await new Promise((ok) => setImmediate(ok));
  assert.deepEqual(list.map((s) => signs(s).filter((o) => pictured.has(o.material.map.image)).length), [2, 2, 2]);
  assert.equal(redraws, 3);
});

test("chaque bâtiment garde ses fenêtres quand on change de façade et qu'on y revient", () => {
  setFacade({ normal: "verre", sign: { logo: "marque" } });
  const { fronts, list } = street(3), before = list.map(looks);
  assert.equal(new Set(before).size, 3, "trois bâtiments différents");
  setFacade({ normal: "brique" }), fronts.refresh();
  assert.equal(new Set(list.map(looks)).size, 3);
  setFacade({ normal: "verre" }), fronts.refresh();
  assert.deepEqual(list.map(looks), before);
});
