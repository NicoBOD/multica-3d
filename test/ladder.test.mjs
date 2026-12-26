import assert from "node:assert/strict";
import test from "node:test";

const { STEPS, createLadder } = await import("../public/ladder.js"), FREE = 1000 / 60, IDS = STEPS.map((s) => s.id);
/** Une machine : cost(ladder) = durée d'une image selon les marches descendues. */
const live = (ladder, cost, n) => Array.from({ length: n }, () => (ladder.measure(Math.max(FREE, cost(ladder)), FREE), ladder.list.join()));

test("une machine à l'aise garde toute la qualité", () => {
  const l = createLadder();
  live(l, () => 12, 50);
  assert.deepEqual(l.list, []);
});

test("quand la carte graphique freine, la finesse baisse d'abord, et seulement autant qu'il faut", () => {
  const l = createLadder();
  live(l, (l) => 40 - (l.on("finesse") ? 14 : 0), 10);
  assert.deepEqual(l.list, ["finesse"]);
});

test("quand le processeur freine, la finesse est rendue et l'on passe aux ombres, aux passants, puis à l'herbe", () => {
  const l = createLadder(), cost = (l) => 60 - (l.on("ombres") ? 12 : 0) - (l.on("passants") ? 14 : 0) - (l.on("herbe") ? 8 : 0);
  live(l, cost, 8);
  assert.deepEqual(l.list, ["ombres", "passants", "herbe"], "l'image reste fine : la baisser ne servait à rien");
});

test("tout revient quand la machine retrouve son souffle, marche par marche", () => {
  const l = createLadder();
  let load = 90;
  const cost = (l) => load - l.list.length * 9;
  live(l, cost, 12);
  assert.deepEqual(l.list, IDS);
  load = 10;
  const seen = [...new Set(live(l, cost, 40))];
  assert.deepEqual(seen.at(-1), "");
  assert.deepEqual(seen.map((s) => s.split(",").filter(Boolean).length).filter((n, i, a) => n !== a[i - 1]), [5, 4, 3, 2, 1, 0]);
});

test("une machine juste à la limite n'oscille pas sans fin", () => {
  const l = createLadder(), seen = live(l, (l) => (l.on("finesse") ? 16 : 40), 200);
  const changes = seen.filter((s, i) => i && s !== seen[i - 1]).length;
  assert.ok(changes < 24, `${changes} changements en 200 mesures`);
  assert.ok(seen.filter((s) => s === "finesse").length > 150);
});

test("un écran lent n'est pas une machine lente", () => {
  const l = createLadder();
  for (let i = 0; i < 30; i++) l.measure(33.4, 1000 / 30);
  assert.deepEqual(l.list, []);
});
