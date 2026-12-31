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

test("une réponse 401 prévient toute la page, sauf un mauvais mot de passe (#44)", async (t) => {
  const heard = [];
  globalThis.dispatchEvent = (e) => heard.push([e.type, e.detail.act]);
  globalThis.CustomEvent ??= class { constructor(type, { detail }) { Object.assign(this, { type, detail }); } };
  t.after(() => delete globalThis.dispatchEvent);
  t.mock.method(globalThis, "fetch", async () => ({ ok: false, status: 401, json: async () => ({ error: "Connecte-toi." }) }));
  for (const [path, body] of [["/api/x"], ["/api/x", { a: 1 }], ["/api/login", { password: "x" }]]) await assert.rejects(api(path, body), { status: 401 });
  assert.deepEqual(heard, [["bureau:401", false], ["bureau:401", true]], "un geste (act) ouvre la fenêtre, une lecture non");
});
