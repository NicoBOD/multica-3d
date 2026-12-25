import assert from "node:assert/strict";
import { test } from "node:test";
globalThis.localStorage ??= { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
const { HATS, OUTFITS, choiceOf, clothesOf, setClothes } = await import("../public/wardrobe.js");

const agents = Array.from({ length: 200 }, (_, i) => ({ id: `agent-${i}`, name: `Agent ${i}` }));
test("tenues : au hasard, stables, et toutes représentées", () => {
  for (const wear of ["barbe", "hijab"]) {
    const list = agents.map((a) => clothesOf(a, wear));
    assert.deepEqual(agents.map((a) => clothesOf(a, wear)), list);
    for (const [k] of OUTFITS[wear]) assert.ok(list.filter((c) => c.outfit === k).length > 30, `${wear} ${k}`);
    if (wear === "barbe") for (const [k] of HATS) assert.ok(list.filter((c) => c.hat === k).length > 25, k);
    else assert.ok(list.every((c) => c.hat === null));
  }
});
test("tenues : un choix par agent, gardé pour chaque façon de s'habiller", () => {
  const a = agents[3];
  setClothes(a.id, "barbe", "outfit", "burnous");
  setClothes(a.id, "barbe", "hat", "turban");
  setClothes(a.id, "hijab", "outfit", "caftan");
  assert.deepEqual(clothesOf(a, "barbe"), { wear: "barbe", outfit: "burnous", hat: "turban" });
  assert.deepEqual(clothesOf(a, "hijab"), { wear: "hijab", hat: null, outfit: "caftan" });
  assert.deepEqual(choiceOf(agents[4].id, "barbe"), { outfit: "auto", hat: "auto" });
  setClothes(a.id, "barbe", "outfit", "costume inconnu");
  assert.equal(choiceOf(a.id, "barbe").outfit, "auto");
  localStorage.setItem("painel-muslim-habits", "{abîmé");
  assert.equal(choiceOf(a.id, "barbe").hat, "auto");
});
