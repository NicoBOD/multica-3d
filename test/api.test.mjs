import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
const { api } = await import("../public/agent-panel.js");

test("une erreur du serveur arrive sans « Échec : » : chaque écran met le sien (#254)", async (t) => {
  const answer = (status, body) => t.mock.method(globalThis, "fetch", async () => ({ ok: status < 400, status, json: async () => body ?? Promise.reject(new Error("illisible")) }));
  answer(500, { error: "Échec : délai dépassé" });
  await assert.rejects(api("/api/x", {}), { message: "Délai dépassé", status: 500 });
  answer(400, { error: "statut invalide" });
  await assert.rejects(api("/api/x"), { message: "statut invalide", status: 400 });
  answer(502, null);
  await assert.rejects(api("/api/x"), { message: /^Le bureau ne répond pas/ });
});
