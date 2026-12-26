import assert from "node:assert/strict";
import test from "node:test";
import { fromField, nextOf, presets, toField, whenText } from "../public/later.js";

const P = "Europe/Paris", at = (s) => Date.parse(s);
const see = (now, tz = P) => presets(at(now), tz).map((p) => [p.id, new Date(p.at).toISOString().slice(0, 16)]);

test("plus tard : les dates suivent l'heure et le fuseau", () => {
  // Samedi 26 décembre 2026, 10 h à Paris.
  assert.deepEqual(see("2026-12-26T09:00:00Z"), [["3h", "2026-12-26T12:00"], ["soir", "2026-12-26T17:00"], ["demain", "2026-12-27T08:00"], ["lundi", "2026-12-28T08:00"]]);
  // Dimanche 17 h : « ce soir » passe à 21 h, et lundi, c'est demain.
  assert.deepEqual(see("2026-12-27T16:00:00Z").map((x) => x[0] + x[1].slice(8)), ["3h27T19:00", "soir27T20:00", "demain28T08:00"]);
  // 1 h du matin : « ce matin » d'abord ; tard le soir, pas de « ce soir ».
  assert.deepEqual(see("2026-12-26T00:30:00Z").map((x) => x[0]), ["3h", "matin", "soir", "demain", "lundi"]);
  assert.deepEqual(see("2026-12-26T21:30:00Z").map((x) => x[0]), ["3h", "demain", "lundi"]);
  // Un lundi, « lundi » est celui d'après.
  assert.equal(see("2026-12-28T09:00:00Z").at(-1)[1], "2027-01-04T08:00");
  // La nuit du changement d'heure, 9 h reste 9 h.
  assert.equal(see("2027-03-27T12:00:00Z").find((x) => x[0] === "demain")[1], "2027-03-28T07:00");
});

test("plus tard : le retour se dit simplement", () => {
  const now = at("2026-12-26T09:00:00Z"), say = (s) => whenText(at(s), now, P);
  assert.deepEqual([say("2026-12-26T17:00:00Z"), say("2026-12-27T08:00:00Z"), say("2026-12-28T08:30:00Z"), say("2027-01-01T08:05:00Z"), say("2027-01-03T08:00:00Z")], ["à 18 h", "demain à 9 h", "lundi à 9 h 30", "vendredi à 9 h 05", "le 3 janvier à 9 h"]);
  assert.equal(whenText(at("2027-02-01T08:00:00Z"), now, P), "le 1er février à 9 h");
  assert.equal(whenText(at("2026-12-26T23:30:00Z"), now, P), "demain à 0 h 30");
});

test("plus tard : le champ de date garde l'heure du fuseau", () => {
  assert.equal(toField(at("2026-12-26T09:00:00Z"), P), "2026-12-26T10:00");
  assert.equal(fromField("2026-12-26T10:00", P), at("2026-12-26T09:00:00Z"));
  assert.equal(fromField("", P), null);
  assert.equal(fromField("demain", P), null);
});

test("à toi de jouer : après un point, le suivant ; après le dernier, celui d'avant", () => {
  const list = ["a", "b", "c"].map((key) => ({ key }));
  assert.deepEqual(["a", "b", "c", "x"].map((k) => nextOf(list, k)), ["b", "c", "b", "a"]);
  assert.equal(nextOf([{ key: "a" }], "a"), null);
});
