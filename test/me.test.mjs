import assert from "node:assert/strict";
import { test } from "node:test";
import { THREE } from "./three.mjs";
globalThis.localStorage = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
globalThis.matchMedia ??= () => ({ matches: false });

const { cleanMe, readMe, saveMe } = await import("../public/me.js");
const { createChatter, helloYou } = await import("../public/chatter.js");
const { createNavigation } = await import("../public/navigate.js");

test("la fiche : valeurs inconnues remplacées, prénom nettoyé, tenue accordée au style", () => {
  const d = cleanMe(null);
  assert.equal(d.name, "");
  assert.equal(d.behind, false, "à la première personne tant que rien n’est choisi");
  const m = cleanMe({ name: "  <b>Alex</b>\n ", shape: "géant", skin: -4, hair: "rouge", style: "chignon", wear: "hijab", robe: "burnous", behind: "oui" });
  assert.equal(m.name, "bAlex/b");
  assert.deepEqual([m.shape, m.skin, m.hair, m.style, m.robe, m.behind], [d.shape, d.skin, d.hair, "chignon", "robe", false]);
  assert.equal(cleanMe({ name: "x".repeat(80) }).name.length, 24);
  assert.deepEqual(cleanMe(m), m, "une fiche propre ne change plus");
});

test("chaque choix est gardé dans ce navigateur", () => {
  saveMe({ name: "Léa", behind: true });
  saveMe({ hat: "turban" });
  assert.deepEqual(JSON.parse(localStorage.getItem("painel-moi")), readMe());
  assert.equal(readMe().name, "Léa");
  assert.equal(readMe().hat, "turban");
});

const agent = (id, x, z) => ({ agent: { id, name: id }, path: [], pos: new THREE.Vector3(x, 26, z), spot: { kind: "chat" } });
test("les agents te saluent par ton prénom, un à la fois, sans se répéter", () => {
  const said = [], quiet = new Set(["prie"]), c = createChatter({ say: (av, text) => said.push([av.agent.id, text]), quiet: (av) => quiet.has(av.agent.id), ctx: () => ({ muslim: false, hour: 9 }) });
  const all = [agent("proche", 1, 0), agent("voisin", 2, 0), agent("loin", 30, 0), agent("prie", 0.5, 0)], me = new THREE.Vector3(0, 27.9, 0);
  for (let t = 100; t < 130; t += 0.1) c.greetYou(t, all, me, "Alex");
  assert.deepEqual(said, [["proche", "Bonjour, Alex !"], ["voisin", "Bonjour, Alex !"]]);
  assert.equal(helloYou(true, "Alex", 9), "Salam aleykoum, Alex !");
  assert.equal(helloYou(false, "", 20), "Bonsoir !");
});

/** Une visite à pied sans navigateur : le sol est partout, un mur coupe la vue au-delà de clear. */
function walkabout(clear = () => 1) {
  const on = {}, dom = { addEventListener: (t, f) => (on[t] = f), offsetParent: {} }, camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
  globalThis.addEventListener ??= () => {};
  const controls = { target: new THREE.Vector3(), addEventListener() {}, update() {} };
  const nav = createNavigation({ dom, camera, controls, floorAt: () => 0, stand: (x, z) => ({ x: Math.min(5, x), z, y: 0 }), clear, limits: { x0: -9, x1: 9, z0: -9, z1: 9 }, onMove() {}, onWalk() {} });
  const run = (s) => { for (let i = 0; i < s * 60; i++) nav.tick(1 / 60, i / 60); };
  nav.setWalking(true), nav.fly(new THREE.Vector3(0, 1.9, -5), new THREE.Vector3(0, 1.9, 0)), run(1.5);
  return { nav, camera, run };
}
test("par ses yeux, la caméra est à la place des yeux ; de dos, derrière et au-dessus", () => {
  const { nav, camera, run } = walkabout();
  assert.ok(camera.position.distanceTo(nav.body) < 0.05 && nav.me.back === 0);
  nav.behind = true, run(2);
  assert.ok(camera.position.z > 3 && camera.position.y > nav.body.y + 0.3, `${camera.position.toArray()}`);
  assert.ok(camera.getWorldDirection(new THREE.Vector3()).z < -0.9, "elle regarde devant le personnage");
  const from = nav.body.z;
  nav.hold("up", true), run(1), nav.hold("up", false);
  assert.ok(nav.body.z < from - 4 && Math.abs(nav.me.face) < 0.01, "il avance et regarde devant lui");
  run(0.6);
  assert.ok(nav.me.speed < 0.3);
  nav.behind = false, run(2);
  assert.ok(camera.position.distanceTo(nav.body) < 0.05);
});
test("un mur dans le dos rapproche la caméra aussitôt ; la collision reste celle de la visite", () => {
  let wall = 1;
  const { nav, camera, run } = walkabout(() => wall);
  nav.behind = true, run(2);
  const free = camera.position.distanceTo(nav.body);
  wall = 0.3, run(0.05);
  assert.ok(camera.position.distanceTo(nav.body) < free * 0.6);
  wall = 1, run(3);
  assert.ok(Math.abs(camera.position.distanceTo(nav.body) - free) < 0.1);
  nav.goTo({ x: 20, z: nav.body.z }), run(4);
  assert.ok(nav.body.x <= 5, "le sol s’arrête à 5");
});
