import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ACTIONS } from "../catalog-actions.mjs";
import { steps } from "../catalog-json.mjs";
import { cronText } from "../public/cron.js";
import { ENTRIES } from "../public/entries.js";
import { iconPath } from "../public/icons.js";
import { LAYOUTS, firstLayout, inFront } from "../public/layouts.js";
import { PACKS, blankOf, fillBlank, models, offerOf, orderOf } from "../public/packs.js";
import { stepsOf } from "../public/templates.js";

const pages = ENTRIES.flatMap((e) => e.pages.map(([p]) => p));
const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
const ID = "a0000000-0000-4000-8000-000000000001";

test("dispositions : de vraies pages, et la première de chaque entrée reste devant", () => {
  for (const l of LAYOUTS) {
    assert.ok(l.label && l.about && iconPath(l.icon), l.id);
    for (const p of l.front ?? []) assert.ok(pages.includes(p), `${l.id} : ${p}`);
    for (const e of ENTRIES) assert.ok(inFront(e.pages[0][0], e, l), `${l.id} : ${e.id}`);
    assert.doesNotMatch(l.label + l.about + l.asks.join(""), /'|—/, l.id);
  }
  const all = LAYOUTS.at(-1);
  for (const e of ENTRIES) for (const [p] of e.pages) assert.ok(inFront(p, e, all), p);
  const work = ENTRIES.find((e) => e.id === "travail"), first = LAYOUTS[0];
  assert.equal(inFront("multica/depots", work, first), false);
  assert.equal(inFront("multica/documents", work, first), true);
});

test("dispositions : l'essentiel à la première visite, tout pour qui connaît déjà le bureau", () => {
  assert.equal(firstLayout([]), "essentiel");
  assert.equal(firstLayout(["autre-site"]), "essentiel");
  assert.equal(firstLayout(["painel-qualidade"]), "tout");
});

test("à préparer : chaque élément tient dans les limites de Multica", () => {
  const max = (action, name) => ACTIONS[action].fields.find((f) => f.name === name).max;
  assert.deepEqual(Object.keys(PACKS), LAYOUTS.filter((l) => l.front).map((l) => l.id));
  for (const [id, p] of Object.entries(PACKS)) {
    const all = [...p.quick, ...p.schedules, ...(p.flow ? [p.flow] : [])];
    assert.equal(new Set(all.map((m) => m.id)).size, all.length, `${id} : deux fois le même`);
    for (const m of all) {
      assert.ok(m && iconPath(m.icon), `${id}/${m?.id} : icône`);
      assert.doesNotMatch([m.label, m.text, m.about, m.ticket, p.need].join(""), /'|—/, `${id}/${m.id}`);
    }
    for (const m of p.quick) assert.ok(m.label.length <= max("quick-create", "name") && m.text.length <= max("quick-create", "prompt") && m.about.length <= max("quick-create", "description"), m.id);
    for (const m of p.schedules) assert.ok(m.ticket.includes("{{date}}") && cronText(m.cron) !== m.cron, m.id);
    for (const s of p.flow?.steps ?? []) assert.ok(s.key || (s.name.length <= max("status-create", "name") && ["unstarted", "started"].includes(s.category)), s.name);
  }
});

test("à préparer : rien ne supprime, ne publie ni ne redémarre dans les consignes serveur et réseaux", () => {
  for (const m of [...PACKS.admin.quick, ...PACKS.admin.schedules]) assert.match(m.text, /[Nn]e modifie|[Nn]’installe rien|[Nn]’exécute rien|ne redémarre/, m.id);
  for (const id of ["adapter", "reponse"]) assert.match(PACKS.social.quick.find((q) => q.id === id).text, /Ne publie rien/);
  for (const id of ["dev", "marketing", "social", "admin"]) assert.ok(PACKS[id].need, `${id} : dire ce qu’il faut relier`);
});

test("à préparer : ce qui existe est reconnu, les statuts absents sont annoncés", () => {
  const statuses = [["todo", "À faire"], ["done", "Terminé"], ["redaction", "Rédaction"]].map(([value, label]) => ({ value, label }));
  const rows = offerOf(PACKS.marketing, { quick: ["cinq TITRES"], schedules: ["Bilan de la semaine"], flows: null, statuses });
  assert.deepEqual(rows.filter((r) => r.done).map((r) => r.key), ["quick:titres", "schedules:bilan"]);
  const flow = rows.at(-1);
  assert.match(flow.note, /Crée aussi les statuts « Relecture », « Planifié », pour tout l’espace de travail\./);
  assert.doesNotMatch(flow.note, /« Rédaction »/);
  assert.match(offerOf(PACKS.dev, { statuses: null }).at(-1).note, /En cours, En revue, QA/);
});

test("à préparer : une liste qui n’a pas pu être lue bloque ses lignes, au lieu de proposer des doublons (#84)", async () => {
  const rows = offerOf(PACKS.dev, { quick: null, schedules: [], flows: [], statuses: null });
  for (const r of rows) assert.equal(r.unread, r.kind !== "schedules", r.key);
  assert.ok(offerOf(PACKS.dev, { quick: [], schedules: [], flows: [], statuses: [] }).every((r) => !r.unread));
  const code = await read("prepare.js");
  assert.match(code, /r\.done \|\| r\.unread \? " disabled"/);
  assert.match(code, /data-retry/);
});

test("à préparer : ce qui part vers Multica", () => {
  const rows = offerOf(PACKS.social, {}), idea = rows.find((r) => r.key === "schedules:idees");
  assert.equal(idea.blank, "tes sujets");
  const { schedule } = orderOf(idea, { agent: ID, value: "  la cuisine\n$& locale " });
  assert.match(schedule.description, /sur ces sujets : la cuisine \$& locale\./);
  assert.equal(blankOf(schedule.description), null);
  assert.equal(schedule.agentId, ID);
  const quick = rows.find((r) => r.kind === "quick");
  assert.equal(orderOf(quick).params.target, undefined);
  assert.equal(orderOf(quick, { agent: ID }).params.target, `agent:${ID}`);
  assert.equal(fillBlank("[écris le dossier ici]", "/srv"), "/srv");
  const all = PACKS.admin.flow.steps.map((s, k) => ({ value: `s${k}`, label: s.name }));
  assert.equal(steps(stepsOf(PACKS.admin.flow, all).steps) && stepsOf(PACKS.admin.flow, all).steps.length, 6, "le serveur accepte ces étapes");
});

test("modèles des formulaires : ceux de la disposition d'abord, sans doublon", () => {
  assert.equal(models("schedules", "admin")[0].id, "matin");
  assert.equal(models("flow", "marketing").length, 3);
  for (const kind of ["quick", "schedules", "flow"]) for (const l of LAYOUTS) { const ids = models(kind, l.id).map((m) => m.id); assert.equal(new Set(ids).size, ids.length); }
});

test("dispositions : rien de lourd au démarrage", async () => {
  for (const f of ["app.js", "home.js", "layouts.js", "entries-bar.js"]) assert.doesNotMatch(await read(f), /^import .*(packs|prepare|templates)\.js/m, f);
});
