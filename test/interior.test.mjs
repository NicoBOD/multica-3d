// Aménagement : choix gardés dans le navigateur, et place où tombe une pièce que l'on glisse.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ROOMS } from "../public/floorplan.js";
import { FLOORS, WALLS, cleanInterior, dropIndex, interior, setInterior } from "../public/interior.js";

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };

test("au départ : Riad clair partout et la disposition d'origine", () => {
  assert.deepEqual(interior(), { floor: "riad", walls: "riad", rooms: DEFAULT_ROOMS });
});

test("le sol et les séparations se choisissent l'un sans l'autre", () => {
  for (const floor of Object.keys(FLOORS)) for (const walls of Object.keys(WALLS)) {
    setInterior({ floor });
    assert.deepEqual([setInterior({ walls }).floor, interior().walls], [floor, walls]);
  }
  assert.equal(JSON.parse(kept.get("painel-interieur")).walls, "andalou", "le choix est gardé");
});

test("un choix abîmé ou inconnu ne casse rien", () => {
  for (const bad of [null, undefined, 4, "riad", [], {}, { floor: "zellige", walls: null }, { floor: "constructor", walls: "toString" }, { floor: ["bois"], rooms: 8 }])
    assert.deepEqual(cleanInterior(bad), { floor: "riad", walls: "riad", rooms: DEFAULT_ROOMS });
  assert.equal(cleanInterior({ floor: "bois", walls: "cave" }).floor, "bois");
});

test("une pièce glissée tombe là où elle est lâchée", () => {
  assert.equal(dropIndex([10, 10, 10], 10, 0), 0);
  assert.equal(dropIndex([10, 10, 10], 10, 1), 3);
  assert.equal(dropIndex([10, 10, 10], 10, 0.4), 1);
  assert.equal(dropIndex([], 10, 0.7), 0);
  // Largeurs inégales : toutes les places restent accessibles, de gauche à droite.
  let last = 0;
  const seen = new Set();
  for (let f = 0; f <= 1; f += 0.01) {
    const i = dropIndex([24, 13, 8, 17], 9, f);
    assert.ok(i >= last);
    seen.add((last = i));
  }
  assert.equal(seen.size, 5);
});
