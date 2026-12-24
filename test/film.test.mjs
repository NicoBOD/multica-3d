import assert from "node:assert/strict";
import { test } from "node:test";
import { readingTime, subtitles } from "../public/film.js";

test("un message court reste entier, un long est coupé aux phrases", () => {
  assert.deepEqual(subtitles("Bonjour à tous."), ["Bonjour à tous."]);
  const long = "Première phrase assez longue pour compter. ".repeat(12), out = subtitles(long, 100);
  assert.ok(out.length > 1 && out.every((s) => s.length <= 100));
  assert.equal(out.join(" "), long.trim());
});
test("rien ne se perd, même sans ponctuation ou avec un nombre décimal", () => {
  const words = "mot ".repeat(200).trim();
  assert.equal(subtitles(words, 80).join(" "), words);
  assert.deepEqual(subtitles("Le taux passe à 3.1 % contre 1.8 % avant."), ["Le taux passe à 3.1 % contre 1.8 % avant."]);
  assert.deepEqual(subtitles("  "), []);
  assert.deepEqual(subtitles(null), []);
});
test("le temps de lecture suit la longueur, sans excès", () => {
  assert.ok(readingTime("Oui.") >= 2.8);
  assert.ok(readingTime("a".repeat(210)) > readingTime("a".repeat(100)));
  assert.ok(readingTime("a".repeat(5000)) <= 14);
});
