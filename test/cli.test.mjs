import assert from "node:assert/strict";
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createBoard } from "../board.mjs";
import { createCli } from "../cli.mjs";

test("un refus partiel arrive jusqu'au tableau, avec sa raison", { skip: process.platform === "win32" }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "multica-3d-")), bin = join(dir, "multica");
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Une fausse commande qui, comme la vraie, écrit le détail puis sort en erreur.
  await writeFile(bin, `#!/bin/sh
case "$*" in
  *"batch update"*) echo '{"results":[{"outcome":"skipped","message":"not allowed"}]}'; echo "Error: 1 of 1 issues skipped" >&2; exit 1;;
  *"--output json") echo "[]";;
  *) echo "$*";;
esac
`);
  await chmod(bin, 0o755);
  const multica = createCli({ bin, workspace: "esp" });
  assert.equal(await multica(["issue", "delete", "a b"], { json: false }), "--workspace-id esp issue delete a b\n");
  assert.deepEqual(await multica(["label", "list"]), []);
  const board = createBoard({ multica });
  await assert.rejects(board.move({ id: "c0000000-0000-4000-8000-000000000001", set: { priority: "low" } }), (e) => e.status === 409 && /not allowed/.test(e.message));
});

test("sans connexion, toutes les lectures lancées en même temps passent par le jeton", { skip: process.platform === "win32" }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "multica-3d-")), bin = join(dir, "multica");
  t.after(() => rm(dir, { recursive: true, force: true }));
  // Une commande jamais connectée par « multica login » : sans jeton, elle refuse.
  await writeFile(bin, `#!/bin/sh
[ -n "$MULTICA_TOKEN" ] && { echo "[]"; exit 0; }
echo "Your session has expired or you are not signed in. Run \\\`multica login\\\` to sign in again." >&2
exit 1
`);
  await chmod(bin, 0o755);
  const multica = createCli({ bin, token: "mul_essai", env: { PATH: process.env.PATH } });
  assert.deepEqual(await Promise.all([multica(["runtime", "list"]), multica(["agent", "list"]), multica(["autopilot", "list"])]), [[], [], []]);
});

test("sur un poste déjà connecté, la commande ne reçoit jamais le jeton", { skip: process.platform === "win32" }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "multica-3d-")), bin = join(dir, "multica");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(bin, `#!/bin/sh
[ -n "$MULTICA_TOKEN" ] && echo '["jeton"]' || echo '["connexion"]'
`);
  await chmod(bin, 0o755);
  const multica = createCli({ bin, token: "mul_essai", env: { PATH: process.env.PATH, MULTICA_TOKEN: "mul_essai" } });
  assert.deepEqual(await multica(["runtime", "list"]), ["connexion"]);
});
