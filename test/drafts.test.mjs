import test from "node:test";
import assert from "node:assert/strict";
import { draftInfo, draftOf, dropDraft, keepDraft, useStore } from "../public/drafts.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test("un brouillon survit au rechargement et part après l'envoi", () => {
  const s = memory();
  useStore(s);
  keepDraft("ticket:1", "Bonjour");
  keepDraft("ticket:2", "Autre");
  useStore(s); // comme après un rechargement
  assert.equal(draftOf("ticket:1"), "Bonjour");
  dropDraft("ticket:1");
  useStore(s);
  assert.equal(draftOf("ticket:1"), "");
  assert.equal(draftOf("ticket:2"), "Autre");
});

test("un texte vide ne laisse rien, et une mémoire abîmée ou pleine ne bloque pas l'écriture", () => {
  useStore({ getItem: () => "{cassé", setItem() { throw new Error("plein"); } });
  assert.equal(draftOf("ticket:1"), "");
  keepDraft("ticket:1", "Encore là");
  assert.equal(draftOf("ticket:1"), "Encore là");
  keepDraft("ticket:1", "   ");
  assert.equal(draftOf("ticket:1"), "");
});

test("les plus anciens laissent la place, et un brouillon d'il y a plus d'un mois s'efface", () => {
  const s = memory();
  s.setItem("painel-brouillons", JSON.stringify({ vieux: { text: "x", at: Date.now() - 40 * 864e5 } }));
  useStore(s);
  assert.equal(draftOf("vieux"), "");
  for (let i = 0; i < 70; i++) keepDraft(`t:${i}`, `texte ${i}`);
  assert.ok(Object.keys(JSON.parse(s.getItem("painel-brouillons"))).length <= 60);
});

test("un brouillon se souvient de la version qu'il modifie", () => {
  const s = memory(), from = { revision: 3, text: "Avant" };
  useStore(s);
  keepDraft("ticket:1:description", "Après", from);
  useStore(s);
  assert.deepEqual([draftInfo("ticket:1:description").from, draftInfo("ticket:1:description").text], [from, "Après"]);
  assert.equal(draftInfo("rien"), null);
});
