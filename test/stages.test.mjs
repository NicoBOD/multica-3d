import assert from "node:assert/strict";
import test from "node:test";

const { createSite, finish } = await import("../public/stages.js");

/** Chantier dont chaque étape coûte cost millisecondes à une horloge simulée. */
function yard(cost = 10) {
  let now = 0, ready = 0;
  const log = [], site = createSite({ clock: () => now, onDone: () => ready++ });
  const job = (key, n) => site.add(key, function* () {
    for (let i = 0; i < n; i++) log.push(`${key}${i}`), (now += cost), i < n - 1 && (yield);
  });
  return { site, job, log, ready: () => ready };
}

test("une suite d'étapes faite d'un trait rend son résultat", () => {
  assert.equal(finish((function* () { yield; yield; return 7; })()), 7);
});

test("chaque image fait un petit bout, dans l'ordre, et la fin est annoncée une fois", () => {
  const { site, job, log, ready } = yard();
  job("rue", 3), job("arbres", 2);
  site.work(15);
  assert.deepEqual(log, ["rue0", "rue1"]);
  assert.ok(site.busy);
  site.work(1);
  assert.deepEqual(log, ["rue0", "rue1", "rue2"], "une étape au moins, même sans temps");
  site.work(100);
  assert.deepEqual(log.slice(3), ["arbres0", "arbres1"]);
  assert.ok(!site.busy && ready() === 1);
  site.work(100);
  assert.equal(ready(), 1);
});

test("quelqu'un arrive avant la fin : tout est terminé d'un coup", () => {
  const { site, job, log, ready } = yard();
  job("rue", 5), job("gens", 5), site.work(1), site.finish();
  assert.equal(log.length, 10);
  assert.equal(ready(), 1);
});

test("une pièce est demandée une seule fois, et une pièce ratée n'arrête pas les autres", () => {
  const { site, job, log } = yard(), say = console.error;
  job("rue", 2), job("rue", 2), site.add("panne", () => { throw new Error("essai"); }), job("mer", 1);
  console.error = () => {};
  try {
    site.finish();
  } finally {
    console.error = say;
  }
  assert.deepEqual(log, ["rue0", "rue1", "mer0"]);
});
