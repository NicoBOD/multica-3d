import assert from "node:assert/strict";
import test from "node:test";
import { createBoard } from "../board.mjs";
import { createCli, createTurns } from "../cli.mjs";
import { fakeCommand } from "./serveur.mjs";

test("un refus partiel arrive jusqu'au tableau, avec sa raison", async (t) => {
  // Une fausse commande qui, comme la vraie, écrit le détail puis sort en erreur.
  const bin = fakeCommand(t, `
if (args.includes("batch update")) {
  console.log('{"results":[{"outcome":"skipped","message":"not allowed"}]}');
  console.error("Error: 1 of 1 issues skipped");
  process.exitCode = 1;
} else console.log(args.endsWith("--output json") ? "[]" : args);`);
  const multica = createCli({ bin, workspace: "esp" });
  assert.equal(await multica(["issue", "delete", "a b"], { json: false }), "--workspace-id esp issue delete a b\n");
  assert.deepEqual(await multica(["label", "list"]), []);
  const board = createBoard({ multica });
  await assert.rejects(board.move({ id: "c0000000-0000-4000-8000-000000000001", set: { priority: "low" } }), (e) => e.status === 409 && /not allowed/.test(e.message));
});

test("sans connexion, toutes les lectures lancées en même temps passent par le jeton", async (t) => {
  // Une commande jamais connectée par « multica login » : sans jeton, elle refuse.
  const bin = fakeCommand(t, `
if (token) console.log("[]");
else {
  console.error("Your session has expired or you are not signed in. Run 'multica login' to sign in again.");
  process.exitCode = 1;
}`);
  const multica = createCli({ bin, token: "mul_essai", env: { PATH: process.env.PATH } });
  assert.deepEqual(await Promise.all([multica(["runtime", "list"]), multica(["agent", "list"]), multica(["autopilot", "list"])]), [[], [], []]);
});

test("sur un poste déjà connecté, la commande ne reçoit jamais le jeton", async (t) => {
  const bin = fakeCommand(t, `console.log(token ? '["jeton"]' : '["connexion"]');`);
  const multica = createCli({ bin, token: "mul_essai", env: { PATH: process.env.PATH, MULTICA_TOKEN: "mul_essai" } });
  assert.deepEqual(await multica(["runtime", "list"]), ["connexion"]);
});

test("quarante lectures d'un coup : six programmes à la fois, et une action ne fait pas la queue (#282)", async () => {
  const turn = createTurns(), open = [];
  let most = 0, running = 0;
  const job = () => new Promise((ok, ko) => ((most = Math.max(most, ++running)), open.push((bad) => (running--, bad ? ko(new Error("raté")) : ok()))));
  const reads = Array.from({ length: 40 }, () => turn(job, true).catch(() => {}));
  assert.equal(running, 6);
  let acted = false;
  const action = turn(async () => (acted = true));
  await action;
  assert.ok(acted && running === 6, "l'action est passée devant 34 lectures en attente");
  const clicks = Array.from({ length: 9 }, () => turn(job).catch(() => {}));
  assert.equal(running, 10, "dix en tout");
  for (let n = 0; open.length; n++) open.shift()(n % 5 === 0), await new Promise((r) => setImmediate(r));
  await Promise.allSettled([...reads, ...clicks]);
  assert.deepEqual([most, running], [10, 0], "un échec rend sa place lui aussi");
});
