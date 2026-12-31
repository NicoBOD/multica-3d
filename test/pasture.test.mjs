// Caravane et troupeau (mode muslim), dans le faux navigateur : personne ne se traverse.
import assert from "node:assert/strict";
import test from "node:test";
import { install } from "../scripts/faux-navigateur.mjs";
import { THREE } from "./three.mjs";
await install({});
const { createCaravan } = await import("../public/caravan.js"), { createFlock } = await import("../public/flock.js"), { createTrack, lotsOf, march } = await import("../public/lots.js");

const lots = lotsOf([{ x0: -53, x1: 53, z0: -27, z1: 37 }]), track = createTrack(lots.track);

test("à la halte, le premier dromadaire atteint l'eau et le meneur s'est écarté", () => {
  const caravan = createCaravan();
  caravan.setTrack(track);
  let t = 0;
  const at = (s) => (caravan.tick(s), caravan.beasts.map((b) => ({ ...b })));
  // Elle est arrêtée quand plus personne n'avance pendant deux secondes.
  while (Math.hypot(at(t)[0].x - at(t + 2)[0].x, at(t)[0].z - at(t + 2)[0].z) > 1e-6 && t < 200) t++;
  const [man, camel] = at(t + 1), far = (o) => Math.hypot(o.x - lots.track.trough[0], o.z - lots.track.trough[1]);
  assert.ok(far(camel) < 3.1, `le dromadaire est à ${far(camel).toFixed(2)} m de l'eau`);
  assert.ok(far(man) > 3.5 && Math.hypot(man.x - camel.x, man.z - camel.z) > 2.4, "le meneur n'est pas devant son museau");
});

test("le berger contourne la caravane, ou l'attend", () => {
  const flock = createFlock(), caravan = createCaravan(), man = flock.root.children.find((o) => o.isGroup && o.children.some((c) => c.isSkinnedMesh || c.type === "Group") && o.scale.x > 1);
  assert.ok(man, "le berger");
  flock.root.position.set(lots.flock.x, 0, lots.flock.z), caravan.setTrack(track);
  let near = Infinity, last = null, leap = 0;
  for (let t = 0; t < 400; t += 0.05) {
    caravan.tick(t), flock.setGuests(caravan.beasts), flock.tick(t);
    const x = man.position.x + lots.flock.x, z = man.position.z + lots.flock.z;
    for (const b of caravan.beasts) near = Math.min(near, Math.hypot(x - b.x, z - b.z) - b.r);
    if (last && t > 1) leap = Math.max(leap, Math.hypot(x - last[0], z - last[1]));
    last = [x, z];
  }
  assert.ok(near > -0.3, `${near.toFixed(2)} m`), assert.ok(leap < 0.6, `saut de ${leap.toFixed(2)} m`);
});
