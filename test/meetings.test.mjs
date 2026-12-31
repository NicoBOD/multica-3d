import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createMeetings } from "../meetings.mjs";
import { clear } from "./serveur.mjs";

const id = (n) => `a0000000-0000-4000-8000-00000000000${n}`, [A, B, C] = [1, 2, 3].map(id), M = "c0000000-0000-4000-8000-000000000001";
const NAMES = { [A]: "Alma", [B]: "Bilal", [C]: "Chloé" };

/** Des réunions rangées dans un dossier d'essai, une commande simulée, et ce qui s'est passé. */
async function room(t, answers = {}, { initial = [], categoryOf, busy } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "reunions-")), calls = [], started = [];
  t.after(() => clear(dir));
  t.mock.method(console, "error", () => {});
  const multica = async (args) => {
    calls.push(args.join(" "));
    return (answers[args.slice(0, 3).join(" ")] ?? answers[args.slice(0, 2).join(" ")] ?? (() => ({ id: M, identifier: "TEST-1" })))(args);
  };
  const meetings = createMeetings({ multica, file: join(dir, "m.json"), onStart: (a) => started.push(NAMES[a]), nameOf: (a) => NAMES[a] ?? null, initial, ...(categoryOf ? { categoryOf } : {}), ...(busy ? { busy } : {}) });
  await meetings.load();
  const texts = [];
  const ask = async (method, path, body = {}) => {
    let out;
    await meetings.handle({ method }, {}, `/api/meetings${path}`, { readJson: async () => body, send: (_r, _c, b) => (out = b), withTempFile: async (text, fn) => (texts.push(text), fn("f")) });
    return out;
  };
  return { meetings, calls, started, texts, ask };
}
const NEW = { title: "Été", prompt: "Choisir", agents: [A, B, C].map((x) => ({ id: x, name: NAMES[x] })) };
const open = (o = {}) => ({ id: M, identifier: "TEST-1", title: "Été", agents: [A, B, C], coordinator: A, createdAt: new Date().toISOString(), status: "in_progress", ...o });
const refuse = (msg) => () => { throw Object.assign(new Error("Command failed: multica secret"), { cmd: "multica secret", stderr: msg }); };

test("une réunion ne fait venir que les agents que Multica a réveillés (#136)", async (t) => {
  const r = await room(t, { "issue comment add": () => ({ trigger_outcomes: [{ target_type: "agent", target_id: B, status: "enqueued" }, { target_type: "agent", target_id: C, status: "blocked" }] }) });
  const out = await r.ask("POST", "", NEW);
  assert.deepEqual([out.sent, out.missed, out.meeting.agents, out.meeting.absent], [true, [C], [A, B], [C]]);
  assert.deepEqual(r.started, ["Alma", "Bilal"]);
});

test("l'appel qui échoue se dit, et les absents se rappellent (#136)", async (t) => {
  let down = true;
  const r = await room(t, { "issue comment add": () => (down ? refuse("coupure")() : { trigger_outcomes: [] }) });
  const out = await r.ask("POST", "", NEW);
  assert.deepEqual([out.sent, out.missed, r.started], [false, [B, C], ["Alma"]]);
  assert.deepEqual(r.meetings.active()[0].agents, [A]);
  down = false;
  assert.deepEqual(await r.ask("POST", `/${M}/recall`), { sent: true, missed: [] });
  assert.match(r.texts.at(-1), /^\[@Bilal\]\(mention:\/\/agent\/\S+\) \[@Chloé\]\(\S+\) vous êtes appelés .*\[@Alma\]/);
  assert.deepEqual([r.meetings.active()[0].agents, r.meetings.active()[0].absent, r.started], [[A, B, C], undefined, ["Alma", "Bilal", "Chloé"]]);
});

test("un message dit qui n'a pas pu être appelé, et si la réunion n'a pas pu rouvrir", async (t) => {
  const r = await room(t, { "issue comment add": () => ({ trigger_outcomes: [{ target_id: B, status: "blocked" }] }), "issue status": refuse("permission denied") }, { initial: [open({ status: "done" })] });
  const out = await r.ask("POST", `/${M}/message`, { text: "On reprend" });
  assert.deepEqual(out.missed, [B]);
  assert.match(out.warning, /En cours.*permission denied/);
  assert.deepEqual([r.started, r.meetings.active().length], [["Alma", "Chloé"], 0]);
});

test("« Clore » remonte le refus de Multica et garde la réunion ouverte ; un ticket supprimé se clôt (#138)", async (t) => {
  const r = await room(t, { "issue status": refuse("permission denied") }, { initial: [open()] });
  await assert.rejects(r.ask("POST", `/${M}/end`));
  assert.equal(r.meetings.active().length, 1);
  const gone = await room(t, { "issue status": refuse("issue not found") }, { initial: [open()] });
  assert.deepEqual(await gone.ask("POST", `/${M}/end`), { ok: true });
  assert.equal(gone.meetings.active().length, 0);
});

test("une lecture partie avant « Clore » ne rouvre pas la réunion (#138)", async (t) => {
  let answer;
  const r = await room(t, { "issue get": () => new Promise((ok) => (answer = ok)) }, { initial: [open()] });
  const reading = r.meetings.refresh();
  await r.ask("POST", `/${M}/end`);
  answer({ status: "in_review" });
  await reading;
  assert.equal(r.meetings.active().length, 0);
});

test("ouverte d'après la catégorie du statut, et tant que ça bouge ; finie, elle reste dans les passées (#137)", async (t) => {
  const old = new Date(Date.now() - 5 * 86400_000).toISOString();
  let issue = { status: "decision", updated_at: new Date().toISOString() };
  const r = await room(t, { "issue get": () => issue }, { initial: [open({ createdAt: old })], categoryOf: (k) => ({ decision: "in_review", classe: "done" })[k] ?? k });
  await r.meetings.refresh();
  assert.equal(r.meetings.active()[0].status, "decision");
  issue = { status: "classe", updated_at: new Date().toISOString() };
  await r.meetings.refresh();
  const { meetings, past } = await r.ask("GET", "");
  assert.deepEqual([meetings.length, past.map((m) => m.identifier)], [0, ["TEST-1"]]);

  const still = await room(t, { "issue get": () => ({ status: "todo", updated_at: old }) }, { initial: [open({ createdAt: old })] });
  await still.meetings.refresh();
  assert.equal(still.meetings.active().length, 0);
});

test("rangée après deux jours, une réunion que les agents reprennent revient dans les ouvertes (#137)", async (t) => {
  const old = new Date(Date.now() - 5 * 86400_000).toISOString();
  let live = [], issue = { status: "in_progress", updated_at: old };
  const r = await room(t, { "issue get": () => issue }, { initial: [open({ createdAt: old })], busy: () => live });
  await r.meetings.refresh();
  assert.equal(r.meetings.active().length, 0);
  await r.meetings.refresh();
  assert.equal(r.calls.length, 1, "rangée, elle n'est plus relue");
  live = [undefined, M];
  await r.meetings.refresh();
  assert.equal(r.meetings.active()[0]?.status, "in_progress", "même si le ticket n'a pas encore bougé");
  await r.ask("POST", `/${M}/end`);
  issue = { status: "done", updated_at: old };
  await r.meetings.refresh();
  assert.equal(r.meetings.active().length, 0, "un agent qui répond dans un ticket terminé ne la rouvre pas");
});

test("un ticket supprimé dans Multica finit par être rangé ; une panne ne range rien", async (t) => {
  const old = new Date(Date.now() - 5 * 86400_000).toISOString();
  for (const [why, createdAt, left] of [["issue not found", old, 0], ["issue not found", undefined, 1], ["connection refused", old, 1], ["404 page not found", old, 1]]) {
    const r = await room(t, { "issue get": refuse(why) }, { initial: [open(createdAt ? { createdAt } : {})] });
    await r.meetings.refresh();
    assert.equal(r.meetings.active().length, left, why);
  }
});

test("le compte rendu garde tout : longs messages, discussions résolues, blocs de code (#139)", async (t) => {
  const long = `${"Décision. ".repeat(900)}\n\`\`\`sh\n# installer\nnpm test\n\`\`\`\n# Suite\nFIN`;
  const said = (n, content) => ({ id: `m${n}`, author_type: "agent", author_id: n % 2 ? A : B, content, created_at: new Date(Date.parse("2026-12-24T08:00:00Z") + n * 1000).toISOString() });
  const all = [...Array.from({ length: 250 }, (_, n) => said(n, `Message ${n}`)), said(251, long)];
  const r = await room(t, { "issue comment list": () => all }, { initial: [open()] });
  const { text } = await r.ask("GET", `/${M}/minutes`);
  assert.match(r.calls.at(-1), /--full$/);
  assert.match(text, /\nMessage 0\n/);
  assert.match(text, /\n# installer\nnpm test\n```\n#### Suite\nFIN/);
  // Le film, relu toutes les douze secondes, garde sa lecture légère.
  const film = await r.ask("GET", `/${M}/thread`);
  assert.doesNotMatch(r.calls.at(-1), /--full/);
  assert.deepEqual([film.messages.length, film.messages.at(-1).text.length], [200, 6000]);
});

test("ce qui manque au compte rendu est écrit dedans", async (t) => {
  const c = { id: "m", author_type: "agent", author_id: A, content: "Bonjour\n```\n# pas fermé", created_at: "2026-12-24T08:00:00Z", resolved_at: "2026-12-24T09:00:00Z" };
  const r = await room(t, { "issue comment list": (args) => (args.includes("--full") ? refuse("unknown flag: --full")() : Array.from({ length: 2000 }, (_, k) => ({ ...c, id: `m${k}` }))) }, { initial: [open()] });
  const { text } = await r.ask("GET", `/${M}/minutes`);
  assert.match(text, /Attention :\*\* Multica ne rend que 2\s000 messages/);
  assert.match(text, /replie les discussions résolues/);
  assert.match(text, /# pas fermé\n```\n/);
});

test("un message renvoyé part avec sa clé ; une CLI qui ne la connaît pas l'envoie sans elle (#269)", async (t) => {
  const again = "0123456789abcdef0123456789abcdef", flag = `--idempotency-key=${again}`;
  const r = await room(t, {}, { initial: [open()] });
  await r.ask("POST", `/${M}/message`, { text: "On reprend", again });
  assert.ok(r.calls.at(-1).endsWith(` ${flag}`), r.calls.at(-1));
  await r.ask("POST", `/${M}/message`, { text: "On reprend", again: "x; rm -rf" });
  assert.doesNotMatch(r.calls.at(-1), /idempotency|rm/);
  const old = await room(t, { "issue comment add": (args) => (args.includes(flag) ? refuse("unknown flag: --idempotency-key")() : {}) }, { initial: [open()] });
  assert.deepEqual((await old.ask("POST", `/${M}/message`, { text: "On reprend", again })).missed, []);
});
