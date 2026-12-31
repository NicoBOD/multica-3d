import assert from "node:assert/strict";
import test from "node:test";
import { THREE } from "./three.mjs";
import { install } from "../scripts/faux-navigateur.mjs";
await install({});
const { createNavigation, steers } = await import("../public/navigate.js");

/** Un élément de poche : dans = sélecteurs de lui-même et de ses parents. */
const el = (...inside) => ({ tagName: "BUTTON", closest: (s) => (s.split(", ").some((x) => inside.includes(x)) ? {} : null) });

test("les touches bougent la scène depuis la page et ses boutons, jamais depuis un panneau", () => {
  for (const x of [null, { tagName: "BODY" }, el(".topbar", "header"), el("#places"), el("#nav-pad"), el("#scene"), el("#subnav")]) assert.equal(steers(x), true);
  for (const x of [el(".drawer"), el(".issue-detail"), el("#side"), el(".topbar", ".settings-pop"), el(".topbar", ".menu"), el("#chat"), el("header", "#issue")]) assert.equal(steers(x), false);
});

test("à pied, un deuxième doigt ne fait pas sauter la vue, et celui qui reste continue", () => {
  const dom = document.createElement("div"), camera = new THREE.PerspectiveCamera(), controls = Object.assign(new EventTarget(), { target: new THREE.Vector3(), update() {}, touches: {}, mouseButtons: {} });
  const nav = createNavigation({ dom, camera, controls, floorAt: () => 0, stand: (x, z) => ({ x, y: 0, z }), limits: { x0: -9, x1: 9, z0: -9, z1: 9 }, onMove() {}, onWalk() {} });
  nav.setWalking(true);
  const say = (type, pointerId, clientX, clientY = 100) => dom.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, pointerType: "touch", buttons: 1 }));
  const yaw = () => (nav.tick(0.016, 0), new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ").y);
  say("pointerdown", 1, 100), say("pointerdown", 2, 400);
  for (let i = 1; i <= 3; i++) {
    say("pointermove", 1, 100 + i), say("pointermove", 2, 400 + i);
    assert.ok(Math.abs(yaw()) < 0.02, `cap ${yaw()}`);
  }
  const before = yaw();
  say("pointerup", 1, 103), say("pointermove", 2, 404), say("pointermove", 2, 504);
  assert.ok(Math.abs(yaw() - before - 0.42) < 0.01, "le doigt qui reste regarde autour, sans saut");
});
