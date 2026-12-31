import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { readTimezone } from "../config.mjs";
import { clockAt, dateAt, dayAt, hourAt, tzOffset } from "../public/locale.js";
import { lasted, when } from "../public/when.js";

const H = 3_600_000;

test("décalage de Paris : +1 h en hiver, +2 h en été, changement à la bonne heure", () => {
  assert.equal(tzOffset("Europe/Paris", Date.parse("2026-01-15T12:00:00Z")), H);
  assert.equal(tzOffset("Europe/Paris", Date.parse("2026-07-15T12:00:00Z")), 2 * H);
  assert.equal(tzOffset("Europe/Paris", Date.parse("2026-03-29T00:59:00Z")), H);
  assert.equal(tzOffset("Europe/Paris", Date.parse("2026-03-29T01:00:00Z")), 2 * H);
});

test("autres fuseaux, y compris à la demi-heure", () => {
  assert.equal(tzOffset("UTC", Date.parse("2026-07-15T12:00:00Z")), 0);
  assert.equal(tzOffset("Asia/Kolkata", Date.parse("2026-07-15T12:20:00Z")), 5.5 * H);
});

test("TIMEZONE : Europe/Paris par défaut ou si la valeur est inconnue", () => {
  assert.equal(readTimezone(undefined), "Europe/Paris");
  assert.equal(readTimezone("America/Montreal"), "America/Montreal");
  const log = console.error;
  console.error = () => {};
  try {
    assert.equal(readTimezone("Mars/Olympus"), "Europe/Paris");
  } finally {
    console.error = log;
  }
});

test("heures affichées : une seule façon de les écrire, avec le décalage corrigé du Maroc (#219)", async () => {
  const t = Date.parse("2026-12-31T09:05:00Z"), tz = "Africa/Casablanca";
  assert.deepEqual([clockAt(t, tz), dayAt("2026-12-31T23:30:00Z", tz), hourAt(t, tz), dateAt(t, { day: "numeric", month: "long" }, tz)], ["09:05", "2026-12-31", 9 + 5 / 60, "31 décembre"]);
  assert.deepEqual([clockAt(t), dayAt("2026-12-31T23:30:00Z"), dayAt("n'importe quoi")], ["10:05", "2027-01-01", ""]);
  const dir = new URL("../public/", import.meta.url);
  for (const f of (await readdir(dir)).filter((x) => x.endsWith(".js") && x !== "locale.js")) assert.doesNotMatch(await readFile(new URL(f, dir), "utf8"), /timeZone: (?!"UTC")/, `${f} : passer par dateAt, clockAt ou dayAt (locale.js)`);
});

test("durées : arrondies avant d'être découpées (#218)", () => {
  assert.deepEqual([7190, 3599, 3569, 86_399, 59.7, 59.4, 0, 3900].map((s) => lasted(0, s * 1000)), ["2 h 00", "1 h 00", "59 min", "24 h 00", "1 min", "59 s", "0 s", "1 h 05"]);
});

test("« hier » le lendemain d'un changement d'heure (#223)", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-03-29T22:30:00Z") }); // lundi 30 mars, 0 h 30 à Paris, après un dimanche de 23 heures
  assert.equal(when("2026-03-29T10:00:00Z"), "hier à 12:00");
  assert.equal(when("2026-03-28T10:00:00Z"), "28 mars à 11:00");
});
