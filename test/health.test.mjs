import { test } from "node:test";
import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHealth, explain, reasonOf, readVersion, versionIn } from "../health.mjs";
import { message, since, status } from "../public/health.js";
import { launch, until } from "./serveur.mjs";

test("raisons : des mots simples, jamais la commande lancée", () => {
  const failed = (stderr) => Object.assign(new Error("Command failed: multica agent list --secret abc"), { cmd: "multica agent list", stderr });
  assert.match(reasonOf(Object.assign(new Error("spawn multica ENOENT"), { code: "ENOENT" })), /introuvable/);
  assert.match(reasonOf(Object.assign(new Error("x"), { killed: true })), /trop de temps/);
  assert.match(reasonOf(failed("Error: Get \"http://localhost:8080\": dial tcp: connect: connection refused")), /injoignable/);
  assert.match(reasonOf(failed("not authenticated; run 'multica login'")), /multica login/);
  assert.match(reasonOf(failed("server returned 503")), /panne/);
  assert.match(reasonOf(new Error("JSON invalide renvoyé par multica agent list")), /illisible/);
  assert.equal(reasonOf(failed("autre chose abc")), "La lecture de Multica a échoué.");
});

test("une demande ratée se dit en mots simples, avec quoi faire (#287, #320)", () => {
  const failed = (stderr, more) => Object.assign(new Error("Command failed: multica issue create --secret abc"), { cmd: "multica issue create", code: 1, stderr, ...more }), say = (e, wrote = true) => explain(e, { wrote }).error;
  // Arrêtée par le délai, une écriture a pu passer : recommencer ferait un double.
  assert.equal(say(failed("", { killed: true, code: null })), "Multica n’a pas répondu à temps. Vérifie si c’est fait avant de recommencer.");
  assert.equal(say(failed("", { killed: true, code: null }), false), "Multica n’a pas répondu à temps. Réessaie.");
  assert.equal(explain(failed("", { killed: true, code: null }), { wrote: true }).unsure, true, "la page ne dit pas « Rien n’a changé »");
  assert.equal(explain(failed("", { killed: true, code: null }), { wrote: true, keyed: true }).error, "Multica n’a pas répondu à temps. S’il est déjà arrivé, ton message ne partira pas en double.");
  assert.match(say(failed("Error: context deadline exceeded")), /Vérifie si/);
  // Un fichier du bureau (disque plein, dossier interdit) n'accuse ni Multica ni sa commande.
  for (const code of ["ENOSPC", "EACCES"]) assert.match(say(Object.assign(new Error(`${code}: open 'data/acks.json'`), { code, syscall: "open", path: "data/acks.json" })), /n’a pas pu écrire sur son ordinateur/);
  assert.match(say(new Error("JSON invalide renvoyé par multica issue create : Unexpected token")), /réponse illisible\. Vérifie si/);
  assert.match(say(Object.assign(new Error("spawn multica ENOENT"), { code: "ENOENT", syscall: "spawn multica", cmd: "multica" })), /introuvable sur l’ordinateur du bureau/);
  assert.equal(say(failed("dial tcp: connection refused")), "Le serveur de Multica est injoignable. Réessaie dans un instant.");
  assert.match(say(failed("")), /refusé sans dire pourquoi\. Réessaie/);
  // Une vraie explication de Multica reste ; un numéro de ticket n'est pas un code d'erreur.
  assert.equal(say(failed("Error: status is not in this workflow")), "Multica a refusé : Status is not in this workflow.");
  assert.equal(say(failed("Error: ABC-429 is locked")), "Multica a refusé : ABC-429 is locked.");
  assert.equal(say(failed("Error: permission denied for this project")), "Multica a refusé : Permission denied for this project.");
  assert.deepEqual(explain(failed("Error: issue ABC-1 not found")), { status: 404, error: "Ce ticket n’existe plus dans Multica. Actualise la page." });
  // Ce que le bureau dit lui-même garde ses mots et son code ; une faute du programme ne montre pas l'anglais de Node.
  assert.deepEqual(explain(Object.assign(new Error("cette tâche est en pause"), { status: 409 })), { status: 409, error: "Cette tâche est en pause." });
  assert.doesNotMatch(say(new TypeError("Cannot read properties of null")), /Cannot|null/);
  for (const e of [failed("x --secret abc"), failed("")]) assert.doesNotMatch(explain(e, { clean: (s) => s.replace("abc", "•••") }).error, /abc/);
});

test("un raté isolé ne se dit pas ; une vraie panne si, puis elle s'efface", () => {
  let t = 1_000_000, told = 0;
  const h = createHealth({ now: () => t, onChange: () => told++ });
  h.ok();
  h.fail(new Error("boum"));
  assert.equal(h.of().ok, true);
  t += 25_000;
  h.fail(new Error("boum"));
  assert.deepEqual([h.of().ok, h.of().since, told], [false, new Date(1_000_000).toISOString(), 1]);
  h.fail(new Error("boum"));
  assert.equal(told, 1, "la même raison n'est pas répétée");
  h.ok("fast");
  assert.equal(h.of().ok, false, "la lecture complète échoue toujours : l'écran vieillit");
  h.ok();
  assert.deepEqual([h.of().ok, h.of().since, h.of().error, told], [true, null, null, 2]);
});

test("version : comparée à celle qui a été vérifiée", async () => {
  assert.equal(versionIn("multica 0.17.1 (commit: abc, built: 2026)"), "0.17.1");
  assert.equal(versionIn("multica dev (commit: unknown)"), null);
  assert.equal(await readVersion(async () => ({ version: "v0.18.0" })), "0.18.0");
  assert.equal(await readVersion(async (_a, o) => (o ? "multica 0.16.2" : Promise.reject(new Error("unknown flag")))), "0.16.2");
  const h = createHealth({ tested: "0.17.1" });
  h.knows("0.17.1");
  assert.equal(h.of().warning, null);
  h.knows("0.17.4");
  assert.match(h.of().warning, /0\.17\.4.*0\.17\.1/);
});

test("bandeau : qui ne répond plus, depuis quand, et la version une seule fois", () => {
  const now = Date.parse("2026-12-26T12:00:00Z"), ago = (min) => new Date(now - min * 60_000).toISOString();
  assert.deepEqual([since(ago(0.5), now), since(ago(2), now), since(ago(65), now), since(ago(60 * 72), now), since(null, now)], ["", "depuis 2 min", "depuis 1 h 05", "depuis 3 jours", ""]);
  const down = { ok: false, since: ago(2), error: "Le serveur de Multica est injoignable.", version: "0.17.1" };
  assert.equal(message({ health: down }, now).title, "Multica ne répond plus depuis 2 min");
  assert.match(message({ health: down }, now).text, /injoignable\. L’écran montre le dernier état connu/);
  assert.equal(message({ health: { ...down, since: null } }, now).text, "Le serveur de Multica est injoignable.");
  assert.equal(message({ health: down, lostAt: now - 3 * 60_000 }, now).title, "Le bureau ne répond plus depuis 3 min");
  assert.equal(message({ lostAt: now - 3000 }, now), null, "un redémarrage ne se dit pas");
  const changed = { ok: true, version: "0.18.0", warning: "Multica est en version 0.18.0." };
  assert.equal(message({ health: changed }, now).note, true);
  assert.equal(message({ health: changed, seen: "0.18.0" }, now), null);
});

test("réglages : la version, et comment Multica est suivi", () => {
  assert.equal(status({ health: { version: "0.17.1" }, link: { state: "on" } }), "Multica 0.17.1, suivi en direct.");
  assert.equal(status({ health: { version: "0.17.1" }, link: { state: "off", note: "" }, pollSeconds: 20 }), "Multica 0.17.1, relu toutes les 20 secondes.");
  assert.equal(status({ health: { version: "0.17.1" }, link: { state: "off", note: "" }, pollSeconds: 60, fastSeconds: 10 }), "Multica 0.17.1, l’état des agents est relu toutes les 10 secondes, le reste toutes les 60 secondes.", "#323 : la lecture complète ne dit pas le retard de l’écran");
  assert.match(status({ link: { state: "on" }, release: "1.0.0 (a1b2c3d)" }), /suivi en direct\. Bureau en version 1\.0\.0 \(a1b2c3d\)\.$/);
  assert.match(status({ link: { state: "refused", note: "Multica refuse le jeton." } }), /En direct : non\. Multica refuse le jeton\./);
});

test("vraie coupure : les pages l'apprennent, avec la raison, puis le retour", async () => {
  const s = await launch(0, { FAST_SECONDS: "1" });
  try {
    writeFileSync(join(s.dir, "version"), "0.17.4");
    assert.match(s.log(), /Bureau des agents sur http:\S+ \(version \d+\.\d+\.\d+( [0-9a-f]{7,})?, /);
    const page = await s.page();
    await until(() => page.got.some((m) => m.data.agents));
    const cut = Date.now();
    writeFileSync(join(s.dir, "panne"), "Error: Get \"http://10.0.0.8:8080/api/agents\": dial tcp 10.0.0.8:8080: connect: connection refused");
    const bad = await until(() => page.got.find((m) => m.data.health && !m.data.health.ok), 45_000, 200);
    assert.match(bad.data.health.error, /injoignable/);
    assert.ok(Math.abs(Date.parse(bad.data.health.since) - cut) < 15_000, "l'heure de la dernière bonne lecture");
    assert.ok(bad.data.agents.length, "l'ancien état reste là");
    const office = await s.json("/api/office");
    assert.equal(office.json.health.ok, false), assert.match(office.json.release, /^\d+\.\d+\.\d+/, "la version du bureau, pour les réglages et un signalement (#246)");
    assert.doesNotMatch(office.body.toString(), /10\.0\.0\.8|dial tcp/, "aucun détail technique dans la page");
    rmSync(join(s.dir, "panne"));
    const again = await s.json("/api/office?now=1");
    assert.equal(again.json.health.ok, true);
    await until(() => page.got.at(-1).data.health?.ok);
    page.close();
  } finally {
    await s.stop();
  }
});

test("coupure dès le départ : une réponse 503 qui dit pourquoi", async () => {
  const s = await launch(0, { MULTICA_BIN: "/nulle/part/multica" });
  try {
    const page = await s.page();
    const told = await until(() => page.got.find((m) => m.name === "health" && !m.data.ok));
    assert.match(told.data.error, /introuvable/);
    const r = await s.json("/api/office");
    assert.equal(r.status, 503);
    assert.match(r.json.error, /introuvable/);
    page.close();
  } finally {
    await s.stop();
  }
});

test("bandeau : une session finie le dit et reste, avec de quoi se reconnecter (#44)", () => {
  const m = message({ expired: true, health: { ok: false } });
  assert.match(m.title, /connexion a expiré/);
  assert.equal(m.login, true);
  assert.match(message({ expired: true, lostAt: Date.now() - 60_000 }).title, /Le bureau ne répond plus/, "injoignable d'abord : se connecter ne servirait à rien");
});
