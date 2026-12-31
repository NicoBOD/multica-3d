import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SILENT, reach, refusal, wasCut } from "../public/reach.js";

test("réseau coupé ou relais sans bureau : une phrase en français, jamais le message du navigateur", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  try {
    await assert.rejects(reach("/api/todo"), (e) => e.message === SILENT && e.status === undefined);
  } finally {
    globalThis.fetch = real;
  }
  for (const s of [502, 503, 504]) assert.equal(refusal(s), SILENT);
  assert.match(refusal(500), /code 500/);
  // La page de connexion n'importe rien : elle porte la même phrase.
  assert.ok((await readFile(new URL("../login.html", import.meta.url), "utf8")).includes(SILENT));
});

test("retour du bureau : une demande perdue se signale une fois, à la première lecture réussie (#150)", async (t) => {
  wasCut();
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(reach("/api/todo"));
  assert.deepEqual([wasCut(), wasCut()], [true, false]);
});

test("retour du bureau : chaque écran qui garde une erreur l'écoute (#150)", async () => {
  for (const f of ["explore.js", "history.js", "ticket.js", "schedules.js", "agent-panel.js", "home.js"]) assert.match(await readFile(new URL(`../public/${f}`, import.meta.url), "utf8"), /"bureau:retour"/, f);
});
