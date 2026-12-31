// Décor « Sans décor », dans le faux navigateur : léger, mais à l'heure.
import assert from "node:assert/strict";
import test from "node:test";
import { open } from "../scripts/banc.mjs";
import { step } from "../scripts/faux-navigateur.mjs";

const asked = [];
const { scene, run, settle } = await open({ quality: "eco", prepare() {
  localStorage.setItem("painel-tema", "minimal");
  const get = globalThis.fetch;
  globalThis.fetch = (r) => (asked.push(String(r.url ?? r)), get(r));
} }), town = () => asked.filter((u) => /city\/building/.test(u)).length;

test("« Sans décor » : l'heure de la scène avance, lampes comprises", () => {
  scene.setHour(null), run(5);
  assert.equal(scene.ears().night, 0, "midi");
  step(10 * 3600_000), run(30);
  assert.ok(scene.ears().night > 0.9, `22 h : ${scene.ears().night}`);
  step(14 * 3600_000), run(30);
  assert.equal(scene.ears().night, 0, "midi, le lendemain");
});

test("« Sans décor » : la ville n'est téléchargée que quand on la montre", async () => {
  await settle();
  assert.equal(town(), 0);
  scene.setTheme("premium"), await settle();
  assert.equal(town(), 19);
  scene.setTheme("minimal"), scene.setTheme("classico"), await settle();
  assert.equal(town(), 19, "une seule fois");
});
