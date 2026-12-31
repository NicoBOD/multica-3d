import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import "./three.mjs";

const dir = new URL("../public/", import.meta.url), read = (f) => readFile(new URL(f, dir), "utf8");

test("stockage interdit par le navigateur : rien ne casse, le choix vaut pour cette page (#210)", async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "localStorage"), tab = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  for (const name of ["localStorage", "sessionStorage"]) Object.defineProperty(globalThis, name, { configurable: true, get() { throw new DOMException("refusé", "SecurityError"); } });
  try {
    const { drop, keep, kept, keptKeys } = await import("../public/kept.js");
    assert.deepEqual([kept("x"), keep("x", "1"), kept("x"), keptKeys()], [null, false, "1", null]);
    drop("x");
    assert.equal(kept("x"), null);
    // Tout ce qui lit un réglage dès son chargement.
    for (const f of ["faces", "chatter", "weather", "muslim", "drafts", "health", "season", "sounds", "visits", "wardrobe", "rites", "facade-prefs", "interior", "layouts", "me"]) await import(`../public/${f}.js`);
    const { isMuslim, setMuslim } = await import("../public/muslim.js");
    setMuslim(true);
    assert.equal(isMuslim(), true);
    setMuslim(false);
  } finally {
    for (const [name, d] of [["localStorage", was], ["sessionStorage", tab]]) d ? Object.defineProperty(globalThis, name, d) : delete globalThis[name];
  }
});

test("un seul fichier touche au stockage du navigateur (#210)", async () => {
  for (const f of (await readdir(dir)).filter((x) => x.endsWith(".js") && x !== "kept.js")) assert.doesNotMatch(await read(f), /localStorage/, `${f} : passer par kept et keep`);
});
