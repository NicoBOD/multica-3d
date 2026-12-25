import test from "node:test";
import assert from "node:assert/strict";
import { BETWEEN, KEYS, ON_SEAT, PAD, PRAYER, PRAYER_LENGTH, PRAYER_STEPS, RIG, SOLE, actPose, newPose, prayerPose, salat, sitOn, waiting, walkPose } from "../public/poses.js";
import { lowest } from "./body.mjs";

const SWITCH = new Set(["finger", "page"]); // le doigt se lève d'un coup, et une page tournée revient à plat sans se voir
const names = PRAYER_STEPS.map(([n]) => n).filter((n) => n !== "agenouille"); // simple passage vers le sol

test("la prière suit l'ordre de deux rakaas", () => {
  const rakaa = ["qiyam", "inclinaison", "redressement", "prosternation", "assise", "prosternation"];
  assert.deepEqual(names, ["debout", "takbir", ...rakaa, ...rakaa, "tachahoud", "salamDroite", "salamGauche", "assise", "doua", "assise"]);
});

test("les positions sont correctes : dos horizontal, front au sol, salut à droite puis à gauche", () => {
  assert.ok(Math.abs(PRAYER.inclinaison.lean - Math.PI / 2) < 0.2);
  const { tête, mains } = lowest(PRAYER.prosternation);
  assert.ok(Math.abs(tête + SOLE) < 0.03 && Math.abs(mains + SOLE) < 0.03, "le front et les mains touchent le sol");
  assert.ok(lowest(PRAYER.debout).tête > 1.4);
  assert.ok(PRAYER.salamDroite.turn < -1 && PRAYER.salamGauche.turn > 1);
  assert.ok(PRAYER.doua.ly > RIG.shoulderY + 0.3 && PRAYER.doua.nod < 0, "mains au-dessus des épaules, regard vers le ciel");
});

test("aucun saut dans la prière, y compris au moment où elle recommence", () => {
  const a = newPose(), b = newPose();
  const dt = 1 / 60;
  for (let t = 0; t < PRAYER_LENGTH + 1; t += dt) {
    prayerPose(a, t);
    prayerPose(b, t + dt);
    for (const k of KEYS) if (!SWITCH.has(k)) assert.ok(Math.abs(a[k] - b[k]) < 0.09, `${k} saute à ${t.toFixed(2)} s`);
  }
});

test("tous les gestes donnent des nombres valides", () => {
  const p = newPose();
  for (const kind of ["desk", "sofa", "sleep", "meet", "meeting", "chat", "idle", "dua", "pray", "inconnu"])
    for (let t = 0; t < 70; t += 0.37) for (const k of KEYS) assert.ok(Number.isFinite(actPose(p, kind, t, 2.5, true)[k]), `${kind}.${k}`);
  for (let t = 0; t < 3; t += 0.05) for (const k of KEYS) assert.ok(Number.isFinite(walkPose(p, t, 1, true)[k]));
});

test("prière de 2, 3 ou 4 rakaas : deux prosternations par rakaa, un seul salut, sans aucun saut", () => {
  for (const n of [2, 3, 4]) {
    const { steps, length } = salat(n), names = steps.map(([name]) => name);
    assert.equal(names.filter((x) => x === "prosternation").length, n * 2);
    assert.equal(names.filter((x) => x === "inclinaison").length, n);
    assert.equal(names.filter((x) => x === "tachahoud").length, n > 2 ? 2 : 1);
    assert.equal(names.filter((x) => x === "salamDroite").length, 1);
    assert.equal(names.at(-2), "doua");
    const a = newPose(), b = newPose();
    for (let t = 0; t < length + 60; t += 1 / 30) {
      actPose(a, "salat", t, 0.7, n);
      actPose(b, "salat", t + 1 / 30, 0.7, n);
      for (const k of KEYS) if (!SWITCH.has(k)) assert.ok(Math.abs(a[k] - b[k]) < 0.25, `${n} rakaas, ${k} à ${t.toFixed(1)} s`);
    }
  }
});

test("les gestes du mode muslim restent fluides et à portée de bras", () => {
  const a = newPose(), b = newPose();
  for (const kind of ["dhikr", "quran", "teach", "study", "listen", "sermon", "wash", "eat", "serve"]) for (const held of [false, true]) for (let t = 0; t < 120; t += 1 / 30) {
    actPose(a, kind, t, 1.3, held);
    actPose(b, kind, t + 1 / 30, 1.3, held);
    for (const k of KEYS) assert.ok(Number.isFinite(a[k]) && (SWITCH.has(k) || Math.abs(a[k] - b[k]) < 0.2), `${kind}, ${k} à ${t.toFixed(1)} s`);
  }
});

// Pendant qu'on s'agenouille, les orteils se plient sous le pied, caché par la robe : on ne le mesure pas.
test("personne ne passe à travers le sol, debout, à genoux ou prosterné", () => {
  const p = newPose();
  const check = (what) => {
    for (const [part, y] of Object.entries(lowest(p))) if (part !== "genou" && !(part === "pieds" && what.startsWith("pray"))) assert.ok(y > -SOLE - 0.045, `${what} : ${part} à ${y.toFixed(2)}`);
  };
  for (const [name, pose] of Object.entries(PRAYER)) Object.assign(p, pose), check(name);
  for (const kind of ["pray", "dhikr", "quran", "teach", "study", "serve", "listen", "chat", "meeting", "dua", "sermon"]) for (let t = 0; t < 90; t += 0.5) actPose(p, kind, t, 0.7), check(`${kind} à ${t} s`);
});

test("assis : le bassin repose sur le siège, les cuisses ne s'y enfoncent pas et les pieds touchent le sol", () => {
  const p = newPose();
  for (const robe of [true, false]) for (const kind of ON_SEAT) for (const seat of [0.33, 0.375, 0.42]) for (let t = 0; t < 40; t += 0.7) {
    sitOn(actPose(p, kind, t, 1.3), kind, seat, robe);
    const low = lowest(p, robe), top = seat - SOLE, what = `${kind}, siège à ${seat}, ${robe ? "robe" : "pantalon"}`;
    const hip = RIG.hipY + p.y;
    assert.ok(Math.abs(hip - (robe ? PAD.robe : PAD.pants) - top) < 1e-9, `${what} : bassin`);
    if (kind === "eat") continue; // jambes repliées
    assert.ok(low.cuisses > top - 0.13, `${what} : cuisses à ${(low.cuisses - top).toFixed(2)} du siège`);
    assert.ok(low.pieds > -SOLE - 0.03 && low.pieds < -SOLE + 0.05, `${what} : pieds à ${low.pieds.toFixed(2)}`);
    assert.ok(low.genou > 0.3, `${what} : les genoux dépassent du bord`);
  }
});

test("entre deux prières, la salle mêle lecture, invocations et prière, sans prière juste avant l'appel", () => {
  const seen = (mode, calm) => new Set(Array.from({ length: 400 }, (_, i) => waiting(mode, i, ((i % 9) * 0.618) % 1, calm).act));
  assert.deepEqual([...seen("varie")].sort(), ["dhikr", "quran", "salat"]);
  assert.deepEqual([...seen("varie", true)].sort(), ["dhikr", "quran"]);
  assert.ok(seen("coran").has("quran") && !seen("coran").has("salat"));
  assert.deepEqual([...seen("invocations")], ["dhikr"]);
  assert.deepEqual([...seen("continu")], ["pray"]);
  assert.deepEqual(BETWEEN[0], "varie");
  const now = Array.from({ length: 9 }, (_, i) => waiting("varie", 1000, (i * 1.7 * 0.618) % 1).act);
  assert.ok(new Set(now).size >= 2, "tout le monde ne fait pas la même chose en même temps");
});

test("à table et au service du thé : la main droite mange, boit et tient la théière", () => {
  const p = newPose();
  let highest = 0, poured = 0;
  for (let t = 0; t < 90; t += 0.1) {
    actPose(p, "eat", t, 0.6);
    assert.ok(p.ly < 0.4, "la main gauche reste en bas");
    highest = Math.max(highest, p.ry);
    actPose(p, "serve", t, 0.6);
    assert.equal(p.tea, 1);
    if (p.pour > 0.9) poured = Math.max(poured, p.ry - p.ly);
  }
  assert.ok(highest > 0.8 && poured > 0.7, "le thé est versé de haut");
  assert.equal(actPose(p, "chat", 3, 0.4).tea, 0);
});

test("la page se tourne de gauche à droite et le livre reste présent pendant toute la lecture", () => {
  const p = newPose();
  let turned = 0, last = 0;
  for (let t = 0; t < 60; t += 1 / 30) {
    actPose(p, "quran", t, 0.4);
    assert.equal(p.book, 1);
    if (last > 0.99 && p.page < 0.01) turned++;
    last = p.page;
  }
  assert.ok(turned >= 2);
  assert.equal(actPose(p, "dhikr", 3, 0.4).book, 0);
});
