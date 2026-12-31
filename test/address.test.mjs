import assert from "node:assert/strict";
import test from "node:test";
import { format, parse, step } from "../public/address.js";

test("adresse : tout ce qui est ouvert s'y lit, et se relit (#60)", () => {
  const all = { view: "2d", agent: "a1", sched: null, building: "um:machine:PC Bureau", ticket: "DEMO-104", place: "projets/x" };
  const back = parse(format(all, "3d"));
  assert.deepEqual([back.view, back.agent, back.building, back.ticket, back.place], ["2d", "a1", "um:machine:PC Bureau", "DEMO-104", null]);
  assert.equal(format({ view: "3d" }, "3d"), "", "la vue d'ouverture ne s'écrit pas");
  assert.equal(parse(format({ view: "home", building: "sede2" }, "home")).view, "home", "sauf avec un bâtiment, qui sinon ouvrirait la 3D");
  assert.equal(parse(format({ view: "multica", place: "projets/x/tickets" }, "3d")).place, "projets/x/tickets");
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
