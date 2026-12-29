import assert from "node:assert/strict";
import test from "node:test";
import { subscribeDevice } from "../public/subscribe.js";

const want = new Uint8Array([4, 1, 2]);
/** Le gestionnaire d'abonnements du navigateur, en faux : existing = abonnement déjà là. */
function manager(existing = null) {
  let current = existing, made = 0, dropped = 0;
  const make = (key) => ({ id: ++made, options: { applicationServerKey: key.buffer }, unsubscribe: async () => ((current = null), dropped++, true) });
  return {
    getSubscription: async () => current,
    subscribe: async ({ applicationServerKey }) => (current = make(applicationServerKey)),
    get made() { return made; },
    get dropped() { return dropped; },
  };
}

test("appareil refusé : on repart d'un abonnement neuf, une seule fois", async () => {
  const answers = [{ sent: false, on: false }, { sent: true, on: true }], m = manager();
  assert.deepEqual(await subscribeDevice(m, want, async () => answers.shift()), { sent: true, on: true });
  assert.deepEqual([m.made, m.dropped], [2, 1]);
});

test("toujours refusé : deux essais, pas plus", async () => {
  const m = manager();
  let calls = 0;
  assert.deepEqual(await subscribeDevice(m, want, async () => (calls++, { sent: false, on: false })), { sent: false, on: false });
  assert.deepEqual([calls, m.made], [2, 2]);
});

test("message pas parti mais appareil gardé (réseau du bureau) : rien n'est refait", async () => {
  const m = manager();
  await subscribeDevice(m, want, async () => ({ sent: false, on: true }));
  assert.deepEqual([m.made, m.dropped], [1, 0]);
});
