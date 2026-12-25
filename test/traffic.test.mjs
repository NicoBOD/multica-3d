import assert from "node:assert/strict";
import test from "node:test";
import { THREE } from "./three.mjs";
import { HALF, RING, createTraffic } from "../public/traffic.js";

const { BIKE, CROSSINGS, ROAD, STOPS, lightAt } = await import("../public/street.js");
const { createCrowd } = await import("../public/crowd.js");
const lit = CROSSINGS.map((_, k) => k).filter((k) => CROSSINGS[k].light), free = CROSSINGS.findIndex((c) => !c.light);
const fleet = Array.from({ length: 18 }, (_, i) => ({ kind: i % 6 ? "car" : "bus", len: i % 6 ? 4.4 : 10, v0: i % 5 ? 9 + (i % 3) : 5, dir: i % 2 ? 1 : -1 }));
const wrap = (d) => ((d % RING) + RING) % RING;

test("la circulation avance vingt minutes sans collision ni feu grillé", () => {
  let wanted = false;
  const tr = createTraffic({ fleet, crossings: CROSSINGS, stops: STOPS, light: lightAt, walkers: (k) => k === free && wanted });
  const start = tr.cars.map((o) => o.roll ?? 0);
  let served = 0;
  const open = {}, crossed = {};
  for (let i = 0; i < 24000; i++) {
    const t = i * 0.05;
    wanted = t % 60 > 40;
    tr.step(0.05, t);
    for (const dir of [1, -1]) {
      const lane = tr.cars.filter((o) => o.dir === dir).sort((a, b) => a.s - b.s);
      lane.forEach((o, k) => {
        const next = lane[(k + 1) % lane.length];
        assert.ok(wrap(next.s - o.s) - (next.len + o.len) / 2 > 0.2, `véhicules trop proches à ${t} s`);
      });
    }
    // Dès qu'un piéton a pu s'engager, plus personne ne vient sur le passage jusqu'à la fin de son feu.
    for (const k of lit) {
      if (!lightAt(CROSSINGS[k], t).walk) open[k] = false;
      else if (tr.clear(k, t, 9)) (open[k] = true), (crossed[k] = (crossed[k] ?? 0) + 1);
      if (open[k]) assert.ok(!tr.on(k), `passage ${k} occupé à ${t} s`);
    }
    if (tr.cars.some((o) => o.dwell > 6.9)) served++;
  }
  tr.cars.forEach((o, i) => assert.ok(o.roll - start[i] > 1500, "tout le monde a avancé"));
  assert.ok(lit.every((k) => crossed[k] > 500), "les piétons ont leur tour");
  assert.ok(served > 0, "les bus s'arrêtent aux arrêts");
  assert.ok(tr.cars.every((o) => o.s >= -HALF - 1 && o.s <= HALF + 1));
});

test("sans feu, un piéton ne s'engage que si la voie est libre, et les voitures s'arrêtent pour lui", () => {
  const one = createTraffic({ fleet: [{ kind: "car", len: 4.4, v0: 10, dir: 1 }], crossings: CROSSINGS, light: lightAt, walkers: (k) => k === free });
  const at = CROSSINGS[free].x;
  one.cars[0].s = at - 40, one.cars[0].v = 10;
  assert.equal(one.clear(free, 0), false, "voiture qui arrive");
  for (let i = 0; i < 200; i++) one.step(0.05, 0);
  assert.ok(one.cars[0].v < 0.05 && one.cars[0].s + 2.2 <= at - 3.3, "arrêtée avant la ligne");
  assert.equal(one.clear(free, 0), true, "arrêtée : le piéton peut passer");
});

test("personne n'est renversé : ni voiture ni vélo sur un piéton, même après une pause", () => {
  for (const islam of [true, false]) {
    let crowd = null;
    const cars = createTraffic({ fleet, crossings: CROSSINGS, stops: STOPS, light: lightAt, walkers: (k) => crowd?.waiting.has(k), busy: (k) => crowd?.crossing.has(k) });
    crowd = createCrowd(new THREE.Group(), { traffic: cars, islam });
    const people = crowd.folk.filter((p) => p.mode === "cross"), bikes = crowd.bikeLane;
    let t = 0, crossed = 0;
    for (let i = 0; i < 12000; i++) {
      // Affichage lent, puis fenêtre mise en veille de temps en temps : l'heure saute, les feux aussi.
      t += i % 700 === 699 ? 13 + (i % 11) : i % 3 ? 0.1 : 0.3;
      cars.step(0.05, t), cars.step(0.05, t);
      crowd.tick(t, () => false);
      for (const p of people) if (p.state === "passe") {
        crossed++;
        for (const [lanes, z, half] of [[cars, ROAD.lane, 1.1], [bikes, BIKE, 0.35]]) for (const o of lanes.cars) {
          if (Math.abs(p.z - z[o.dir]) > half + 0.2) continue;
          assert.ok(Math.abs(p.x - lanes.xOf(o)) > o.len / 2 + 0.2, `${o.kind} sur un piéton à ${t.toFixed(1)} s`);
        }
      }
    }
    assert.ok(crossed > 3000, `les piétons traversent (${crossed})`);
    assert.ok([...cars.cars, ...bikes.cars].every((o) => o.roll > 800), "personne ne reste bloqué");
  }
});
