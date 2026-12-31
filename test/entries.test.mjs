import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ACTIONS } from "../catalog-actions.mjs";
import { SECTIONS } from "../catalog-reads.mjs";
import { ENTRIES, MAKE, TOOLS, commands, entryOf, pageOf, target } from "../public/entries.js";

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
const pages = ENTRIES.flatMap((e) => e.pages.map(([p]) => p));

test("entrées : cinq dans la barre, et chaque écran a une place et une seule", () => {
  assert.deepEqual(ENTRIES.filter((e) => !e.aside).map((e) => e.label), ["Accueil", "Bureau", "Travail", "Agents", "Automatismes"]);
  assert.equal(new Set(pages).size, pages.length);
  for (const v of ["home", "3d", "board", "2d", "agenda", "history"]) assert.ok(entryOf(v), v);
});

test("entrées : aucune rubrique de Multica ne se perd, aucune n'est inventée", () => {
  assert.deepEqual(pages.filter((p) => p.startsWith("multica/")).map((p) => p.slice(8)).sort(), SECTIONS.map((s) => s.id).sort());
});

test("entrées : un lien direct retrouve son entrée", () => {
  assert.equal(entryOf(pageOf("multica", "projets/abc/tickets")).id, "travail");
  assert.equal(entryOf(pageOf("multica", "statuts")).id, "reglages");
  assert.equal(entryOf(pageOf("2d")).id, "agents");
  assert.equal(entryOf(pageOf("multica", null)), null, "rubrique pas encore connue");
});

test("entrées : on revient où l'on était, un deuxième appui ramène au début", () => {
  const last = new Map([["travail", "multica/projets"]]);
  assert.equal(target("travail", "home", last), "multica/projets");
  assert.equal(target("travail", "multica/projets", last), "board");
  assert.equal(target("agents", "home", last), "2d");
  assert.equal(target("inconnue", "home", last), null);
});

test("entrées : les gestes et le menu « Créer » existent vraiment", async () => {
  for (const e of ENTRIES) for (const t of e.tools ?? []) assert.ok(TOOLS[t], t);
  for (const m of MAKE) if (m.action) assert.ok(ACTIONS[m.action], m.action);
  const icons = await read("icons.js");
  for (const ic of [...ENTRIES.flatMap((e) => [e.icon, ...e.pages.map((p) => p[2])]), ...Object.values(TOOLS).map((t) => t.icon), ...MAKE.map((m) => m.icon)]) assert.match(icons, new RegExp(`(^|\\s)"?${ic}"?: '`), ic);
});

test("barre : aucun nom ne disparaît quand la fenêtre rétrécit", async () => {
  for (const f of ["styles.css", "home.css", "entries.css"]) assert.doesNotMatch(await read(f), /(\.lbl|\.views span|\.subnav span)[^{},]*\{[^}]*display: none/, f);
});

test("recherche rapide : chaque mot des menus trouve ce qu'il nomme, et le lance (#110)", async () => {
  const { arrange } = await import("../public/find.js"), ran = [];
  const office = commands({ make: (m) => ran.push(m.id), open: (p) => ran.push(p), tool: (t) => ran.push(t) });
  const find = (q) => arrange({ q, office }).map((x) => x.label);
  for (const [, label] of ENTRIES.flatMap((e) => e.pages)) assert.ok(find(label).includes(label), label);
  for (const x of [...MAKE, ...Object.values(TOOLS)]) assert.ok(find(x.label).includes(x.label), x.label);
  for (const [q, label] of [["confier", "Confier un travail"], ["programmer", "Programmer une tâche"], ["réunir", "Réunir des agents"], ["réunion", "Réunion"], ["historique", "Historique"], ["kanban", "Tableau"], ["accueil", "Accueil"]]) assert.ok(find(q).includes(label), q);
  for (const o of office) o.run();
  assert.deepEqual(ran, [...MAKE.map((m) => m.id), "home", "3d", "board", "agenda", ...pages, ...Object.keys(TOOLS)]);
});
