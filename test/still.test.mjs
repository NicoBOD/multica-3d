// « Réduire les animations » demandé par le système, dans le faux navigateur.
import assert from "node:assert/strict";
import test from "node:test";
import { open } from "../scripts/banc.mjs";
import { clear, drawn, step } from "../scripts/faux-navigateur.mjs";

const { Object3D } = await import("three"), dozes = [];
let world = null;
Object3D.prototype.onBeforeRender = (renderer, scene) => void (scene.children.length > 9 && (world = scene));
const { scene, data, run, settle } = await open({ quality: "legere", handlers: { onDoze: (on) => dozes.push(on) }, prepare() {
  globalThis.matchMedia = (q) => Object.assign(new EventTarget(), { matches: /reduced-motion/.test(q) });
} });

for (const mode of ["normal", "muslim"]) test(`animations réduites, mode ${mode} : rien ne bouge tout seul, et rien n'est dessiné pour rien`, async () => {
  if (mode === "muslim") scene.setMuslim(true);
  scene.goTo("tout"), run(5), await settle(), run(120);
  const before = places();
  run(90);
  const after = places(), moved = [...before].filter(([o, v]) => after.get(o) !== v).map(([o]) => `${o.name || o.type} ${o.parent?.name ?? ""}`);
  assert.deepEqual(moved, []);
  // Au repos, plus aucune image, sauf une seconde toutes les trente secondes pour l'heure et la lumière.
  let quiet = 0, best = 0;
  for (let i = 0; i < 400; i++) clear(), step(), (quiet = drawn.calls ? 0 : quiet + 1), (best = Math.max(best, quiet));
  assert.ok(best > 150, `${best} images de suite sans rien dessiner`);
  // Un agent change d'état : il est à sa nouvelle place dès la première image, puis tout se repose.
  const team = data.agents.map((a, i) => (i === 4 ? { ...a, state: a.state === "working" ? "blocked" : "working", work: [] } : a));
  scene.update({ ...data, agents: team }), clear(), step(), step(), step();
  assert.ok(drawn.calls > 0, "la nouvelle lecture se voit");
  const now = places();
  for (let i = 0; i < 20; i++) step();
  assert.deepEqual([...now].filter(([o, v]) => places().get(o) !== v && o.isInstancedMesh !== true).length, 0);
  assert.deepEqual(dozes.filter(Boolean), [], "pas de message de veille");
});
test("animations réduites : une réunion filmée change de plan toute seule", () => {
  const eye = () => { const e = scene.ears(); return [e.x, e.y, e.z].map(Math.round).join(); }, id = data.meetings[0].id;
  scene.update(data), scene.goTo("tout"), run(5);
  for (let i = 0; i < 200; i++) step();
  const before = eye();
  scene.film(id), step(), step(), step();
  assert.notEqual(eye(), before, "sans toucher à rien"), scene.film(null);
});
/** Place de chaque objet, et de chaque exemplaire des lots. */
function places() {
  const out = new Map();
  world.traverseVisible((o) => !o.userData.isLabel && out.set(o, [...o.position, ...o.quaternion, ...o.scale].map((v) => v.toFixed(3)).join() + (o.isInstancedMesh ? o.instanceMatrix.array.reduce((s, v) => (s * 31 + Math.round(v * 100)) | 0, 7) : "")));
  return out;
}
