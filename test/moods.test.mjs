import assert from "node:assert/strict";
import { test } from "node:test";
import { moodOf, noteEnds, pulse } from "../public/moods.js";

const NOW = Date.parse("2026-12-26T10:00:00Z"), ago = (min) => new Date(NOW - min * 60_000).toISOString();
const work = (min, over = {}) => ({ id: `r${min}`, kind: "direct", startedAt: ago(min), ...over });
const mood = (agent, ctx = {}) => moodOf(agent, { now: NOW, ...ctx });

test("l'image dit le vrai état de l'agent", () => {
  assert.equal(mood({ state: "blocked" }, { kind: "meeting" }), "question");
  assert.equal(mood({ state: "offline" }, { kind: "sleep" }), "zzz");
  assert.equal(mood({ state: "working", work: [work(1)] }, { kind: "desk" }), "idee");
  assert.equal(mood({ state: "working", work: [work(20)] }, { kind: "desk" }), null, "une tâche ordinaire ne dit rien");
  assert.equal(mood({ state: "working", work: [work(60)] }, { kind: "desk" }), "goutte");
  assert.equal(mood({ state: "working", work: [work(5), work(6), work(7)] }, { kind: "desk" }), "goutte");
  assert.equal(mood({ state: "working", work: [work(5), work(6, { queued: true }), work(7, { queued: true })] }, { kind: "desk" }), null, "la file d'attente ne compte pas");
  assert.equal(mood({ state: "working", work: [work(5, { kind: "chat" })] }, { kind: "desk" }), "points");
  assert.equal(mood({ state: "working", work: [] }, { kind: "desk" }), null);
  assert.equal(mood({ state: "idle", review: 2 }, { kind: "sofa" }), "sablier");
  assert.equal(mood({ state: "idle" }, { kind: "idle" }), null);
});

test("réussite ou échec : pendant trois minutes", () => {
  const seen = noteEnds(new Map(), [{ agentId: "a", kind: "done" }, { agentId: "b", kind: "missed" }], NOW);
  assert.equal(mood({ state: "idle" }, { since: seen.get("a") }), "etoile");
  assert.equal(mood({ state: "idle" }, { since: seen.get("b") }), "nuage");
  assert.equal(moodOf({ state: "idle" }, { now: NOW + 4 * 60_000, since: seen.get("a") }), null);
  assert.equal(noteEnds(seen, [], NOW + 6 * 60_000).size, 0);
});

test("mode muslim : du thé, rien quand on jeûne, et rien du tout pendant la prière", () => {
  assert.equal(mood({ state: "idle" }, { kind: "sofa" }), "tasse");
  assert.equal(mood({ state: "idle" }, { kind: "sofa", muslim: true }), "the");
  assert.equal(mood({ state: "idle" }, { kind: "sofa", muslim: true, tea: false }), null);
  for (const kind of ["pray", "wash", "sermon", "listen", "teach", "study"]) assert.equal(mood({ state: "idle", review: 1 }, { kind }), null);
  for (const phase of ["prayer", "tarawih", "khutba"]) for (const state of ["blocked", "offline", "working", "idle"]) assert.equal(mood({ state, work: [work(1)] }, { phase, kind: "desk" }), null);
});

test("les images vont et viennent en douceur", () => {
  let on = 0;
  for (let t = 0; t < 90; t += 0.1) {
    const k = pulse("tasse", t, 3);
    assert.ok(k >= 0 && k <= 1);
    if (k > 0) on += 0.1;
  }
  assert.ok(on > 10 && on < 30, `visible ${on.toFixed(0)} s sur 90`);
});
