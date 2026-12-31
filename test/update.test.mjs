import assert from "node:assert/strict";
import test from "node:test";
import { message } from "../public/health.js";
import { buildOf, createUpdate, untouched } from "../public/update.js";

const A = "aaaaaaaaaa", B = "bbbbbbbbbb";
const pageOf = ({ open = false, fields = [], hidden = false } = {}) => ({ hidden, querySelector: () => (open ? {} : null), querySelectorAll: () => fields });

test("version : lue dans l'adresse du code, absente sans empreinte", () => {
  assert.equal(buildOf(`https://b.test/v-${A}/app.js`), A);
  assert.equal(buildOf("https://b.test/app.js"), null);
});

test("un champ rempli ou un écran ouvert : la page n'est pas « sans rien »", () => {
  assert.equal(untouched(pageOf()), true);
  assert.equal(untouched(pageOf({ fields: [{ value: "abc", defaultValue: "abc" }] })), true);
  assert.equal(untouched(pageOf({ fields: [{ value: "abc", defaultValue: "" }] })), false);
  assert.equal(untouched(pageOf({ fields: [{ textContent: " mot " }] })), false);
  assert.equal(untouched(pageOf({ open: true })), false);
});

test("mise à jour : dite une fois, et la page ne se recharge seule que sans geste, sans texte, et une seule fois (#284)", () => {
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  let news = 0, reloads = 0, idle = false, page = pageOf();
  const make = (mine) => createUpdate({ mine, idle: () => idle, onNews: () => news++, page: { get hidden() { return page.hidden; }, querySelector: (q) => page.querySelector(q), querySelectorAll: (q) => page.querySelectorAll(q) }, store, reload: () => reloads++ });
  const u = make(A);
  u.seen(A), u.seen(null), u.seen(undefined);
  assert.deepEqual([news, u.old], [0, false]);
  u.seen(B), u.seen(B);
  assert.deepEqual([news, reloads, u.old], [1, 0, true], "quelqu'un est là : un bandeau, rien de plus");
  idle = true;
  for (const p of [pageOf({ fields: [{ value: "en cours", defaultValue: "" }] }), pageOf({ open: true }), pageOf({ hidden: true })]) (page = p), u.seen(B);
  assert.equal(reloads, 0, "on écrit, un écran est ouvert, ou l'onglet est caché");
  page = pageOf(), u.seen(B);
  assert.equal(reloads, 1);
  make(A).seen(B);
  assert.equal(reloads, 1, "revenue ancienne malgré tout : pas de boucle");
  make(null).seen(B);
  assert.equal(news, 2, "une page sans empreinte ne sait pas comparer");
});

test("bandeau : la nouvelle version passe après une panne, et avant la version de Multica", () => {
  const warning = { ok: true, version: "0.18.0", warning: "Multica est en version 0.18.0." };
  assert.equal(message({ health: warning, news: true }).reload, true);
  assert.match(message({ health: { ok: false, error: "x" }, news: true }).title, /Multica ne répond plus/);
});
