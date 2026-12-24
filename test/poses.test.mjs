import test from "node:test";
import assert from "node:assert/strict";
import { KEYS, PRAYER, PRAYER_LENGTH, PRAYER_STEPS, RIG, actPose, newPose, prayerPose, walkPose } from "../public/poses.js";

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
