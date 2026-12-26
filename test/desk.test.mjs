import assert from "node:assert/strict";
import { test } from "node:test";
import { SPOTS, TOP, deskPoint, deskWay, leftOf } from "../public/desk.js";
import { plan } from "../public/floorplan.js";
import { trail } from "../public/trail.js";

const V = (x, y, z) => ({ x, y, z });
test("les objets d'un poste suivent le côté de la table, et ne se marchent pas dessus", () => {
  const here = { rot: 0, pos: V(10, 26.1, 5) }, there = { rot: Math.PI, pos: V(10, 26.1, 3) };
  assert.deepEqual(deskPoint(here, 26, 0.8, 0, 0.1).map((v) => +v.toFixed(2)), [10.8, 26 + TOP, 4.1]);
  assert.deepEqual(deskPoint(there, 26, 0.8, 0, 0.1).map((v) => +v.toFixed(2)), [9.2, 26 + TOP, 3.9]);
  const near = [...SPOTS.keepsakes, SPOTS.parcel];
  // Deux postes voisins sont à deux mètres l'un de l'autre.
  for (const [i, a] of near.entries()) for (const [j, b] of near.entries()) for (const dx of [0, 2]) if (i !== j || dx) assert.ok(Math.hypot(a[0] - b[0] - dx, a[1] - b[1]) > 0.27, `${i} et ${j}`);
  for (const [x, z] of near) assert.ok(Math.abs(x) <= 1 && Math.abs(z) < 0.45 && !(Math.abs(x) < 0.5 && z < -0.2), "sur le plateau, pas derrière l'écran");
});

test("le voisin de gauche dépend du côté de la table", () => {
  const near = [0, 2, 4].map((x) => ({ rot: 0, pos: V(x, 26.1, 5) })), far = [0, 2, 4].map((x) => ({ rot: Math.PI, pos: V(x, 26.1, 2) })), all = [...near, ...far];
  assert.equal(leftOf(near[1], all), near[0]);
  assert.equal(leftOf(far[1], all), far[2], "en face, la gauche est de l'autre côté");
  assert.equal(leftOf(near[0], all), null), assert.equal(leftOf(far[2], all), null);
});

test("le chemin jusqu'à un poste passe par la porte et finit à côté de la chaise", () => {
  const p = plan({ agents: [{ state: "working" }, { state: "idle" }], machines: [] }), site = { p, ox: 0, oz: 0 }, room = p.rooms[0], x0 = -p.W / 2, z0 = -p.D / 2;
  const door = V(x0 + room.x + room.w / 2, 0, z0 + room.z + room.d + 0.8), inside = V(door.x, 0, door.z - 1.4), end = V(x0 + room.x + 1, 0, inside.z - 1), behind = V(x0 + room.x + 4, 0, end.z - 1);
  const st = { rot: 0, pos: V(behind.x, 0, behind.z - 0.9), entry: [door, inside, V(end.x, 0, inside.z), end, behind] };
  const way = trail(deskWay(site, st, V(x0 + p.reception.x + 7, 0, z0 + p.reception.z + 9), 26, 26.12, 1)), last = way.at(way.length);
  assert.ok(Math.abs(last.x - st.pos.x - 1) < 1e-6 && Math.abs(last.z - st.pos.z) < 1e-6);
  assert.ok(way.points.some(([x, , z]) => x === door.x && z === door.z));
  // On n'avance jamais de plus que prévu, et jamais à travers les autres salles.
  for (let d = 0; d < way.length; d += 0.25) {
    const { x, z } = way.at(d);
    for (const r of p.all) if (r !== room && r !== p.reception) assert.ok(!(x > x0 + r.x + 0.1 && x < x0 + r.x + r.w - 0.1 && z > z0 + r.z + 0.1 && z < z0 + r.z + r.d - 0.1), r.kind);
  }
});

test("un trajet : distance, cap et bouts", () => {
  const w = trail([[0, 1, 0], [0, 1, 0], [0, 1, -4], [3, 1, -4]]);
  assert.equal(w.length, 7);
  assert.deepEqual({ ...w.at(2) }, { x: 0, y: 1, z: -2, a: 0 });
  assert.equal(w.at(-5).z, 0);
  assert.equal(w.at(99).x, 3);
  assert.equal(+w.at(5).a.toFixed(3), -1.571);
  assert.equal(trail([[1, 2, 3]]).at(4).x, 1);
});
