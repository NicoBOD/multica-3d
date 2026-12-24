import test from "node:test";
import assert from "node:assert/strict";
import { KEYS, PRAYER, PRAYER_LENGTH, PRAYER_STEPS, RIG, actPose, newPose, prayerPose, salat, walkPose } from "../public/poses.js";

const names = PRAYER_STEPS.map(([n]) => n).filter((n) => n !== "agenouille"); // simple passage vers le sol

test("la prière suit l'ordre de deux rakaas", () => {
  const rakaa = ["qiyam", "inclinaison", "redressement", "prosternation", "assise", "prosternation"];
  assert.deepEqual(names, ["debout", "takbir", ...rakaa, ...rakaa, "tachahoud", "salamDroite", "salamGauche", "assise", "doua", "assise"]);
});

test("les positions sont correctes : dos horizontal, front au sol, salut à droite puis à gauche", () => {
  const head = (p) => RIG.torsoY + p.y + (RIG.neckY + RIG.headUp) * Math.cos(p.lean);
  assert.ok(Math.abs(PRAYER.inclinaison.lean - Math.PI / 2) < 0.2);
  assert.ok(head(PRAYER.prosternation) < 0.4 && head(PRAYER.debout) > 1.7);
  assert.ok(PRAYER.salamDroite.turn < -1 && PRAYER.salamGauche.turn > 1);
  assert.ok(PRAYER.doua.ly > RIG.shoulderY + 0.3 && PRAYER.doua.nod < 0, "mains au-dessus des épaules, regard vers le ciel");
});

test("aucun saut dans la prière, y compris au moment où elle recommence", () => {
  const a = newPose(), b = newPose();
  const dt = 1 / 60;
  for (let t = 0; t < PRAYER_LENGTH + 1; t += dt) {
    prayerPose(a, t);
    prayerPose(b, t + dt);
    for (const k of KEYS) if (k !== "finger") assert.ok(Math.abs(a[k] - b[k]) < 0.09, `${k} saute à ${t.toFixed(2)} s`);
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
      for (const k of KEYS) if (k !== "finger") assert.ok(Math.abs(a[k] - b[k]) < 0.25, `${n} rakaas, ${k} à ${t.toFixed(1)} s`);
    }
  }
});

test("les gestes du mode muslim restent fluides et à portée de bras", () => {
  const a = newPose(), b = newPose();
  for (const kind of ["dhikr", "listen", "sermon", "wash", "eat"]) for (let t = 0; t < 80; t += 1 / 30) {
    actPose(a, kind, t, 1.3);
    actPose(b, kind, t + 1 / 30, 1.3);
    for (const k of KEYS) assert.ok(Number.isFinite(a[k]) && Math.abs(a[k] - b[k]) < 0.2, `${kind}, ${k} à ${t.toFixed(1)} s`);
  }
});
