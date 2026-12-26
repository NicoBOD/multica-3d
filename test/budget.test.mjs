// Garde-fou de fluidité : la vraie scène est construite sans navigateur (voir scripts/banc.mjs), et
// chaque vue doit rester sous son plafond de triangles et d'appels de dessin.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const { BUDGETS } = await import("../scripts/banc.mjs"), run = promisify(execFile), banc = fileURLToPath(new URL("../scripts/banc.mjs", import.meta.url));

// Un processus par mode, en parallèle : quelques secondes.
for (const mode of Object.keys(BUDGETS)) test(`la scène reste légère, mode ${mode}`, { concurrency: true, timeout: 120_000 }, async () => {
  const { stdout } = await run(process.execPath, [banc, `--mode=${mode}`, "--json"]), seen = JSON.parse(stdout), over = [];
  for (const [view, [triangles, calls]] of Object.entries(BUDGETS[mode])) {
    const r = seen[view];
    assert.ok(r?.triangles > 100_000 && r.calls > 50, `la vue « ${view} » semble vide : ${JSON.stringify(r)}`);
    if (r.triangles > triangles * 1000) over.push(`${view} : ${Math.round(r.triangles / 1000)} milliers de triangles pour un plafond de ${triangles}`);
    if (r.calls > calls) over.push(`${view} : ${r.calls} appels de dessin pour un plafond de ${calls}`);
  }
  assert.equal(over.length, 0, `La scène est devenue trop lourde (mode ${mode}).\n  ${over.join("\n  ")}\nPour voir d’où cela vient : npm run banc -- --mode=${mode} --who=15\nSi c’est voulu, relève le plafond dans scripts/banc.mjs.`);
});

test("le tour du bureau se fait sans erreur", { concurrency: true, timeout: 120_000 }, async () => {
  await assert.doesNotReject(run(process.execPath, [fileURLToPath(new URL("tour.mjs", import.meta.url))]).catch((e) => { throw new Error(e.stderr || e.message); }));
});

test("quelqu’un de pressé ne casse rien, et la mémoire graphique ne grossit pas", { concurrency: true, timeout: 240_000 }, async () => {
  await assert.doesNotReject(run(process.execPath, [fileURLToPath(new URL("bousculade.mjs", import.meta.url))]).catch((e) => { throw new Error(e.stderr || e.message); }));
});
