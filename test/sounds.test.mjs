import assert from "node:assert/strict";
import { test } from "node:test";
import { HUSHED, RATE, SOUNDS, fade, mix } from "../public/soundscape.js";
import { createSounds, loudness, soundsOn, soundsVolume } from "../public/sounds.js";

const waves = Object.fromEntries(Object.entries(SOUNDS).map(([k, s]) => [k, s.make()]));
const EAR = { x: 0, y: 45, z: 40, rx: 1, rz: 0, night: 0, indoor: false, desks: { x: 0, y: 26, z: 0, n: 6 }, waters: [[0, 26, 5, 1], [0, 0, 67, 1]], sea: 85.4, souk: { x: 60, y: 0, z: -40 }, trees: true, phase: null };

test("chaque son est une boucle propre : ni saturation, ni silence, ni claquement à la couture", () => {
  for (const [name, a] of Object.entries(waves)) {
    let top = 0, sum = 0, mean = 0;
    for (const v of a) (top = Math.max(top, Math.abs(v))), (sum += v * v), (mean += v);
    assert.ok(top <= 0.81 && top > 0.4, `${name} : crête ${top}`);
    assert.ok(Math.sqrt(sum / a.length) > 0.015, `${name} s’entend`);
    assert.ok(Math.abs(mean / a.length) < 0.01, `${name} : pas de décalage`);
    assert.ok(Math.abs(a[0] - a.at(-1)) < 0.05, `${name} : couture`);
    assert.ok(a.length / RATE >= 3);
  }
  assert.deepEqual([...SOUNDS.claviers.make().slice(5000, 5010)], [...waves.claviers.slice(5000, 5010)], "toujours le même son");
});

test("plus on s’éloigne, moins on entend", () => {
  let last = Infinity;
  for (let d = 0; d <= 100; d += 5) {
    const g = fade(d, 9, 80);
    assert.ok(g <= last && g >= 0 && g <= 1);
    last = g;
  }
  assert.equal(fade(80, 9, 80), 0);
  const near = mix({ ...EAR, y: 29, z: 4, indoor: true }), away = mix({ ...EAR, y: 90, z: 180 });
  assert.ok(near.claviers.gain > mix(EAR).claviers.gain && near.eau.gain > mix(EAR).eau.gain);
  assert.equal(away.claviers.gain, 0);
  assert.ok(mix({ ...EAR, z: 78, y: 3 }).mer.gain > near.mer.gain * 1.5, "la mer est plus forte sur la plage");
});

test("silence complet pendant la prière, le sermon et l’appel", () => {
  for (const phase of HUSHED) assert.ok(Object.values(mix({ ...EAR, phase })).every((l) => l.gain === 0), phase);
  assert.ok(Object.values(mix(EAR, { call: true })).every((l) => l.gain === 0));
  assert.ok(Object.values(mix({ ...EAR, phase: "wudu" })).some((l) => l.gain > 0), "l’eau s’entend pendant les ablutions");
});

test("la nuit, les oiseaux se taisent ; sans bureau occupé, pas de claviers ; sans décor, pas de mer", () => {
  assert.equal(mix({ ...EAR, night: 1 }).oiseaux.gain, 0);
  assert.equal(mix({ ...EAR, desks: null }).claviers.gain, 0);
  assert.equal(mix({ ...EAR, sea: null }).mer.gain, 0);
  assert.equal(mix({ ...EAR, souk: null }).souk.gain, 0);
});

test("même tout près de tout, le mélange ne sature pas", () => {
  const all = mix({ ...EAR, x: 0, y: 26, z: 5, indoor: false, desks: { x: 0, y: 26, z: 5, n: 28 }, sea: 5, souk: { x: 0, y: 26, z: 5 } });
  const crest = Object.entries(all).reduce((s, [k, l]) => s + l.gain * waves[k].reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0);
  assert.ok(crest < 1, `crête possible ${crest.toFixed(2)}`);
  for (const l of Object.values(all)) assert.ok(Math.abs(l.pan) <= 0.7);
});

test("coupés par défaut, volume borné", () => {
  assert.equal(soundsOn(), false);
  assert.equal(soundsVolume(), 60);
  assert.equal(loudness(0), 0);
  assert.ok(loudness(100) < 2 && loudness(50) < loudness(100) / 2);
});

test("allumer les sons et régler leur volume garde le choix", (t) => {
  const kept = new Map(), was = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.after(() => (was ? Object.defineProperty(globalThis, "localStorage", was) : delete globalThis.localStorage, delete globalThis.document, delete globalThis.addEventListener));
  set("localStorage", { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) });
  set("document", { addEventListener() {}, hidden: false }), set("addEventListener", () => {});
  const sounds = createSounds({ ears: () => EAR, visible: () => true });
  sounds.set(true), sounds.setVolume(35);
  assert.deepEqual([soundsOn(), soundsVolume()], [true, 35]);
  sounds.set(false);
  assert.equal(soundsOn(), false);
});
