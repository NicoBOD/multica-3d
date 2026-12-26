import { test } from "node:test";
import assert from "node:assert/strict";
import "./three.mjs";
const { DOT, PIN, arrange } = await import("../public/tags.js");

const agent = (x, y, more = {}) => ({ x, y, agent: true, pr: 20, full: [100, 20], mini: null, ...more });
const busy = (x, y, more = {}) => agent(x, y, { pr: 70, full: [190, 60], mini: [100, 22], ...more });
const forms = (list, pin) => arrange(list, pin).map((o) => o.form);

test("de loin : une pastille par agent, un point quand deux agents se touchent", () => {
  assert.deepEqual(forms([agent(0, 0, { pinned: true }), agent(60, 0, { pinned: true }), agent(66, 2, { pinned: true })]), ["pin", "pin", "dot"]);
  assert.deepEqual(forms([agent(0, 0, { pinned: true }), agent(PIN * 0.8, 0, { pinned: true })]), ["pin", "pin"], "deux pastilles peuvent se chevaucher un peu");
});

test("de près : le nom d’abord, les travaux s’il reste de la place, jamais plus d’un cran", () => {
  assert.deepEqual(forms([busy(0, 0), busy(400, 0)]), ["full", "full"]);
  assert.deepEqual(forms([busy(0, 0), busy(120, 0)]), ["mini", "mini"], "chacun son nom avant les détails d’un seul");
  const pile = arrange(Array.from({ length: 6 }, (_, i) => busy(i * 8, i)));
  assert.ok(pile.every((o) => o.dy <= 24), "pas d’escalier");
  assert.equal(pile.filter((o) => o.form === "mini").length, 2);
});

test("aucune étiquette n’en cache une autre", () => {
  let s = 5;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, list = Array.from({ length: 40 }, (_, i) => (i % 9 ? busy(rnd() * 900, rnd() * 500) : { x: rnd() * 900, y: rnd() * 500, pr: 90, full: [90, 24] }));
  const boxes = arrange(list).flatMap((o, i) => (["full", "mini"].includes(o.form) ? [[list[i], o.form === "mini" ? list[i].mini : list[i].full, o.dy]] : [])).map(([p, [w, h], dy]) => [p.x - w / 2, p.y - dy - h, p.x + w / 2, p.y - dy]);
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) assert.ok(a[0] >= b[2] - 2 || b[0] >= a[2] - 2 || a[1] >= b[3] - 1 || b[1] >= a[3] - 1);
});

test("sélection, visites et répliques", () => {
  assert.deepEqual(arrange([busy(0, 0, { pr: 100, keep: true }), agent(5, 0)]).map((o) => o.form), ["full", "none"]);
  assert.deepEqual(forms([busy(0, 0, { pr: 100, keep: true, pinned: true, full: [200, 85] }), agent(30, 0, { pinned: true })]), ["full", "pin"], "de loin, le voisin garde son portrait");
  const [a, b] = arrange([busy(0, 0, { pr: 110, keep: true, rise: true }), busy(20, 0, { pr: 110, keep: true, rise: true })]);
  assert.equal(a.dy, 0), assert.equal(b.dy, 62, "le second visiteur monte au-dessus du premier");
  const [says, mute] = arrange([agent(0, 0, { pr: 80, pinned: true, say: [160, 50] }), agent(40, 0, { pr: 80, pinned: true, say: [160, 50] })]);
  assert.equal(says.hush, undefined), assert.deepEqual([mute.form, mute.hush], ["pin", true]);
  assert.ok(DOT < PIN);
});

test("une salle perd sa précision avant de disparaître", () => {
  const room = (x, more) => ({ x, y: 0, pr: 90, full: [90, 24], mini: null, ...more });
  assert.deepEqual(forms([room(0, { full: [220, 24], mini: [110, 24] }), room(140)]), ["mini", "full"]);
  assert.deepEqual(forms([room(0, { full: [220, 24], mini: [110, 24] }), room(240)]), ["full", "full"]);
});
