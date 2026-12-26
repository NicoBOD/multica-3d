import { test } from "node:test";
import assert from "node:assert/strict";
import { later, lazy, only, preload } from "../public/lazy.js";

const screen = () => {
  const log = [];
  return { log, open: (x) => (log.push(`open ${x}`), x), close: () => log.push("close"), show: (x) => log.push(`show ${x}`), get active() { return true; } };
};

test("rien n'est chargé tant que l'écran ne sert pas ; les appels ignorables se taisent", async () => {
  let taken = 0;
  const s = screen(), x = lazy(async () => (taken++, {}), () => s, { close: () => {}, active: false, id: null, show: only((on) => on) });
  x.close();
  x.show(null);
  assert.deepEqual([x.active, x.id, taken], [false, null, 0]);
  assert.equal(await x.open(3), 3);
  assert.deepEqual([x.active, taken, s.log.join()], [true, 1, "open 3"]);
  x.close();
  assert.equal(taken, 1);
});

test("pendant le chargement, tous les appels gardent leur ordre", async () => {
  const s = screen(), x = lazy(async () => ({}), () => s, { close: () => {}, show: only((on) => on) });
  x.show(1), x.close();
  await x.open(2);
  assert.deepEqual(s.log, ["show 1", "close", "open 2"]);
});

test("un échec se dit, puis se retente à l'appel suivant", async () => {
  let n = 0, said = 0;
  const s = screen(), x = lazy(async () => { if (!n++) throw new Error("hors ligne"); return {}; }, () => s, {}, { onError: () => said++ });
  assert.equal(await x.open(1), undefined);
  assert.equal(said, 1);
  assert.equal(await x.open(2), 2);
});

test("ce n'est pas une promesse : on peut le rendre depuis une fonction async", async () => {
  const x = lazy(async () => assert.fail("ne doit pas se charger"), screen);
  assert.equal(await (async () => x)() === x, true);
});

test("d'avance : ce qui n'a pas servi, une seule fois, sans rien construire", async () => {
  const order = [];
  const a = lazy(async () => (order.push("a"), {}), () => assert.fail("pas construit"));
  lazy(async () => { order.push("b"); throw new Error("hors ligne"); }, screen);
  later(async () => order.push("c"));
  await preload({ rest: async () => {} });
  assert.deepEqual(order.slice(-3), ["a", "b", "c"]);
  await preload({ rest: async () => {} });
  assert.equal(order.length, 3);
  assert.ok(a);
});

test("un appel enveloppé passe d'abord, avant comme après le chargement", async () => {
  const s = screen(), x = lazy(async () => ({}), () => s), seen = [];
  const show = x.open;
  x.open = (v) => (seen.push(v), show(v));
  await x.open(1);
  await x.open(2);
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(s.log, ["open 1", "open 2"]);
});
