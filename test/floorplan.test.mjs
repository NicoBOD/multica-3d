import test from "node:test";
import assert from "node:assert/strict";
import { lanePath, plan, rowAt } from "../public/floorplan.js";

/** n agents répartis entre les états, de façon stable. */
const office = (n, mix = ["working", "idle", "rested", "blocked", "idle", "rested", "offline"]) => ({
  machines: [],
  agents: Array.from({ length: n }, (_, i) => {
    const s = mix[i % mix.length];
    return { id: `a${i}`, state: s === "rested" ? "idle" : s, today: s === "rested" ? { runs: 2 } : null };
  }),
});
const cases = [];
for (const n of [0, 1, 6, 25, 60, 120]) for (const dormN of [0, 5, 12]) for (const confN of [1, 4]) for (const compact of [false, true]) cases.push([n, { dormN, confN, compact }]);
cases.push([25, { prayer: { kind: "rest", prayer: true, per: 6, rows: 3, menRows: 2, w: 10.4, d: 11.1 } }]);

test("les salles restent dans le bâtiment et ne se touchent pas", () => {
  for (const [n, opt] of cases) {
    const p = plan(office(n), opt), what = `${n} agents ${JSON.stringify(opt)}`;
    for (const r of p.all) {
      assert.ok(r.x >= 4 && r.x + r.w <= p.W - 4 + 1e-6, `${what} : ${r.kind} dépasse en largeur`);
      assert.ok(r.z >= 3 && r.z + r.d <= p.D - 4, `${what} : ${r.kind} dépasse en profondeur`);
      assert.ok(r.w >= r.w0 - 1e-6 && r.d >= r.d0 - 1e-6, `${what} : ${r.kind} a rétréci`);
    }
    for (const [i, a] of p.all.entries()) for (const b of p.all.slice(i + 1)) {
      const apart = a.x + a.w + 1.5 <= b.x || b.x + b.w + 1.5 <= a.x || a.z + a.d + 4 <= b.z || b.z + b.d + 4 <= a.z;
      assert.ok(apart, `${what} : ${a.kind} et ${b.kind} trop proches`);
    }
  }
});

test("un étage large, pas un long couloir", () => {
  for (const [n, opt] of cases) {
    if (opt.compact) continue;
    const p = plan(office(n), opt), ratio = p.W / p.D;
    assert.ok(ratio > 1 && ratio < 2.4, `${n} agents ${JSON.stringify(opt)} : ${p.W.toFixed(0)} × ${p.D.toFixed(0)}`);
  }
});

test("on va de n'importe quelle salle à une autre sans traverser les murs", () => {
  for (const [n, opt] of cases) {
    const p = plan(office(n), opt);
    for (const a of p.all) for (const b of p.all) {
      const pts = lanePath(p, a.row, a.x + a.w / 2, b.row, b.x + b.w / 2);
      assert.equal(rowAt(p, a.z + a.d / 2), a.row);
      assert.equal(rowAt(p, pts[0][1]), a.row);
      for (let i = 1; i < pts.length; i++) {
        const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
        assert.ok(Math.abs(x0 - x1) < 1e-6 || Math.abs(z0 - z1) < 1e-6, "on marche droit, sans couper en biais");
        for (const r of p.all) {
          const hit = Math.max(x0, x1) > r.x - 0.4 && Math.min(x0, x1) < r.x + r.w + 0.4 && Math.max(z0, z1) > r.z - 0.4 && Math.min(z0, z1) < r.z + r.d + 0.4;
          assert.ok(!hit, `${n} agents ${JSON.stringify(opt)} : ${a.kind} → ${b.kind} traverse ${r.kind}`);
        }
      }
    }
  }
});
