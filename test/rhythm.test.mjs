import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createPresence, plan } from "../rhythm.mjs";
import { launch, until } from "./serveur.mjs";

const SETTINGS = { fullMs: 30_000, fastMs: 2000 };

test("rythme : normal quand quelqu'un regarde, une lecture légère par minute sinon", () => {
  assert.deepEqual(plan({ watched: true }, SETTINGS), { light: false, full: 30_000, fast: 2000 });
  assert.deepEqual(plan({ watched: false }, SETTINGS), { light: true, full: 60_000, fast: null });
  assert.equal(plan({ watched: false }, { ...SETTINGS, restMs: 300_000 }).full, 300_000);
});

test("rythme : page affichée sans personne, une lecture rapide toutes les dix secondes", () => {
  assert.deepEqual(plan({ idle: true }, SETTINGS), { light: false, full: 30_000, fast: 10_000 });
  assert.equal(plan({ idle: true }, { ...SETTINGS, fastMs: 15_000 }).fast, 15_000, "jamais plus vite que le réglage choisi");
  assert.equal(plan({ idle: true, boosted: true }, SETTINGS).fast, 1500, "une action garde sa priorité");
  assert.equal(plan({ idle: true, direct: true }, SETTINGS).fast, 30_000);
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
  // Personne ne regarde : jamais plus souvent qu'un jour normal (#281).
  assert.deepEqual([1, 2, 3, 500].map((failures) => plan({ failures, watched: false }, { ...SETTINGS, restMs: 600_000 }).full), [15_000, 30_000, 60_000, 600_000]);
  assert.equal(plan({ failures: 500, watched: false }, SETTINGS).full, 60_000);
  assert.equal(plan({ failures: 500 }, SETTINGS).full, 15_000, "devant l'écran, le retour se voit vite");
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

test("présence : une page que personne ne touche ralentit, le premier geste relit tout, une autre page active l'emporte", () => {
  const p = createPresence({ now: () => 0 }), a = {}, a2 = {}, b = {};
  assert.equal(p.join(a), true);
  assert.equal(p.join(a2, { idle: true }), false), p.leave(a);
  assert.ok(p.watched && p.idle);
  assert.equal(p.join(b), true, "un geste : tout relire");
  assert.ok(p.watched && !p.idle, "une seule page active suffit");
  p.leave(b);
  assert.ok(p.idle);
  p.leave(a2);
  assert.ok(!p.watched && !p.idle);
});

test("vrai serveur : sans geste il lit cinq fois moins l'état, et relit tout de suite au retour", async () => {
  const s = await launch(0), reads = (from, what = "agent list") => s.calls().filter((c) => c.at >= from && c.args === what).length;
  try {
    const here = await s.page();
    await until(() => reads(0, "runtime list") >= 1 && reads(0) >= 3);
    const idle = await s.page("/api/events?idle=1");
    here.close();
    await new Promise((r) => setTimeout(r, 2500)); // la lecture déjà prévue
    let from = Date.now();
    await new Promise((r) => setTimeout(r, 9000));
    assert.ok(reads(from) <= 2, `${reads(from)} lectures en 9 s`);
    from = Date.now();
    const back = await s.page();
    idle.close();
    await until(() => reads(from, "runtime list") >= 1, 10_000);
    await until(() => reads(from) >= 4, 20_000);
    back.close();
  } finally {
    await s.stop();
  }
});

test("vrai serveur : au repos sans page, relecture immédiate à la première", async () => {
  const s = await launch(0);
  try {
    await until(() => s.calls().some((c) => c.args.startsWith("inbox list")));
    await new Promise((r) => setTimeout(r, 1500)); // la fin de la première lecture
    let from = Date.now();
    await new Promise((r) => setTimeout(r, 5000));
    assert.equal(s.calls().filter((c) => c.at > from && c.args === "agent list").length, 0, "aucune lecture rapide sans personne");
    from = Date.now();
    const page = await s.page();
    await until(() => s.calls().some((c) => c.at >= from && c.args === "runtime list"), 10_000);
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

test("au repos, un agent qui finit n'est compté qu'une fois, et ses exécutions relues une fois", async () => {
  const s = await launch(0, { REST_SECONDS: "1" }), start = join(s.dir, "debut");
  try {
    await until(() => s.calls().filter((c) => c.args === "agent list").length >= 2);
    const runs = async () => new Map((await s.json("/api/office")).json.agents.map((a) => [a.id, a]));
    await until(async () => [...(await runs()).values()].some((a) => a.today?.runs));
    const before = await runs(), working = [...before.values()].filter((a) => a.state === "working").map((a) => a.id);
    writeFileSync(start, String(Number(readFileSync(start, "utf8")) - 60_000)); // la relève : d'autres agents travaillent
    const from = Date.now();
    const gone = await until(async () => { const now = await runs(), g = working.filter((id) => now.get(id).state !== "working"); return g.length && g; });
    await new Promise((r) => setTimeout(r, 4500));
    const now = await runs(), reads = s.calls().filter((c) => c.at > from && c.args.startsWith("agent tasks"));
    for (const id of gone) {
      assert.notEqual(now.get(id).state, "working");
      assert.ok(reads.filter((c) => c.args.includes(id)).length <= 1, "une seule relecture par agent qui finit");
    }
  } finally {
    await s.stop();
  }
});

test("au repos, sans page ni notification, « À toi de jouer » n'est pas relu ; une page, même cachée, le fait relire (#259)", async () => {
  const s = await launch(0, { REST_SECONDS: "1" }), reads = (what) => s.calls().filter((c) => c.args.startsWith(what)).length;
  try {
    await until(() => reads("autopilot list") >= 5, 30_000);
    assert.equal(reads("inbox list --unread"), 1, "une fois au départ");
    const page = await s.page("/api/events?calm=1");
    await until(() => reads("inbox list --unread") >= 2, 30_000);
    page.close();
  } finally {
    await s.stop();
  }
});

test("panne : une ligne dans le journal quand elle commence, change ou finit, pas à chaque essai (#281)", async () => {
  const s = await launch(0, { FAST_SECONDS: "1" }), lines = (re) => s.log().split("\n").filter((l) => re.test(l)).length;
  try {
    const page = await s.page();
    await until(() => page.got.some((m) => m.data.agents));
    writeFileSync(join(s.dir, "panne"), "Error: dial tcp: connect: connection refused");
    const from = Date.now();
    await until(() => s.calls().filter((c) => c.at > from && c.args === "agent list").length >= 3, 40_000);
    assert.ok(lines(/lecture rapide :/) <= 1 && lines(/échec de lecture/) <= 1, s.log());
    page.close();
  } finally {
    await s.stop();
  }
});
