import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
import { digitOf, handIn } from "../public/keys.js";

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
