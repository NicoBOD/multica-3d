import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { cleanName, createCatNames } from "../cat-names.mjs";

const ask = async (cats, body, { may = () => true, method = "POST", headers = { "x-painel": "1" } } = {}) => {
  const req = Object.assign(Readable.from([typeof body === "string" ? body : JSON.stringify(body)]), { method, headers }), out = {};
  const res = { writeHead: (s) => (out.status = s), end: (b) => (out.body = JSON.parse(b)) };
  out.done = await cats.handle(req, res, "/api/cats", may);
  return out;
};

test("un nom de chat est court, propre et sur une ligne", () => {
  assert.equal(cleanName("  Moka \n le   chat "), "Moka le chat");
  assert.equal(cleanName("<b>Zitoun</b>").includes("<"), false);
  assert.equal([...cleanName("é".repeat(60))].length, 20);
  assert.equal(cleanName(" \u200b "), "");
});

test("les noms survivent à un redémarrage ; un nom vide efface", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "chats-")), "cats.json");
  let told = 0;
  const cats = createCatNames({ file, onChange: () => told++ });
  await cats.load();
  assert.equal(cats.set("bureau:sede", "Moka")[0], 200);
  cats.set("rue:3:true", "Nejma");
  cats.set("rue:3:true", "");
  await cats.saved();
  assert.equal(told, 3);
  const again = createCatNames({ file });
  await again.load();
  assert.deepEqual(again.all(), { "bureau:sede": "Moka" });
  assert.equal(cats.set("chien:1", "Rex")[0], 400);
  assert.equal(cats.set({}, "Rex")[0], 400);
});

test("écrire demande le droit de le faire ; lire, non", async () => {
  const cats = createCatNames({ initial: { "bureau:sede": "Moka" } });
  assert.deepEqual((await ask(cats, "", { method: "GET", headers: {}, may: () => false })).body, { names: { "bureau:sede": "Moka" } });
  assert.equal((await ask(cats, { id: "bureau:sede", name: "Autre" }, { may: () => false })).status, 401);
  assert.equal((await ask(cats, { id: "bureau:sede", name: "Autre" }, { headers: {} })).status, 403, "formulaire venu d'un autre site");
  assert.equal((await ask(cats, "{")).status, 400);
  assert.equal(cats.all()["bureau:sede"], "Moka");
  assert.equal((await ask(cats, { id: "bureau:sede", name: "Autre" })).body.name, "Autre");
});

test("fiche du chat : le nom enregistré ne ferme pas la fiche d'un autre chat, ouverte entre-temps", async () => {
  const was = [globalThis.document, globalThis.fetch], heard = {}, names = {}, closed = [];
  const el = { hidden: false, style: {}, elements: { name: { value: "Moka" } }, setAttribute() {}, addEventListener: (t, f) => (heard[t] = f), getBoundingClientRect: () => ({ width: 10, height: 10 }) };
  Object.assign(globalThis, { document: { createElement: () => el, body: { appendChild() {} }, addEventListener() {} }, innerWidth: 800, innerHeight: 600 });
  try {
    await import("./three.mjs");
    const { createCatCard } = await import("../public/cat-card.js");
    const card = createCatCard({ getName: (id) => names[id], names: () => names, muslim: () => false, pet() {}, onChoose: (id) => id ?? closed.push(1), mayWrite: () => true, login() {}, toast() {} });
    let answer;
    globalThis.fetch = () => new Promise((ok) => (answer = () => ok(new Response(JSON.stringify({ name: "Moka" }), { headers: { "content-type": "application/json" } }))));
    const save = () => heard.submit({ preventDefault() {} });
    card.show("a", 1, 1);
    let done = save();
    card.show("b", 1, 1), answer(), await done;
    assert.deepEqual([card.open, names.a, closed.length], [true, "Moka", 0], "la fiche de l'autre chat reste ouverte");
    done = save(), answer(), await done;
    assert.equal(card.open, false);
  } finally {
    [globalThis.document, globalThis.fetch] = was;
  }
});
