// La vraie scène, dans le faux navigateur (voir scripts/banc.mjs) : ce qui la fait rebâtir, où vont les agents,
// et ce qu'elle fait quand la carte graphique lâche.
import assert from "node:assert/strict";
import test from "node:test";
import { open } from "../scripts/banc.mjs";
import { clear, drawn } from "../scripts/faux-navigateur.mjs";

let lost = [];
const { scene, host, data, run, settle } = await open({ quality: "eco", handlers: { onLost: (again) => lost.push(again) } }), team = data.agents;
const make = document.createElement;
let canvases = 0;
document.createElement = (tag) => ((canvases += tag === "canvas" ? 1 : 0), make(tag));
/** Vrai si ce geste a rebâti l'étage : chaque poste de travail y dessine son écran. */
const rebuilt = (act) => ((canvases = 0), act(), canvases > 10);
const only = (state, n, machine = "Studio-Mac") => team.map((a, i) => ({ ...a, machine, state: i < n ? state : "idle", work: [], blocked: [], today: null }));
const show = (agents) => scene.update({ ...data, agents, meetings: [] });
/** Agents sans place : on ne peut pas les suivre. */
const homeless = (agents) => agents.filter((a) => !scene.follow(a.id)).map((a) => a.name);

test("vue Quartier : aucun agent sans place, quel que soit l'ordre des changements", async () => {
  await settle();
  for (const [mode, key] of [["bairro", null], ["um", "Studio-Mac"], ["sede", null]]) {
    scene.setCampus({ mode, groupBy: "machine", key });
    for (const state of ["blocked", "offline", "idle", "working"]) for (const n of [4, 5, 9]) {
      const agents = only(state, n);
      show(agents), assert.deepEqual(homeless(agents), [], `${mode}, ${n} × ${state}`);
      const rested = agents.map((a) => ({ ...a, today: { runs: 1, ok: 1, failed: 0 } }));
      show(rested), assert.deepEqual(homeless(rested), [], `${mode}, ${n} × ${state}, déjà travaillé`);
    }
  }
  // Quatre bâtiments : le cinquième bloqué d'une machine a sa place.
  scene.setCampus({ mode: "bairro", groupBy: "machine", key: null });
  for (let n = 1; n < 8; n++) {
    const agents = team.map((a, i) => ({ ...a, machine: `M${i % 4}`, state: i % 4 === 0 && i / 4 < n ? "blocked" : "idle", work: [] }));
    show(agents), assert.deepEqual(homeless(agents), []);
  }
  scene.unfollow(), scene.setCampus({ mode: "sede", key: null });
});

test("l'étage n'est rebâti que si son plan change", () => {
  const base = only("offline", 1).map((a, i) => (i === 1 ? { ...a, state: "working" } : a)), change = (f) => base.map((a, i) => f(a, i) || a);
  show(base);
  assert.equal(rebuilt(() => show(change((a, i) => i === 2 && { ...a, state: "blocked" }))), false, "un premier bloqué");
  assert.equal(rebuilt(() => show(base)), false, "plus aucun bloqué");
  assert.equal(rebuilt(() => show(change((a, i) => i === 0 && { ...a, state: "blocked" }))), false, "plus personne hors ligne");
  assert.equal(rebuilt(() => show([...base].reverse())), false, "une liste dans un autre ordre");
  assert.equal(rebuilt(() => show(change((a, i) => i === 3 && { ...a, squad: "Autre équipe" }))), false, "un changement d'équipe");
  assert.equal(rebuilt(() => scene.update({ ...data, agents: base, meetings: [], machines: data.machines.map((m) => ({ ...m, online: !m.online })) })), false, "une machine qui s'allume");
  assert.equal(rebuilt(() => show(base.map((a, i) => (i < 14 ? { ...a, state: "working" } : a)))), true, "deux tables au lieu d'une");
});

test("scène en pause : les lectures attendent le retour", () => {
  const many = only("working", 26);
  show(only("working", 1)), scene.setPaused(true);
  assert.equal(rebuilt(() => (show(only("blocked", 9)), show(many))), false);
  assert.equal(rebuilt(() => scene.setPaused(false)), true, "une seule fois, avec la dernière lecture");
  assert.deepEqual(homeless(many), []), scene.unfollow();
  assert.equal(rebuilt(() => (scene.setPaused(true), scene.setPaused(false))), false);
});

// En dernier : la scène ne redémarre pas après.
test("carte graphique perdue : la page est prévenue, et plus rien n'est dessiné", () => {
  run(2), clear(), run(2), assert.ok(drawn.calls > 0);
  host.children[0].dispatchEvent(new Event("webglcontextlost"));
  assert.deepEqual(lost, [false]);
  clear(), run(5), scene.setPaused(true), scene.setPaused(false), run(5);
  assert.equal(drawn.calls, 0);
});
