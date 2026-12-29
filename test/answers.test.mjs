import test from "node:test";
import assert from "node:assert/strict";
import { answerOf, createAnswers, inFrench, offersOf, questionOf, readAnswers } from "../answers.mjs";
import { createApi } from "../multica-api.mjs";
import { createDemoCli } from "../demo.mjs";
import { asMessage, collect, questionHtml } from "../public/question-card.js";

const Q = "d0000000-0000-4000-8000-000000000001", BOT = "a0000000-0000-4000-8000-000000000116", OTHER = "c0000000-0000-4000-8000-000000000002";
const clean = (s) => String(s ?? "").replace(/\S+@\S+\.\S+/g, "(email)");
const raw = (more = {}) => ({ id: Q, author_type: "agent", author_id: BOT, content: "copie en texte", question: { text: "Il me manque un choix.", questions: [
  { id: "a", type: "single", title: "Écrire à zoe@exemple.test ?", allow_other: true, options: [{ id: "oui", label: "Oui", recommended: true }, { id: "non", label: "Non", description: "On attend." }] },
  { id: "b", type: "multiple", title: "Lesquels ?", allow_other: false, options: [{ id: "x", label: "X" }, { id: "y", label: "Y" }] },
] }, ...more });
const call = async (answers, method, path, body = {}, access = { canAct: true }) => {
  let out = null;
  const handled = await answers.handle({ method }, {}, path, null, { access, readJson: async () => body, send: (_r, status, b) => (out = { status, body: b }) });
  return handled ? out : null;
};

test("une question à choix se lit, sans secret ni genre inconnu", () => {
  const q = questionOf(raw(), clean);
  assert.equal(q.state, "open");
  assert.equal(q.items[0].title, "Écrire à (email) ?");
  assert.deepEqual(q.items[0].options, [{ id: "oui", label: "Oui", note: "", best: true }, { id: "non", label: "Non", note: "On attend." }]);
  assert.deepEqual(q.items.map((x) => [x.many, x.other]), [[false, true], [true, false]]);
  assert.equal(questionOf(raw({ question_answered_at: "x" })).state, "answered");
  assert.equal(questionOf(raw({ question_answered_at: "x", question_dismissed: true })).state, "closed");
  for (const c of [{}, null, raw({ deleted_at: "x" }), { question: { questions: [{ id: "<b>", options: [{ id: "a", label: "A" }] }] } }]) assert.equal(questionOf(c), null);
});

test("une réponse se relit avec les mots de la question", () => {
  const said = answerOf({ question_answer: { answers: [{ question_id: "a", option_ids: ["non"] }], note: "Merci" } }, questionOf(raw()));
  assert.deepEqual(said.items.map((i) => i.picks), [["Non"], []]);
  assert.equal(said.note, "Merci");
  assert.equal(inFrench("**Quand ?** (choose one or more)\n- Lundi (recommended)\n- Other (write your own answer)"), "**Quand ?** (plusieurs choix possibles)\n- Lundi (conseillé)");
  assert.equal(answerOf({ content: "bonjour" }, questionOf(raw())), null);
});

test("les réglages proposés : seulement ceux que l'on connaît, trois au plus", () => {
  assert.deepEqual(offersOf({ reply_actions: [{ type: "set_status", status: "done" }, { type: "assign", assignee_type: "agent", assignee_id: BOT }, { type: "mark_duplicate", duplicate_of_issue_id: OTHER, duplicate_of_identifier: "ABC-2" }, { type: "resolve_thread" }] }),
    [{ kind: "status", to: "done" }, { kind: "assign", to: { type: "agent", id: BOT } }, { kind: "duplicate", to: OTHER, name: "ABC-2" }]);
  assert.deepEqual(offersOf({ reply_actions: [{ type: "effacer_tout" }, { type: "set_status", status: "--force x" }, { type: "assign" }] }), [{ kind: "assign", to: null }]);
  assert.deepEqual(offersOf({ deleted_at: "x", reply_actions: [{ type: "resolve_thread" }] }), []);
});

test("ce que la page envoie est contrôlé avant de partir", () => {
  assert.deepEqual(readAnswers({ answers: [{ id: "a", picks: ["oui", "oui"] }, { id: "b", picks: [] }], note: " vite " }), { answers: [{ question_id: "a", option_ids: ["oui"] }], note: "vite" });
  for (const bad of [{}, { answers: [{ id: "a", picks: [] }] }, { answers: [{ id: "a b", picks: ["x"] }] }, { answers: [{ id: "a", picks: ["../x"] }] }, { answers: "a" }, { answers: [{ id: "a", other: "x".repeat(2001) }] }, { answers: [{ id: "a", picks: ["x"] }, { id: "a", picks: ["y"] }] }]) assert.throws(() => readAnswers(bad), { status: 400 });
});

test("répondre et fermer : les vraies adresses de Multica, et l'agent qui repart", async () => {
  const calls = [], started = [];
  const api = async (...a) => (calls.push(a), { question: { author_type: "agent", author_id: BOT }, answer: { id: OTHER }, agent_started: true });
  const answers = createAnswers({ link: () => ({ api }), onStart: (id) => started.push(id) });
  assert.deepEqual(await call(answers, "POST", `/api/answer/${Q}`, { answers: [{ id: "a", picks: ["oui"] }] }), { status: 200, body: { ok: true, started: true, id: OTHER } });
  assert.deepEqual(calls[0].slice(0, 3), ["POST", `/api/comments/${Q}/question-answer`, { answers: [{ question_id: "a", option_ids: ["oui"] }] }]);
  assert.deepEqual(started, [BOT]);
  await call(answers, "POST", `/api/answer/${Q}/close`);
  assert.deepEqual(calls[1].slice(0, 3), ["POST", `/api/comments/${Q}/question-dismiss`, null]);
  assert.equal(started.length, 1, "fermer ne lance personne");
  assert.equal(await call(answers, "GET", `/api/answer/${Q}`), null);
  assert.equal((await call(answers, "POST", "/api/answer/..%2Fissues")).status, 400);
});

test("sans connexion ou sans jeton, rien ne part", async () => {
  const answers = createAnswers({ link: () => ({ api: () => assert.fail("aucun appel") }) });
  assert.equal((await call(answers, "POST", `/api/answer/${Q}`, { answers: [{ id: "a", picks: ["oui"] }] }, { canRead: true, canAct: false })).status, 403);
  assert.match((await call(createAnswers({ link: () => null }), "POST", `/api/answer/${Q}`)).body.error, /jeton/);
});

test("chaque refus de Multica a sa phrase, sans détail technique", async () => {
  const said = async (status, body) => {
    const api = createApi({ url: "http://multica.test", token: "mul_x", workspace: "w", fetch: async () => new Response(JSON.stringify(body), { status }) });
    return call(createAnswers({ link: () => ({ api }) }), "POST", `/api/answer/${Q}`, { answers: [{ id: "a", picks: ["oui"] }] });
  };
  const closed = await said(409, { error: "already answered", question: { id: Q, content: "secret" } });
  assert.deepEqual([closed.status, closed.body.gone], [409, true]);
  assert.match(closed.body.error, /déjà fermée/);
  assert.match((await said(409, { error: "the agent that asked cannot continue right now" })).body.error, /ne peut pas reprendre/);
  assert.match((await said(503, { error: "x" })).body.error, /n’a pas gardé ta réponse/);
  assert.match((await said(504, {})).body.error, /une seule réponse compte/);
  assert.equal((await said(401, {})).status, 502, "401 est réservé à la connexion au bureau");
  assert.doesNotMatch(JSON.stringify([closed, await said(500, { error: "pq: panic" })]), /secret|already|panic|mul_/);
});

test("la carte : un clic quand il n'y a qu'un choix, sinon on coche", () => {
  const two = questionOf(raw()), one = { ...two, items: [two.items[0]] };
  assert.match(questionHtml(one, { id: Q, can: true, linked: true }), /data-qa="go" data-o="oui"/);
  assert.doesNotMatch(questionHtml(two, { id: Q, can: true, linked: true }), /data-qa="go"/);
  assert.doesNotMatch(questionHtml(one, { id: Q, can: false, linked: true }), /<button/);
  assert.doesNotMatch(questionHtml(one, { id: Q, can: true, linked: false }), /data-qa="close"/, "sans jeton, on ne peut pas fermer la question");
  const evil = { state: "open", items: [{ id: "a", title: "<img onerror=x>", note: "", options: [{ id: "o", label: "<b>", note: "" }] }] };
  assert.doesNotMatch(questionHtml(evil, { id: Q, can: true, linked: true, name: "<i>" }), /<img|<b><b>|<i>"/);
});

test("ce qui est coché ou écrit devient une réponse, ou un message sans jeton", () => {
  const ask = questionOf(raw()), texts = { a: "", b: "ignoré", note: "Merci" }, textOf = (k) => texts[k] ?? "";
  const got = collect(ask, new Map([["a", new Set(["oui"])], ["b", new Set(["x", "y"])]]), textOf);
  assert.deepEqual(got, { answers: [{ id: "a", picks: ["oui"] }, { id: "b", picks: ["x", "y"] }], note: "Merci" });
  assert.equal(asMessage(ask, got), "- Écrire à zoe@exemple.test ? : **Oui**\n- Lesquels ? : **X, Y**\n\nMerci");
  texts.a = "Plutôt demain";
  assert.deepEqual(collect(ask, new Map([["a", new Set(["oui"])]]), textOf).answers, [{ id: "a", picks: [], other: "Plutôt demain" }], "le texte écrit l'emporte sur un choix unique");
});

test("la démonstration : la première réponse compte, la seconde est refusée", async () => {
  const cli = createDemoCli(), asked = (await cli(["inbox", "list", "--unread"])).find((n) => n.type === "agent_question");
  const read = async () => (await cli(["issue", "comment", "list", asked.issue_id])).find((c) => c.id === asked.comment_id);
  assert.equal(questionOf(await read()).state, "open");
  cli.decide(`/api/comments/${asked.comment_id}/question-answer`, { answers: [{ question_id: "chiffre", option_ids: ["12"] }] });
  assert.equal(questionOf(await read()).state, "answered");
  assert.throws(() => cli.decide(`/api/comments/${asked.comment_id}/question-dismiss`), { status: 409 });
});
