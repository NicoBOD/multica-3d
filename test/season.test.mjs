import assert from "node:assert/strict";
import test from "node:test";

const { SEASONS, grassTint, leafTint, seasonAt, seasonLook } = await import("../public/season.js");
const on = (m, d) => new Date(2026, m - 1, d, 12);

test("la saison suit la date", () => {
  assert.deepEqual([on(1, 5), on(3, 1), on(7, 20), on(10, 2), on(12, 26)].map(seasonAt), ["hiver", "printemps", "ete", "automne", "hiver"]);
  const noel = seasonLook("auto", on(12, 26)), aout = seasonLook("auto", on(8, 15));
  assert.ok(noel.peaks > 0.85 && noel.ground > 0.8 && noel.blossom === 0);
  assert.ok(aout.peaks === 0 && aout.ground === 0 && aout.leaves === 1);
});

test("les amandiers fleurissent en fin d'hiver, avant les autres arbres", () => {
  const fevrier = seasonLook("auto", on(2, 15)), avril = seasonLook("auto", on(4, 15));
  assert.ok(fevrier.almond === 1 && fevrier.blossom < 0.2);
  assert.ok(avril.blossom === 1 && avril.almond < 0.2);
});

test("l'année passe en douceur, sans saut d'un jour à l'autre", () => {
  let before = seasonLook("auto", on(1, 1));
  for (let i = 1; i < 366; i++) {
    const d = on(1, 1);
    d.setDate(1 + i);
    const look = seasonLook("auto", d);
    for (const k in look) if (k !== "name") assert.ok(look[k] >= 0 && look[k] <= 1 && Math.abs(look[k] - before[k]) < 0.06, `${k} le ${d.toDateString()}`);
    before = look;
  }
});

test("une saison choisie ne dépend plus de la date", () => {
  for (const s of Object.keys(SEASONS)) if (s !== "auto") {
    assert.deepEqual(seasonLook(s, on(1, 3)), seasonLook(s, on(8, 9)));
    assert.equal(seasonLook(s).name, s);
  }
  assert.ok(seasonLook("automne").gold > 0.9 && seasonLook("hiver").ground > 0.75 && seasonLook("hiver").almond > 0.7);
});

test("en été tous les arbres restent verts, en automne beaucoup sont roux", () => {
  const share = (look, f) => Array.from({ length: 400 }, (_, i) => f(leafTint(look, (i * 0.618) % 1, (i * 0.377) % 1))).filter(Boolean).length / 400;
  assert.equal(share(seasonLook("ete"), ([r, g]) => r > g * 1.3), 0);
  assert.ok(share(seasonLook("automne"), ([r, g]) => r > g * 2) > 0.6);
  assert.ok(share(seasonLook("printemps"), ([, , b]) => b > 4) > 0.3);
  for (const s of ["printemps", "ete", "automne", "hiver"]) for (const v of grassTint(seasonLook(s))) assert.ok(v > 0.7 && v < 1.6);
});
