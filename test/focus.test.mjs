import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { holdFocus } from "../public/keep-focus.js";

/** Un document de poche : seul un élément visible peut prendre la main. */
function page() {
  const doc = { body: {}, activeElement: null, found: {}, querySelector: (s) => doc.found[s] ?? null };
  const el = (o = {}) => ({ isConnected: true, seen: true, dataset: {}, focus() { if (this.seen && this.isConnected) doc.activeElement = this; }, ...o });
  return { doc, el };
}
globalThis.CSS ??= { escape: String };

test("main au clavier : elle revient au bouton d'avant, à son remplaçant, ou à la page affichée (#33)", () => {
  const { doc, el } = page(), opener = el({ dataset: { photo: "" } }), again = el(), tab = el();
  doc.activeElement = opener;
  const back = holdFocus(doc);
  doc.activeElement = doc.body, back();
  assert.equal(doc.activeElement, opener);
  opener.isConnected = false, doc.found['[data-photo=""]'] = again;
  doc.activeElement = doc.body, back();
  assert.equal(doc.activeElement, again, "la liste s'est redessinée");
  again.seen = false, doc.found['#views [aria-current="page"]'] = tab;
  doc.activeElement = doc.body, back();
  assert.equal(doc.activeElement, tab, "on a changé d'écran : le bouton n'est plus visible");
  doc.activeElement = doc.body;
  holdFocus(doc)();
  assert.equal(doc.activeElement, doc.body, "personne ne l'avait");
});

test("main au clavier : le même agent dans deux listes, elle revient à celle d'où l'on vient", () => {
  const { doc, el } = page(), side = el({ seen: false }), row = el(), opener = el({ dataset: { at: "a1" }, closest: () => ({ id: "grid2d" }) });
  doc.activeElement = opener;
  const back = holdFocus(doc);
  opener.isConnected = false, Object.assign(doc.found, { '[data-at="a1"]': side, '#grid2d [data-at="a1"]': row });
  doc.activeElement = doc.body, back();
  assert.equal(doc.activeElement, row);
});

test("main au clavier : chaque panneau plein écran la retient et la rend (#33)", async () => {
  for (const f of ["photo.js", "replay.js", "film.js", "chat.js"]) {
    const text = await readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
    assert.match(text, /back = holdFocus\(\)/, f);
    assert.match(text, /if \(inside\) back/, f);
  }
});
