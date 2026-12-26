import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createDismiss } from "../public/dismiss.js";

/** Une page de poche : chaque cible connaît les sélecteurs de ses parents. */
function page(names) {
  let heard, options;
  const open = new Set(), menus = names.map(([name, inside]) => ({ inside, isOpen: () => open.has(name), close: () => open.delete(name) }));
  createDismiss(menus, { addEventListener: (type, run, o) => (assert.equal(type, "pointerdown"), (heard = run), (options = o)) });
  const press = (...parents) => heard({ target: { closest: (list) => list.split(", ").find((s) => parents.includes(s)) ?? null } });
  return { open, press, options };
}
const MENUS = [["todo", "#todo, #todo-btn, #issue-detail"], ["feed", "#feed, #feed-btn"], ["settings", ".settings"]];

test("menus : un appui sur la carte ferme tout de suite le menu ouvert", () => {
  for (const [name] of MENUS) {
    const { open, press, options } = page(MENUS);
    assert.equal(options.capture, true, "avant que la carte ne prenne l'appui");
    open.add(name), press("canvas");
    assert.equal(open.size, 0, name);
  }
});

test("menus : un appui dedans, sur son bouton, un message ou une fenêtre le laisse ouvert", () => {
  const { open, press } = page(MENUS);
  open.add("todo");
  for (const on of ["#todo", "#todo-btn", "#issue-detail", ".toast", "dialog"]) press(on), assert.ok(open.has("todo"), on);
});

test("menus : le bouton du voisin ferme celui qui était ouvert", () => {
  const { open, press } = page(MENUS);
  open.add("settings"), press("#feed-btn");
  assert.equal(open.size, 0);
});

test("réglages : le menu ne dépasse jamais l'écran, il défile", async () => {
  const css = await readFile(new URL("../public/styles.css", import.meta.url), "utf8"), rule = css.match(/\n\.settings-pop \{([^}]*)\}/)[1];
  assert.match(rule, /max-height: calc\(100dvh - \d+px\)/);
  assert.match(rule, /overflow-y: auto/);
});
