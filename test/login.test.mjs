import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { guardedHosts, hostAllowed, readYes, relayed } from "../config.mjs";
import { createLogin, hashPassword, readHash, readHours, visitor } from "../login.mjs";
import { launch, until } from "./serveur.mjs";

const HASH = hashPassword("mot de passe d'essai"), GOOD = "mot de passe d'essai";
/** Fait taire les avertissements attendus et les rend. */
function quiet(fn) {
  const error = console.error, said = [];
  console.error = (m) => said.push(m);
  try {
    return [fn(), said.join("\n")];
  } finally {
    console.error = error;
  }
}
const from = (address, forwarded) => ({ socket: { remoteAddress: address }, headers: forwarded ? { "x-forwarded-for": forwarded } : {} });
const withCookie = (set) => ({ headers: { cookie: set.split(";")[0] } });

test("une empreinte abîmée ferme la porte au lieu de l'ouvrir", async () => {
  const [, salt, want] = HASH.split("$");
  assert.ok(readHash(` ${HASH}\n`));
  for (const bad of ["", "scrypt", `scrypt$${salt}$`, `scrypt$${salt}$zz`, `scrypt$${salt}$${want.slice(0, 2)}`, `scrypt$ab12$<empreinte>`, `scrypt$${salt}$${want}0`, `$${want}`]) assert.equal(readHash(bad), null, bad);
  const [login, said] = quiet(() => createLogin({ env: { ADMIN_PASSWORD_HASH: `scrypt$${salt}$${want.slice(0, 2)}` } }));
  assert.equal(login.enabled, true, "le site reste derrière la page de connexion");
  assert.match(said, /ADMIN_PASSWORD_HASH est abîmée/);
  assert.equal((await login.attempt(from("10.0.0.1"), GOOD)).status, 503);
  assert.equal(quiet(() => createLogin({ env: { ADMIN_PASSWORD_HASH: " " } }))[0].enabled, true, "des espaces : fermé aussi, comme avant");
});

test("le mot de passe vide n'ouvre jamais, même avec son empreinte", async () => {
  const login = createLogin({ env: { ADMIN_PASSWORD_HASH: hashPassword("") }, wait: async () => {} });
  for (const p of ["", undefined, null, [], 0]) assert.equal((await login.attempt(from("10.0.0.1"), p)).ok, undefined);
});

test("SESSION_HOURS et COOKIE_SECURE : une valeur illisible est signalée, jamais ouverte", () => {
  assert.deepEqual([readHours(undefined), readHours(""), readHours("12"), readHours("0.5")], [168, 168, 12, 0.5]);
  for (const bad of ["7j", "168h", "-1", "0", "Infinity"]) {
    const [n, said] = quiet(() => readHours(bad));
    assert.equal(n, 168, bad), assert.match(said, /SESSION_HOURS/);
  }
  for (const yes of ["1", "true", "Oui", " on "]) assert.equal(readYes(yes, "COOKIE_SECURE"), true, yes);
  for (const no of [undefined, "", "0", "non"]) assert.deepEqual(quiet(() => readYes(no, "COOKIE_SECURE")), [false, ""]);
  assert.match(quiet(() => readYes("peut-être", "COOKIE_SECURE"))[1], /COOKIE_SECURE/);
  const secure = createLogin({ env: { ADMIN_PASSWORD_HASH: HASH, COOKIE_SECURE: "true" } });
  assert.match(secure.open({ headers: {} }), /; Secure$/);
});

test("une session vit entre deux démarrages, et finit avec l'heure, la déconnexion ou un nouveau mot de passe", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bureau-session-")), file = join(dir, "sessions.json");
  let clock = 1_800_000_000_000, told = 0;
  const env = { ADMIN_PASSWORD_HASH: HASH, SESSION_SECRET: "secret-d-essai", SESSION_HOURS: "1" }, make = (more = {}) => createLogin({ env: { ...env, ...more }, port: 3050, file, now: () => clock, onLogout: () => told++ });
  try {
    const first = make(), set = first.open({ headers: {} }), req = withCookie(set);
    assert.match(set, /^painel_3050=.*HttpOnly; SameSite=Strict; Max-Age=3600$/);
    assert.ok(first.sessionOf(req)), assert.ok(make().sessionOf(req), "après un redémarrage");
    assert.equal(make({ ADMIN_PASSWORD_HASH: hashPassword(GOOD) }).sessionOf(req), null, "nouvelle empreinte");
    const other = createLogin({ env, port: 3051 });
    assert.equal(other.sessionOf(req), null), assert.match(other.open({ headers: {} }), /^painel_3051=/);
    const value = decodeURIComponent(req.headers.cookie.split("=")[1]), [end, id, mac] = value.split(".");
    for (const bad of [`NaN.${id}.${mac}`, `${Number(end) + 1}.${id}.${mac}`, `${end}.autre-numero.${mac}`, `${end}.${mac}`]) assert.equal(first.sessionOf(withCookie(`painel_3050=${bad}`)), null, bad);

    const left = first.sessionOf(req), kept = withCookie(first.open({ headers: {} }));
    assert.match(await first.close(req), /^painel_3050=; .*Max-Age=0$/);
    assert.deepEqual([first.sessionOf(req), first.live(left), told], [null, false, 1]);
    assert.ok(first.sessionOf(kept), "les autres appareils restent connectés");
    const again = make();
    await again.load();
    assert.equal(again.sessionOf(req), null, "la déconnexion survit au redémarrage"), assert.ok(again.sessionOf(kept));
    clock += 3600_001;
    assert.equal(first.sessionOf(kept), null);
    const last = withCookie(first.open({ headers: {} }));
    await first.close(last);
    assert.equal(Object.keys(JSON.parse(await readFile(file, "utf8")).closed).length, 1, "une session finie est oubliée");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("l'adresse du visiteur : l'en-tête ne compte que derrière un relais de confiance", () => {
  assert.equal(visitor(from("192.168.1.9", "1.2.3.4")), "192.168.1.9", "joint directement, il s'inventerait");
  assert.equal(visitor(from("127.0.0.1", "1.2.3.4")), "1.2.3.4");
  assert.equal(visitor(from("::ffff:127.0.0.1", "invente, 5.6.7.8")), "5.6.7.8", "la dernière valeur est celle du relais");
  assert.equal(visitor(from("10.0.0.2", "9.9.9.9, 5.6.7.8"), new Set(["10.0.0.2"])), "5.6.7.8");
  assert.equal(visitor(from("127.0.0.1")), "127.0.0.1");
  assert.equal(visitor({ socket: {}, headers: {} }), "inconnue");
});

test("cinq erreurs bloquent une adresse, même en changeant l'en-tête ou en envoyant tout d'un coup", async () => {
  let clock = 0;
  const waits = [], make = () => createLogin({ env: { ADMIN_PASSWORD_HASH: HASH }, now: () => clock, wait: async (ms) => void waits.push(ms) });
  const a = make(), got = [];
  for (let n = 0; n < 7; n++) got.push((await a.attempt(from("192.168.1.9", `10.0.0.${n}`), "faux")).status);
  assert.deepEqual(got, [401, 401, 401, 401, 401, 429, 429]);
  assert.match((await a.attempt(from("192.168.1.9"), GOOD)).error, /Réessaie dans 15 minutes\./);
  assert.equal((await a.attempt(from("192.168.1.10"), GOOD)).ok, true, "une autre adresse n'est pas gênée");
  clock += 14.5 * 60_000;
  assert.match((await a.attempt(from("192.168.1.9"), GOOD)).error, /1 minute\./);
  clock += 60_000;
  assert.equal((await a.attempt(from("192.168.1.9"), GOOD)).ok, true);

  // Machine sans pile d'horloge : l'heure recule d'un jour, l'attente ne dure pas un jour.
  clock = 1_800_000_000_000;
  for (let n = 0; n < 5; n++) await a.attempt(from("192.168.1.9"), "faux");
  assert.equal((await a.attempt(from("192.168.1.9"), GOOD)).status, 429);
  clock -= 24 * 3600_000;
  assert.equal((await a.attempt(from("192.168.1.9"), GOOD)).ok, true);

  const b = make(), rush = await Promise.all(Array.from({ length: 40 }, () => b.attempt(from("192.168.1.9"), "faux")));
  assert.deepEqual([rush.filter((r) => r.status === 401).length, rush.filter((r) => r.status === 429).length], [5, 35]);
});

test("des adresses inventées en masse ralentissent les essais, sans interdire le bon mot de passe", async () => {
  const waits = [], login = createLogin({ env: { ADMIN_PASSWORD_HASH: HASH }, wait: async (ms) => void waits.push(ms) });
  for (let n = 0; n < 32; n++) assert.equal((await login.attempt(from("127.0.0.1", `10.0.1.${n}`), "faux")).status, 401);
  assert.deepEqual([waits.filter((ms) => ms === 3000).length, waits.at(-2)], [2, 3000]);
  const rush = await Promise.all(Array.from({ length: 30 }, (_, n) => login.attempt(from("127.0.0.1", `10.0.2.${n}`), "faux")));
  assert.equal(rush.filter((r) => r.status === 429).length, 20, "dix vérifications en attente au plus");
  assert.equal((await login.attempt(from("127.0.0.1", "10.0.3.1"), GOOD)).ok, true);
});

test("sans réglage, un bureau local sans mot de passe refuse un nom de domaine inconnu", () => {
  const hosts = guardedHosts({ allowed: null, host: "127.0.0.1", open: true, publicUrl: "https://bureau.exemple.test/x" });
  for (const ok of ["localhost:3050", "127.0.0.1:3050", "[::1]:3050", "192.168.1.4:3050", "poste.tail1234.ts.net", "bureau.exemple.test", "bureau", "poste.local:3050", "bureau.lan", "bureau.home.arpa", "multica.3d"]) assert.equal(hostAllowed(ok, hosts), true, ok);
  for (const no of ["piege.example", "127.0.0.1.piege.example", "ts.net.piege.example", "localhost.piege.example", "lan.piege.example", "multica.3d.piege.example", "piege.xn--p1ai", "1.2.3.4.5", "", undefined]) assert.equal(hostAllowed(no, hosts), false, String(no));
  assert.equal(guardedHosts({ allowed: null, host: "127.0.0.1", open: false }), null, "avec un mot de passe, ou en démonstration");
  assert.equal(guardedHosts({ allowed: null, host: "0.0.0.0", open: true }), null);
  const named = new Set(["a.test"]);
  assert.equal(guardedHosts({ allowed: named, host: "127.0.0.1", open: true }), named);
});

test("une demande relayée se reconnaît à plusieurs en-têtes", () => {
  assert.equal(relayed({ headers: { host: "localhost" } }), false);
  for (const h of ["x-forwarded-for", "x-real-ip", "x-forwarded-proto", "via", "cf-connecting-ip"]) assert.equal(relayed({ headers: { [h]: "x" } }), true, h);
  assert.deepEqual(["1.0", "1.1"].map((httpVersion) => relayed({ headers: { host: "127.0.0.1:3050" }, httpVersion })), [true, false]); // « proxy_pass » seul, dans nginx (#336)
});

const run = (args, env = {}) => new Promise((ok) => execFile(process.execPath, ["server.mjs", ...args], { cwd: new URL("..", import.meta.url), env: { ...process.env, ...env } }, (e, out, err) => ok({ code: e?.code ?? 0, out: out.trim(), err })));
test("--hash-password refuse un mot de passe absent ou trop court", async () => {
  for (const args of [[], [""], ["court"]]) {
    const r = await run(["--hash-password", ...args]);
    assert.deepEqual([r.code, r.out], [1, ""]), assert.match(r.err, /au moins 8 caractères/);
  }
  assert.ok(readHash((await run(["--hash-password", GOOD])).out));
});

test("vrai serveur : la déconnexion ferme la session et les pages ouvertes", async () => {
  const s = await launch(0, { ADMIN_PASSWORD_HASH: HASH, SESSION_SECRET: "essai", HOST: "" });
  try {
    const post = (path, body, headers = {}) => s.text(path, { method: "POST", headers: { "content-type": "application/json", "x-painel": "1", ...headers }, body: JSON.stringify(body) });
    const entry = await post("/api/login", { password: GOOD }), cookie = String(entry.headers["set-cookie"]).split(";")[0];
    assert.equal(entry.status, 200), assert.match(cookie, /^painel=/);
    await until(async () => (await s.text("/api/office", { headers: { cookie } })).status === 200);
    const flow = await s.ask("/api/events", { headers: { cookie } });
    let ended = false;
    flow.resume().on("end", () => (ended = true));
    assert.equal((await s.text("/api/todo", { headers: { cookie } })).status, 200);
    assert.equal((await post("/api/logout", {}, { cookie })).status, 200);
    assert.equal((await s.text("/api/todo", { headers: { cookie } })).status, 401);
    await until(() => ended);
  } finally {
    await s.stop();
  }
});

test("vrai serveur : sans mot de passe, un nom étranger est refusé avec une explication", async () => {
  const s = await launch(0);
  try {
    const no = await s.text("/api/office", { headers: { host: "piege.example" } });
    assert.equal(no.status, 403), assert.match(no.body.toString(), /ALLOWED_HOSTS/);
    assert.notEqual((await s.text("/api/office")).status, 403);
  } finally {
    await s.stop();
  }
});
