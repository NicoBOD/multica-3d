import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
import { createBoard } from "../board.mjs";
import { contextOf } from "../public/board-data.js";
const { questionFor, startersOf } = await import("../public/starters.js");

const P = "11111111-0000-4000-8000-000000000001";
const meta = {
  statuses: [["backlog", "backlog", true], ["todo", "todo"], ["in_progress", "started"], ["blocked", "started"], ["relecture", "started"], ["done", "completed"]].map(([key, category, parked = false]) => ({ key, name: key, category, parked })),
  projects: [{ id: P, name: "Site", workflow: "w" }], workflows: [{ id: "w", name: "Rédaction", steps: [{ key: "todo", to: null }, { key: "relecture", to: "agent:rel" }] }],
};
const ctx = contextOf(meta, { agents: [{ id: "a", name: "Alma" }, { id: "rel", name: "Relecteur" }] });
const t = (o) => ({ status: "todo", owner: "agent:a", project: null, ...o });
const to = (tickets, status) => startersOf(ctx, tickets, status).map((s) => s.to);

test("départs : sortir du backlog lance le responsable, une étape de flux lance le sien", () => {
  assert.deepEqual(to([t({ status: "backlog" }), t({}), t({ status: "backlog", owner: "member:m" })], "in_progress"), ["agent:a"]);
  assert.deepEqual(to([t({ project: P })], "relecture"), ["agent:rel"]);
  assert.deepEqual(to([t({ status: "backlog" })], "done"), []);
});

test("départs : projet inconnu, on prévient seulement si ce statut est un relais quelque part", () => {
  const unknown = { status: "blocked", owner: "agent:a" };
  assert.deepEqual(to([unknown], "relecture"), [null]);
  assert.deepEqual(to([unknown], "todo"), []);
  assert.deepEqual(to([t({ project: null })], "relecture"), []); // hors projet, c'est su
  const blind = contextOf({ ...meta, workflows: [], blind: true });
  assert.equal(startersOf(blind, [unknown], "todo").length, 1); // les flux n'ont pas pu être lus
});

test("la question nomme les agents, compte les tickets, et avoue ce qu'elle ne sait pas", () => {
  const one = [{ identifier: "T-1" }], two = [{ identifier: "T-1" }, { identifier: "T-2" }], name = (id) => ({ "agent:a": "Alma", "agent:rel": "Relecteur" })[id];
  assert.equal(questionFor({ tickets: one, status: "todo", starts: [{ to: "agent:a" }], name }).text, "Alma va se mettre au travail");
  assert.equal(questionFor({ tickets: one, status: "todo", starts: [{ to: null }], name }).text, "Un agent peut se mettre au travail");
  const many = questionFor({ tickets: two, status: "todo", starts: [{ to: "agent:a" }, { to: "agent:rel" }], name });
  assert.match(many.text, /^2 tickets vont mettre un agent au travail$/);
  assert.match(many.hint, /Alma, Relecteur/);
  assert.equal(questionFor({ tickets: two, status: "done", starts: [], name }).starts, false);
  const blind = questionFor({ tickets: one, status: "todo", starts: null, name });
  assert.ok(blind.starts && /pas pu être lus/.test(blind.hint));
});

test("les réglages du tableau se lisent seuls, sans les tickets, et une seule fois", async () => {
  const calls = [];
  const board = createBoard({ multica: async (args) => (calls.push(args.slice(0, 2).join(" ")), args[0] === "issue-status" ? [{ key: "todo", name: "À faire", category: "todo" }] : []) });
  const ask = async () => {
    let out;
    await board.handle({ method: "GET" }, {}, "/api/board/meta", new URL("http://x/api/board/meta"), { readJson: async () => ({}), send: (_r, _c, b) => (out = b) });
    return out;
  };
  assert.equal((await ask()).meta.statuses[0].key, "todo");
  const n = calls.length;
  await ask();
  assert.equal(calls.length, n);
  assert.ok(!calls.includes("issue list"));
});

test("changer un statut depuis la fiche d'un agent peut se faire sans le lancer (#107)", async () => {
  const { createActions } = await import("../actions.mjs"), calls = [];
  const handle = createActions({ multica: async (args) => (calls.push(args.join(" ")), {}), redact: String, onChange: () => {}, demo: true });
  const post = (body) => handle({ method: "POST", headers: { "x-painel": "1" }, socket: {}, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); } }, { writeHead: () => {}, end: () => {} }, new URL(`http://x/api/issues/${P}/status`));
  await post({ status: "todo", noStart: true });
  await post({ status: "todo", noStart: "oui" });
  assert.deepEqual(calls, [`issue status ${P} todo --no-start`, `issue status ${P} todo`]);
});
