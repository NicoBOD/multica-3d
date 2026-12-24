import { test } from "node:test";
import assert from "node:assert/strict";
import { readTimezone } from "../config.mjs";
import { tzOffset } from "../public/locale.js";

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
