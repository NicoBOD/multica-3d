// L'interface entière, dans un petit navigateur (petit-dom.mjs), devant le vrai serveur en démonstration : chaque
// écran s'ouvre, et les gestes de tous les jours arrivent jusqu'au bout. Une erreur dans app.js arrête tout ici.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import "./three.mjs";
import { openWindow, press, write } from "./petit-dom.mjs";
import { launch, until } from "./serveur.mjs";

const wrong = []; // erreurs écrites par la page
let s, page, net = null; // net : prend la place du réseau, pour une panne
const $ = (q) => page.querySelector(q), $$ = (q) => page.querySelectorAll(q), flat = (x) => (x?.textContent ?? "").replace(/\s+/g, " ").trim(), text = (q) => flat($(q));
const json = async (path) => (await s.json(path)).json;
const cut = (when) => (path, o) => { if (o.method === "POST" && when.test(path)) throw new TypeError("Failed to fetch"); };

before(async () => {
  s = await launch(0, { DEMO: "1", DEMO_WRITE: "1" });
  page = openWindow({ html: new URL("../public/index.html", import.meta.url), storage: { "painel-accueil": "accueil" } });
  const real = globalThis.fetch;
  globalThis.fetch = async (path, o = {}) => (await net?.(String(path), o)) ?? real(new URL(path, `http://127.0.0.1:${s.port}`), o);
  console.error = (...a) => /WebGL/.test(a[0]) || wrong.push(a.join(" ")); // pas de carte graphique ici : les portraits restent plats
  globalThis.history.back = () => globalThis.dispatchEvent(new Event("popstate")); // comme un navigateur, qui répond toujours
  await import("../public/app.js");
  await until(() => text("#todo-count"));
});
after(() => s?.stop());

test("la page démarre : l'accueil, les agents et ce qui attend", async () => {
  assert.equal(page.documentElement.dataset.ready, "oui");
  assert.equal(page.body.dataset.view, "home");
  assert.equal(Number(text("#todo-count")), (await json("/api/todo")).items.length);
  assert.deepEqual([$("#error").hidden, wrong], [true, []]);
});

test("chaque page de la barre du haut s'ouvre et montre quelque chose", async () => {
  const { ENTRIES } = await import("../public/entries.js"), BOX = { home: "#home", history: "#history", agenda: "#agenda", board: "#board", "2d": "#grid2d", multica: "#multica" };
  for (const e of ENTRIES.filter((x) => !x.aside && x.id !== "bureau")) {
    $(`[data-entry="${e.id}"]`).click();
    for (const [name] of e.pages) {
      $(`[data-page="${name}"]`).click();
      const [view, place] = name.split("/"), box = BOX[view];
      assert.deepEqual([page.body.dataset.view, $(box).hidden, $(`[data-page="${name}"]`).getAttribute("aria-current")], [view, false, "page"], name);
      await until(() => text(box).length > 60 && !$(`${box}[aria-busy="true"]`) && !$(`${box} .x-wait`) && (!place || /Lu à \d/.test(text(box))));
      assert.doesNotMatch(text(box), /undefined|\[object|NaN|ne s’ouvre pas|Lecture impossible|n’a pas pu être lu/, name);
    }
  }
  assert.deepEqual(wrong, []);
});

test("tableau : chaque ticket dans sa colonne, la recherche, un statut changé, une carte ouverte", async () => {
  $('[data-entry="travail"]').click(), $('[data-page="board"]').click();
  await until(() => $$("#board .b-card").length > 10);
  const cards = new Map((await json("/api/board")).issues.map((i) => [i.id, i]));
  for (const c of $$("#board .b-card")) assert.equal(c.closest("[data-zone]").dataset.zone, cards.get(c.dataset.id).status, flat(c));
  write($("#board input[type=search]"), "accueil du répondeur");
  await until(() => $$("#board .b-card").length === 1);
  const { id } = $("#board .b-card").dataset;
  assert.match(text("#board .b-card"), /Écrire le message d’accueil du répondeur/);
  $("#board .b-card").focus(), press("m");
  const choose = async (label) => (await until(() => $$(".b-pop:not([hidden]) .b-opts button").find((b) => flat(b).startsWith(label)))).click();
  await choose("Déplacer vers"), await choose("En cours");
  assert.match(text("dialog[open]"), /se mettra au travail/, "un agent partirait : la page demande d'abord");
  $$("dialog[open] button").find((b) => /sans lancer/.test(flat(b))).click();
  await until(async () => (await json(`/api/ticket/${id}`)).issue.status === "in_progress");
  await until(() => $(`#board .b-card[data-id="${id}"]:not(.pending)`)?.closest("[data-zone]").dataset.zone === "in_progress");
  $("#board .b-card").click();
  await until(() => /Écrire le message/.test(text("#issue-detail .tk-title")));
  press("Escape");
  assert.equal($("#issue-detail").hidden, true);
});

const goTo = (ref) => ((globalThis.location.hash = `#t=${ref}`), globalThis.dispatchEvent(new Event("hashchange")));

test("fiche d'un ticket : lire, changer la priorité, annuler, écrire ; un envoi raté garde le texte", async () => {
  const { id } = (await json("/api/board")).issues.find((i) => i.title === "Refaire la page d’accueil"), get = () => json(`/api/ticket/${id}`);
  goTo(id);
  await until(() => /Refaire la page/.test(text("#issue-detail .tk-title")));
  assert.match(text("#issue-detail"), /où nous sommes/), assert.match(text("#issue-detail"), /La mer, à deux pas de vous/);
  assert.equal((await get()).issue.priority, "high");
  $("#issue-detail").focus(), press("p");
  (await until(() => $$(".tk-pop [role=option]").find((x) => /^Basse/.test(flat(x))))).click();
  await until(async () => (await get()).issue.priority === "low");
  await until(() => $$("button").some((b) => flat(b) === "Annuler" && b.offsetParent));
  $("#issue-detail").focus(), press("z");
  await until(async () => (await get()).issue.priority === "high");
  const field = () => $("#issue-detail .tk-composer textarea"), send = () => (field().focus(), press("Enter", { ctrlKey: true }));
  write(field(), "/note Rien ne presse."), (net = cut(/comment/));
  send();
  await until(() => /ne répond pas/.test(text("#issue-detail .tk-foot")));
  assert.equal(field().value, "/note Rien ne presse.", "le texte n'est pas perdu");
  net = null, send();
  await until(async () => (await get()).comments.some((c) => /Rien ne presse/.test(c.text)));
  await until(() => field().value === "");
  $('#issue-detail [data-k="close"]').click();
});

test("fiche : un ticket introuvable le dit, sans prendre la place d'un autre", async () => {
  goTo("ZZZ-999");
  await until(() => /ne s’ouvre pas : Introuvable/.test(text("#issue-detail")));
  $('#issue-detail [data-k="close"]').click();
});

test("un lien vers un autre ticket, suivi depuis une fiche, l'ouvre, avec sa flèche de retour", async () => {
  const [a, b] = (await json("/api/board")).issues, title = () => text("#issue-detail .tk-title");
  goTo(a.id), await until(() => title().includes(a.title));
  // Comme un vrai navigateur : « popstate » d'abord, puis « hashchange », et la page vit entre les deux.
  globalThis.location.hash = `#t=${b.id}`, globalThis.dispatchEvent(new Event("popstate"));
  await new Promise((r) => setTimeout(r));
  globalThis.dispatchEvent(new Event("hashchange"));
  await until(() => title().includes(b.title));
  $('#issue-detail [data-k="back"]').click(), await until(() => title().includes(a.title));
  $('#issue-detail [data-k="close"]').click();
});

test("depuis une fiche ticket, une tâche à programmer ou « À toi de jouer » ne s'ouvre pas derrière elle", async () => {
  const { id } = (await json("/api/board")).issues[0], sheet = $("#issue-detail");
  goTo(id), await until(() => text("#issue-detail .tk-title"));
  $("#new-btn").click(), $$("#new-menu button").find((b) => /Programmer une tâche/.test(flat(b))).click();
  await until(() => $('#sched-detail [name="worker"]'));
  assert.deepEqual([sheet.hidden, $("#sched-detail").hidden], [true, false]);
  goTo(id), await until(() => text("#issue-detail .tk-title"));
  $("#todo-btn").click();
  assert.deepEqual([sheet.hidden, $("#todo").hidden], [true, false]);
  $('#todo [data-td="close"]').click();
  assert.deepEqual(wrong, []);
});

test("changer de page ou « Retour » ferme une fiche, jamais des changements pas enregistrés", async () => {
  const field = () => $('#sched-detail .sched-edit [name="title"]'), box = $("#sched-detail"), back = () => ((globalThis.location.hash = "#v=agenda"), globalThis.dispatchEvent(new Event("popstate")));
  $('[data-entry="auto"]').click(), $('[data-page="agenda"]').click();
  (await until(() => $("#agenda .arow[data-sched]"))).click();
  (await until(() => $('#sched-detail [data-act="edit"]:not(:disabled)'))).click();
  write(await until(field), "Un titre à moitié tapé");
  $('[data-page="history"]')?.click(), $('[data-entry="accueil"]').click(), back();
  await new Promise((r) => setTimeout(r));
  assert.deepEqual([box.hidden, field()?.value], [false, "Un titre à moitié tapé"]);
  assert.match(text(".toasts"), /Cette fiche reste ouverte/);
  $('#sched-detail [data-act="cancel-edit"]').click(), $('[data-entry="accueil"]').click();
  assert.deepEqual([box.hidden, wrong], [true, []]);
});

test("à toi de jouer : régler, annuler, répondre ; une réponse qui ne part pas revient avec son texte", async () => {
  const items = async () => (await json("/api/todo")).items, { key, issue } = (await items()).find((i) => i.kind === "blocked"), said = "L’accès est ouvert, tu peux reprendre.";
  const row = () => $(`#todo .td-row[data-key="${key}"]`), field = () => $(`#todo .td-now[data-key="${key}"] .td-reply textarea`);
  $("#todo-btn").click();
  (await until(row)).click();
  $("#todo .td-now").focus(), press("e");
  assert.equal(row(), null, "le point part tout de suite");
  await until(async () => !(await items()).some((i) => i.key === key));
  press("z");
  await until(row), assert.ok((await items()).some((i) => i.key === key));
  row().click();
  write(await until(field), said), (net = cut(/\/comment$/));
  press("Enter", { ctrlKey: true });
  await until(() => $$("button").some((b) => flat(b) === "Y revenir")), await until(row);
  net = null, row().click();
  assert.equal((await until(field)).value, said);
  $('#todo [data-td="send"]').click();
  await until(async () => (await json(`/api/ticket/${issue.id}`)).comments.some((c) => c.text.includes(said)));
  assert.equal(row(), null);
  $('#todo [data-td="close"]').click();
  assert.deepEqual([$("#todo").hidden, wrong], [true, []]);
});

test("créer un ticket : un refus garde ce qui est écrit, puis il part", async () => {
  $('[data-entry="travail"]').click(), $('[data-page="board"]').click();
  $('#board [data-b="new"]').click();
  const title = () => $('dialog[open] [name="title"]'), wanted = "Repeindre la barrière du jardin";
  write(await until(title), wanted);
  net = (_path, o) => (o.method === "POST" ? new Response(JSON.stringify({ error: "Échec : Multica ne répond pas" }), { status: 502 }) : null);
  $("dialog[open] form").requestSubmit();
  await until(() => /Multica ne répond pas/.test(text("dialog[open]")));
  assert.equal(title().value, wanted);
  net = null, $("dialog[open] form").requestSubmit();
  await until(async () => (await json("/api/board?force=1")).issues.some((i) => i.title === wanted));
  assert.deepEqual(wrong, []);
});

test("tâches planifiées : une seule fiche et un seul formulaire, depuis la rubrique comme depuis l'agenda (#118)", async () => {
  $('[data-entry="auto"]').click(), $('[data-page="multica/planifiees"]').click();
  const row = await until(() => $("#multica .x-row"));
  assert.equal($$('#multica [data-tip="do:new-schedule"]').length, 1, "un seul bouton pour en créer une");
  row.click();
  await until(() => $('#sched-detail [data-act="edit"]'));
  assert.equal($("#multica [data-xtab]"), null, "pas de seconde fiche derrière");
  $('#sched-detail [data-act="edit"]').click();
  const form = await until(() => $("#sched-detail .sched-edit"));
  const names = (f) => [...f.querySelectorAll("[name]")].map((x) => x.getAttribute("name")).filter((n) => !["subscriber", "every", "dom", "time", "day", "cron", "tz"].includes(n));
  const editing = names(form);
  assert.deepEqual(editing, ["title", "worker", "description", "mode", "titleTemplate", "project"]);
  await until(() => form.querySelector('[label="Équipes"]'));
  $("#sched-detail .close").click();
  $('#multica [data-tip="do:new-schedule"]').click();
  const fresh = await until(() => $("#sched-detail .sched-form:not(.sched-edit)"));
  assert.deepEqual(names(fresh), editing, "les mêmes champs, dans le même ordre");
  $("#sched-detail .close").click();
});

/** Ouvre un volet comme le navigateur : ici, il ne le dit pas tout seul. */
const unfold = (x) => ((x.open = true), x.dispatchEvent(new Event("toggle")));
const reply = (json, status = 200) => new Response(JSON.stringify(json), { status });

test("fiche d'une tâche planifiée : anciens départs, déclencheur arrêté et panne se lisent (#118)", async () => {
  const [task] = (await json("/api/office")).schedules, real = await json(`/api/schedules/${task.id}`), M = "70000000-0000-4000-8000-000000000001";
  const runs = Array.from({ length: 20 }, (_, k) => ({ id: `r${k}`, status: "completed", at: "2026-12-01T08:00:00Z", issue: null, issueId: k > 11 ? `i${k}` : null }));
  net = (path) => (path === `/api/schedules/${task.id}` ? reply({ ...real, runs, project: M, subscribers: [M] }) : /options\/(projects|members)/.test(path) ? reply({ error: "panne" }, 502)
    : path.endsWith("/triggers") ? reply({ triggers: [{ id: M, kind: "webhook", label: "Nouvel article", enabled: false, only: "article" }] }) : path.includes("schedule-deliveries") ? reply({ blocks: [{ items: [{ title: "article", at: null }] }] }) : null);
  $('[data-entry="auto"]').click(), $('[data-page="multica/planifiees"]').click();
  (await until(() => $(`#multica [data-item="${task.id}"]`))).click();
  await until(() => /illisible/.test(text("#sched-detail")));
  assert.doesNotMatch(text("#sched-detail"), /absent de la liste/, "une panne n'est pas une suppression");
  assert.equal($$("#sched-detail [data-start]").length, 12);
  $('#sched-detail [data-act="older"]').click();
  assert.equal($$("#sched-detail [data-start]").length, 20);
  assert.equal(page.activeElement?.dataset.wissue, "i12", "la main passe à la première ligne ajoutée");
  unfold($("#sched-detail .sched-starts"));
  await until(() => /Nouvel article.*Arrêté.*Appels reçus.*article/.test(text("#sched-detail .sched-starts")));
  net = null, $("#sched-detail .close").click();
});

test("tâche planifiée : ce qu'on écrit ne s'efface pas, et un brouillon revient entier (#118)", async () => {
  const [task] = (await json("/api/office")).schedules;
  $('[data-entry="auto"]').click(), $('[data-page="multica/planifiees"]').click();
  (await until(() => $(`#multica [data-item="${task.id}"]`))).click();
  (await until(() => $('#sched-detail [data-act="edit"]'))).click();
  const field = () => $('#sched-detail .sched-edit [name="description"]');
  write(await until(field), "Consigne à moitié écrite");
  globalThis.dispatchEvent(new Event("bureau:retour"));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(field().value, "Consigne à moitié écrite");
  $('#sched-detail [data-act="cancel-edit"]').click(), $("#sched-detail .close").click();
  const open = async () => ($('#multica [data-tip="do:new-schedule"]').click(), until(() => $("#sched-detail .sched-form:not(.sched-edit)")));
  let form = await open();
  unfold(form.querySelector(".x-extra"));
  await until(() => form.querySelector('[name="subscriber"]') && form.querySelectorAll('[name="project"] option').length > 2);
  const project = form.querySelectorAll('[name="project"] option')[1].value, who = form.querySelector('[name="subscriber"]');
  write(form.querySelector('[name="title"]'), "Veille"), write(form.querySelector('[name="project"]'), project), write(form.querySelector('[name="tz"]'), "America/New_York");
  (who.checked = true), who.dispatchEvent(new Event("input", { bubbles: true }));
  $("#sched-detail .close").click(), (form = await open());
  await until(() => form.querySelector('[name="subscriber"]'));
  assert.deepEqual(["title", "project", "tz"].map((n) => form.querySelector(`[name="${n}"]`).value), ["Veille", project, "America/New_York"]);
  assert.equal(form.querySelector(`[name="subscriber"][value="${who.value}"]`).checked, true);
  assert.equal(form.querySelector(".x-extra").open, true, "un réglage différent se voit");
  for (const [n, v] of [["title", ""], ["project", ""], ["tz", ""]]) write(form.querySelector(`[name="${n}"]`), v);
  $("#sched-detail .close").click();
});

test("chaque bouton affiché a son explication : historique, agent, tâche planifiée, ticket (#325)", async () => {
  const { TIPS, WHERE } = await import("../public/tips-data.js"), { tipOf } = await import("../public/tips.js"), mute = new Set();
  const away = (x) => Boolean(x && (x.hidden || away(x.parentElement)));
  const look = (root) => {
    const all = $$(`${root} button, ${root} summary, ${root} [type=checkbox]`).filter((b) => !away(b) && !b.matches("[type=checkbox][disabled]")); // une case cochée dans un texte ne se touche pas
    assert.ok(all.length > 3, root);
    for (const b of all) if (!tipOf(b, { TIPS, WHERE })) mute.add(`${root} : ${flat(b) || b.getAttribute("aria-label") || b.className}`);
  };
  const at = (hash) => ((globalThis.location.hash = hash), globalThis.dispatchEvent(new Event("popstate")));
  $('[data-entry="accueil"]').click(), $('[data-page="history"]').click();
  for (const tab of ["runs", "chats", "schedules", "issues"]) {
    $(`#history [data-tab="${tab}"]`).click();
    await until(() => $("#history .h-row") && !/Lecture de Multica/.test(text("#history")));
    look("#history");
  }
  const office = await json("/api/office");
  at(`#a=${office.agents[0].id}`);
  for (const tab of ["activity", "issues", "new", "look", "config"]) {
    (await until(() => $(`#detail [data-tab="${tab}"]`))).click();
    await until(() => !/Chargement/.test(text("#detail .tab-body")) && $("#detail .tab-body button"));
    look("#detail");
  }
  assert.equal(tipOf($('#detail [data-tab="config"]'), { TIPS, WHERE }).text, "Son nom, ses consignes, sa machine et ses compétences.", "#199 : pas le texte d'un autre écran");
  $('#detail [data-act="say"]').click();
  (await until(() => $('#chat [data-c="list"]'))).click();
  await until(() => $("#chat .ch-row"));
  look("#chat");
  $('#chat [data-c="close"]').click();
  at(`#s=${office.schedules[0].id}`);
  (await until(() => $('#sched-detail [data-act="edit"]'))).click();
  await until(() => $("#sched-detail .trig-add"));
  look("#sched-detail");
  goTo((await json("/api/board")).issues.find((i) => i.title === "Refaire la page d’accueil").id);
  await until(() => /Refaire la page/.test(text("#issue-detail .tk-title")));
  look("#issue-detail");
  assert.deepEqual([...mute], []);
});
