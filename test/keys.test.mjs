import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
import { digitOf, handIn, isLetter, letters, muteLetters } from "../public/keys.js";

globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const { noticeOf } = await import("../public/todo.js");
const { muralOf } = await import("../public/mural-data.js");

test("chiffres : la rangée du haut sans Maj sur un clavier français, et Maj + chiffre ne change pas ailleurs (#100)", () => {
  const key = (key, code, shiftKey = false) => digitOf({ key, code, shiftKey });
  assert.deepEqual(["&", "é", '"', "'", "("].map((k, n) => key(k, `Digit${n + 1}`)), [1, 2, 3, 4, 5]);
  assert.deepEqual([key("4", "Digit4"), key("4", "Digit4", true), key("4", "Numpad4")], [4, 4, 4]);
  assert.deepEqual([key("$", "Digit4", true), key("ArrowLeft", "Numpad4"), key("à", "Digit0"), key("e", "KeyE"), digitOf({ key: "e" })], [0, 0, 0, 0, 0]);
});

test("à toi de jouer : ses touches laissent les autres boutons tranquilles (#45)", () => {
  const body = {}, inside = {}, panel = { contains: (x) => x === inside };
  assert.deepEqual([null, body, inside, { tagName: "BUTTON" }].map((at) => handIn(panel, at, body)), [true, true, true, false]);
});

test("notification du navigateur : elle remplace la précédente, donc elle dit combien attendent en tout (#253)", () => {
  const one = { kind: "blocked", agentId: "a", ref: "A-1" };
  assert.deepEqual(noticeOf([one], () => "Zoé", 1), { title: "Zoé est bloqué", body: "Ticket A-1." });
  assert.equal(noticeOf([one], () => "Zoé", 3).body, "Ticket A-1. 3 points t’attendent en tout.");
  assert.deepEqual(noticeOf([one, one], () => null, 2), { title: "2 points t’attendent", body: "Ouvre le bureau pour répondre." });
});

test("tableau mural : chaque ligne qui attend garde la clé de son point (#48)", () => {
  assert.deepEqual(muralOf({ todo: { items: [{ key: "question:1", kind: "question" }, { key: "review:2", kind: "review" }, { key: "failed:3", kind: "failed" }] } }).waits.map((i) => i.key), ["question:1", "failed:3"]);
});

test("raccourcis d'une lettre : coupés, ils n'atteignent plus aucun écran ; le reste passe (#64)", () => {
  let hear, kept = null;
  const was = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => kept, setItem: (_k, v) => (kept = v) }, configurable: true });
  muteLetters({ addEventListener: (type, run, capture) => (assert.deepEqual([type, capture], ["keydown", true]), (hear = run)) });
  const passes = (e, at = { tagName: "BODY" }) => {
    let stopped = false;
    Object.defineProperty(globalThis, "document", { value: { activeElement: at }, configurable: true });
    hear({ ...e, stopImmediatePropagation: () => (stopped = true) });
    return !stopped;
  };
  assert.ok(passes({ key: "n" }), "allumés au départ");
  letters.set(false);
  for (const key of ["n", "5", "?", "/"]) assert.ok(!passes({ key }), key);
  for (const e of [{ key: "Escape" }, { key: "ArrowUp" }, { key: " " }, { key: "F1" }, { key: "k", ctrlKey: true }]) assert.ok(passes(e), e.key);
  assert.ok(passes({ key: "n" }, { tagName: "INPUT", type: "text" }), "écrire dans un champ reste possible");
  assert.ok(isLetter({ key: "n" }, { tagName: "INPUT", type: "checkbox" }));
  Object.defineProperty(globalThis, "localStorage", { value: was, configurable: true });
});

test("raccourcis : la fenêtre d'aide nomme chaque touche que la page écoute (#64)", async () => {
  const { readFile } = await import("node:fs/promises"), { SHORTCUTS } = await import("../public/shortcuts.js");
  const app = await readFile(new URL("../public/app.js", import.meta.url), "utf8"), said = new Set(SHORTCUTS.flatMap(([, list]) => list.map(([k]) => k.toLowerCase())));
  const used = [...new Set([...app.matchAll(/k === "([^ ])"/g)].map((m) => m[1]))];
  assert.ok(used.length > 10);
  for (const k of used) assert.ok(said.has(k), k);
});
