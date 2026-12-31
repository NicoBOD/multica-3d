import { test } from "node:test";
import assert from "node:assert/strict";
import { cronOk, cronText, occurrences } from "../public/cron.js";
import "./three.mjs";

const { tracks } = await import("../public/schedules.js");

const iso = (list) => list.map((t) => new Date(t).toISOString());

test("fréquences lisibles en français", () => {
  assert.equal(cronText("0 9 * * 1-5"), "Du lundi au vendredi à 09:00");
  assert.equal(cronText("*/30 * * * *"), "Toutes les 30 min");
  assert.equal(cronText("0 8 1 * *"), "Le 1 de chaque mois à 08:00");
  assert.equal(cronText("0 9,18 * * *"), "Tous les jours à 09:00 et 18:00");
  assert.equal(cronText("15 9 * * 1,4"), "Lun, jeu à 09:15");
});

test("fréquences : jours, mois et noms anglais sont lus, rien n'est oublié", () => {
  for (const [cron, text] of Object.entries({
    "0 9 1 1 *": "Le 1er janvier à 09:00",
    "0 9 * 6 *": "Tous les jours à 09:00, en juin",
    "0 9 * 4-9 *": "Tous les jours à 09:00, d’avril à septembre",
    "0 9 1 1,7 *": "Le 1 du mois à 09:00, en janvier et juillet",
    "*/15 * * * 1-5": "Toutes les 15 min, du lundi au vendredi",
    "0 */2 * * 1-5": "Toutes les 2 h, du lundi au vendredi",
    "30 */2 * * *": "Toutes les 2 h (à la minute 30)",
    "*/10 9,18 * * *": "Toutes les 10 min, seulement à 09 h et 18 h",
    "*/30 7-23 * * *": "Toutes les 30 min, de 07:00 à 23:30",
    "0 9 1 * 1": "Le 1 de chaque mois et chaque lundi à 09:00",
    "0 9 * * MON-FRI": "Du lundi au vendredi à 09:00",
    "0 9 * jan sun": "Dim à 09:00, en janvier",
    "* * * * *": "Chaque minute",
    "*/45 * * * *": "Toutes les heures (aux minutes 00 et 45)",
    "0 9-17 * * *": "Tous les jours entre 09 h et 17 h (9×)",
    "*/7 * * * *": "Horaire particulier (*/7 * * * *)",
  })) assert.equal(cronText(cron), text, cron);
});

test("un horaire incomplet ou hors limites est refusé sans tourner en rond", () => {
  for (const bad of ["*/ 7-23 * * *", "*/0 * * * *", "0/0 * * * *", "99 99 * * *", "0 25 * * *", "0 9 0 * *", "0 9 * 13 *", "0 9 * * 8", "0 9 * * FRI-MON", "0 9 * * LUN", "1-2-3 9 * * *", "1- 9 * * *", ", 9 * * *", "0 9 * *", ""]) {
    assert.equal(cronOk(bad), false, bad);
    assert.equal(cronText(bad), bad);
    assert.deepEqual(occurrences(bad, "UTC", 0, 24), []);
  }
  for (const ok of ["0 9 * * 0", "0 9 * * 7", "*/5 0-6 ? * SUN", "5/15 * 1-31 JAN,dec *", "TZ=Asia/Tokyo 0 9 * * *"]) assert.ok(cronOk(ok), ok);
});

test("agenda : toutes les exécutions sont comptées, et des départs serrés font une bande", () => {
  const from = Date.parse("2026-01-15T00:00:00Z"), all = (cron) => occurrences(cron, "UTC", from, 24);
  assert.equal(all("*/5 * * * *").length, 288);
  assert.equal(all("* * * * *").length, 1440);
  assert.deepEqual(tracks(all("0 */6 * * *"), from, 24).map((x) => x.left), [0, 25, 50, 75]);
  const [band, ...rest] = tracks(all("*/5 * * * *"), from, 24);
  assert.ok(!rest.length && band.left === 0 && band.width > 99);
  assert.equal(tracks([...all("* 0-1 * * *"), ...all("* 12 * * *")], from, 24).length, 2);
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
