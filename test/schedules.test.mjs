import { test } from "node:test";
import assert from "node:assert/strict";
import { cronText, occurrences } from "../public/cron.js";

const iso = (list) => list.map((t) => new Date(t).toISOString());

test("fréquences lisibles en français", () => {
  assert.equal(cronText("0 9 * * 1-5"), "Du lundi au vendredi à 09:00");
  assert.equal(cronText("*/30 * * * *"), "Toutes les 30 min");
  assert.equal(cronText("0 8 1 * *"), "Le 1 de chaque mois à 08:00");
  assert.equal(cronText("0 9,18 * * *"), "Tous les jours à 09:00 et 18:00");
  assert.equal(cronText("15 9 * * 1,4"), "Lun, jeu à 09:15");
});

test("prochaines exécutions : 9 h à Paris, en hiver comme en été", () => {
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-01-15T00:00:00Z"), 24)), ["2026-01-15T08:00:00.000Z"]);
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-07-15T00:00:00Z"), 24)), ["2026-07-15T07:00:00.000Z"]);
  // Nuit du passage à l'heure d'été.
  assert.deepEqual(iso(occurrences("0 9 * * *", "Europe/Paris", Date.parse("2026-03-28T10:00:00Z"), 24)), ["2026-03-29T07:00:00.000Z"]);
});

test("le fuseau de la tâche l'emporte, et TZ= dans le cron aussi", () => {
  const from = Date.parse("2026-01-15T00:00:00Z");
  assert.deepEqual(iso(occurrences("0 9 * * *", "UTC", from, 24)), ["2026-01-15T09:00:00.000Z"]);
  assert.deepEqual(iso(occurrences("TZ=Asia/Tokyo 0 9 * * *", "UTC", from, 24)), ["2026-01-15T00:00:00.000Z"]);
});
