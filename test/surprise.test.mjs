import assert from "node:assert/strict";
import { test } from "node:test";
import { SURPRISES, nextOf, surpriseOf } from "../public/surprise.js";
import { announce, isNew } from "../public/party-data.js";

const day = (i) => new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10);

test("la surprise du jour : la même pour tous, toutes les scènes passent, jamais deux jours de suite la même", () => {
  for (const muslim of [false, true]) {
    const n = SURPRISES[muslim ? "islam" : "ville"].length, all = Array.from({ length: 400 }, (_, i) => surpriseOf(day(i), muslim).id);
    assert.ok(n >= 4);
    assert.equal(new Set(all.slice(0, n * 2)).size, n);
    for (let i = 1; i < all.length; i++) assert.notEqual(all[i], all[i - 1], day(i));
    assert.deepEqual(surpriseOf(day(5), muslim), surpriseOf(day(5), muslim));
  }
  assert.ok(surpriseOf("2020-01-01").id, "une vieille date ne casse rien");
});

test("une autre surprise : on fait le tour de la liste", () => {
  let id = "dattes";
  const seen = new Set();
  for (let i = 0; i < SURPRISES.islam.length; i++) seen.add((id = nextOf(id, true).id));
  assert.equal(seen.size, SURPRISES.islam.length);
});

test("fête : une seule fois par étape, et le jour même", () => {
  const now = Date.parse("2026-12-26T12:00:00Z"), party = { id: "equipe:300", kind: "equipe", n: 300, at: "2026-12-26T09:00:00Z" };
  assert.equal(isNew(party, null, now), true);
  assert.equal(isNew(party, "equipe:300", now), false);
  assert.equal(isNew(party, "equipe:200", now + 86_400_000), false);
  assert.equal(isNew(null, null, now), false);
  assert.equal(announce(party), "300 exécutions réussies par l’équipe !");
  assert.equal(announce({ kind: "projet", title: "Refonte du site" }, true), "Macha Allah ! Projet terminé : Refonte du site");
});
