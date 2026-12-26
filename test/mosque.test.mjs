import assert from "node:assert/strict";
import { test } from "node:test";
import { THREE } from "./three.mjs";
import { install } from "../scripts/faux-navigateur.mjs";
await install({});
const { AXIS, FLOOR, PALMS, grandMosque, heightOn, minaret, smallMosque, walkable } = await import("../public/mosque.js");
const { createJumua } = await import("../public/jumua.js");
const { forecourt, solar } = await import("../public/forecourt.js");
const { paved } = await import("../public/paving.js");

const shapes = (o) => { const out = []; o.traverse((m) => m.isMesh && out.push(m)); return out; };
const weight = (o) => shapes(o).reduce((s, m) => s + m.geometry.index.count / 3, 0);
const whole = (o, name) => shapes(o).forEach((m) => Object.entries(m.geometry.attributes).forEach(([k, a]) => assert.ok(a.array.every(Number.isFinite), `${name} : ${k} contient un point perdu`)));

test("la grande mosquée est légère : deux formes, un seul minaret, le plus haut de tous", () => {
  const lights = [], g = grandMosque(lights), box = new THREE.Box3().setFromObject(g);
  whole(g, "grande mosquée");
  assert.equal(shapes(g).length, 2), assert.ok(weight(g) < 9000, `${weight(g)} triangles`);
  assert.ok(box.max.y > 58 && box.max.y < 72, `hauteur ${box.max.y}`), assert.ok(box.min.x > -50 && box.max.x < 50 && box.min.z > -46 && box.max.z < 48);
  // Au-dessus des toits, il ne reste que le minaret.
  const p = shapes(g)[0].geometry.attributes.position, high = [];
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 34) high.push(p.getX(i));
  assert.ok(Math.max(...high) - Math.min(...high) < 11, "un seul minaret");
  assert.equal(lights.length, 1, "une seule matière à allumer le soir");
});

test("les petites mosquées et les minarets de la tour partagent la même matière", () => {
  const a = smallMosque([]), b = minaret(50, 4.4, []);
  whole(a, "petite mosquée"), whole(b, "minaret");
  assert.equal(shapes(a)[0].material, shapes(b)[0].material), assert.ok(weight(a) < 1500 && weight(b) < 1000, `${weight(a)}, ${weight(b)}`);
});

test("on marche sur l'esplanade, pas dans les murs, et la prière du vendredi y tient", () => {
  assert.equal(walkable(200, 0), null, "dehors"), assert.equal(walkable(AXIS, 30), true), assert.equal(walkable(AXIS, 44), true, "les marches de l'entrée");
  for (const [x, z, what] of [[AXIS, -25, "la salle"], [-33, -16, "le minaret"], [-33, -3, "le porche"], [AXIS, 19, "la fontaine"], [-20, 42, "le muret"]]) assert.equal(walkable(x, z), false, what);
  assert.equal(heightOn(AXIS, 10), FLOOR), assert.equal(heightOn(300, 0), 0), assert.ok(heightOn(AXIS, 43) < FLOOR && heightOn(AXIS, 43) > 0);
  const j = createJumua();
  for (const s of j.spots) assert.ok(walkable(AXIS + s.x, s.z), `une place dans un mur : ${s.x}, ${s.z}`);
  for (const s of j.spots) for (const [x, , z] of s.entry.slice(1)) assert.ok(walkable(AXIS + x, z), `un chemin dans un mur : ${x}, ${z}`);
  for (const [x, z] of PALMS) assert.equal(walkable(x, z), false, "les dattiers sont dans les massifs");
});

test("le parvis entoure l'immeuble, rejoint le trottoir et reste léger", () => {
  for (const muslim of [false, true]) for (const [W, D, depth] of [[83.2, 42, 13.6], [30, 26, 14], [12, 12, undefined]]) {
    const g = forecourt(W, D, muslim, { depth }), box = new THREE.Box3().setFromObject(g);
    whole(g, `parvis ${W}`), assert.ok(weight(g) < 3000, `${weight(g)} triangles`), assert.equal(shapes(g).length, 2);
    assert.ok(box.min.x < -7 && box.max.x > W + 7 && box.min.z < -3 && Math.abs(box.max.z - D - (depth ?? 14)) < 0.1 && box.max.y < 1.6, JSON.stringify(box));
  }
  whole(solar(40, 70, 10, 5), "panneaux solaires");
});

test("le dallage s'ajoute au grain de la pierre, et deux dallages différents ne se confondent pas", () => {
  const std = THREE.ShaderLib.standard, s = { uniforms: {}, vertexShader: std.vertexShader, fragmentShader: std.fragmentShader }, a = paved(0xffffff, { w: 1, d: 1 }), b = paved(0xffffff, { w: 2, d: 1 });
  a.onBeforeCompile(s);
  assert.match(s.fragmentShader, /grainW\.y > 0\.6/), assert.match(s.fragmentShader, /tNoise/), assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey());
});
