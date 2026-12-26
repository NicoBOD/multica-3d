import { test } from "node:test";
import assert from "node:assert/strict";
import { createPresence, plan } from "../rhythm.mjs";
import { launch, until } from "./serveur.mjs";

const SETTINGS = { fullMs: 30_000, fastMs: 2000 };

test("rythme : normal quand quelqu'un regarde, une lecture légère par minute sinon", () => {
  assert.deepEqual(plan({ watched: true }, SETTINGS), { light: false, full: 30_000, fast: 2000 });
  assert.deepEqual(plan({ watched: false }, SETTINGS), { light: true, full: 60_000, fast: null });
  assert.equal(plan({ watched: false }, { fullMs: 300_000, fastMs: 2000 }).full, 300_000, "un réglage plus lent reste plus lent");
});

test("rythme : une action du panneau accélère, même sans personne", () => {
  assert.equal(plan({ watched: true, boosted: true, direct: true }, SETTINGS).fast, 1500);
  assert.equal(plan({ watched: false, boosted: true }, SETTINGS).fast, 1500);
});

test("rythme : Multica en direct, on ne lit plus que par sécurité", () => {
  assert.deepEqual(plan({ direct: true }, SETTINGS), { light: false, full: 120_000, fast: 30_000 });
  assert.equal(plan({ direct: true, watched: false }, SETTINGS).fast, null);
});

test("rythme : pendant une panne, des essais de plus en plus espacés", () => {
  const waits = [1, 2, 3, 9].map((failures) => plan({ failures }, SETTINGS).fast);
  assert.deepEqual(waits, [4000, 8000, 15_000, 15_000]);
  assert.equal(plan({ failures: 3, watched: false }, SETTINGS).fast, null);
  assert.equal(plan({ failures: 3, watched: false }, SETTINGS).full, 15_000);
});

test("présence : la première page réveille le bureau, une page cachée ne compte pas", () => {
  let t = 0;
  const p = createPresence({ now: () => t }), a = {}, b = {};
  assert.equal(p.watched, false);
  assert.equal(p.join(a, { calm: true }), false, "cachée : le bureau continue de se reposer");
  assert.equal(p.watched, false);
  assert.equal(p.join(b), true);
  assert.equal(p.join({}), false, "déjà réveillé");
  p.leave(b);
  assert.equal(p.watched, true);
  const q = createPresence({ now: () => t });
  assert.equal(q.seen(), true);
  t = 80_000;
  assert.equal(q.watched, false, "la page sans flux est partie");
});

test("vrai serveur : au repos sans page, relecture immédiate à la première", async () => {
  const s = await launch(31731);
  try {
    await until(() => s.calls().some((c) => c.args.startsWith("inbox list")));
    await new Promise((r) => setTimeout(r, 1500)); // la fin de la première lecture
    let from = Date.now();
    await new Promise((r) => setTimeout(r, 5000));
    assert.equal(s.calls().filter((c) => c.at > from && c.args === "agent list").length, 0, "aucune lecture rapide sans personne");
    from = Date.now();
    const page = await s.page();
    await until(() => s.calls().some((c) => c.at >= from && c.args === "runtime list"), 3000);
    await until(() => s.calls().filter((c) => c.at >= from && c.args === "agent list").length >= 3);
    page.close();
    await new Promise((r) => setTimeout(r, 3000));
    from = Date.now();
    await new Promise((r) => setTimeout(r, 4000));
    assert.equal(s.calls().filter((c) => c.at > from && c.args === "agent list").length, 0, "la page partie, il se repose");
  } finally {
    await s.stop();
  }
});
