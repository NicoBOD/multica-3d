import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { brotliCompressSync } from "node:zlib";
import { ACTIONS } from "../catalog-actions.mjs";
import { SECTIONS } from "../catalog-reads.mjs";
import { ENTRIES, MAKE, TOOLS } from "../public/entries.js";
import { PAGES, TIPS, WHERE } from "../public/tips-data.js";
import { createTips, tipOf } from "../public/tips.js";

const dir = new URL("../public/", import.meta.url), read = (f) => readFile(new URL(f, dir), "utf8");
const has = (k) => Object.hasOwn(TIPS, k);

test("explications : chaque page, chaque geste et chaque action de Multica a la sienne", () => {
  for (const [p] of ENTRIES.flatMap((e) => e.pages)) assert.ok(PAGES[p] && has(`page:${p}`), p);
  for (const e of ENTRIES) if (!e.aside) assert.ok(has(e.id), e.id);
  for (const x of [...Object.values(TOOLS), ...MAKE]) assert.ok(has(x.tip), x.tip);
  for (const [k, a] of Object.entries(ACTIONS)) if (!a.hidden) assert.ok(has(`do:${k}`), k);
  for (const k of Object.keys(TIPS)) if (k.startsWith("do:") && k !== "do:new-schedule") assert.ok(ACTIONS[k.slice(3)], `${k} n'existe plus`);
  for (const s of SECTIONS) for (const t of [...(s.tabs ?? []), ...(s.pages ?? [])]) assert.ok(has(`tab:${t.id}`), `${s.id}/${t.id}`);
});

test("explications : toute clé écrite dans la page mène à un texte", async () => {
  for (const [k] of WHERE) assert.ok(has(k), k);
  for (const f of (await readdir(dir)).filter((x) => /\.(js|html)$/.test(x))) for (const [, k] of (await read(f)).matchAll(/data-tip="([a-z0-9:/-]+)"/gi)) assert.ok(has(k), `${f} : ${k}`);
});

test("explications : courtes, en phrases, et une suppression définitive le dit", () => {
  for (const [k, t] of Object.entries(TIPS)) {
    assert.ok(t.name && t.text, k);
    assert.ok(t.text.length <= 160 && (t.note ?? "").length <= 110, `${k} est trop long`);
    assert.match(t.text, /[.…?]$/, k);
    assert.doesNotMatch(t.name + t.text + (t.note ?? ""), /'|—/, k);
  }
  for (const [k, a] of Object.entries(ACTIONS)) if (/pour de bon/.test(a.confirm ?? "") && !a.hidden) assert.ok(TIPS[`do:${k}`].note, `${k} : prévenir`);
});

test("explications : rien à télécharger avant le premier besoin, et peu ensuite", async () => {
  assert.doesNotMatch(await read("app.js"), /tips-data/);
  assert.doesNotMatch(await read("tips.js"), /^import .*tips-data/m);
  assert.ok(brotliCompressSync(await read("tips-data.js")).length < 14_500);
});

test("explications : un champ de formulaire ne reçoit jamais le texte d'un autre (#199)", async () => {
  const { openWindow } = await import("./petit-dom.mjs"), page = openWindow(), wrong = [];
  // Le nom de l'explication, et ce que le champ dit de lui-même : la première doit parler de la même chose.
  const SAME = {
    statut: /^Statut$/, "do:project-status": /^Statut$/, responsable: /^Responsable$/, priorite: /^Priorité$/, projet: /^Projet$/, echeance: /^Échéance$/, fparent: /parent$/, fdans: /^(Dans|Dossier)$/, "do:issue-block": /^Attendre/, proprietes: /^Propriétés/,
    fconsignes: /^Consigne/, fdescription: /^Description$/, "do:issue-describe": /^Description$/, instructions: /^Consignes$/, fcoordination: /coordination/, fetape: /étape/, ftitre: /^Titre/, fnom: /^Nom/, fchef: /^Agent chef$/, sortie: /^À chaque fois$/, horaire: /^Horaire/, machine: /Machine/, modele: /^(Modèle|Réflexion)$/,
    enmemetemps: /^En même temps$/, quiappelle: /l’appeler$/, fnepaslancer: /^Ne pas lancer/, mcp: /MCP/i, "do:profile-edit": /^Présentation$/,
  };
  for (const [action, a] of Object.entries(ACTIONS)) for (const f of a.fields.filter((x) => !x.fixed && x.label)) {
    page.body.innerHTML = `<dialog class="x-dlg"><form data-for="${action}"><label><textarea name="${f.name}"></textarea></label></form></dialog>`;
    const t = tipOf(page.querySelector("textarea"), { TIPS, WHERE });
    if (t && !SAME[t.key]?.test(f.label.replace(/ \(.*/, ""))) wrong.push(`${action}, « ${f.label} » : ${t.key}`);
  }
  assert.deepEqual(wrong, []);
});

/** Un élément de poche. */
const node = (o = {}, parent = null) => ({ dataset: {}, title: null, parentElement: parent, getAttribute(k) { return k === "title" ? this.title : null; }, matches(s) { return (o.is ?? []).some((x) => s.split(", ").includes(x)); }, ...o });
const DATA = { TIPS: { a: { name: "A", text: "Texte a." }, b: { name: "B", text: "Texte b." } }, WHERE: [["b", ".b"]] };

test("explications : la plus proche gagne, sinon celle du cadre, sinon le titre d'origine", () => {
  const box = node({ is: [".b"] }), inside = node({}, box);
  assert.equal(tipOf(inside, DATA).key, "b");
  assert.equal(tipOf(node({ dataset: { tip: "a" } }, box), DATA).key, "a");
  assert.equal(tipOf(node({ title: "Relire" }, box), DATA).text, "Relire");
  assert.equal(tipOf(node({ dataset: { tip: "absente" } }, box), DATA).key, "b");
  assert.equal(tipOf(node(), DATA), null);
  const dialog = node({ is: ["dialog"] }, box);
  assert.equal(tipOf(node({}, dialog), DATA), null, "une fenêtre ne prend pas le texte de ce qu'elle recouvre");
});

test("explications : le focus donné par la page n'ouvre rien, celui de la touche Tab oui (#153)", () => {
  const heard = {}, on = (k, f) => (heard[k] ??= []).push(f), was = [globalThis.document, globalThis.addEventListener];
  globalThis.document = { addEventListener: on }, globalThis.addEventListener = on;
  let asked = 0;
  createTips({ button: { addEventListener() {} }, here: () => "", load: () => (asked++, new Promise(() => {})) });
  const say = (k, e) => heard[k].forEach((f) => f({ preventDefault() {}, ...e })), focus = (...is) => say("focusin", { target: { matches: (s) => [":focus-visible", ...is].includes(s) } });
  focus();
  say("keydown", { key: "t" }), focus();
  assert.equal(asked, 0, "une fenêtre qui s'ouvre toute seule, ou par un raccourci");
  say("keydown", { key: "Tab" }), focus();
  assert.equal(asked, 1);
  focus();
  say("keydown", { key: "Tab" }), focus('[tabindex="-1"]');
  assert.equal(asked, 1, "une seule fois par appui, et jamais sur un cadre");
  [globalThis.document, globalThis.addEventListener] = was;
});

test("explications : la bulle ne prend jamais le clic de ce qu'elle recouvre (#29)", async () => {
  const css = await read("entries.css");
  assert.match(css.match(/\n\.tip \{([^}]*)\}/)[1], /pointer-events: none/);
  assert.match(css, /\.asking \.tip \{ pointer-events: auto; \}/, "sauf pendant « Explique-moi », où elle se lit au doigt");
});

test("explications : au doigt, les fenêtres à remplir ont leur « Explique-moi » (#155)", async () => {
  for (const f of ["meetings.js", "explore.js", "prepare.js", "me-panel.js"]) assert.match(await read(f), /\$\{ASK\}<button type="button" class="close"/, f);
});
