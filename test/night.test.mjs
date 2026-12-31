// La nuit en mode muslim, dans le faux navigateur : le pays s'assombrit, le bureau reste éclairé.
import assert from "node:assert/strict";
import test from "node:test";
import { open } from "../scripts/banc.mjs";

const { Object3D } = await import("three");
let world = null;
Object3D.prototype.onBeforeRender = (renderer, scene) => void (scene.children.length > 9 && (world = scene));
const { scene, run, settle } = await open({ mode: "muslim", quality: "eco" });

test("la nuit, souk, pré, jardin et médina s'assombrissent ; leurs jumelles du bureau, non", async () => {
  await settle(), scene.goTo("souk"), run(20);
  const light = () => {
    const out = new Map();
    world.traverse((o) => o.isMesh && [o.material].flat().forEach((m) => m.color && out.set(m, m.color.r + m.color.g + m.color.b)));
    return out;
  };
  const day = light();
  scene.setHour(22), run(3);
  const night = light(), dark = [...day].filter(([m, v]) => v > 0.1 && night.get(m) < v * 0.75).map(([m]) => m);
  assert.ok(dark.length > 40, `${dark.length} matières assombries`);
  const shared = dark.map((m) => Object.getPrototypeOf(m)).filter((m) => m.isMeshStandardMaterial && day.has(m));
  assert.ok(shared.length > 3, `${shared.length} matières servent aussi ailleurs`);
  for (const m of shared) assert.equal(night.get(m), day.get(m));
  scene.setHour(12), run(3);
  for (const [m, v] of light()) if (day.has(m)) assert.ok(Math.abs(v - day.get(m)) < 1e-6, "au matin, tout revient");
});
