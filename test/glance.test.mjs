import { test } from "node:test";
import assert from "node:assert/strict";
import { lasting, tooSmall } from "../public/glance.js";

test("de loin les gros chiffres, de près la liste, sans hésiter entre les deux", () => {
  const slope = Math.tan((20 * Math.PI) / 180), at = (d, was) => tooSmall(0.2, d, 700, slope, was);
  assert.equal(at(10, false), false), assert.equal(at(50, false), true);
  let changes = 0, was = false;
  for (let i = 0; i < 200; i++) {
    const next = at(22 + Math.sin(i) * 1.5, was); // la caméra tremble autour de la limite
    if (next !== was) changes++, (was = next);
  }
  assert.ok(changes <= 1, `${changes} changements`);
});

test("durées courtes", () => {
  assert.deepEqual(lasting(25 * 60_000), ["25", "min"]), assert.deepEqual(lasting(5 * 3600_000), ["5", "h"]), assert.deepEqual(lasting(72 * 3600_000), ["3", "jours"]), assert.deepEqual(lasting(-5), ["0", "min"]);
});
