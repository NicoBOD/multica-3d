import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";

const { armWeights, lapWeights, legWeights, skirtWeights } = await import("../public/body.js");
const { faceOf } = await import("../public/expression.js");
const { heightAt } = await import("../public/mountains.js");
const { beachAt, SEA_Y, SHORE } = await import("../public/sea.js");
const { levelOf } = await import("../public/render.js");
const { moonAge, moonAt, sunAt } = await import("../public/sky.js");

test("la lune a l’âge du ciel réel", () => {
  const near = (iso, days) => Math.abs(((moonAge(new Date(iso)) - days + 44.3) % 29.53) - 14.77);
  assert.ok(near("2026-12-09T00:52:00Z", 0) < 0.8, "nouvelle lune");
  assert.ok(near("2026-12-24T01:28:00Z", 14.77) < 0.8, "pleine lune");
});

test("le soleil éclaire le jour et la lune la nuit", () => {
  assert.ok(sunAt(12.5).y > 0.5, "haut à midi");
  for (const h of [0, 3, 22, 23.9]) assert.ok(moonAt(h).y > 0, `lune levée à ${h} h`);
  for (let h = 0; h < 24; h += 0.25) for (const v of [sunAt(h), moonAt(h)]) assert.ok([v.x, v.y, v.z].every(Number.isFinite));
});

test("le terrain est plat sous la ville et monte jusqu’au sommet", () => {
  for (const [x, z] of [[0, 0], [60, 40], [-90, -60]]) assert.ok(heightAt(x, z) <= 1, `${x}, ${z}`);
  let top = 0;
  for (let a = -2.6; a < -0.5; a += 0.02) for (let r = 480; r < 1100; r += 20) {
    const y = heightAt(Math.cos(a) * r, Math.sin(a) * r);
    assert.ok(y > 0, `une mare dans les collines : ${a.toFixed(2)}, ${r}`), (top = Math.max(top, y));
  }
  assert.ok(top > 150, "de vraies montagnes");
  assert.ok(beachAt(0, SHORE - 15) > SEA_Y && beachAt(0, SHORE + 8) < SEA_Y, "la plage plonge dans la mer");
});

test("chaque activité donne un visage dans les limites", () => {
  const out = {};
  for (const kind of ["desk", "chat", "sofa", "pray", "read", "sleep", "conf", "pend", "inconnu"]) for (let t = 0; t < 20; t += 0.37) for (const talking of [false, true]) {
    faceOf(out, kind, t, 7, { talking });
    for (const [k, v] of Object.entries(out)) assert.ok(Number.isFinite(v) && Math.abs(v) <= 1.5, `${kind} ${k} ${v}`);
    assert.ok(out.shut >= 0 && out.shut <= 1 && out.talk >= 0 && out.talk <= 1);
  }
});

test("les poids d’un vêtement font toujours un", () => {
  const all = { bras: armWeights("a", "b", "c"), jambe: legWeights("a", "b"), genoux: lapWeights("p", ["a", "b"]), robe: skirtWeights("p", ["a", "b"]) };
  for (const [name, w] of Object.entries(all)) for (let y = -1; y <= 0.3; y += 0.05) for (const x of [-0.4, -0.1, 0, 0.1, 0.4]) {
    const l = w(x, y, 0);
    assert.ok(Math.abs(l.reduce((s, [, v]) => s + v, 0) - 1) < 1e-6 && l.every(([, v]) => v >= -1e-9), `${name} ${x} ${y}`);
  }
});

test("les anciens réglages d’image restent compris", () => {
  assert.deepEqual(["alta", "leve", "legere", "belle", "maximale", null, "?"].map(levelOf), ["belle", "legere", "legere", "belle", "maximale", "belle", "belle"]);
});
