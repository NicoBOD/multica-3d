import test from "node:test";
import assert from "node:assert/strict";
import { insertName, namesIn, queryAt, suggest, toMarkdown, wakes } from "../public/mentions.js";

const A = { type: "agent", id: "a1", name: "Résumé des mails" }, B = { type: "agent", id: "a2", name: "Résumé" }, C = { type: "member", id: "m1", name: "Camille Exemple" }, D = { type: "squad", id: "s1", name: "Rédaction" };
const people = [C, D, A, B, { type: "agent", id: "a9", name: "Ancien", gone: true }];

test("la recherche commence après une espace ou au début, jamais dans une adresse e-mail", () => {
  assert.deepEqual(queryAt("Bonjour @rés", 12), { start: 8, q: "rés" });
  assert.deepEqual(queryAt("@", 1), { start: 0, q: "" });
  assert.deepEqual(queryAt("@Résumé des m", 13), { start: 0, q: "Résumé des m" });
  assert.equal(queryAt("moi@exemple", 11), null);
  assert.equal(queryAt("@fini\nautre", 11), null);
  assert.equal(queryAt("rien", 4), null);
});

test("les suggestions ignorent les accents, écartent les agents retirés et montrent d'abord les proches", () => {
  assert.deepEqual(suggest(people, "resu").map((p) => p.id), ["a2", "a1"]);
  assert.deepEqual(suggest(people, "", { near: ["m1"] })[0].id, "m1");
  assert.deepEqual(suggest(people, "mails").map((p) => p.id), ["a1"]);
  assert.deepEqual(suggest(people, "ancien"), []);
});

test("choisir un nom remplace la recherche et place le curseur après", () => {
  assert.deepEqual(insertName("Dis @rés, vite", { start: 4 }, 8, B), { text: "Dis @Résumé , vite", caret: 12 });
});

test("la mention envoyée a le format de Multica, le nom le plus long gagne", () => {
  assert.equal(toMarkdown("@Résumé des mails et @Résumé.", people), "[@Résumé des mails](mention://agent/a1) et [@Résumé](mention://agent/a2).");
  assert.equal(toMarkdown("(@Camille Exemple)", people), "([@Camille Exemple](mention://member/m1))");
  assert.deepEqual(namesIn("@Rédaction puis @Rédaction", people).map((p) => p.id), ["s1"]);
});

test("ni un bout de code, ni une adresse, ni un nom plus long, ni un lien déjà fait ne réveille quelqu'un", () => {
  for (const t of ["`@Résumé`", "```\n@Résumé\n```", "moi@Résumé", "@Résumés", "@Inconnu", "@Ancien", "[@Résumé](mention://agent/zz)"]) assert.equal(toMarkdown(t, people), t);
});

test("deux homonymes : seul un choix dans la liste départage", () => {
  const twins = [B, { ...B, id: "a3" }];
  assert.equal(toMarkdown("@Résumé", twins), "@Résumé");
  assert.equal(toMarkdown("@Résumé", twins, new Map([["Résumé", twins[1]]])), "[@Résumé](mention://agent/a3)");
});

test("qui sera réveillé : la mention d'abord, puis le fil, puis le responsable", () => {
  const owner = { type: "agent", id: "a1" }, thread = [{ who: { type: "agent", id: "a2" } }, { who: { type: "member", id: "m1" } }];
  assert.deepEqual(wakes({ named: [D, C], thread, owner }), [{ type: "squad", id: "s1", why: "mention" }]);
  assert.deepEqual(wakes({ named: [C], owner }), []);
  assert.deepEqual(wakes({ thread, owner }), [{ type: "agent", id: "a2", why: "fil" }]);
  assert.deepEqual(wakes({ to: { who: { type: "agent", id: "a7" } }, thread, owner })[0].id, "a7");
  assert.deepEqual(wakes({ thread: thread.slice(1), owner }), []);
  assert.deepEqual(wakes({ owner }), [{ type: "agent", id: "a1", why: "responsable" }]);
  assert.deepEqual(wakes({ owner: { type: "member", id: "m1" } }), []);
});
