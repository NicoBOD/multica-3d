import assert from "node:assert/strict";
import test from "node:test";
import { GAITS, footAt, reachLeg } from "../public/gait.js";

test("un pied posé recule à la vitesse du corps : il ne glisse pas", () => {
  for (const { duty } of Object.values(GAITS)) {
    const stride = 2;
    for (let c = 0.02; c < duty - 0.03; c += 0.02) {
      const [z0, y0] = footAt(c, stride, 0.2, duty), [z1, y1] = footAt(c + 0.01, stride, 0.2, duty);
      assert.ok(Math.abs(z1 - z0 - stride * 0.01) < 1e-9 && y0 === 0 && y1 === 0);
    }
    assert.ok(Math.abs(footAt(0.99999, stride, 0.2, duty)[0] - footAt(0, stride, 0.2, duty)[0]) < 1e-3, "le cycle se referme");
  }
});

test("au pas, au moins deux pieds portent toujours la bête", () => {
  for (const name of ["marche", "amble"]) for (let c = 0; c < 1; c += 0.01) {
    const { phase, duty } = GAITS[name];
    assert.ok(phase.filter((p) => footAt(c + p, 1, 0.2, duty)[1] === 0).length >= 2, `${name} à ${c}`);
  }
});

test("la patte atteint le point visé et se plie du bon côté", () => {
  for (const bend of [1, -1]) for (const [z, y] of [[0, -1.2], [0.4, -1.1], [-0.5, -0.9], [0.1, -0.5]]) {
    const [a, b] = reachLeg(z, y, 0.7, 0.67, bend), kz = -Math.sin(a) * 0.7, ky = -Math.cos(a) * 0.7, fz = kz - Math.sin(a + b) * 0.67, fy = ky - Math.cos(a + b) * 0.67;
    assert.ok(Math.hypot(fz - z, fy - y) < 0.002, `${fz} ${fy}`);
    // Le genou est devant (−z) la droite hanche-pied à l'avant, derrière à l'arrière.
    assert.ok((kz * y - ky * z) * bend > 0);
  }
  assert.ok(reachLeg(0, -9, 0.7, 0.67, 1).every(Number.isFinite), "trop loin : la patte se tend");
});
