import assert from "node:assert/strict";
import { test } from "node:test";
import { TEACHER_Z, circlePlaces, seatCircle } from "../public/circle.js";

// Mesures de la salle de prière (muslim.js).
const room = (per, menRows) => ({ w: per * 1.3 + 2.6, end: 5.05 + (menRows - 1) * 2.35 + 0.7, n: menRows * per });

test("cercle : une place pour chacun, face à l'enseignant et sans se gêner", () => {
  for (const per of [6, 7, 9]) for (const menRows of [1, 2, 3, 4]) {
    const r = room(per, menRows), { teacher, places } = circlePlaces(r), what = `${per} par rang, ${menRows} rangs`;
    assert.ok(places.length >= r.n, `${what} : ${places.length} places pour ${r.n}`);
    places.forEach((p, i) => {
      assert.ok(p.z <= r.end && p.x > 1.4 && p.x < r.w - 1.4, what);
      // Il regarde l'enseignant : son devant est vers -z tourné de rot.
      const d = Math.hypot(teacher.x - p.x, teacher.z - p.z);
      assert.ok(Math.abs(-Math.sin(p.rot) - (teacher.x - p.x) / d) < 1e-9 && Math.abs(-Math.cos(p.rot) - (teacher.z - p.z) / d) < 1e-9);
      for (const q of places.slice(i + 1)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 0.95, `${what} : deux places trop proches`);
    });
    assert.equal(teacher.z, TEACHER_Z);
  }
});

test("cercle : l'imam enseigne, les hommes autour, les femmes sur leurs rangs", () => {
  const spots = [{ zone: "imam" }, ...Array(6).fill(0).map((_, i) => ({ zone: "barbe", i })), ...Array(6).fill(0).map((_, i) => ({ zone: "hijab", i }))];
  const circle = circlePlaces(room(6, 1));
  const out = seatCircle(new Map([["a", spots[0]], ["b", spots[1]], ["c", spots[3]], ["d", spots[7]]]), spots, circle);
  assert.equal(out.get("a"), circle.teacher);
  assert.equal(out.get("b"), circle.places[0]);
  assert.equal(out.get("c"), circle.places[2]);
  assert.deepEqual([out.get("d").kind, out.get("d").zone], ["study", "hijab"]);
  const women = seatCircle(new Map([["e", spots[8]], ["d", spots[7]]]), spots, circle);
  assert.equal(women.get("d"), circle.teacher, "entre femmes, la première enseigne");
  assert.equal(seatCircle(new Map([["b", spots[1]]]), spots, circle).get("b"), circle.places[0], "seul, on étudie");
});
