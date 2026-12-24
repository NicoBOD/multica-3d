import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { hostAllowed, readHosts, readIdleMinutes } from "../config.mjs";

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

const get = (port, path, host = "localhost") =>
  new Promise((ok, ko) => request({ host: "127.0.0.1", port, path, headers: { host } }, (res) => ok(res)).on("error", ko).end());
async function start(port, env) {
  const child = spawn(process.execPath, ["server.mjs"], { env: { ...process.env, DEMO: "1", HOST: "127.0.0.1", PORT: String(port), ...env } });
  await new Promise((ok) => child.stdout.once("data", ok));
  return { child, ended: new Promise((ok) => child.once("exit", (code) => ok(code))) };
}

test("un nom inconnu est refusé, un onglet ouvert reçoit l'annonce de l'arrêt", async () => {
  const { child, ended } = await start(3061, { ALLOWED_HOSTS: "multica.3d", IDLE_EXIT_MINUTES: "5" });
  assert.equal((await get(3061, "/", "evil.example")).statusCode, 403);
  assert.equal((await get(3061, "/", "multica.3d")).statusCode, 200);
  const events = await get(3061, "/api/events", "multica.3d");
  let body = "";
  events.on("data", (d) => (body += d));
  child.kill("SIGTERM");
  assert.equal(await ended, 0);
  assert.match(body, /event: stopped/);
});

test("s'éteint tout seul quand plus aucun onglet n'est ouvert", async () => {
  const { child, ended } = await start(3062, { IDLE_EXIT_MINUTES: "0.02" });
  const events = await get(3062, "/api/events");
  events.resume();
  await new Promise((ok) => setTimeout(ok, 2500));
  assert.equal(child.exitCode, null, "un onglet ouvert le garde allumé");
  events.destroy();
  assert.equal(await ended, 0);
});
