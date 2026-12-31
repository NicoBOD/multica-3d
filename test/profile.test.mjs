import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { desktopNotify, hostAllowed, readHosts, readIdleMinutes, readPrayer, readProfile, readRelease, readSeconds, rhythmOf } from "../config.mjs";
import { clear, launch } from "./serveur.mjs";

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

/** Les phrases écrites pendant fn. */
function said(t, fn) {
  const lines = [], error = console.error;
  console.error = (m) => lines.push(String(m));
  t.after(() => (console.error = error));
  fn();
  console.error = error;
  return lines;
}
test("délais : une valeur vide, illisible ou démesurée ne fait jamais tourner une minuterie sans pause (#161)", (t) => {
  const lines = said(t, () => {
    for (const [value, want] of [["", 60], [undefined, 60], ["2,5", 2.5], [" 90 ", 90], ["1", 1], ["30s", 60], ["0", 60], ["-5", 60], ["1e9", 60], ["99999999999", 60], ["NaN", 60]]) assert.equal(readSeconds(value, "REST_SECONDS", 60), want, String(value));
    assert.deepEqual(rhythmOf({ POLL_SECONDS: "30s", FAST_SECONDS: "" }, "poste"), { poll: 30, fast: 2 });
  });
  assert.equal(lines.length, 7), assert.match(lines[0], /REST_SECONDS « 30s » refusé/);
});
test("réglages : une valeur refusée se dit, une valeur courante est comprise (#286)", (t) => {
  const lines = said(t, () => {
    assert.equal(desktopNotify({ DESKTOP_NOTIFY: "true" }, "poste"), true);
    assert.deepEqual([readPrayer({ PRAYER_CITY: "Safi", PRAYER_LAT: "32,29", PRAYER_LON: "-9,24" })].map((p) => [p.lat, p.lon])[0], [32.29, -9.24]);
    for (const name of ["https://bureau.example/", "bureau.example:3050", "Bureau.example"]) assert.equal(hostAllowed("bureau.example:3050", readHosts(name)), true, name);
    assert.equal(readIdleMinutes("0"), 0);
  });
  assert.deepEqual(lines, []);
  const no = said(t, () => (desktopNotify({ DESKTOP_NOTIFY: "peut-être" }, "poste"), readPrayer({ PRAYER_CITY: "Safi", PRAYER_LAT: "abc" }), readHosts("bureau example"), readProfile({ PROFIL: "server" }, "linux"), readIdleMinutes("15min")));
  assert.deepEqual(no.map((l) => /^[A-Z_]+/.exec(l)[0]), ["DESKTOP_NOTIFY", "PRAYER_CITY", "ALLOWED_HOSTS", "PROFIL", "IDLE_EXIT_MINUTES"]);
});
test("DEMO=true ouvre la démonstration ; un port déjà pris se dit en une phrase (#286, #288)", async () => {
  const s = await launch(0, { DEMO: "true" });
  try {
    assert.match(s.log(), /MODE DÉMONSTRATION/);
    const second = spawnSync(process.execPath, ["server.mjs"], { cwd: new URL("..", import.meta.url), env: { ...process.env, DEMO: "1", HOST: "127.0.0.1", PORT: String(s.port) }, encoding: "utf8", timeout: 20_000 });
    assert.equal(second.status, 1);
    assert.match(second.stderr, new RegExp(`Le port ${s.port} est déjà utilisé\\. Le bureau tourne peut-être déjà : ouvre http://localhost:${s.port}`));
    assert.doesNotMatch(second.stderr, /EADDRINUSE|at Server/);
  } finally {
    await s.stop();
  }
});
test("version du bureau : le commit s'il y en a un, sinon la version seule (#246)", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "version-"));
  t.after(() => clear(dir));
  writeFileSync(join(dir, "package.json"), '{"version":"1.2.3"}');
  assert.equal(await readRelease(dir), "1.2.3");
  const git = (...args) => spawnSync("git", ["-C", dir, "-c", "user.name=Essai", "-c", "user.email=essai@exemple.test", ...args]);
  if (git("init", "-q").status !== 0) return; // pas de git ici
  assert.equal(await readRelease(dir), "1.2.3", "aucun commit encore");
  git("commit", "-q", "--allow-empty", "-m", "un");
  assert.match(await readRelease(dir), /^1\.2\.3 \([0-9a-f]{7,}\)$/);
});
