import assert from "node:assert/strict";
import { test } from "node:test";
import { tierOf, winsLine } from "../public/wins.js";

test("un souvenir à 10, 50 puis 250 exécutions réussies", () => {
  assert.deepEqual([0, 9, 10, 49, 50, 249, 250, 5000, undefined].map(tierOf), [0, 0, 1, 1, 2, 2, 3, 3, 0]);
});

test("la phrase de la fiche dit ce qu'il a, et ce qui vient ensuite", () => {
  assert.equal(winsLine(0), "");
  assert.equal(winsLine(undefined), "");
  assert.equal(winsLine(1), "1 exécution réussie en tout · une plante à 10");
  assert.equal(winsLine(64), "64 exécutions réussies en tout · une plante et un cadre sur son bureau, un trophée à 250");
  assert.equal(winsLine(300, true), "300 exécutions réussies en tout · une théière, une lanterne et une calligraphie sur son bureau");
});
