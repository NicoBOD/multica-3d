import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ACTIONS } from "../catalog-actions.mjs";
import { createCatalog } from "../catalog.mjs";
import { createDemoCli } from "../demo.mjs";
import { cronText, occurrences } from "../public/cron.js";
import { iconPath } from "../public/icons.js";
import { FLOWS, QUICK, SCHEDULES, bindChips, stepsOf } from "../public/templates.js";
import { createView } from "../public/ticket-view.js";
import { TIPS } from "../public/tips-data.js";
import { tomorrowAt } from "../public/when.js";

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");

test("modèles : complets, avec une icône, et dans les limites de Multica", () => {
  const max = (action, name) => ACTIONS[action].fields.find((f) => f.name === name).max;
  for (const m of [...SCHEDULES, ...QUICK, ...FLOWS]) {
    assert.ok(m.id && m.label, m.id);
    assert.ok(iconPath(m.icon), `${m.id} : icône`);
    assert.doesNotMatch([m.label, m.text, m.about, m.ticket].join(""), /'|—/, m.id);
  }
  for (const m of SCHEDULES) {
    assert.ok(m.text.length < 8000 && m.ticket.includes("{{date}}"), m.id);
    assert.notEqual(cronText(m.cron), m.cron, `${m.id} : l’horaire se lit en clair`);
    assert.ok(occurrences(m.cron, "UTC", Date.UTC(2026, 11, 21), 8 * 24).length, `${m.id} : part au moins une fois par semaine`);
  }
  for (const m of QUICK) assert.ok(m.label.length <= max("quick-create", "name") && m.text.length <= max("quick-create", "prompt") && m.about.length <= max("quick-create", "description"), m.id);
});

test("modèles de flux : les statuts déjà là sont repris, les autres sont annoncés", () => {
  const there = [["todo", "À faire"], ["in_progress", "En cours"], ["in_review", "En revue"], ["redaction", "REDACTION"], ["done", "Terminé"]].map(([value, label]) => ({ value, label }));
  const [delivery, content] = FLOWS;
  assert.deepEqual(stepsOf(delivery, there).missing.map((s) => s.name), ["QA"]);
  const got = stepsOf(content, there);
  assert.deepEqual(got.missing.map((s) => s.name), ["Relecture", "Planifié"]);
  assert.deepEqual(got.steps.map((s) => s.status_key), ["todo", "redaction", "done"], "un accent ou une majuscule ne fait pas un doublon");
  const category = ACTIONS["status-create"].fields.find((f) => f.name === "category").options.map(([k]) => k);
  for (const s of FLOWS.flatMap((f) => f.steps)) assert.ok(s.key || category.includes(s.category), s.name);
});

test("modèles : ce que la personne a écrit n'est jamais remplacé", () => {
  const field = (value = "") => ({ value, dispatchEvent() {} }), elements = { title: field(), text: field("À moi") };
  const buttons = ["a", "b"].map((id) => ({ dataset: { tpl: id }, setAttribute() {}, closest: () => ({ dataset: { tpl: id } }) }));
  let click;
  bindChips({ elements, querySelector: () => ({ addEventListener: (_, f) => (click = f) }), querySelectorAll: () => buttons }, [{ id: "a", t: "Un" }, { id: "b", t: "Deux" }], (m) => ({ title: m.t, text: m.t }));
  click({ target: buttons[0] });
  assert.deepEqual([elements.title.value, elements.text.value], ["Un", "À moi"]);
  click({ target: buttons[1] });
  assert.equal(elements.title.value, "Deux", "le texte d'un modèle laisse la place au suivant");
  elements.title.value = "Changé";
  click({ target: buttons[0] });
  assert.equal(elements.title.value, "Changé");
});

test("actions rapides : les plus utilisées d'abord, avec qui se met au travail", async () => {
  const c = createCatalog({ multica: createDemoCli(), clean: (s) => String(s ?? "") });
  let out;
  await c.handle({ method: "GET" }, {}, "/api/catalog/options/quick", new URL("http://x"), { access: { canRead: true }, send: (_r, _s, b) => (out = b.options) });
  assert.deepEqual(out.map((q) => q.label), ["Relire", "Résumer"], "les archivées n'y sont pas");
  for (const q of out) assert.ok(q.who && q.target.type === "agent" && q.note.length <= 200 && q.says && q.value, q.label);
});

test("demain à 9 h : l'heure du bureau, changement d'heure compris", () => {
  assert.equal(tomorrowAt(9, Date.parse("2026-12-26T23:30:00Z"), "Europe/Paris"), "2026-12-28T08:00:00.000Z"); // déjà le 27 à Paris
  assert.equal(tomorrowAt(9, Date.parse("2027-03-27T12:00:00Z"), "Europe/Paris"), "2027-03-28T07:00:00.000Z"); // passage à l'heure d'été
});

test("modèles : téléchargés seulement quand un formulaire s'ouvre", async () => {
  for (const f of ["app.js", "explore.js", "schedules.js"]) assert.doesNotMatch(await read(f), /^import .*templates\.js/m, f);
  assert.ok(TIPS.modeles && TIPS.actionrapide && TIPS.plus);
});

test("fiche : les boutons ne bougent pas quand l'agent avance d'une étape", () => {
  const view = createView({ nameOf: () => "Zoé", portrait: () => "" }), issue = { id: "1", title: "T", status: "todo", who: { type: "agent", id: "a" } };
  const quick = ["un", "deux", "trois", "quatre"].map((label) => ({ value: label, label, note: "n" }));
  const head = view.head({ issue, around: null, quick });
  assert.equal(head.match(/data-k="quick"/g).length, 3, "trois boutons au plus, le reste dans « Autres »");
  assert.match(view.head({ issue, around: null, quick: [] }), /Créer une action rapide/);
  assert.doesNotMatch(view.head({ issue, around: null }), /tk-quick/, "rien tant que la liste n'est pas lue, ou sans le droit d'agir");
  assert.doesNotMatch(head, /tk-live/);
  assert.match(view.now({ runs: [{ id: "r", agentId: "a", live: true, status: "running", createdAt: "2026-12-26T10:00:00Z" }], latest: "Lit un fichier" }), /Lit un fichier/);
  assert.equal(view.now({ runs: [], latest: null }), "");
});
