import test from "node:test";
import assert from "node:assert/strict";
import { hostAllowed, readHosts, readIdleMinutes } from "../config.mjs";
import { launch } from "./serveur.mjs";

test("sans ALLOWED_HOSTS, tous les noms passent", () => {
  assert.equal(readHosts(""), null);
  assert.equal(hostAllowed("nimporte.quoi", null), true);
});

test("avec ALLOWED_HOSTS, seuls les noms cités et la machine locale passent", () => {
  const hosts = readHosts("multica.3d, Bureau.example");
  for (const ok of ["multica.3d", "multica.3d:80", "BUREAU.example", "localhost:3050", "127.0.0.1:3050", "[::1]:3050"]) assert.equal(hostAllowed(ok, hosts), true, ok);
  for (const no of ["evil.example", "multica.3d.evil.example", "", undefined]) assert.equal(hostAllowed(no, hosts), false, String(no));
});

test("IDLE_EXIT_MINUTES : absent ou invalide = jamais d'arrêt", () => {
  assert.equal(readIdleMinutes(undefined), 0);
  assert.equal(readIdleMinutes("abc"), 0);
  assert.equal(readIdleMinutes("-3"), 0);
  assert.equal(readIdleMinutes("15"), 15);
});

const as = (host) => ({ headers: { host } });

test("un nom inconnu est refusé, un onglet ouvert reçoit l'annonce de l'arrêt", async () => {
  const s = await launch(0, { DEMO: "1", ALLOWED_HOSTS: "multica.3d", IDLE_EXIT_MINUTES: "5" });
  try {
    assert.equal((await s.text("/", as("evil.example"))).status, 403);
    assert.equal((await s.text("/", as("multica.3d"))).status, 200);
    const events = await s.ask("/api/events", as("multica.3d"));
    let body = "";
    events.on("data", (d) => (body += d));
    s.child.kill("SIGTERM");
    assert.equal(await s.ended, 0);
    assert.match(body, /event: stopped/);
  } finally {
    await s.stop();
  }
});

test("s'éteint tout seul quand plus aucun onglet n'est ouvert", async () => {
  const s = await launch(0, { DEMO: "1", IDLE_EXIT_MINUTES: "0.02" });
  try {
    const events = await s.ask("/api/events");
    events.resume();
    await new Promise((ok) => setTimeout(ok, 2500));
    assert.equal(s.child.exitCode, null, "un onglet ouvert le garde allumé");
    events.destroy();
    assert.equal(await s.ended, 0);
  } finally {
    await s.stop();
  }
});
