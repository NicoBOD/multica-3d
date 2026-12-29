import test from "node:test";
import assert from "node:assert/strict";
import { createLoop, createPace, DOZES, dozeMs } from "../public/pace.js";

const REFRESH = 1000 / 144;
/** Rythme d'un écran 144 Hz, déjà mesuré. */
const pace144 = () => {
  const p = createPace();
  for (let i = 0; i < 30; i++) p.beat(i * REFRESH);
  return p;
};

test("le rythme suit l'usage : geste, regard, autre fenêtre, absence", () => {
  const p = createPace();
  p.notice(0), p.touch(0);
  assert.equal(p.state(500), "active");
  assert.equal(p.state(5000), "calm");
  assert.equal(p.state(5000, true), "active"); // la caméra bouge encore
  p.focus(false, 6000);
  assert.equal(p.state(30_000), "calm"); // on vient de quitter la fenêtre
  assert.equal(p.state(90_000), "away");
  assert.equal(p.state(700_000), "asleep");
  p.focus(true, 700_001);
  assert.equal(p.state(700_002), "calm");
});

test("l'écran 144 Hz est reconnu et l'écart tombe sur un nombre entier de rafraîchissements", () => {
  const p = pace144();
  assert.ok(Math.abs(p.refresh - REFRESH) < 0.01);
  p.drawn(1000, 30);
  const every = p.wait(1000, 30) + p.refresh * 0.5;
  assert.ok(Math.abs(every / REFRESH - 5) < 0.01); // 28,8 images par seconde
  assert.equal(p.wait(1000 + 5 * REFRESH, 30), 0);
});

test("une image un peu en avance ne décale pas les suivantes", () => {
  const p = pace144();
  p.drawn(1000, 30);
  p.drawn(1000 + 4 * REFRESH, 30, true);
  assert.ok(Math.abs(p.wait(1000 + 5 * REFRESH, 30) - 4.5 * REFRESH) < 0.01);
});

test("la durée visée suit l'écran : 20 ms à 100 Hz pour 60 images par seconde", () => {
  const p = createPace();
  for (let i = 0; i < 30; i++) p.beat(i * 10);
  assert.ok(Math.abs(p.every(60) - 20) < 0.01);
});

/** Navigateur simulé : hz = écran ; stale = donne l'heure du rafraîchissement précédent si on demande en cours de route. */
async function run({ hz, stale, rates, seconds = 4, cost = 0 }) {
  const saved = {}, step = 1000 / hz, tasks = [];
  let clock = 0, id = 0, calls = 0;
  const add = (at, run) => (tasks.push({ at, run, id: ++id }), id), drop = (n) => { const i = tasks.findIndex((x) => x.id === n); if (i >= 0) tasks.splice(i, 1); };
  const fake = {
    performance: { now: () => clock }, document: { hasFocus: () => true }, addEventListener() {},
    setTimeout: (f, ms) => add(clock + Math.max(ms, 0) + 0.3, f), clearTimeout: drop, cancelAnimationFrame: drop,
    requestAnimationFrame(f) {
      const slot = Math.floor(clock / step + 1e-6), late = clock - slot * step > 1;
      return stale && late ? add(clock, () => (calls++, f(slot * step))) : add((slot + 1) * step, () => (calls++, f((slot + 1) * step)));
    },
  };
  for (const k in fake) (saved[k] = Object.getOwnPropertyDescriptor(globalThis, k)), Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true });
  const at = [];
  let loop;
  try {
    loop = createLoop({ host: {}, rates: () => rates, moving: () => false, draw: () => (at.push(clock), (clock += cost)) });
    while (tasks.length && clock < seconds * 1000) {
      tasks.sort((a, b) => a.at - b.at || a.id - b.id);
      const x = tasks.shift();
      clock = Math.max(clock, x.at);
      x.run();
    }
    loop.pause(true);
    assert.equal(tasks.length, 0, "en pause, plus rien n'est programmé");
  } finally {
    for (const k in saved) saved[k] ? Object.defineProperty(globalThis, k, saved[k]) : delete globalThis[k];
  }
  const late = at.filter((t) => t > 1500);
  return { fps: (late.length - 1) / ((late.at(-1) - late[0]) / 1000), calls: calls / (clock / 1000) };
}

const rates = { active: 60, calm: 30, away: 15, asleep: 10 };
for (const hz of [60, 144]) for (const stale of [false, true]) {
  test(`écran ${hz} Hz${stale ? ", heure en retard" : ""} : 30 images par seconde sans réveil inutile`, async () => {
    const r = await run({ hz, stale, rates, cost: 6 });
    assert.ok(r.fps > 27 && r.fps < 31, `${r.fps} images par seconde`);
    assert.ok(r.calls < r.fps * 1.5 + 6, `${r.calls} réveils par seconde`);
  });
}

test("au repos : 20 images par seconde en « Belle », sur un écran de 60 Hz comme de 144 Hz, et le geste rend la pleine cadence", async () => {
  await import("./three.mjs");
  const { LEVELS } = await import("../public/render.js"), rates = LEVELS.belle.fps;
  assert.deepEqual([rates.active, rates.calm], [60, 20]);
  for (const hz of [60, 144]) {
    const p = createPace();
    for (let i = 0; i < 30; i++) p.beat((i * 1000) / hz);
    assert.ok(Math.abs(1000 / p.every(rates.calm) - 20) < 1, `${hz} Hz`);
  }
  const p = createPace();
  p.notice(0);
  assert.equal(p.state(5000), "calm");
  p.touch(5001);
  assert.equal(p.state(5002), "active");
});

const MIN = 60_000;

test("veille : sans geste pendant le délai, plus rien à dessiner", () => {
  const p = createPace();
  p.notice(0), p.touch(0);
  assert.equal(p.state(5 * MIN - 1, false, 5 * MIN), "calm");
  assert.equal(p.state(5 * MIN, false, 5 * MIN), "veille");
  assert.equal(p.state(5 * MIN, true, 5 * MIN), "active"); // la caméra bouge : on reste éveillé
  p.notice(5 * MIN); // la souris passe
  assert.equal(p.state(5 * MIN + 1000, false, 5 * MIN), "calm");
  assert.equal(p.state(60 * MIN), "asleep"); // veille « Jamais » : le ralenti d'avant reste
});

test("veille : 5 minutes d'office, réglable, « Jamais » possible", () => {
  assert.deepEqual(Object.keys(DOZES), ["0", "1", "5", "15"]);
  assert.equal(dozeMs(null), 5 * MIN);
  assert.equal(dozeMs("n'importe quoi"), 5 * MIN);
  assert.equal(dozeMs("toString"), 5 * MIN);
  assert.equal(dozeMs("1"), MIN);
  assert.equal(dozeMs("0"), 0);
});

/** La boucle dans un navigateur simulé à 60 Hz : go(ms) fait passer le temps, fire(type) fait un geste. */
function sim(sleepAfter) {
  const saved = {}, step = 1000 / 60, tasks = [], heard = new Map(), dozed = [];
  let clock = 0, id = 0, drawn = 0;
  const add = (at, run) => (tasks.push({ at, run, id: ++id }), id), drop = (n) => { const i = tasks.findIndex((x) => x.id === n); if (i >= 0) tasks.splice(i, 1); };
  const fake = {
    performance: { now: () => clock }, document: { hasFocus: () => true, hidden: false },
    addEventListener: (type, f) => (heard.get(type) ?? heard.set(type, []).get(type)).push(f),
    setTimeout: (f, ms) => add(clock + Math.max(ms, 0) + 0.3, f), clearTimeout: drop, cancelAnimationFrame: drop,
    requestAnimationFrame: (f) => add((Math.floor(clock / step + 1e-6) + 1) * step, () => f(clock)),
  };
  for (const k in fake) (saved[k] = Object.getOwnPropertyDescriptor(globalThis, k)), Object.defineProperty(globalThis, k, { value: fake[k], configurable: true, writable: true });
  const loop = createLoop({ host: { contains: () => true }, rates: () => ({ active: 60, calm: 20, away: 12, asleep: 5 }), moving: () => false, draw: () => drawn++, sleepAfter, onDoze: (on) => dozed.push(on) });
  return {
    loop, dozed,
    get tasks() { return tasks.length; },
    /** Fait passer ms millisecondes et rend le nombre d'images dessinées entre-temps. */
    go(ms) {
      const end = clock + ms, before = drawn;
      for (;;) {
        tasks.sort((a, b) => a.at - b.at || a.id - b.id);
        if (!tasks.length || tasks[0].at > end) break;
        const x = tasks.shift();
        (clock = x.at), x.run();
      }
      clock = end;
      return drawn - before;
    },
    fire: (type, e = { buttons: 0 }) => heard.get(type)?.forEach((f) => f(e)),
    restore() {
      for (const k in saved) saved[k] ? Object.defineProperty(globalThis, k, saved[k]) : delete globalThis[k];
    },
  };
}
const withSim = (sleepAfter, body) => {
  const s = sim(sleepAfter);
  try {
    body(s);
  } finally {
    s.restore();
  }
};

test("veille : la boucle s'arrête tout à fait, puis chaque geste la relance", () => {
  withSim(() => MIN, (s) => {
    assert.ok(s.go(59_000) > 1000);
    s.go(2000);
    assert.deepEqual(s.dozed, [true]);
    assert.equal(s.tasks, 0, "aucune image ni minuterie en attente");
    assert.equal(s.go(10 * MIN), 0);
    for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "touchmove", "focus", "visibilitychange"]) {
      s.fire(type);
      assert.ok(s.go(1000) > 0, type);
      assert.equal(s.dozed.at(-1), false, type);
      s.go(2 * MIN);
      assert.equal(s.dozed.at(-1), true, type);
    }
  });
});

test("veille : un redimensionnement redessine, et « Jamais » ne s'endort pas", () => {
  withSim(() => MIN, (s) => {
    s.go(2 * MIN);
    s.loop.wake();
    assert.ok(s.go(1000) > 0);
  });
  withSim(() => 0, (s) => {
    s.go(30 * MIN);
    assert.ok(s.go(1000) > 0);
    assert.deepEqual(s.dozed, []);
  });
});

test("veille : changer le délai pendant le sommeil réveille, et la mise en pause efface le bandeau", () => {
  let delay = MIN;
  withSim(() => delay, (s) => {
    s.go(2 * MIN);
    delay = 0;
    s.loop.wake();
    assert.ok(s.go(5 * MIN) > 100);
    delay = MIN;
    s.go(2 * MIN);
    assert.equal(s.dozed.at(-1), true);
    s.loop.pause(true); // on passe à la vue « Liste »
    assert.equal(s.dozed.at(-1), false);
    assert.equal(s.go(MIN), 0);
    s.loop.pause(false);
    assert.ok(s.go(1000) > 0);
  });
});
