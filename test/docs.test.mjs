import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url)), read = (p) => readFileSync(here(p), "utf8");
const MODULES = readdirSync(here("")).filter((f) => f.endsWith(".mjs"));

test("chaque module du serveur a son rôle dans docs/architecture.md, et chaque réglage lu sa ligne dans docs/configuration.md (#244)", () => {
  const roles = read("docs/architecture.md"), settings = read("docs/configuration.md");
  const families = [...roles.matchAll(/`([\w-]+)\*\.mjs`/g)].map((m) => m[1]);
  assert.deepEqual(MODULES.filter((f) => !roles.includes(`\`${f}\``) && !families.some((k) => f.startsWith(k))), []);
  const asked = new Set(MODULES.flatMap((f) => [...read(f).matchAll(/\benv\.([A-Z][A-Z_]+)|"([A-Z]+_FILE)"/g)].map((m) => m[1] ?? m[2])));
  assert.ok(asked.size > 40);
  for (const system of ["DISPLAY", "WAYLAND_DISPLAY", "XDG_CURRENT_DESKTOP"]) asked.delete(system);
  assert.deepEqual([...asked].filter((v) => !settings.includes(v)), []);
});

test("les liens d'une page de documentation à l'autre mènent quelque part", () => {
  const pages = ["README.md", "CONTRIBUTING.md", "SECURITY.md", ...readdirSync(here("docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];
  const slug = (t) => t.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-"), titles = (p) => [...read(p).matchAll(/^#+ (.+)$/gm)].map((m) => slug(m[1]));
  const lost = [];
  for (const p of pages) for (const [, to] of read(p).matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
    const [file, anchor] = decodeURIComponent(to).split("#"), path = file ? new URL(file, new URL(p, "file:///")).pathname.slice(1) : p;
    if (!existsSync(here(decodeURIComponent(path))) || (anchor && !titles(decodeURIComponent(path)).includes(anchor))) lost.push(`${p} : ${to}`);
  }
  assert.deepEqual(lost, []);
});
