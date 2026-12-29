import assert from "node:assert/strict";
import test from "node:test";
import { desktopNotify, readProfile, rhythmOf } from "../config.mjs";

test("poste ou serveur : deviné à la présence d'un bureau graphique, et forçable", () => {
  for (const env of [{ DISPLAY: ":1" }, { WAYLAND_DISPLAY: "wayland-0" }, { XDG_CURRENT_DESKTOP: "GNOME" }]) assert.equal(readProfile(env, "linux"), "poste", JSON.stringify(env));
  assert.equal(readProfile({}, "linux"), "serveur");
  assert.equal(readProfile({}, "darwin"), "poste");
  assert.equal(readProfile({}, "win32"), "poste");
  assert.equal(readProfile({ PROFIL: "Serveur", DISPLAY: ":1" }, "linux"), "serveur");
  assert.equal(readProfile({ PROFIL: "poste" }, "linux"), "poste");
  assert.equal(readProfile({ PROFIL: "autre" }, "linux"), "serveur");
});

test("un serveur lit Multica moins souvent ; un réglage écrit reste le plus fort", () => {
  assert.deepEqual(rhythmOf({}, "poste"), { poll: 30, fast: 2 });
  assert.deepEqual(rhythmOf({}, "serveur"), { poll: 60, fast: 10 });
  assert.deepEqual(rhythmOf({ POLL_SECONDS: "20", FAST_SECONDS: "5" }, "serveur"), { poll: 20, fast: 5 });
});

test("notifications du PC : seulement demandées, et sur un poste", () => {
  assert.equal(desktopNotify({ DESKTOP_NOTIFY: "1" }, "poste"), true);
  assert.equal(desktopNotify({ DESKTOP_NOTIFY: "1" }, "serveur"), false);
  assert.equal(desktopNotify({}, "poste"), false);
});
