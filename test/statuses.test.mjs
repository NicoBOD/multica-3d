import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createStatuses } from "../statuses.mjs";
import { createActions } from "../actions.mjs";
import { isOpenStatus, setStatuses, statusClass, statusLabel, statusOptions } from "../public/statuses.js";

const LIST = [
  { key: "todo", name: "Todo", category: "todo", archived_at: null },
  { key: "revue_securite", name: "Revue sécurité", category: "in_review", archived_at: null },
  { key: "ancien", name: "Ancien", category: "done", archived_at: "2026-01-01T00:00:00Z" },
  { key: "--option", name: "Piège", category: "todo", archived_at: null },
];

test("catalogue : garde les statuts actifs, écarte les archivés et les clés dangereuses", async () => {
  let calls = 0;
  const s = createStatuses({ multica: async () => (calls++, LIST) });
  assert.equal(s.has("revue_securite"), false);
  await s.refresh();
  await s.refresh();
  assert.equal(calls, 1); // en cache
  assert.deepEqual(s.list().map((x) => x.key), ["todo", "revue_securite"]);
  assert.equal(s.has("revue_securite"), true);
  assert.equal(s.has("done"), true);
  assert.equal(s.has("--option"), false);
});

test("CLI sans la commande : les statuts de base restent valables", async () => {
  const s = createStatuses({ multica: async () => { throw new Error("unknown command"); } });
  await assert.rejects(s.refresh());
  assert.deepEqual(s.list(), []);
  assert.equal(s.has("in_review"), true);
});

test("changer un statut : accepte un statut personnalisé connu, refuse les autres", async () => {
  const calls = [], statuses = createStatuses({ multica: async () => LIST }), ID = "abcd0000-0000-4000-8000-000000000001";
  await statuses.refresh();
  const handle = createActions({ multica: async (args) => (calls.push(args), {}), redact: String, onChange: () => {}, demo: true, statuses });
  const post = async (status) => {
    let code;
    await handle({ method: "POST", headers: { "x-painel": "1" }, socket: {}, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ status })); } }, { writeHead: (c) => (code = c), end: () => {} }, new URL(`http://x/api/issues/${ID}/status`));
    return code;
  };
  assert.equal(await post("revue_securite"), 200);
  assert.equal(await post("ancien"), 400);
  assert.deepEqual(calls, [["issue", "status", ID, "revue_securite"]]);
});

test("libellés : français pour la base, nom de Multica pour les autres", () => {
  setStatuses([]);
  assert.equal(statusLabel("in_progress"), "En cours");
  assert.equal(statusLabel("verif_prod"), "Verif prod"); // inconnu : clé rendue lisible
  setStatuses(LIST);
  assert.equal(statusLabel("revue_securite"), "Revue sécurité");
  assert.equal(statusLabel("todo"), "À faire");
  assert.equal(statusClass("revue_securite"), "warn");
  assert.equal(isOpenStatus("revue_securite"), true);
  assert.equal(isOpenStatus("ancien"), false);
  assert.ok(statusOptions().some(([k, l]) => k === "revue_securite" && l === "Revue sécurité"));
});

test("un nom de statut avec une balise n'est jamais posé tel quel dans la page", async () => {
  setStatuses([{ key: "piege", name: "<img src=x onerror=alert(1)>", category: "todo" }]);
  assert.equal(statusLabel("piege"), "<img src=x onerror=alert(1)>", "le nom arrive entier : c'est l'affichage qui l'échappe");
  setStatuses([]);
  const dir = new URL("../public/", import.meta.url);
  for (const f of (await readdir(dir)).filter((n) => n.endsWith(".js") && n !== "statuses.js")) {
    for (const line of (await readFile(new URL(f, dir), "utf8")).split("\n")) {
      if (!/<(?:option|span|small|div)\b/.test(line)) continue;
      assert.doesNotMatch(line, /\$\{statusLabel\(/, f);
      if (line.includes("statusOptions()")) assert.doesNotMatch(line, /\$\{l(?:abel)?\}\s*</, f);
    }
  }
});

test("catalogue : un raté se retente à la lecture suivante, une commande inconnue non ; oublié, il est relu (#167, #257)", async () => {
  let t = 0, calls = 0, fail = new Error("dial tcp: connection refused"), list = LIST, gate = null;
  const s = createStatuses({ now: () => t, multica: async () => { calls++; if (gate) await gate; if (fail) throw fail; return list; } });
  await assert.rejects(s.refresh());
  fail = null;
  await s.refresh();
  assert.deepEqual([calls, s.has("revue_securite")], [2, true]);
  t = 11 * 60_000, fail = new Error("panne");
  await assert.rejects(s.refresh());
  assert.equal(s.has("revue_securite"), true, "la dernière bonne liste reste");
  // Oublié pendant une lecture : celle-ci ne compte pas.
  fail = null;
  let open;
  gate = new Promise((r) => (open = r));
  const old = s.refresh();
  await new Promise((r) => setImmediate(r));
  s.forget(), (gate = null), (list = [...LIST, { key: "neuf", name: "Neuf" }]);
  await s.refresh(), open(), await old;
  assert.equal(s.has("neuf"), true);
  const old_ = createStatuses({ multica: async () => { calls++; throw new Error('unknown command "issue-status" for "multica"'); } });
  calls = 0;
  await assert.rejects(old_.refresh()), await old_.refresh();
  assert.equal(calls, 1);
});
