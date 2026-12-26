import { test } from "node:test";
import assert from "node:assert/strict";
import { THREE } from "./three.mjs";
const { moodAt, patchOf, roomLight } = await import("../public/roomlight.js");
const { sunAt } = await import("../public/sky.js");

test("la tache de soleil part de la baie et s'allonge quand le soleil baisse", () => {
  const wall = { x: 0, z: 0, dx: 0, dz: 1 }, reach = (hour) => {
    const d = sunAt(hour), pts = patchOf(wall, 0, 3, 0.4, 5, { x: d.x / d.y, z: d.z / d.y });
    return Math.max(...pts.map(([x]) => x));
  };
  assert.ok(reach(17.5) > 8, "de longues taches en fin de journée");
  assert.ok(reach(17.5) > reach(15) && reach(15) > 0);
  // Un point de la vitre à hauteur h retrouve sa place au sol en suivant le rayon.
  const [low, , high] = patchOf(wall, 0, 3, 1, 4, { x: -2, z: 0.5 });
  assert.deepEqual(low, [2, -0.5]), assert.deepEqual(high, [8, 1]);
});

test("douce à midi, chaude le soir, éteinte sous les nuages", () => {
  const noon = moodAt(sunAt(12).y, 1, 0), late = moodAt(sunAt(17.6).y, 0.6, 0.4), night = moodAt(0.8, 0, 1);
  assert.ok(noon.shade < 0.15 && noon.lamp === 0);
  assert.ok(late.sun > noon.sun && late.shade > noon.shade);
  assert.ok(night.sun === 0 && night.lamp > 1 && night.shade > 0.3);
  assert.equal(moodAt(0.5, 0, 0).sun, 0);
});

test("une matière n'est branchée qu'une fois, et garde ce qu'elle faisait déjà", () => {
  const m = new THREE.MeshStandardMaterial(), calls = [];
  m.onBeforeCompile = () => calls.push(1);
  roomLight(roomLight(m));
  const shader = { uniforms: {}, fragmentShader: "#include <common>\n#include <opaque_fragment>", vertexShader: "" };
  m.onBeforeCompile(shader);
  assert.equal(calls.length, 1);
  assert.ok(shader.uniforms.tRoom && shader.fragmentShader.split("roomShade > 0.0").length === 2);
  assert.notEqual(m.customProgramCacheKey(), roomLight(new THREE.MeshStandardMaterial()).customProgramCacheKey());
  assert.equal(roomLight(new THREE.MeshBasicMaterial()).userData.room, undefined);
});
