import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
const { suggestAgents } = await import("../public/meetings.js");

const agents = [
  { id: "1", name: "Auditeur SEO", description: "Contrôle le référencement du site.", state: "idle" }, { id: "2", name: "CRM et campagnes", description: "Tient à jour les contacts.", state: "idle" },
  { id: "3", name: "Paie", description: "Répond aux questions RH.", state: "idle" }, { id: "4", name: "Et le reste", description: "Un peu de tout.", state: "idle" },
];
const ids = (text) => suggestAgents(agents, text).map((a) => a.id);

test("les sigles de deux ou trois lettres comptent, en capitales ou non (#58)", () => {
  assert.deepEqual(ids("SEO"), ["1"]);
  assert.deepEqual(ids("le point seo et crm"), ["1", "2"]);
  assert.deepEqual(ids("RH"), ["3"]);
});
test("les petits mots ordinaires ne proposent personne", () => {
  assert.deepEqual(ids("et le de la un du"), []);
  assert.deepEqual(ids("référencement"), ["1"]);
});
