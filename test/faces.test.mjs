import { test } from "node:test";
import assert from "node:assert/strict";
import "./three.mjs";
const { headShape, traitsOf } = await import("../public/features.js");

test("chaque agent garde ses traits, et l'équipe est variée", () => {
  const ids = Array.from({ length: 200 }, (_, i) => `a0000000-0000-4000-8000-${String(i).padStart(12, "0")}`), all = ids.map(traitsOf);
  assert.deepEqual(all[7], traitsOf(ids[7]));
  for (const [k, n] of [["jaw", 4], ["nose", 4], ["eyes", 4], ["brows", 3], ["mouth", 3]]) for (let v = 0; v < n; v++) assert.ok(all.filter((t) => t[k] === v).length > 200 / n / 2, `${k} ${v}`);
  assert.ok(new Set(all.map((t) => JSON.stringify([t.jaw, t.nose, t.eyes, t.brows, t.mouth]))).size > 100);
  assert.ok(all.filter((t) => t.freckles).length < 70);
});

test("un petit nez : il dépasse à peine du visage", () => {
  for (let jaw = 0; jaw < 4; jaw++) for (let nose = 0; nose < 4; nose++) {
    const g = headShape(false, jaw, nose);
    g.computeBoundingBox();
    assert.ok(g.boundingBox.min.z > -0.292, `${jaw} ${nose} : ${g.boundingBox.min.z}`);
    assert.ok(g.boundingBox.max.x < 0.31 && g.boundingBox.min.y > -0.31, "le visage reste sous la coiffe et le voile");
  }
});
