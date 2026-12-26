import assert from "node:assert/strict";
import test, { mock } from "node:test";

const { createPresence } = await import("../public/presence.js");
const MIN = 60_000;

/** Une page de carton : une horloge à la main, des gestes et une page que l'on cache. */
function open(hidden = false) {
  mock.timers.reset(), mock.timers.enable({ apis: ["setTimeout"] });
  let t = 0;
  const root = new EventTarget(), page = Object.assign(new EventTarget(), { hidden }), said = [];
  const presence = createPresence({ now: () => t, root, page, onChange: () => said.push(presence.state) });
  return {
    presence, said,
    pass: (ms) => { for (let left = ms; left > 0; left -= 1000) (t += Math.min(1000, left)), mock.timers.tick(Math.min(1000, left)); },
    gesture: (type = "pointermove") => root.dispatchEvent(new Event(type)),
    hide: (on) => ((page.hidden = on), page.dispatchEvent(new Event("visibilitychange"))),
  };
}
test.after(() => mock.timers.reset());

test("dix minutes sans geste : personne ; le premier geste le dit aussitôt", () => {
  const p = open();
  p.pass(9 * MIN), p.gesture(), p.pass(9 * MIN);
  assert.deepEqual(p.said, [], "un geste repousse l'échéance");
  p.pass(1.1 * MIN);
  assert.deepEqual(p.said, ["idle"]);
  p.gesture("keydown");
  assert.deepEqual(p.said, ["idle", "here"], "sans attendre");
  p.gesture(), p.gesture();
  assert.equal(p.said.length, 2, "bouger la souris ne prévient le serveur qu'une fois");
  p.pass(10.1 * MIN);
  assert.equal(p.presence.state, "idle");
});

test("page cachée cinq minutes : au calme ; elle revient : quelqu'un est là", () => {
  const p = open();
  p.hide(true), p.pass(4 * MIN);
  assert.deepEqual(p.said, []);
  p.pass(1.1 * MIN);
  assert.deepEqual(p.said, ["calm"]);
  p.pass(20 * MIN);
  assert.equal(p.presence.state, "calm", "cachée l'emporte sur sans geste");
  p.hide(false);
  assert.deepEqual(p.said, ["calm", "here"]);
});

test("page ouverte dans un onglet caché : au calme aussi, au bout de cinq minutes", () => {
  const p = open(true);
  p.pass(5.1 * MIN);
  assert.equal(p.presence.state, "calm");
});
