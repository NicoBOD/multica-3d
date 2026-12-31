// Les feuilles de style : contrastes, animations, couleurs forcées, tailles.
import test from "node:test";
import assert from "node:assert/strict";
import { SETS, contrast, sheets } from "./couleurs.mjs";

const all = Object.values(sheets).join("\n");

/** [couleur, fonds où elle sert, contraste demandé] : 4,5 pour un texte, 3 pour un contour ou une pastille. */
const PAIRS = [
  ["text", ["bg", "panel", "panel-2", "soft"], 4.5],
  ["muted", ["bg", "panel", "panel-2", "soft"], 4.5],
  ["accent", ["bg", "panel", "panel-2", "soft"], 4.5],
  ["on-accent", ["accent", "accent-hover"], 4.5],
  ["bar-text", ["bar", "bar-2"], 4.5],
  ["bar-muted", ["bar", "bar-2"], 4.5],
  ["bar", ["bar-text", "bar-muted"], 4.5],
  ["working", ["panel", "panel-2", "ok-soft"], 4.5],
  ["bad", ["panel", "panel-2", "bad-soft"], 4.5],
  ["warn", ["panel", "warn-soft"], 4.5],
  ["field", ["bg", "panel", "panel-2", "soft"], 3],
  ["idle", ["bg", "panel", "panel-2", "soft"], 3],
  ["blocked", ["bg", "panel", "panel-2", "soft"], 3],
  ["on-idle", ["idle"], 4.5],
  ["on-bad", ["bad"], 4.5],
  ["tip-text", ["tip-bg"], 4.5],
  ["tip-note", ["tip-bg"], 4.5],
  ["amber", ["panel", "panel-2", "soft"], 3],
  ["panel", ["accent", "field"], 3], // le rond de l'interrupteur
  ["accent", ["bg", "panel"], 3], // le cadre du clavier
  ["st-todo", ["panel", "panel-2", "soft"], 3],
  ["st-live", ["panel", "panel-2", "soft"], 3],
  ["st-review", ["panel", "panel-2", "soft"], 3],
  ["st-blocked", ["panel", "panel-2", "soft"], 3],
  ["st-done", ["panel", "panel-2", "soft"], 3],
];
for (const [name, set] of Object.entries(SETS)) test(`les couleurs se lisent : ${name}`, () => {
  const low = PAIRS.flatMap(([front, backs, min]) => backs.map((back) => [front, back, contrast(set[front], set[back]), min])).filter(([, , got, min]) => got < min);
  assert.deepEqual(low.map(([front, back, got, min]) => `--${front} sur --${back} : ${got.toFixed(2)} au lieu de ${min}`), []);
});

test("les champs et les interrupteurs prennent la couleur de contour prévue pour eux", () => {
  assert.match(sheets["styles.css"], /input, textarea, select \{[^}]*var\(--field\)/);
  assert.match(sheets["styles.css"], /\.switch \{[^}]*background: var\(--field\)/);
});

test("un statut a la même couleur partout : une variable par famille, une seule règle", () => {
  for (const [cls, name] of [["live", "live"], ["warn", "review"], ["bad", "blocked"], ["ok", "done"]]) {
    const rule = all.match(new RegExp(`:is\\(\\.p-dot, \\.tk-dot, \\.x-stack i, \\.x-legend i\\)\\.${cls} \\{ background: (.*?); \\}`));
    assert.equal(rule?.[1], `var(--st-${name})`);
    assert.doesNotMatch(all, new RegExp(`(^|[\\s,}])\\.(p-dot|tk-dot|x-stack|x-legend)[ .]+${cls}\\b`, "m"));
  }
  for (const [name, set] of Object.entries(SETS)) assert.equal(new Set(["live", "done", "review", "blocked", "todo"].map((k) => set[`st-${k}`])).size, 5, name);
});

test("au clavier, le cadre se voit dans les panneaux clairs posés sur la barre sombre", () => {
  const bar = sheets["styles.css"].indexOf(".topbar :focus-visible"), inside = sheets["styles.css"].indexOf(".topbar :is(.settings-pop, .menu) :focus-visible { outline-color: var(--accent); }");
  assert.ok(bar > 0 && inside > bar);
});

test("« moins d'animations » arrête les boucles au lieu de les accélérer", () => {
  const block = sheets["styles.css"].match(/@media \(prefers-reduced-motion: reduce\) \{\s*\*, ::before, ::after \{([^}]*)\}/)[1];
  assert.match(block, /animation-iteration-count: 1 !important/);
  assert.match(all, /animation: [^;}]*\binfinite\b/); // il reste des boucles : la règle sert
});

test("couleurs forcées : l'interrupteur, les pastilles et ce qui est ouvert gardent une forme", () => {
  const block = all.split("@media (forced-colors: active) {")[1];
  assert.match(block, /\.switch \{ border: 1px solid ButtonText/);
  assert.match(block, /\.dot, .*forced-color-adjust: none/);
  assert.match(block, /aria-current.*outline: 3px solid Highlight|outline: 3px solid Highlight/);
});

test("au doigt, aucune règle précise ne garde un bouton sous 40 pixels", () => {
  const low = [];
  for (const [file, css] of Object.entries(sheets)) for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const h = body.match(/(?:^|[;\s])min-height: (\d+)px/);
    if (h && Number(h[1]) >= 20 && Number(h[1]) < 40 && /(button|summary|icon-btn|\.btn)(\[[^\]]*\]|\.[\w-]+)?\s*($|,)/.test(sel.trim())) low.push(`${file} : ${sel.trim()} (${h[1]} px)`);
  }
  assert.deepEqual(low, []);
  assert.match(sheets["home.css"], /@media \(pointer: coarse\) \{\s*:root \{ --tap: 40px; \}/);
});

test("aucun texte sous 12 pixels, 11 pour les compteurs", () => {
  const small = Object.entries(sheets).flatMap(([file, css]) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, sel, body]) => Number(body.match(/font-size: (0\.\d+)rem/)?.[1] ?? 1) < 0.75 && !/count-badge|\.mult/.test(sel)).map(([, sel]) => `${file} : ${sel.trim()}`));
  assert.deepEqual(small, []);
});

test("l'impression montre tout : rien ne reste coupé par un cadre qui défile", () => {
  const print = all.split("@media print {")[1];
  assert.match(print, /\.tk-scroll[^{]*\{[^}]*overflow: visible !important/);
  assert.match(print, /--text: #000 !important/);
});

test("un message bref est centré sans « transform », que son animation remplace", () => {
  assert.doesNotMatch(sheets["styles.css"].match(/^\.toast \{[^}]*\}/m)[0], /transform/);
});

test("une fiche ouverte ne couvre aucun bouton de l'agenda, à toutes les largeurs (#35)", () => {
  const css = sheets["styles.css"];
  assert.match(css, /@container stage \(min-width: 700px\) \{ #stage:has\(\.drawer:not\(\[hidden\]\)\) #agenda \{ right: 458px; \} \}/);
  assert.match(css, /@container stage \(max-width: 699\.98px\) \{\s*#stage:has\(\.drawer:not\(\[hidden\]\)\) #agenda \{ visibility: hidden; \}/);
});
