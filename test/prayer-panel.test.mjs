// Le panneau des heures de prière, sans navigateur : l'annonce, l'appel sonore, et ce qui est écrit.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./three.mjs";

/** Un élément de poche : il retient ce qu'on y écrit, et rend toujours le même enfant pour un même sélecteur. */
function node() {
  const kids = new Map(), heard = {};
  return {
    dataset: {}, hidden: false, innerHTML: "", title: "", classList: { toggle() {} },
    addEventListener: (t, f) => (heard[t] ??= []).push(f),
    fire: (t, e) => heard[t].forEach((f) => f(e)),
    querySelector: (s) => kids.get(s) ?? (kids.set(s, node()), kids.get(s)),
    contains: () => false, setAttribute() {}, focus() {},
  };
}
const kept = new Map(), ticks = [], files = { appel: null };
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
Object.assign(globalThis, { document: { ...node(), body: node(), activeElement: null, createElement: node }, addEventListener() {}, dispatchEvent() {}, CustomEvent: class {} });
/** Une base de poche, pour l'enregistrement choisi. */
globalThis.indexedDB = {
  open() {
    const ask = (result) => { const r = { result }; return queueMicrotask(() => r.onsuccess()), r; };
    return ask({ close() {}, transaction: () => ({ objectStore: () => ({ get: (k) => ask(files[k]), count: (k) => ask(files[k] ? 1 : 0) }) }) });
  },
};
/** Le son du navigateur : free = la page a reçu un clic. */
const sound = { free: true, outs: [], notes: [] };
const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
const part = () => ({ gain: param(), frequency: param(), connect: (x) => x, start() {}, stop() {} });
globalThis.AudioContext = class {
  constructor() { (this.state = "suspended"), (this.currentTime = 0), sound.outs.push(this); }
  resume() { return sound.free ? ((this.state = "running"), Promise.resolve()) : new Promise(() => {}); }
  async close() { this.state = "closed"; }
  createGain = part;
  createBiquadFilter = part;
  createOscillator() { const o = part(); return sound.notes.push(o), o; }
};
const urls = new Set();
URL.createObjectURL = () => { const u = `blob:${urls.size}-${Math.random()}`; return urls.add(u), u; };
URL.revokeObjectURL = (u) => urls.delete(u);

const { createCall, createPrayerPanel } = await import("../public/prayer-panel.js");
const { placeNamed, prayerTimes } = await import("../public/prayer.js");
const { createRites } = await import("../public/rites.js");
const paris = placeNamed("Paris"), asr = prayerTimes({ y: 2026, m: 12, d: 29 }, paris).asr;
const settle = () => new Promise((r) => setTimeout(r, 20));

const trueNow = Date.now;
let now = asr - 5000;
/** Un panneau ouvert à l'instant `now`. Aucune scène 3D ici : office n'a que le rythme des prières. */
function panel() {
  const el = node(), said = [], every = globalThis.setInterval;
  Date.now = () => now;
  globalThis.setInterval = (f, ms) => (ms === 1000 && ticks.push(f), 0);
  const api = createPrayerPanel(el, { office: { rites: createRites({ clock: () => now }), refreshRites() {} }, onShow() {}, toast: (text, ok, opt = {}) => { const t = { text, ms: opt.ms, ...opt.action, closed: false }; return said.push(t), () => (t.closed = true); } });
  globalThis.setInterval = every;
  const tick = ticks.pop();
  return { api, el, said, box: el.querySelector(".pr-panel"), pill: el.querySelector(".pr-pill"), async at(t) { now = t, tick(), await settle(); } };
}
test.afterEach(() => { (Date.now = trueNow), kept.clear(), (sound.free = true), (sound.outs.length = sound.notes.length = 0), (files.appel = null); });

test("l'heure est annoncée par l'horloge du panneau, sans la 3D, une seule fois, même avec du retard", async () => {
  now = asr - 5000;
  const a = panel(), b = panel();
  await a.at(asr - 1000);
  assert.equal(a.said.length, 0);
  await a.at(asr + 61_000); // un onglet caché n'est parfois réveillé qu'une fois par minute
  assert.deepEqual(a.said.map((t) => t.text), ["C’est l’heure : Asr."]);
  await b.at(asr + 62_000), await a.at(asr + 63_000);
  assert.equal(a.said.length + b.said.length, 1);
  assert.equal(sound.outs.length, 0, "appel coupé : aucun son");
  const late = panel();
  kept.clear(), await late.at(asr + 5 * 60_000);
  assert.equal(late.said.length, 0, "trop tard pour dire « c'est l'heure »");
  const hidden = panel();
  hidden.api.setVisible(false), await hidden.at(asr + 1000);
  assert.equal(hidden.said.length, 0, "rien hors du mode muslim");
});

test("deux onglets : celui que l'on regarde annonce et sonne ; caché et seul, le message attend le retour", async () => {
  now = asr - 5000, kept.set("painel-priere-appel", "oui");
  const a = panel(), b = panel(), from = async (p, hidden, t) => { document.hidden = hidden, await p.at(t), (document.hidden = false); };
  await from(a, true, asr + 200), await from(b, false, asr + 900), await from(a, true, asr + 5000);
  assert.deepEqual([a.said.length, b.said.map((t) => t.label), sound.outs.length], [0, ["Arrêter l’appel"], 1]);
  b.said[0].run(), kept.clear();
  await from(a, true, asr + 40_000);
  assert.ok(a.said[0].ms > 5 * 60_000, "le message reste jusqu'à la fin des ablutions");
});

test("deux onglets réveillés au même instant : un seul sonne", async () => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let last = Promise.resolve(), waited = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks: { request: (name, f) => (waited++, (last = last.then(f))) } } });
  try {
    now = asr - 5000, kept.set("painel-priere-appel", "oui");
    const a = panel(), b = panel();
    await Promise.all([a.at(asr + 1000), b.at(asr + 1000)]);
    assert.deepEqual([a.said.length + b.said.length, sound.outs.length], [1, 1]);
    await a.at(asr + 9000), await b.at(asr + 9000);
    assert.ok(waited >= 1 && waited <= 2, "une fois l'heure dite, plus rien n'est demandé");
  } finally {
    was ? Object.defineProperty(globalThis, "navigator", was) : delete globalThis.navigator;
  }
});

test("Ramadan : l'annonce est faite à la rupture du jeûne, pas une seconde fois aux ablutions", async () => {
  for (const [day, name] of [[{ y: 2027, m: 2, d: 7 }, "veille"], [{ y: 2027, m: 2, d: 20 }, "milieu"], [{ y: 2027, m: 3, d: 8 }, "dernier soir"]]) {
    const { maghrib } = prayerTimes(day, paris);
    now = maghrib - 5000, kept.clear();
    const p = panel();
    for (let t = maghrib - 2000; t < maghrib + 20 * 60_000; t += 30_000) now = t, await p.at(t);
    assert.deepEqual(p.said.map((t) => t.text), ["C’est l’heure : Maghrib."], name);
  }
});

test("l'appel s'arrête depuis l'annonce, et l'annonce part avec lui", async () => {
  now = asr - 5000, kept.set("painel-priere-appel", "oui");
  const p = panel();
  await p.at(asr + 1000);
  assert.deepEqual([p.said[0].label, sound.outs[0].state], ["Arrêter l’appel", "running"]);
  p.said[0].run(), await settle();
  assert.deepEqual([sound.outs[0].state, p.said[0].closed], ["closed", true]);
});

test("son refusé par le navigateur : la page le dit, propose de l'écouter, et laisse sonner un autre onglet", async () => {
  now = asr - 5000, kept.set("painel-priere-appel", "oui"), (sound.free = false);
  const a = panel(), b = panel();
  await a.at(asr + 1000), await new Promise((r) => setTimeout(r, 900));
  assert.deepEqual([a.said[0].text, a.said[0].label, sound.outs[0].state], ["C’est l’heure : Asr. Le son attend un clic.", "Écouter l’appel", "closed"]);
  sound.free = true, await b.at(asr + 3000);
  assert.deepEqual([b.said[0].label, sound.outs[1].state], ["Arrêter l’appel", "running"]);
  await a.at(asr + 4000);
  assert.equal(sound.outs.length, 2, "un seul onglet sonne");
  a.said[0].run(), await settle();
  assert.equal(a.said.at(-1).label, "Arrêter l’appel");
});

test("appel : deux lancements rapprochés n'en laissent qu'un, et la sortie audio se ferme à la fin", async () => {
  const seen = [], call = createCall({ onChange: () => seen.push(call.playing) });
  assert.deepEqual(await Promise.all([call.play(), call.play()]), ["stopped", "playing"]);
  assert.deepEqual(sound.outs.map((c) => c.state), ["running"]);
  for (const o of sound.notes) o.onended?.();
  assert.deepEqual([sound.outs[0].state, call.playing, seen], ["closed", false, [true, false]]);
});

test("enregistrement : son adresse est rendue à la fin, et la flûte le remplace s'il est illisible", async () => {
  files.appel = {};
  let fail = null, last = null;
  globalThis.Audio = class { constructor() { last = this; } async play() { if (fail) throw Object.assign(new Error(), { name: fail }); } pause() {} };
  const call = createCall();
  assert.equal(await call.play(), "playing");
  assert.equal(urls.size, 1);
  last.onended();
  assert.deepEqual([urls.size, call.playing], [0, false]);
  fail = "NotSupportedError", assert.equal(await call.play(), "flute"), assert.equal(sound.outs.length, 1), call.stop();
  fail = "NotAllowedError", assert.equal(await call.play(), "blocked"), assert.equal(sound.outs.length, 1, "un son refusé n'est pas un fichier illisible");
  assert.deepEqual([urls.size, call.playing], [0, false]);
});

test("panneau : la prière en cours et la prochaine sont écrites, et la date du jour reste sous la fête", async () => {
  now = asr + 1000;
  const p = panel();
  p.pill.fire("click");
  assert.match(p.box.innerHTML, /<li class="current" aria-current="true">.*?Asr<small>En cours<\/small>/);
  await p.at(asr + 40 * 60_000);
  assert.match(p.box.innerHTML, /<li class="next">.*?Maghrib<small>Prochaine<\/small>/);
  await p.at(Date.UTC(2027, 1, 20, 10));
  assert.match(p.box.innerHTML, /<h2>13 ramadan 1448<\/h2><p>Ramadan moubarak<br \/>samedi 20 février<\/p>/);
  await p.at(Date.UTC(2027, 1, 7, 20));
  assert.match(p.box.innerHTML, /<h2>1er ramadan 1448<\/h2><p>Ramadan moubarak<br \/>dimanche 7 février au soir<\/p>/);
  assert.match(p.box.innerHTML, /<option value="0" selected>1er ramadan 1448</, "le réglage de la date montre la même");
});

test("téléphone : rien ne fait de la pastille le repère du panneau posé en bas de l'écran", async () => {
  const css = await readFile(new URL("../public/prayer.css", import.meta.url), "utf8");
  for (const [, rule] of css.matchAll(/#prayer(?::has\([^{]*)? \{([^}]*)\}/g)) assert.doesNotMatch(rule, /(^|[ ;])(transform|translate|rotate|scale|perspective|filter|backdrop-filter|contain|will-change):/);
});
