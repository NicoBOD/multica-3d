import assert from "node:assert/strict";
import { test } from "node:test";
globalThis.localStorage ??= { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
const { createChatter, hello, talks } = await import("../public/chatter.js");
const { SKIES, createForecast, setWeatherMode, variableSky } = await import("../public/weather.js");

const at = (x) => ({ x, distanceTo: (o) => Math.abs(x - o.x) });
const person = (id, x, kind, walking = false) => ({ agent: { id, name: `${id} Test`, today: { runs: 0 } }, pos: at(x), spot: { kind }, path: walking ? [1] : [] });
const ctx = () => ({ agents: [], meetings: [], muslim: true, sky: "soleil", next: null, hour: 10 });

test("deux agents se saluent une seule fois quand ils se croisent", () => {
  const said = [], c = createChatter({ say: (w, text) => said.push(text), ctx, quiet: () => false, random: () => 0 });
  const list = [person("Ana", 0, "desk", true), person("Tom", 1, "desk", true)];
  for (let t = 0; t < 60; t += 0.25) c.tick(t, list);
  assert.deepEqual(said, ["Salam aleykoum, Tom !", "Wa aleykoum salam !"]);
});
test("on ne dérange pas quelqu'un qui prie, et l'on ne parle pas de loin", () => {
  const said = [], c = createChatter({ say: (w, text) => said.push(text), ctx, quiet: (av) => av.spot.kind === "pray", random: () => 0 });
  for (let t = 0; t < 60; t += 0.25) c.tick(t, [person("Ana", 0, "desk", true), person("Tom", 1, "pray"), person("Lou", 9, "desk", true)]);
  assert.deepEqual(said, []);
});
test("autour du thé, les répliques alternent, et s'arrêtent si l'un s'en va", () => {
  const said = [], a = person("Ana", 0, "sofa"), b = person("Tom", 1, "sofa"), c = createChatter({ say: (w, text) => said.push([w.agent.id, text]), ctx, quiet: () => false, random: () => 0 });
  for (let t = 0; t < 12; t += 0.25) c.tick(t, [a, b]);
  assert.equal(said.length, 2);
  assert.notEqual(said[0][0], said[1][0]);
  const n = createChatter({ say: () => said.push("trop tard"), ctx, quiet: () => false, random: () => 0 });
  n.tick(6, [a, b]);
  a.path = [1];
  n.tick(6.5, [a, b]);
  assert.equal(said.includes("trop tard"), false);
});
test("les phrases sur le travail reprennent les vrais chiffres", () => {
  const all = talks({ a: { id: "a", name: "Ana", today: { ok: 3, failed: 1 } }, b: { id: "b", name: "Tom", today: { ok: 1 } }, agents: [{ id: "c", name: "Lou Test", state: "blocked", work: [] }], next: { label: "Dohr", minutes: 12 }, muslim: true }).flat();
  assert.ok(all.includes("J’ai terminé 3 exécutions aujourd’hui."));
  assert.ok(all.includes("1 exécution pour moi."));
  assert.ok(all.includes("Lou Test attend toujours ?"));
  assert.ok(all.includes("Dans 12 minutes."));
  assert.equal(talks({ a: { id: "a", name: "A" }, b: { id: "b", name: "B" } }).flat().some((l) => /exécution|undefined|NaN/.test(l)), false);
});
test("le salut suit le mode et l'heure", () => {
  assert.equal(hello(false, "Ana B", "Tom C", 20)[0], "Bonsoir, Tom !");
  assert.equal(hello(true, "Ana B", "Tom C")[1], "Wa aleykoum salam !");
});
test("temps variable : toujours connu, et plutôt beau", () => {
  const all = Array.from({ length: 800 }, (_, i) => variableSky(i * 3 * 3_600_000));
  assert.ok(all.every((k) => SKIES[k]));
  assert.ok(all.filter((k) => k === "soleil" || k === "eclaircies").length > 440);
});
test("la météo réelle n'est lue que si on la demande, avec une position arrondie", async () => {
  const asked = [], seen = [], f = createForecast({ api: async (u) => (asked.push(u), { sky: "orage", temp: 12 }), place: () => ({ lat: 48.8566, lon: 2.3522 }), onChange: (x) => seen.push(x) });
  setWeatherMode("pluie");
  await f.sync();
  assert.equal(asked.length, 0);
  setWeatherMode("reelle");
  await f.sync();
  assert.deepEqual(asked, ["/api/weather?lat=48.9&lon=2.4"]);
  assert.deepEqual(seen.at(-1), { sky: "averse", note: "Orage, 12 °C" });
  setWeatherMode("soleil");
  await f.sync(); // coupe la minuterie
});
test("après un raté, la météo réessaie vite, et aussitôt que le réseau revient (#222)", async (t) => {
  const waits = [], notes = [];
  t.mock.method(globalThis, "setTimeout", (f, ms) => waits.push(ms));
  let down = true, asked = 0;
  const f = createForecast({ api: async () => { asked++; if (down) throw new Error("réseau coupé"); return { sky: "pluie", temp: 9 }; }, place: () => ({ lat: 1, lon: 1 }), onChange: (x) => notes.push(x.note) });
  setWeatherMode("reelle");
  await f.sync();
  assert.match(notes.at(-1), /Indisponible/);
  assert.ok(waits.at(-1) >= 60_000 && waits.at(-1) <= 120_000);
  down = false;
  await f.retry();
  assert.deepEqual([notes.at(-1), waits.at(-1), asked], ["Pluie, 9 °C", 30 * 60_000, 2]);
  await f.retry();
  assert.equal(asked, 2, "rien n'a manqué : rien à relire");
  setWeatherMode("soleil");
});
