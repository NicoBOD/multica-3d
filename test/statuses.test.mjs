import { test } from "node:test";
import assert from "node:assert/strict";
import { createStatuses } from "../statuses.mjs";
import { createManage } from "../manage.mjs";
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

test("changement de statut en lot : accepte un statut personnalisé connu, refuse les autres", async () => {
  const calls = [];
  const statuses = createStatuses({ multica: async () => LIST });
  await statuses.refresh();
  const m = createManage({ multica: async (args) => (calls.push(args), ""), redact: (x) => x, statuses });
  const post = async (status) => {
    const out = {};
    const url = new URL("http://x/api/manage/bulk-status");
    await m.handle({ method: "POST" }, {}, url.pathname, url, { readJson: async () => ({ ids: ["TASK-1"], status }), send: (_r, code, body) => Object.assign(out, { code, body }) });
    return out;
  };
  assert.deepEqual((await post("revue_securite")).body, { ok: ["TASK-1"], failed: [] });
  assert.ok(calls[0].includes("revue_securite"));
  await assert.rejects(post("ancien"), /Statut invalide/);
  assert.equal(calls.length, 1);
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
