// Les restes les plus courants : un nom importé, ou défini en tête de fichier, dont plus rien ne se sert.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const files = ["", "public/", "scripts/", "test/"].flatMap((dir) => readdirSync(here(dir)).filter((f) => /\.m?js$/.test(f)).map((f) => dir + f));
const code = new Map(files.map((f) => [f, readFileSync(here(f), "utf8").replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, "")]));
const all = [...code.values(), readFileSync(here("public/index.html"), "utf8")].join("\n");
const times = (name, text) => text.split(new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`)).length - 1;

test("aucun nom importé pour rien (#255)", () => {
  const idle = [];
  for (const [f, text] of code) for (const [, list] of text.matchAll(/^import ([^"']+?) from ["']/gm)) {
    for (const part of list.replace(/[{}]/g, ",").split(",").map((s) => s.trim()).filter(Boolean)) {
      const name = part.split(/\s+as\s+/).at(-1);
      if (times(name, text) < 2) idle.push(`${f} : ${name}`);
    }
  }
  assert.deepEqual(idle, []);
});

test("aucune fonction ni constante de tête de fichier que rien n'utilise (#255)", () => {
  const idle = [];
  for (const [f, text] of code) for (const [, out, name] of text.matchAll(/^(export )?(?:async )?(?:function\*? |class |const |let )([\w$]+)/gm)) {
    if (times(name, out ? all : text) < 2) idle.push(`${f} : ${name}`);
  }
  assert.deepEqual(idle, []);
});
