import { test } from "node:test";
import assert from "node:assert/strict";
import "./three.mjs";
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { if (store.full) throw new Error("plein"); store.set(k, String(v)); }, removeItem: (k) => store.delete(k) };
store.set("painel-facade", "{abîmé");
const prefs = await import("../public/facade-prefs.js"), { directionOf, halves, inksOf, INKS, layout } = await import("../public/sign.js"), { PATHS, svgOf } = await import("../public/logos.js"), { BRAND, wording } = await import("../public/outside.js");
const { COLORS, FACADES, LOGOS, PLAIN_SIGN, cleanFacade, cleanText, facade, isPicture, refuse, setFacade, setSignImage, signImage } = prefs;

test("un réglage abîmé ou inconnu redevient celui d'origine", () => {
  assert.deepEqual(facade(), { normal: "balcons", muslim: "medina", sign: PLAIN_SIGN });
  const odd = cleanFacade({ normal: "kasbah", muslim: "constructor", sign: { text: 12, line: null, logo: "toString", look: [], color: "__proto__", where: "lune" } });
  assert.deepEqual(odd, { normal: "balcons", muslim: "medina", sign: PLAIN_SIGN });
  for (const v of [null, undefined, 3, "x", []]) assert.deepEqual(cleanFacade(v).sign, PLAIN_SIGN);
});

test("changer une partie garde le reste, et chaque mode a sa façade", () => {
  setFacade({ normal: "brique" }), setFacade({ muslim: "andalou" }), setFacade({ sign: { text: "Atelier" } }), setFacade({ sign: { logo: "chat" } });
  assert.deepEqual([facade().normal, facade().muslim, facade().sign.text, facade().sign.logo, facade().sign.look], ["brique", "andalou", "Atelier", "chat", "panneau"]);
  assert.deepEqual(JSON.parse(store.get("painel-facade")), facade());
  store.full = true, assert.equal(setFacade({ normal: "verre" }).normal, "verre", "navigateur plein : le choix vaut quand même"), (store.full = false);
});

test("le texte reste du texte : ni retour à la ligne, ni caractère qui retourne la lecture, ni longueur sans fin", () => {
  assert.equal(cleanText("  Élodie\n& <b>Cie</b>\u202e\u200b ", 40), "Élodie & <b>Cie</b> ");
  assert.equal(cleanText("👩‍💻".repeat(3) + "a".repeat(90), 32).length <= 64, true), assert.equal([...cleanText("é".repeat(90), 32)].length, 32);
  assert.equal(cleanText("مكتب الوكلاء", 32), "مكتب الوكلاء");
});

test("une image n'est gardée que si la page l'a redessinée", () => {
  const good = "data:image/webp;base64,UklGRg==";
  for (const bad of ["https://exemple.org/a.png", "data:image/svg+xml;base64,PHN2Zz4=", 'data:image/png;base64,AA"onerror=', "data:text/html;base64,AAAA", `data:image/png;base64,${"A".repeat(500_000)}`, null]) assert.equal(isPicture(bad), false, String(bad).slice(0, 40)), setSignImage(bad), assert.equal(signImage(), null);
  assert.equal(setSignImage(good), true), assert.equal(signImage(), good), setSignImage(null), assert.equal(store.has("painel-enseigne-image"), false);
  assert.match(refuse({ type: "image/svg+xml", size: 10 }), /PNG/), assert.match(refuse({ type: "image/png", size: 11 * 1024 * 1024 }), /10 Mo/), assert.equal(refuse({ type: "image/jpeg", size: 10 }), null);
});

test("l'enseigne montre tout le texte, dans la largeur permise", () => {
  const measure = (s, bold) => s.length * (bold ? 0.6 : 0.52);
  for (const text of ["A", "Multica 3D", "Atelier des élèves du quartier", "Anticonstitutionnellement", "W".repeat(32)]) for (const line of ["", "Bureau des agents", "x".repeat(44)]) for (const logo of [true, false]) {
    const p = layout({ text, line, logo }, measure, { max: 5.1 }), room = p.width - p.pad * 2 - (logo ? p.mark + 0.04 : 0);
    assert.equal(p.rows.join(" "), text), assert.ok(p.width <= 5.1 && p.width >= 2.6);
    for (const r of p.rows) assert.ok(measure(r, true) * p.size <= room + 1e-9, `${text} déborde`);
    assert.ok(measure(line, false) * p.small <= room + 1e-9), assert.ok(p.rows.length * p.size * 1.06 + p.small * 1.5 <= 1, "tient en hauteur"), assert.ok(p.size > 0.1);
  }
  assert.deepEqual(halves("un deux trois quatre"), ["un deux", "trois quatre"]), assert.deepEqual(halves("seul"), ["seul"]);
});

test("ce qui est écrit : la machine dans le quartier, et rien de personnel sur une photo aux noms masqués", () => {
  const mine = { ...PLAIN_SIGN, text: "Chez Léa", line: "", logo: "image" };
  assert.deepEqual([wording(PLAIN_SIGN).text, wording(PLAIN_SIGN).line], BRAND), assert.deepEqual([wording(mine).text, wording(mine).line], ["Chez Léa", ""]);
  assert.deepEqual([wording(mine, { name: "Studio", count: 1 }).text, wording(mine, { name: "Studio", count: 1 }).line], ["Studio", "1 agent · Chez Léa"]);
  const hidden = wording(mine, { name: "Studio", count: 3, hide: true });
  assert.deepEqual([hidden.text, hidden.line, hidden.logo], [...BRAND, "marque"]);
});

test("chaque logo a un tracé, chaque couleur une palette", () => {
  for (const id of Object.keys(LOGOS)) if (!["aucun", "image"].includes(id)) assert.ok(PATHS[id]?.length > 1, id), assert.ok(!/undefined|NaN/.test(svgOf(id, { ink: "#000", accent: "#111", cut: "#222" })), id);
  for (const id of Object.keys(COLORS)) if (id !== "auto") assert.ok(INKS[id], id);
  for (const id of [...FACADES.normal, ...FACADES.muslim]) assert.ok(inksOf("auto", id).bg);
});

test("sens d'écriture : celui de la première lettre, un mot de l'autre langue n'inverse pas la ligne", () => {
  for (const [text, way] of [["Bureau مكتب 2026", "ltr"], ["مكتب Bureau", "rtl"], ["2026 مكتب", "rtl"], ["« Élodie » مكتب", "ltr"], ["Atelier", "ltr"], ["2026", "ltr"], ["", "ltr"]]) assert.equal(directionOf(text), way, text);
});

test("champs de l'enseigne : pas plus longs que l'enseigne, le reste est compté, et rien n'est redessiné pour rien", async () => {
  const { createFacadePanel } = await import("../public/facade-panel.js"), posed = [], small = {};
  setFacade({ sign: { ...PLAIN_SIGN, text: "Atelier" } });
  const inputs = [{ dataset: { text: "text" }, value: "Atelier" }, { dataset: { text: "line" }, value: "" }];
  const el = { innerHTML: "", querySelector: (q) => (small[q] ??= {}), querySelectorAll: (q) => (q === "[data-text]" ? inputs : []) };
  const panel = createFacadePanel({ office: { setFacade: (c) => (posed.push(c), setFacade(c)) }, say() {} });
  panel.draw(el);
  assert.deepEqual([...el.innerHTML.matchAll(/data-text="(\w+)"[^>]*maxlength="(\d+)"/g)].map((m) => [m[1], +m[2]]), [["text", prefs.TEXT_MAX], ["line", prefs.LINE_MAX]]);
  assert.match(el.innerHTML, />25 restants</);
  inputs[0].value = "  Atelier  du bois", panel.onInput({ target: inputs[0] });
  assert.equal(small["#fa-left-text"].textContent, "14 restants");
  panel.flush(), panel.flush();
  assert.deepEqual(posed, [{ sign: { text: "Atelier du bois" } }], "le champ et l'enseigne disent la même chose : un seul dessin");
});
