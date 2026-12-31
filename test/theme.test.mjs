// Les couleurs de l'interface : clair, sépia, sombre (theme.js, styles.css, login.html).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { contrast, loginCss, sheets, varsOf } from "./couleurs.mjs";

const page = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8"), index = await page("public/index.html"), login = await page("login.html");
const early = (html) => html.match(/<script>\s*\/\/ Couleurs choisies[\s\S]*?<\/script>/)?.[0], css = sheets["styles.css"];

/** Une page réduite à ce que lisent le script du début et theme.js. */
function fakePage({ kept = {}, night = false, blocked = false } = {}) {
  const heard = {}, root = { dataset: {}, style: {} }, media = { matches: night, on: [], addEventListener: (_, f) => media.on.push(f) }, store = { ...kept };
  const box = {
    document: { documentElement: root }, matchMedia: () => media, addEventListener: (k, f) => ((heard[k] ??= []).push(f)),
    localStorage: { getItem: (k) => { if (blocked) throw new Error("interdit"); return store[k] ?? null; }, setItem: (k, v) => { if (blocked) throw new Error("interdit"); store[k] = v; } },
  };
  vm.runInNewContext(early(index).replace(/<\/?script>/g, ""), box);
  return { root, media, store, box, say: (e) => heard[e.type]?.forEach((f) => f(e)) };
}

test("le script du début est le même dans les deux pages, et passe avant les feuilles de style", () => {
  assert.ok(early(index));
  assert.equal(early(index), early(login));
  assert.ok(index.indexOf(early(index)) < index.indexOf('rel="stylesheet"'));
  assert.ok(login.indexOf(early(login)) < login.indexOf("<style>"));
});

test("le choix gardé est posé avant le dessin ; inconnu, absent ou illisible, il vaut « clair »", () => {
  const at = (o) => { const { root } = fakePage(o); return [root.dataset.theme, root.style.colorScheme]; }, k = (v) => ({ kept: { "painel-couleurs": v } });
  assert.deepEqual(at(k("sombre")), ["sombre", "dark"]);
  assert.deepEqual(at(k("sepia")), ["sepia", "light"]);
  for (const o of [{}, k("clair"), k("violet"), { ...k("sombre"), blocked: true }, { night: true }]) assert.deepEqual(at(o), ["clair", "light"]);
});

test("« Comme l'appareil » suit le système, page ouverte", () => {
  const p = fakePage({ kept: { "painel-couleurs": "appareil" }, night: true });
  assert.equal(p.root.dataset.theme, "sombre");
  p.media.matches = false;
  p.media.on.forEach((f) => f());
  assert.equal(p.root.dataset.theme, "clair");
});

test("un choix dans les réglages s'applique aussitôt et se garde ; stockage interdit, il vaut jusqu'à la fermeture", async () => {
  const { COLORS, colorsKept, setColors } = await import("../public/theme.js"), before = {};
  for (const blocked of [false, true]) {
    const p = fakePage({ blocked }), meta = {}, set = { localStorage: p.box.localStorage, document: { ...p.box.document, querySelector: () => meta }, getComputedStyle: () => ({ getPropertyValue: () => ` #${p.root.dataset.theme}` }), dispatchEvent: p.say };
    for (const [k, v] of Object.entries(set)) (before[k] ??= Object.getOwnPropertyDescriptor(globalThis, k)), Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    try {
      setColors("sombre");
      assert.deepEqual([p.root.dataset.theme, colorsKept(), meta.content], ["sombre", "sombre", "#sombre"]);
      p.media.on.forEach((f) => f());
      assert.equal(p.root.dataset.theme, "sombre");
    } finally {
      for (const [k, d] of Object.entries(before)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k];
    }
  }
  assert.deepEqual(COLORS.map(([k]) => k), ["clair", "sepia", "sombre", "appareil"]);
});

test("chaque jeu définit les mêmes variables", () => {
  const names = (s) => Object.keys(varsOf(css, s) ?? {}).sort(), ref = names(':root[data-theme="sombre"]'), known = new Set(names(":root"));
  assert.ok(ref.length > 30);
  for (const s of [':root[data-theme="sombre"][data-world="islam"]', ':root[data-theme="sepia"]', ':root[data-theme="sepia"][data-world="islam"]']) assert.deepEqual(names(s), ref, s);
  assert.deepEqual(ref.filter((k) => !known.has(k)), [], "une variable des jeux n’existe pas en clair");
  assert.deepEqual(names(':root[data-world="islam"]').filter((k) => !ref.includes(k)), [], "une variable du mode muslim manque aux autres jeux");
});

test("la page de connexion reprend les jeux « muslim », et ses couleurs se lisent", () => {
  for (const [c, s] of [["clair", ":root"], ["sombre", ':root[data-theme="sombre"]'], ["sepia", ':root[data-theme="sepia"]']]) {
    const mine = varsOf(loginCss, s), main = { ...varsOf(css, ':root[data-world="islam"]'), ...(c !== "clair" && varsOf(css, `:root[data-theme="${c}"][data-world="islam"]`)) };
    for (const [k, v] of Object.entries(mine)) if (k !== "input") assert.equal(v, main[k], `${c} --${k}`);
    for (const [a, b, min] of [["text", "bg", 4.5], ["text", "panel", 4.5], ["text", "input", 4.5], ["muted", "panel", 4.5], ["bad", "panel", 4.5], ["on-accent", "accent", 4.5], ["on-accent", "accent-hover", 4.5], ["field", "input", 3], ["accent", "panel", 3]]) assert.ok(contrast(mine[a], mine[b]) >= min, `${c} : --${a} sur --${b}`);
  }
  assert.doesNotMatch(loginCss.replace(/:root[^{]*\{[^}]*\}/g, ""), /#[0-9a-f]{3,8}\b/i);
});

test("aucune nouvelle couleur écrite en dur : elle ne suivrait pas le choix", () => {
  // Jaunes d'alerte, visionneuse, photo, jardin, frise, papier des petites scènes, ombres et masques : les mêmes dans tous les jeux.
  const ok = /count-badge\.urgent|\.td-rest|\.parcel-tag|\.scene-say|#ask-btn|\.ask-bar|\.photographing|\.flash|#garden|\.brand img|\.topbar::after|::backdrop|\.tk-view|\.tk-face|\.md-img img|\.tk-file img/;
  const loose = [];
  for (const [file, text] of Object.entries(sheets)) for (const [, sel, body] of text.replace(/@media print \{[\s\S]*$/, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/:root/.test(sel) || ok.test(sel)) continue;
    const rest = body.replace(/(box-shadow|mask|mask-image|-webkit-mask-image): [^;]*;?/g, "");
    if (/#[0-9a-f]{3,8}\b|\b(rgb|hsl)a?\(/i.test(rest)) loose.push(`${file} : ${sel.trim()}`);
  }
  assert.deepEqual(loose, []);
});

test("changer de couleurs ne touche pas à la scène 3D", async () => {
  assert.doesNotMatch(await page("public/theme.js"), /office|three|reload/);
});
