import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./three.mjs";
import { until } from "./serveur.mjs";

/** Un élément de poche : il retient ce qu'on y écrit, et rend toujours le même enfant pour un même sélecteur. */
function node() {
  const kids = new Map(), heard = {};
  const el = {
    dataset: {}, style: {}, hidden: false, disabled: false, value: "", innerHTML: "", textContent: "", isConnected: true, children: [], childNodes: [], heard, scrollTop: 0, scrollHeight: 0, clientHeight: 0,
    classList: { add() {}, toggle() {} },
    addEventListener(t, f) { (heard[t] ??= []).push(f); },
    fire(t, e = {}) { return Promise.all((heard[t] ?? []).map((f) => f({ preventDefault() {}, stopPropagation() {}, target: el, ...e }))); },
    querySelector(s) { return this.miss?.(s) ? null : kids.get(s) ?? (kids.set(s, node()), kids.get(s)); },
    querySelectorAll: () => [], contains: () => false, closest: () => null, matches: () => false, focus() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    insertBefore(x) { this.childNodes.push(x); }, appendChild() {}, remove() {},
  };
  return el;
}
const doc = { ...node(), body: node(), activeElement: null, hidden: false, createElement: () => ({ ...node(), content: { firstElementChild: node() } }) };
Object.assign(globalThis, { document: doc, window: globalThis, addEventListener() {}, MutationObserver: class { observe() {} } });
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { createAgentPanel } = await import("../public/agent-panel.js");
const { createChat } = await import("../public/chat.js");
const { whoCan } = await import("../public/agent-extra.js");
const { initials } = await import("../public/faces.js");
const { HAIRS, HAIR_NAMES, SKINS, SKIN_NAMES } = await import("../public/looks.js");

const agent = (id, name) => ({ id, name, state: "idle", machine: "poste", provider: "essai", work: [], blocked: [], today: null });
/** Une fiche, et un serveur dont on tient les réponses : `reply(adresse, statut, corps)`. */
function sheet(t) {
  const waiting = [], auths = [], says = [], agents = [agent("a1", "Un"), agent("a2", "Deux")];
  t.mock.method(globalThis, "fetch", (path) => new Promise((ok, ko) => waiting.push({ path, ok, ko })));
  const el = node(), body = el.querySelector(".body");
  body.miss = (s) => s === ".tab-body" && !/tab-body/.test(body.innerHTML);
  const panel = createAgentPanel(el, { toast: (m, good = true) => says.push([m, good]), getAgent: (id) => agents.find((a) => a.id === id), onClose() {}, onAuthChange: (a) => auths.push({ ...a }) });
  const take = async (part) => waiting.splice(waiting.indexOf(await until(() => waiting.find((w) => w.path.includes(part)))), 1)[0];
  const reply = async (part, status, json) => {
    (await take(part)).ok({ ok: status < 400, status, json: async () => json });
    await new Promise((r) => setTimeout(r, 5));
  };
  return { panel, body, auths, says, agents, reply, take, asked: (part) => waiting.filter((w) => w.path.includes(part)).length };
}
const READY = { enabled: true, auth: true }, EMPTY = { runs: [], issues: [] };

test("fiche d'un agent : la lecture qui arrive ne touche pas l'onglet où l'on écrit (#19)", async (t) => {
  const s = sheet(t);
  s.panel.init(), await s.reply("/api/me", 200, READY);
  s.panel.showTab("a1", "config");
  assert.match(s.body.innerHTML, /tab-body/);
  s.panel.show("a1");
  s.panel.showTab("a1", "activity"), s.panel.showTab("a1", "config");
  s.body.innerHTML += "<!-- en cours d'écriture -->";
  await s.reply("/activity", 200, EMPTY);
  assert.match(s.body.innerHTML, /en cours d'écriture/);
  s.panel.show("a1"); // le même agent, choisi une seconde fois
  assert.match(s.body.innerHTML, /en cours d'écriture/);
});

test("fiche d'un agent : l'échec d'un autre agent ne s'y affiche pas (#211)", async (t) => {
  const s = sheet(t);
  s.panel.init(), await s.reply("/api/me", 200, READY);
  s.panel.show("a1"), s.panel.show("a2");
  await s.reply("a1/activity", 500, { error: "Échec : panne du premier" });
  assert.doesNotMatch(s.body.querySelector(".tab-body").innerHTML, /panne/i);
  await s.reply("a2/activity", 500, { error: "Échec : panne du second" });
  assert.match(s.body.querySelector(".tab-body").innerHTML, /Panne du second/);
});

test("fiche d'un agent : relue quand son travail change, pas à chaque lecture générale (#53)", async (t) => {
  const s = sheet(t);
  s.panel.init(), await s.reply("/api/me", 200, READY);
  s.panel.show("a1"), await s.reply("/activity", 200, EMPTY);
  s.panel.refresh(), s.panel.refresh();
  assert.equal(s.asked("/activity"), 0);
  s.agents[0].work = [{ id: "r1", kind: "direct", issue: null, startedAt: new Date().toISOString() }];
  s.panel.refresh(false);
  assert.equal(s.asked("/activity"), 0, "journée revue en accéléré : rien à relire");
  s.panel.refresh(), s.panel.refresh();
  assert.equal(s.asked("/activity"), 1);
  await s.reply("/activity", 200, EMPTY);
  doc.hidden = true, (s.agents[0].work = []);
  s.panel.refresh();
  assert.equal(s.asked("/activity"), 0, "page cachée");
  doc.hidden = false;
});

test("fiche d'un agent : une relecture ratée est retentée, sans effacer ce qui est affiché", async (t) => {
  const s = sheet(t);
  s.panel.init(), await s.reply("/api/me", 200, READY);
  s.panel.show("a1"), await s.reply("/activity", 200, EMPTY);
  s.agents[0].work = [{ id: "r1", kind: "direct", issue: null, startedAt: new Date().toISOString() }];
  s.panel.refresh(), await s.reply("/activity", 500, { error: "Échec : panne" });
  assert.doesNotMatch(s.body.querySelector(".tab-body").innerHTML, /panne/i);
  s.panel.refresh(), s.panel.refresh();
  assert.equal(s.asked("/activity"), 1);
  await s.reply("/activity", 200, EMPTY), s.panel.refresh();
  assert.equal(s.asked("/activity"), 0);
});

test("connexion : sans réponse, on ne dit pas « pas de mot de passe », et on redemande (#123)", async (t) => {
  const s = sheet(t);
  s.panel.init();
  (await s.take("/api/me")).ko(new TypeError("Failed to fetch"));
  await until(() => s.auths.length);
  assert.equal(s.auths[0].unknown, "silent");
  s.panel.show("a1");
  assert.match(s.body.innerHTML, /Le bureau ne répond pas/);
  assert.doesNotMatch(s.body.innerHTML, /aucun mot de passe/);
  s.panel.recheck(), s.panel.recheck();
  assert.equal(s.asked("/api/me"), 1, "une seule demande à la fois");
  await s.reply("/api/me", 200, READY);
  assert.deepEqual(s.auths.at(-1), READY);
  assert.match(s.body.innerHTML, /tab-body/);
  s.panel.recheck();
  assert.equal(s.asked("/api/me"), 0, "la réponse est connue");
});

/** La bulle « Discuter », connectée, avec une discussion ouverte. */
async function bubble(answers, session = "s1", more = {}, auth = READY) {
  const calls = [], says = [], el = node(), id = "a1";
  const api = (path, body) => (calls.push([path, body]), Promise.resolve(answers(path, body)));
  const chat = createChat(el, { api, getData: () => ({ agents: [{ ...agent(id, "Un"), ...more }] }), getAuth: () => auth, login() {}, toast: (m, good, o) => says.push([m, good, o]), onAgent() {} });
  chat.show(id, session);
  await new Promise((r) => setTimeout(r, 5));
  const form = el.querySelector("form"), input = form.querySelector("textarea");
  const click = (c) => el.fire("click", { target: { closest: (s) => (s === "button[data-c]" ? { dataset: { c } } : null) } });
  const log = el.querySelector(".ch-log");
  return { chat, calls, says, form, input, click, log, head: el.querySelector(".ch-head"), stop: () => chat.close() };
}
const pause = () => new Promise((r) => setTimeout(r, 10));

test("discuter : ce qu'on tape pendant l'envoi reste (#41)", async () => {
  let go;
  const b = await bubble((p) => (/message$/.test(p) ? new Promise((ok) => (go = ok)) : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }));
  b.input.value = "Bonjour", b.form.fire("submit");
  await pause();
  b.input.value = "Bonjour et la suite";
  go({ runId: "r1" });
  await pause();
  assert.equal(b.input.value, "Bonjour et la suite");
  b.form.fire("submit"), await pause(), go({ runId: "r2" }), await pause();
  assert.equal(b.input.value, "", "ce qui est parti s'efface");
  b.stop();
});

test("discuter : un envoi raté se dit même bulle fermée, et « Revenir » rend le texte avec la même clé (#42)", async () => {
  let fail;
  const b = await bubble((p) => (/message$/.test(p) ? new Promise((_, ko) => (fail = ko)) : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }));
  b.input.value = "Important", b.form.fire("submit");
  await pause();
  b.chat.close();
  fail(new Error("Multica ne répond pas."));
  await pause();
  const [text, good, { action }] = b.says[0];
  assert.match(text, /Ton message à Un n’est pas parti : Multica ne répond pas/);
  assert.deepEqual([good, action.label], [false, "Revenir"]);
  action.run(), await pause();
  assert.equal(b.input.value, "Important");
  b.form.fire("submit"), await pause();
  const keys = b.calls.filter(([p]) => /message$/.test(p)).map(([, x]) => x.key);
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1], "Multica reconnaît le même envoi");
  fail(new Error("fin")), await pause(), b.stop();
});

test("discuter : le même texte écrit de nouveau, après un envoi raté puis repris, est un nouveau message", async () => {
  let ko = true;
  const b = await bubble((p) => (/message$/.test(p) ? (ko ? new Promise((_, no) => setTimeout(() => no(new Error("panne")), 5)) : { runId: null }) : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }));
  b.input.value = "ok", b.form.fire("submit"), b.chat.close(), await pause();
  ko = false, b.says[0][2].action.run(), await pause();
  for (let k = 0; k < 2; k++) (b.input.value = "ok"), b.form.fire("submit"), await pause();
  const [lost, again, fresh] = b.calls.filter(([p]) => /message$/.test(p)).map(([, x]) => x.key);
  assert.equal(lost, again);
  assert.notEqual(again, fresh, "sinon Multica l'écarterait comme un doublon");
  b.stop();
});

test("discuter : bulle refermée puis rouverte pendant l'envoi, le message parti ne reste pas à renvoyer", async () => {
  let go;
  const b = await bubble((p) => (/message$/.test(p) ? new Promise((ok) => (go = ok)) : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }));
  b.input.value = "Bonjour", b.form.fire("submit"), await pause();
  b.chat.close(), b.chat.show("a1", "s1"), (b.input.value = "Bonjour"); // rendu par le brouillon
  go({ runId: null }), await pause();
  assert.equal(b.input.value, "");
  b.stop();
});

test("discuter : « Arrêter » demandé trop tôt part dès que l'exécution est connue (#42)", async () => {
  let runId = null;
  const b = await bubble((p) => (/message$/.test(p) ? { runId: null, queued: true } : /stop$/.test(p) ? { ok: true } : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: { runId, live: true, text: "", doing: "", queued: [], at: null } }));
  await b.click("stop"), await pause();
  assert.equal(b.calls.filter(([p]) => /stop$/.test(p)).length, 0);
  runId = "r9";
  await b.click("stop"), await pause();
  assert.deepEqual(b.calls.find(([p]) => /stop$/.test(p)), ["/api/chat/s1/stop", { runId: "r9" }]);
  b.stop();
});

const TALK = { issue: { id: "t1", identifier: "ESS-7" }, messages: [{ id: "debut", role: "user", text: "Bonjour", at: "2026-12-30T10:00:00Z" }, { id: "c1", role: "agent", text: "Oui ?", at: "2026-12-30T10:01:00Z" }], working: false };
const conversation = (b) => b.calls.filter(([p]) => p === "/api/agents/a1/conversation");

test("discuter sans jeton : la même bulle montre le ticket de l'agent et y écrit, avec une clé que Multica accepte (#117)", async () => {
  const b = await bubble((p, body) => (p.endsWith("/conversation") ? (body ? { issue: TALK.issue } : TALK) : { on: false, why: "" }), null);
  await pause();
  assert.match(b.head.innerHTML, /Dans le ticket ESS-7/);
  assert.match(b.head.innerHTML, /data-wissue="t1"/);
  assert.doesNotMatch(b.head.innerHTML, /data-c="(new|list)"/, "un seul fil : rien d'autre à choisir");
  assert.equal(b.form.hidden, false);
  b.input.value = "Et après ?", b.form.fire("submit"), await pause();
  const sent = conversation(b).filter(([, x]) => x);
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0][1].text, sent[0][1].agentName], ["Et après ?", "Un"]);
  assert.match(sent[0][1].again, /^[0-9a-f]{32}$/);
  assert.equal(b.calls.some(([p]) => p.startsWith("/api/chat/")), false);
  assert.equal(b.input.value, "");
  b.stop();
});

test("discuter sans jeton : un envoi raté garde le texte et sa clé ; un agent qui ne se réveille pas se dit (#117)", async () => {
  let ko = true;
  const b = await bubble((p, body) => (!p.endsWith("/conversation") ? { on: false, why: "" } : !body ? TALK : ko ? Promise.reject(new Error("panne")) : { issue: { ...TALK.issue, refused: true } }), null);
  await pause();
  b.input.value = "Important", b.form.fire("submit"), await pause();
  assert.equal(b.input.value, "Important");
  ko = false, b.form.fire("submit"), await pause();
  const [one, two] = conversation(b).flatMap(([, x]) => (x ? [x.again] : []));
  assert.equal(one, two);
  assert.match(b.says.at(-1)[0], /pas voulu réveiller/);
  b.stop();
});

test("discuter avec un jeton refusé : on le dit d'abord, le ticket ne s'ouvre que si on le choisit (#117)", async () => {
  const b = await bubble((p) => (p.endsWith("/conversation") ? TALK : { on: false, why: "Jeton refusé." }), null);
  await pause();
  assert.match(b.log.innerHTML, /Jeton refusé[^]*data-c="ticket"/);
  assert.deepEqual([b.form.hidden, conversation(b).length], [true, 0]);
  await b.click("ticket"), await pause();
  assert.deepEqual([b.form.hidden, conversation(b).length], [false, 1]);
  b.stop();
});

test("discuter avec le jeton : l'ancien ticket se cherche à l'ouverture de la liste, une fois, et se relit sans y écrire (#117)", async () => {
  const b = await bubble((p) => (p.endsWith("/conversation") ? TALK : p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }), null);
  await pause();
  assert.equal(conversation(b).length, 0, "ouvrir la bulle ne coûte aucune commande de plus");
  assert.match(b.log.innerHTML, /anciens échanges/);
  await b.click("list"), await pause();
  assert.match(b.log.innerHTML, /data-c="paper"[^]*ESS-7[^]*Oui \?/);
  await b.click("list"), await b.click("list"), await pause();
  assert.equal(conversation(b).length, 1);
  await b.click("paper"), await pause();
  assert.equal(b.form.hidden, true, "un seul fil où écrire");
  await b.click("new");
  assert.equal(b.form.hidden, false);
  b.stop();
});

const noToken = (p, body) => (p.endsWith("/conversation") ? (body ? { issue: TALK.issue } : TALK) : { on: false, why: "" });
test("discuter sans jeton : une réponse qui arrive s'amène à l'écran (#117)", async () => {
  let talk = TALK;
  const b = await bubble((p) => (p.endsWith("/conversation") ? talk : { on: false, why: "" }), null);
  await pause();
  Object.assign(b.log, { clientHeight: 500, scrollHeight: 500, scrollTop: 0 });
  talk = { ...TALK, messages: [...TALK.messages, { id: "c2", role: "agent", text: "Voilà.", at: "2026-12-30T10:02:00Z" }] };
  await b.click("retry"), await pause();
  assert.equal(b.log.scrollTop, 500);
  b.stop();
});

test("discuter : le brouillon de l'ancien onglet est repris une fois, puis ne revient plus (#117)", async (t) => {
  const { draftOf, keepDraft, dropDraft } = await import("../public/drafts.js");
  t.after(() => (dropDraft("agent:a1:conversation"), dropDraft("agent:a1:discussion")));
  keepDraft("agent:a1:conversation", "Commencé hier");
  const b = await bubble(noToken, null);
  await pause();
  assert.equal(b.input.value, "Commencé hier");
  b.input.value = "Commencé hier, fini ce matin", b.input.fire("input"), b.form.fire("submit"), await pause();
  b.chat.close(), b.chat.show("a1"), await pause();
  assert.deepEqual([b.input.value, draftOf("agent:a1:conversation")], ["", ""]);
  b.stop();
});

test("discuter : un envoi raté garde sa clé même si l'on ferme la bulle avant de renvoyer (#117)", async () => {
  const b = await bubble((p, body) => (body ? Promise.reject(Object.assign(new Error("Pas de réponse."), { unsure: true })) : noToken(p)), null);
  await pause();
  b.input.value = "Une seule fois", b.form.fire("submit"), await pause();
  assert.match(b.says[0][0], /peut-être arrivé/);
  b.chat.close(), b.chat.show("a1"), await pause();
  b.input.value = "Une seule fois", b.form.fire("submit"), await pause();
  const [one, two] = conversation(b).flatMap(([, x]) => (x ? [x.again] : []));
  assert.ok(one);
  assert.equal(one, two);
  b.stop();
});

test("discuter : la recherche de l'ancien ticket ne part pas deux fois, et un échec se dit (#117)", async () => {
  let ko = true, go;
  const b = await bubble((p) => (p.endsWith("/conversation") ? (ko ? new Promise((_, no) => (go = no)) : TALK) : { on: true, sessions: [] }), null);
  await pause();
  await b.click("list"), await b.click("list"), await b.click("list");
  assert.equal(conversation(b).length, 1);
  go(new Error("panne")), await pause();
  assert.match(b.log.innerHTML, /pas pu être cherchés[^]*data-c="seek"/);
  ko = false, await b.click("seek"), await pause();
  assert.match(b.log.innerHTML, /ESS-7/);
  b.stop();
});

test("discuter en lecture ouverte : le ticket se lit, sans pouvoir y écrire (#117)", async () => {
  const b = await bubble(noToken, null, {}, { enabled: false, auth: false, read: true });
  await pause();
  assert.deepEqual([conversation(b).length, b.form.hidden], [1, true]);
  assert.equal(b.calls.some(([p]) => p.startsWith("/api/chat")), false, "les discussions privées ne se demandent pas");
  b.stop();
});

test("qui peut lancer un agent : trois réponses, pas deux (#268)", () => {
  assert.equal(whoCan({ permissionMode: "private" }), "private");
  assert.equal(whoCan({ permissionMode: "public_to" }), "workspace");
  assert.equal(whoCan({ permissionMode: "public_to", guests: 2 }), "some");
  assert.equal(whoCan({ permissionMode: "public_to", guests: 0 }), "some");
});

test("couleurs : chacune a son nom (#215)", () => {
  for (const [colors, names] of [[SKINS, SKIN_NAMES], [HAIRS, HAIR_NAMES]]) assert.deepEqual([names.length, new Set(names).size], [colors.length, colors.length]);
});

test("portrait sans 3D : les initiales, sans rien laisser passer dans l'image (#270)", () => {
  const read = (n) => decodeURIComponent(initials(n).split(",")[1]);
  assert.match(read("Réseaux sociaux"), />RS<\/text>/);
  assert.match(read("élan"), />É<\/text>/);
  assert.match(read("<script>&"), />S<\/text>/);
  assert.match(read(""), />\?<\/text>/);
});

test("questions : les écrans des agents, des tâches et des réunions n'utilisent plus la fenêtre du navigateur (#114)", async () => {
  const dir = new URL("../public/", import.meta.url);
  for (const f of ["agent-panel.js", "agent-extra.js", "schedules.js", "history.js", "meetings.js", "app.js"]) assert.doesNotMatch(await readFile(new URL(f, dir), "utf8"), /(?<![.\w])(confirm|prompt)\(/, f);
});

test("discuter : la bulle dit si une discussion est sous les yeux, pour n'annoncer que les autres (#124)", async () => {
  const b = await bubble((p) => (p.includes("?") ? { on: true, sessions: [] } : { messages: [], pending: null }));
  assert.deepEqual([b.chat.reading("s1"), b.chat.reading("s2")], [true, false]);
  b.stop();
  assert.equal(b.chat.reading("s1"), false);
});

test("réunions : un compte rendu lent ne remplace pas celui qu'on a demandé ensuite (#122)", async (t) => {
  const { createMeetings } = await import("../public/meetings.js"), waiting = [], made = [];
  t.mock.method(globalThis, "fetch", (path) => new Promise((ok) => waiting.push([path, (json) => ok({ ok: true, status: 200, json: async () => json })])));
  t.mock.method(doc, "createElement", () => (made.push(Object.assign(node(), { open: false, showModal() { this.open = true; } })), made.at(-1)));
  const meet = createMeetings({ getData: () => ({ agents: [], meetings: [] }), getAuth: () => READY, login() {}, toast() {}, onChanged() {}, onAgent() {}, onWatch() {} });
  const reads = [meet.minutes("un"), meet.minutes("deux")], dlg = made[0];
  await until(() => waiting.length === 2);
  waiting[1][1]({ file: "b.md", text: "Le second" }), await reads[1];
  waiting[0][1]({ file: "a.md", text: "Le premier" }), await reads[0];
  assert.match(dlg.innerHTML, /Le second/);
  assert.doesNotMatch(dlg.innerHTML, /Le premier/);
});
