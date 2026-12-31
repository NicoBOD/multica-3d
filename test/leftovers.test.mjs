// Les restes les plus courants : un nom importé, ou défini en tête de fichier, dont plus rien ne se sert.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

/**
 * Lit le code avec l'analyseur que Node porte en lui (rien à installer) : les clés écrites deux fois dans le même objet,
 * et les fonctions qui portent le nom d'un import, donc le cachent. null : cette version de Node ne prête plus son analyseur.
 */
function slips(paths) {
  const script = `
    const { parse } = require("internal/deps/acorn/acorn/dist/acorn"), { full } = require("internal/deps/acorn/acorn-walk/dist/walk"), { readFileSync } = require("fs");
    const twice = [], hidden = [];
    for (const f of JSON.parse(readFileSync(0, "utf8"))) {
      const tree = parse(readFileSync(f, "utf8"), { ecmaVersion: "latest", sourceType: "module", locations: true }), say = (n, name) => f + ":" + n.loc.start.line + " : " + name;
      const imported = new Set(tree.body.flatMap((n) => (n.type === "ImportDeclaration" ? n.specifiers.map((s) => s.local.name) : [])));
      full(tree, (n) => {
        if (n.type === "FunctionDeclaration" && imported.has(n.id?.name)) hidden.push(say(n, n.id.name));
        if (n.type !== "ObjectExpression") return;
        const seen = new Set();
        for (const p of n.properties) {
          if (p.type !== "Property" || p.computed || p.kind !== "init") continue;
          const key = String(p.key.name ?? p.key.value);
          seen.has(key) ? twice.push(say(p, key)) : seen.add(key);
        }
      });
    }
    console.log(JSON.stringify({ twice, hidden }));`;
  try {
    return JSON.parse(execFileSync(process.execPath, ["--expose-internals", "-e", script], { input: JSON.stringify(paths), encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] }));
  } catch {
    return null;
  }
}
test("aucune clé écrite deux fois, aucun import caché par une fonction du même nom (#255)", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "restes-")), sample = join(dir, "a.mjs");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(sample, 'import { keep } from "./b.mjs";\nexport const a = { b: 1, c: { b: 2 }, set: () => keep(1),\n  "b": 3 };\n{ function keep() {} }\n');
  const seen = slips([sample]);
  if (!seen) return t.skip("cette version de Node ne prête plus son analyseur");
  assert.deepEqual(seen, { twice: [`${sample}:3 : b`], hidden: [`${sample}:4 : keep`] });
  assert.deepEqual(slips(files.map(here)), { twice: [], hidden: [] });
});
