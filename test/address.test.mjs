import assert from "node:assert/strict";
import test from "node:test";
import { format, parse, setPlace, startAddress, step } from "../public/address.js";

test("adresse : tout ce qui est ouvert s'y lit, et se relit (#60)", () => {
  const all = { view: "2d", agent: "a1", sched: null, building: "um:machine:PC Bureau", ticket: "DEMO-104", place: "projets/x" };
  const back = parse(format(all, "3d"));
  assert.deepEqual([back.view, back.agent, back.building, back.ticket, back.place], ["2d", "a1", "um:machine:PC Bureau", "DEMO-104", null]);
  assert.equal(format({ view: "3d" }, "3d"), "", "la vue d'ouverture ne s'écrit pas");
  assert.equal(parse(format({ view: "home", building: "sede2" }, "home")).view, "home", "sauf avec un bâtiment, qui sinon ouvrirait la 3D");
  assert.equal(parse(format({ view: "multica", place: "projets/x/tickets" }, "3d")).place, "projets/x/tickets");
  const task = parse("#v=multica&m=planifiees/x1");
  assert.deepEqual([task.place, task.sched, parse("#v=multica&m=planifiees").sched], ["planifiees", "x1", null], "l'ancienne page d'une tâche mène à sa fiche (#118)");
  assert.deepEqual([parse("#t").todo, parse("#t=question:4").todo, parse("#t=DEMO-1").todo, parse("#t=DEMO-1").ticket], ["1", "question:4", null, "DEMO-1"]);
});

const at = (o) => format(o, "3d");
test("adresse : ouvrir ajoute une étape, refermer reprend la précédente (#80)", () => {
  const board = at({ view: "board" }), ticket = at({ view: "board", ticket: "DEMO-1" }), other = at({ view: "board", ticket: "DEMO-2" });
  const list = at({ view: "multica", place: "projets" }), item = at({ view: "multica", place: "projets/x" }), tab = at({ view: "multica", place: "projets/x/tickets" });
  for (const [was, next] of [[board, list], [list, item], [item, tab], [board, ticket], [ticket, other], ["", board], [board, ""], [item, at({ view: "multica", place: "projets/y" })]]) assert.equal(step(was, next, null, "3d"), "push", `${was} → ${next}`);
  assert.equal(step(ticket, board, board), "back");
  assert.equal(step(item, list, list), "back");
  assert.equal(step(ticket, board, list), "replace", "l'étape d'avant est ailleurs : refermer n'en ajoute pas");
  assert.equal(step(ticket, board, null), "replace", "ouvert par un lien : rien à reprendre");
  assert.equal(step(board, board, null), "same");
});

test("adresse : le bâtiment est un réglage, il n'ajoute pas d'étape", () => {
  assert.equal(step(at({ view: "3d" }), at({ view: "3d", building: "bairro:machine" }), null, "3d"), "replace");
});

/** Un onglet de poche : ses étapes, et « Retour » qui les suit. */
function tab(hash, state = null) {
  const steps = [{ hash, state }], heard = [];
  let k = 0;
  const go = (d) => ((k += d), (globalThis.location.hash = steps[k].hash), heard.forEach((f) => f()));
  globalThis.document = { title: "" };
  globalThis.location = { hash, pathname: "/", search: "" };
  const put = (state, url) => ((steps[k] = { hash: url.replace(/^\/$/, ""), state }), (globalThis.location.hash = steps[k].hash));
  globalThis.history = { get state() { return steps[k].state; }, replaceState: (s, _t, url) => put(s, url), pushState: (s, _t, url) => ((steps.length = ++k), put(s, url)), back: () => setTimeout(go, 0, -1) };
  globalThis.addEventListener = (type, f) => type === "popstate" && heard.push(f);
  return { steps, at: () => k, hash: () => steps[k].hash };
}
const rest = () => new Promise((r) => setTimeout(r, 20));

test("adresse : rechargée sur une rubrique, la fiche posée dessus reste ; un agent disparu ne fait ni étape ni saut de plus", async () => {
  const t = tab("#v=multica&m=projets&a=a1", { n: 2, from: "#v=multica&m=projets" }), known = ["a1"];
  let agent = null, view = "3d", left = 0;
  startAddress({
    base: "3d", state: () => ({ view, agent }), title: () => [], onStep: () => {}, onPlace: () => (left++, (agent = null)),
    go: async (h, { all }) => ((view = h.view ?? (all ? "3d" : view)), (agent = known.includes(h.agent) ? h.agent : null), await null, view === "multica" && setPlace(h.place)),
  });
  await rest();
  assert.deepEqual([t.hash(), t.at(), left], ["#v=multica&m=projets&a=a1", 0, 0], "la première rubrique ouverte n'est pas un départ");
  setPlace("tickets"), await rest();
  assert.deepEqual([t.hash(), t.at(), left], ["#v=multica&m=tickets", 1, 1], "changer de rubrique referme la fiche");
  known.length = 0;
  history.back(), await rest();
  assert.deepEqual([t.hash(), t.at(), t.steps.length], ["#v=multica&m=projets", 0, 2], "l'étape se corrige sur place");
});
