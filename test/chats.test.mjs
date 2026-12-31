import { test } from "node:test";
import assert from "node:assert/strict";
import { createChats, progress } from "../chats.mjs";
import { createDemoChats } from "../demo-chats.mjs";
import { hashPassword } from "../actions.mjs";
import { redactSecrets } from "../mask.mjs";
import "./three.mjs";
import { launch, until } from "./serveur.mjs";
import { TOKEN, WORKSPACE, fakeMultica } from "./faux-flux.mjs";

const { when } = await import("../public/chat.js");
const A = "a0000000-0000-4000-8000-000000000101", B = "a0000000-0000-4000-8000-000000000102", S = "50000000-0000-4000-8000-000000000401", R = "e0000000-0000-4000-8000-000000000301", M = "60000000-0000-4000-8000-000000000501", K = "70000000-0000-4000-8000-000000000601";
/** Appelle les adresses du bureau sans serveur : rend { status, body }. */
const caller = (chats) => async (method, path, body, access = { canAct: true }) => {
  let out = null;
  const handled = await chats.handle({ method }, {}, path.split("?")[0], new URL(path, "http://x"), { send: (_r, status, b) => (out = { status, body: b }), readJson: async () => body ?? {}, access });
  return handled ? out : null;
};
const session = (o = {}) => ({ id: S, agent_id: A, title: "Une idée", has_unread: true, created_at: "2026-12-26T08:00:00Z", updated_at: "2026-12-26T08:00:00Z", last_message: { content: "**Oui**, [voici](https://x.fr)", role: "assistant", created_at: "2026-12-26T09:00:00Z" }, ...o });

test("où en est la réponse : le texte après le dernier outil, sinon ce que fait l'agent", () => {
  const same = (t) => t;
  assert.deepEqual(progress([{ seq: 2, type: "tool_use", tool: "Bash", input: { description: "compte les lignes" } }, { seq: 1, type: "text", content: "Je regarde." }], same), { text: "", doing: "Bash: compte les lignes" });
  assert.deepEqual(progress([{ seq: 1, type: "tool_use", tool: "Bash" }, { seq: 2, type: "text", content: "Il y en " }, { seq: 3, type: "text", content: "a 12." }], same), { text: "Il y en a 12.", doing: "" });
  assert.deepEqual(progress(null, same), { text: "", doing: "" });
});

test("sans jeton : la liste dit que c'est coupé, et rien ne peut partir", async () => {
  const ask = caller(createChats({ link: () => null, why: () => "Il manque l’adresse." }));
  assert.deepEqual(await ask("GET", "/api/chat"), { status: 200, body: { on: false, why: "Il manque l’adresse." } });
  assert.equal((await ask("POST", "/api/chat", { agentId: A })).status, 409);
  assert.equal(await ask("GET", "/api/chatons"), null, "une autre adresse n'est pas la sienne");
});

test("privées : refusées à qui n'est pas connecté, même en lecture ouverte", async () => {
  const ask = caller(createChats({ link: () => ({ api: () => assert.fail("aucun appel") }) }));
  assert.equal((await ask("GET", "/api/chat", null, { canRead: true, canAct: false })).status, 403);
  assert.equal((await ask("GET", `/api/chat/${S}`, null, null)).status, 403);
});

test("les vraies adresses de Multica, et des réponses mises en forme", async () => {
  const calls = [], started = [];
  const answers = {
    "GET /api/chat/sessions": [session(), session({ id: M, agent_id: B }), session({ id: K, is_project_main: true }), { id: "nul" }],
    [`GET /api/chat/sessions/${S}/messages/page?limit=50`]: { messages: [{ id: M, role: "user", content: "Mon mot de passe : azerty12", created_at: "x" }, { id: K, role: "assistant", content: "", message_kind: "no_response" }, { id: "f", role: "assistant", content: "Oups", failure_reason: "boom interne", attachments: [{ filename: "plan.pdf" }] }], has_more: true, next_cursor: { created_at: "2026-12-26T07:00:00Z", id: M } },
    [`GET /api/chat/sessions/${S}/pending-task`]: { task_id: R, status: "running", created_at: "2026-12-26T09:00:00Z", queued_tasks: [{ message_id: "z", content: "et aussi ?" }] },
    [`GET /api/tasks/${R}/messages`]: [{ seq: 1, type: "text", content: "Je com" }, { seq: 2, type: "text", content: "mence" }],
    [`POST /api/chat/sessions/${S}/messages`]: { task_id: R, queued: false },
    "POST /api/chat/sessions": session({ title: "", last_message: null }),
    [`POST /api/tasks/${R}/cancel`]: { cancelled_chat_message: { content: "ma question", restore_to_input: true } },
  };
  const api = async (method, path, body) => (calls.push([method, path, body]), answers[`${method} ${path}`] ?? null);
  const ask = caller(createChats({ link: () => ({ api }), clean: redactSecrets, onStart: (...a) => started.push(a) }));

  const list = (await ask("GET", `/api/chat?agent=${A}`)).body;
  assert.deepEqual(list.sessions, [{ id: S, agentId: A, title: "Une idée", at: "2026-12-26T09:00:00Z", unread: true, last: "Oui, voici", mine: false }]);
  assert.equal((await ask("GET", "/api/chat")).body.sessions.length, 2, "sans la discussion de projet ni la ligne illisible");

  const talk = (await ask("GET", `/api/chat/${S}`)).body;
  assert.match(talk.messages[0].text, /\[secret\]/, "un secret écrit dans une discussion ne s'affiche pas");
  assert.equal(talk.messages[1].role, "note");
  assert.deepEqual(talk.messages[2].files, ["plan.pdf"]);
  assert.doesNotMatch(JSON.stringify(talk), /boom interne/);
  assert.deepEqual([talk.pending.runId, talk.pending.text, talk.pending.live, talk.pending.queued], [R, "Je commence", true, ["et aussi ?"]]);
  assert.deepEqual(talk.older, { at: "2026-12-26T07:00:00Z", id: M });

  assert.equal((await ask("POST", "/api/chat", { agentId: A })).body.session.id, S);
  assert.deepEqual((await ask("POST", `/api/chat/${S}/message`, { text: "  Bonjour ", key: K })).body, { ok: true, runId: R, queued: false });
  assert.deepEqual(calls.at(-1), ["POST", `/api/chat/sessions/${S}/messages`, { content: "Bonjour", submission_id: K }]);
  assert.deepEqual(started, [[A, "Discute avec toi"]]);
  assert.equal((await ask("POST", `/api/chat/${S}/stop`, { runId: R })).body.text, "ma question");
  assert.equal((await ask("POST", `/api/chat/${S}/stop`, { runId: M })).body.over, true, "jamais une autre exécution que celle de la discussion");
  assert.equal(calls.filter(([m, p]) => m === "POST" && p.includes("/cancel")).length, 1);
});

test("valeurs venues du navigateur : vérifiées avant tout appel", async () => {
  const ask = caller(createChats({ link: () => ({ api: () => assert.fail("aucun appel") }) }));
  for (const [m, p, b] of [["GET", "/api/chat?agent=../x"], ["POST", "/api/chat", { agentId: "x" }], ["GET", "/api/chat/..%2f..%2fme"], ["GET", `/api/chat/${S}?from=${M}&at=x&y`], ["POST", `/api/chat/${S}/message`, { text: "  " }], ["POST", `/api/chat/${S}/message`, { text: "a".repeat(20_001) }]]) assert.equal((await ask(m, p, b)).status, 400, p);
  assert.equal((await ask("POST", `/api/chat/${S}/effacer`, {})).status, 404);
  assert.equal((await ask("GET", `/api/chat/${S}/message`)).status, 404);
});

test("démonstration : l'agent réfléchit, écrit, répond ; on peut l'arrêter et reprendre son texte", async () => {
  const told = [], api = createDemoChats({ agents: [{ id: A, name: "Essai" }], tell: (e) => told.push(e.type), delay: 0.03 });
  const ask = caller(createChats({ link: () => ({ api }) }));
  const { session: s } = (await ask("POST", "/api/chat", { agentId: A })).body;
  await ask("POST", `/api/chat/${s.id}/message`, { text: "Bonjour" });
  assert.equal((await ask("GET", `/api/chat/${s.id}`)).body.pending.live, true);
  await until(async () => !(await ask("GET", `/api/chat/${s.id}`)).body.pending, 3000, 20);
  const talk = (await ask("GET", `/api/chat/${s.id}`)).body;
  assert.deepEqual(talk.messages.map((m) => m.role), ["user", "agent"]);
  assert.ok(told.includes("steps") && told.at(-1) === "chat");
  assert.equal((await ask("GET", `/api/chat?agent=${A}`)).body.sessions.find((x) => x.id === s.id).unread, true);
  await ask("POST", `/api/chat/${s.id}/read`, {});
  assert.equal((await ask("GET", `/api/chat?agent=${A}`)).body.sessions.find((x) => x.id === s.id).unread, false);
  const { runId } = (await ask("POST", `/api/chat/${s.id}/message`, { text: "Attends" })).body;
  assert.equal((await ask("POST", `/api/chat/${s.id}/message`, { text: "Encore" })).status, 409);
  assert.equal((await ask("POST", `/api/chat/${s.id}/stop`, { runId })).body.text, "Attends");
  assert.equal((await ask("GET", `/api/chat/${s.id}`)).body.messages.length, 2);
});

test("heure d'un message : l'heure aujourd'hui, le jour cette semaine, la date avant", () => {
  const now = Date.parse("2026-12-26T18:00:00Z");
  assert.match(when("2026-12-26T10:05:00Z", now), /^\d\d:\d\d$/);
  assert.match(when("2026-12-24T10:05:00Z", now), /^jeu\. \d\d:\d\d$/);
  assert.match(when("2026-11-02T10:05:00Z", now), /^2 nov\.$/);
  assert.equal(when(null), "");
});

test("vrai serveur : connexion obligatoire, puis la discussion passe par l'API avec le jeton", async () => {
  const routes = ({ method, path, reply }) => {
    if (method === "GET" && path === "/api/chat/sessions") return reply(200, [session()]), true;
    return false;
  };
  const fake = await fakeMultica({ routes }), s = await launch(31735, { MULTICA_TOKEN: TOKEN, MULTICA_URL: fake.url, MULTICA_WORKSPACE_ID: WORKSPACE, ADMIN_PASSWORD_HASH: hashPassword("essai") });
  try {
    assert.equal((await s.json("/api/chat")).status, 401);
    const headers = { "x-painel": "1", "content-type": "application/json" };
    const login = await s.text("/api/login", { method: "POST", headers, body: JSON.stringify({ password: "essai" }) });
    const cookie = login.headers["set-cookie"][0].split(";")[0];
    const got = await until(async () => { const r = await s.json("/api/chat", { headers: { cookie } }); return r.json.on && r; });
    assert.equal(got.json.sessions[0].title, "Une idée");
    assert.deepEqual([fake.asked.at(-1).auth, fake.asked.at(-1).workspace], [`Bearer ${TOKEN}`, WORKSPACE]);
    assert.equal((await s.json("/api/chat", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{}" })).status, 403, "une page d'un autre site ne peut rien envoyer");
    const gone = await s.json(`/api/chat/${S}`, { headers: { cookie } });
    assert.equal(gone.status, 404);
    assert.match(gone.json.error, /ne trouve pas/);
    assert.doesNotMatch(s.log(), /mul_essai/);
  } finally {
    await s.stop(), await fake.stop();
  }
});
