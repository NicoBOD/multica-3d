import test from "node:test";
import assert from "node:assert/strict";
import { draftOf, keepDraft, useStore } from "../public/drafts.js";
import { bindDraft, createSender, keyed, notDone } from "../public/sender.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
};

test("un envoi raté garde le texte, dit pourquoi, et l'essai suivant reprend la même clé", async () => {
  useStore(memory());
  const tries = [], states = [];
  let down = true;
  const s = createSender({ onState: (x) => states.push(x), send: async (text, { again }) => {
    tries.push([text, again]);
    if (down) throw new Error("Multica ne répond pas");
  } });
  assert.equal(await s.submit("ticket:1", "Ma réponse"), null);
  assert.equal(draftOf("ticket:1"), "Ma réponse");
  assert.deepEqual(states, [{ busy: true, error: null }, { busy: false, error: "Multica ne répond pas" }]);
  down = false;
  assert.deepEqual(await s.submit("ticket:1", "Ma réponse"), {});
  assert.equal(tries[0][1], tries[1][1]);
  assert.equal(draftOf("ticket:1"), "");
  await s.submit("ticket:1", "Ma réponse"); // la même phrase, voulue une seconde fois : un autre message
  assert.notEqual(tries[2][1], tries[1][1]);
});

test("un texte changé après l'échec part avec une nouvelle clé", async () => {
  useStore(memory());
  const keys = [];
  const s = createSender({ send: async (_t, { again }) => (keys.push(again), Promise.reject(new Error("non"))) });
  await s.submit("a", "un");
  await s.submit("a", "deux");
  await s.submit("a", "deux", {}, "photo.png");
  assert.equal(new Set(keys).size, 3);
});

test("deux appuis de suite n'envoient qu'une fois, et ce qu'on écrit pendant l'envoi reste", async () => {
  useStore(memory());
  let go, n = 0;
  const s = createSender({ send: () => (n++, new Promise((r) => (go = r))) });
  const first = s.submit("a", "Bonjour");
  assert.equal(await s.submit("a", "Bonjour"), null);
  keepDraft("a", "Autre chose");
  go();
  await first;
  assert.equal(n, 1);
  assert.equal(draftOf("a"), "Autre chose");
});

test("un champ redessiné retrouve son texte", () => {
  useStore(memory());
  const field = () => ({ value: "", on: null, addEventListener(_n, f) { this.on = f; } });
  const a = field(), b = field();
  bindDraft(a, "agent:1:tache");
  a.value = "Prépare le point";
  a.on();
  bindDraft(b, "agent:1:tache").sent("autre texte");
  assert.equal(b.value, "Prépare le point");
  assert.equal(draftOf("agent:1:tache"), "Prépare le point");
});

test("une réponse renvoyée après une coupure garde sa clé, d'un écran à l'autre (#269)", async () => {
  const sent = [], send = (down) => async (again) => (sent.push(again), down ? Promise.reject(new Error("coupure")) : { ok: true });
  await assert.rejects(keyed(["t1", "Oui"], send(true)), /coupure/);
  assert.deepEqual(await keyed(["t1", "Oui"], send(false)), { ok: true });
  await keyed(["t1", "Non"], send(false)), await keyed(["t1", "Oui"], send(false));
  assert.equal(sent[0], sent[1]);
  assert.match(sent[0], /^[0-9a-f]{32}$/);
  assert.equal(new Set(sent).size, 3, "un autre texte, ou le même voulu une seconde fois : un autre message");
});

test("une demande peut-être arrivée ne se dit pas « pas faite » (#287)", () => {
  const late = Object.assign(new Error("Multica n’a pas répondu à temps. Vérifie si c’est fait avant de recommencer."), { unsure: true });
  assert.equal(notDone("Rien n’a changé", late), late.message);
  assert.equal(notDone("Rien n’a changé", new Error("Multica a refusé : trop long.")), "Rien n’a changé : Multica a refusé : trop long.");
});
