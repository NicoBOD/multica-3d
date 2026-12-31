import assert from "node:assert/strict";
import test from "node:test";
import { createFind, flat } from "../find.mjs";
import { arrange, finder, fold, mark, score } from "../public/find.js";

const ID = "c0000000-0000-4000-8000-000000000204";
function world(answers = {}) {
  const calls = [];
  const multica = async (args) => {
    calls.push(args);
    const a = answers[args.slice(0, 2).join(" ")] ?? { issues: [], docs: [] };
    if (a instanceof Error) throw a;
    return a;
  };
  const find = createFind({ multica, clean: (t) => String(t).replace("SECRET", "[secret]") });
  const get = async (path) => {
    let out;
    await find.handle({ method: "GET" }, {}, path.split("?")[0], new URL(path, "http://x"), { send: (_r, status, body) => (out = { status, body }) });
    return out;
  };
  return { calls, get };
}

test("recherche : tickets, documents et projets en une fois, avec l'extrait du commentaire trouvé", async () => {
  const w = world({
    "issue search": { issues: [{ id: ID, identifier: "DEMO-105", title: "Doublons", status: "done", match_source: "comment", matched_comment_snippet: "**[@Zoé](mention://agent/1)** : le SECRET\nest prêt" }] },
    "doc search": { docs: [{ id: ID, title: "Guide", matched_snippet: "## Le plan\n- un" }] },
    "project list": [{ id: ID, title: "Été 2027" }, { id: ID, title: "Autre" }],
  });
  const { body } = await w.get("/api/find?q=ete");
  assert.deepEqual(body.issues[0], { id: ID, key: "DEMO-105", title: "Doublons", status: "done", where: "comment", found: "@Zoé : le [secret] est prêt" });
  assert.equal(body.docs[0].found, "Le plan un");
  assert.deepEqual(body.projects.map((p) => p.title), ["Été 2027"]);
  assert.deepEqual(w.calls.find((c) => c[0] === "issue"), ["issue", "search", "--limit=12", "--include-closed", "--", "ete"]);
  await w.get("/api/find?q=ete");
  assert.equal(w.calls.length, 3, "la même recherche ne repart pas");
});

test("recherche : un texte qui ressemble à une option reste un texte, et les demandes invalides s'arrêtent là", async () => {
  const w = world();
  await w.get("/api/find?q=--output");
  assert.deepEqual(w.calls.find((c) => c[0] === "issue").slice(-2), ["--", "--output"]);
  await assert.rejects(w.get("/api/find?q=a"), { status: 400 });
  await assert.rejects(w.get("/api/find/names?issues=../x"), { status: 400 });
  await assert.rejects(w.get(`/api/find/names?docs=${Array.from({ length: 13 }, (_, i) => ID.slice(0, -2) + (10 + i)).join(",")}`), { status: 400 });
});

test("recherche : une panne partielle se dit et n'est pas gardée, une panne totale est une erreur", async () => {
  const part = world({ "doc search": new Error("panne") });
  assert.deepEqual((await part.get("/api/find?q=plan")).body.missing, ["docs"]);
  await new Promise((r) => setTimeout(r));
  await part.get("/api/find?q=plan");
  assert.equal(part.calls.filter((c) => c[0] === "issue").length, 2);
  const none = new Error("panne");
  await assert.rejects(world({ "issue search": none, "doc search": none, "project list": none }).get("/api/find?q=plan"), /panne/);
});

test("titres des derniers ouverts : une panne se dit, elle ne passe pas pour « supprimé » (#251)", async () => {
  const names = async (answers) => (await world(answers).get(`/api/find/names?issues=${ID}&docs=${ID}&projects=${ID}`)).body, gone = Object.assign(new Error("exit 1"), { cmd: "multica", stderr: "Error: issue not found" });
  assert.deepEqual((await names({ "issue get": new Error("délai dépassé"), "doc list": new Error("panne"), "project list": [] })).missing.sort(), ["docs", "issues"]);
  assert.deepEqual((await names({ "issue get": gone, "doc list": [], "project list": [] })).missing, []);
});

test("extrait sur une ligne, sans mise en forme", () => {
  assert.equal(flat("# Titre\n\n1. *Un* `code` et snake_case_ici, 2 * 3"), "Titre 1. Un code et snake_case_ici, 2 * 3");
});

test("liste : accents ignorés, mots surlignés sans casser le HTML", () => {
  assert.equal(fold("Été ÇA"), "ete ca");
  assert.equal(mark("<b>Été</b> été", "ete"), "&lt;b&gt;<mark>Été</mark>&lt;/b&gt; <mark>été</mark>");
  assert.equal(mark("a.b", "."), "a<mark>.</mark>b");
  const [a, b, c] = ["Auditeur SEO", "Revoir l’audit", "Préauditer"].map((label) => score({ label, type: "Agent" }, "audit"));
  assert.ok(a > b && b > c && c > 0);
  assert.equal(score({ label: "Rien", type: "Agent" }, "audit"), 0);
  assert.equal(score({ key: "DEMO-105", label: "x", type: "Ticket" }, "demo-105"), 5);
});

test("liste : les résultats de Multica ne déplacent pas les premières lignes, et rien n'est en double", () => {
  const office = Array.from({ length: 9 }, (_, i) => ({ type: "Action", label: `Plan ${i}` }));
  const remote = [{ ref: { kind: "issue", id: "1" }, label: "Sans le mot", type: "Ticket" }, { ref: { kind: "issue", id: "2" }, label: "Plan B", type: "Ticket" }];
  const before = arrange({ q: "plan", office, remote: [] }), after = arrange({ q: "plan", office, remote });
  assert.deepEqual(after.slice(0, 6).map((x) => x.label), before.slice(0, 6).map((x) => x.label));
  assert.deepEqual(after.slice(6, 8).map((x) => x.label), ["Sans le mot", "Plan B"]);
  assert.equal(after.length, 11);
  const recent = [{ ref: { kind: "issue", id: "2" }, label: "Plan B", type: "Ticket" }];
  assert.equal(arrange({ q: "plan", office, recent, remote }).filter((x) => x.ref?.id === "2").length, 1);
  assert.equal(arrange({ q: "", office, recent })[0].group, "Ouverts récemment");
});

test("derniers ouverts : le plus récent devant, le titre gardé, ce qui n'existe plus s'en va", async () => {
  const m = new Map();
  globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const { forget, named, opened, openedPlace, recents } = await import("../public/recent.js");
  opened({ kind: "issue", id: "DEMO-105" });
  opened({ kind: "issue", id: ID, key: "DEMO-105", title: "Doublons" });
  openedPlace(`documents/${ID}/texte`);
  openedPlace("documents");
  openedPlace("statuts/ouvert");
  assert.deepEqual(recents().map((r) => [r.kind, r.title]), [["doc", undefined], ["issue", "Doublons"]]);
  opened({ kind: "issue", id: ID });
  assert.equal(recents()[0].title, "Doublons");
  named({ missing: ["docs"] }, [{ kind: "doc", id: ID }]);
  assert.equal(recents().length, 2, "Multica n'a pas répondu : rien ne quitte la liste");
  named({}, [{ kind: "doc", id: ID }]);
  assert.deepEqual(recents().map((r) => r.kind), ["issue"]);
  opened({ kind: "issue", id: '"><script>' });
  assert.equal(recents().length, 1);
  forget();
  assert.deepEqual(recents(), []);
  m.set("painel-recents", "{cassé");
  assert.deepEqual(recents(), []);
  delete globalThis.localStorage;
});

test("une seule recherche pour toutes les listes : sans accent, tous les mots, dans n'importe quel ordre (#298)", () => {
  assert.equal(finder(" meteo  Resume ")("Résumé de la météo"), true);
  assert.equal(finder("résumé")("Resume"), true);
  assert.equal(finder("resume plage")("Résumé de la météo"), false);
  assert.equal(finder("")(null), true);
  assert.equal(finder(undefined)("x"), true);
});
