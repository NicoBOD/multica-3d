import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { MAX_SIZE, createFiles, headersOf, imageType, safeName } from "../files.mjs";

const PNG = Buffer.from("\x89PNG\r\n\x1a\n0000", "latin1"), ID = "f0000000-0000-4000-8000-000000009900";
const body = (...parts) => Object.assign(Readable.from(parts), { headers: {} });
const box = () => mkdtempSync(join(tmpdir(), "essai-fichiers-"));

test("un nom de fichier ne sort jamais de son dossier et ne ressemble pas à une option", () => {
  assert.equal(safeName("../../etc/passwd"), "passwd");
  assert.equal(safeName("C:\\Windows\\système.ini"), "système.ini");
  assert.equal(safeName("--help"), "help");
  assert.equal(safeName(".env"), "env");
  assert.equal(safeName("photo\u202Egnp.exe\n"), "photognp.exe");
  assert.equal(safeName('a"b<c>|$(x).png'), "a_b_c___(x).png");
  assert.equal(safeName("un, deux.png"), "un_ deux.png"); // une virgule couperait la valeur en deux sur une ancienne CLI
  assert.equal(safeName("..."), "fichier");
  assert.equal(safeName(undefined), "fichier");
  assert.ok(safeName(`${"é".repeat(400)}.png`).length <= 84);
});

test("seule une vraie image s'affiche ; HTML et SVG se téléchargent, sans deviner le type", () => {
  assert.equal(imageType(PNG), "image/png");
  assert.equal(imageType(Buffer.from("\xff\xd8\xff\xe0", "latin1")), "image/jpeg");
  assert.equal(imageType(Buffer.from("RIFF0000WEBPVP8 ")), "image/webp");
  for (const bad of ["<svg onload=alert(1)>", "<!doctype html><script>", "%PDF-1.7", ""]) {
    const h = headersOf("dessin.png", Buffer.from(bad));
    assert.equal(h["content-type"], "application/octet-stream");
    assert.match(h["content-disposition"], /^attachment;/);
  }
  const h = headersOf('l’été "1".png', PNG);
  assert.match(h["content-disposition"], /^inline; filename="lete _1_.png"; filename\*=UTF-8''/);
  assert.equal(h["x-content-type-options"], "nosniff");
  assert.match(h["content-security-policy"], /default-src 'none'; sandbox/);
  assert.match(headersOf("a.png", PNG, { download: true })["content-disposition"], /^attachment;/);
});

test("un fichier reçu garde son nom, dans un dossier au hasard, et disparaît après l'envoi, réussi ou non", async () => {
  const dir = box(), f = createFiles({ multica: async () => "", dir });
  const one = await f.receive(body(PNG, Buffer.from("suite")), "ma capture.png"), two = await f.receive(body(PNG), "ma capture.png");
  assert.match(one.id, /^[0-9a-f]{32}$/);
  let paths;
  await f.use([one.id, two.id], async (p) => {
    paths = p;
    assert.ok(p.every((x) => basename(x) === "ma capture.png" && existsSync(x)));
    assert.notEqual(dirname(p[0]), dirname(p[1]));
    assert.equal(readFileSync(p[0]).length, PNG.length + 5);
  });
  assert.ok(paths.every((x) => !existsSync(dirname(x))));
  await assert.rejects(f.use([one.id], async () => {}), { status: 410 }); // un jeton ne sert qu'une fois
  const three = await f.receive(body(PNG), "x.png");
  await assert.rejects(f.use([three.id], async () => { throw new Error("Multica ne répond pas"); }), /ne répond pas/);
  assert.deepEqual(readdirSync(dir), []);
});

test("trop gros, vide, coupé, trop nombreux ou inventé : refusé, sans rien laisser sur le disque", async () => {
  const dir = box(), f = createFiles({ multica: async () => "", dir });
  await assert.rejects(f.receive(Object.assign(body(PNG), { headers: { "content-length": String(MAX_SIZE + 1) } }), "a"), { status: 413 });
  const mb = Buffer.alloc(1024 * 1024);
  await assert.rejects(f.receive(body(...Array(11).fill(mb)), "a"), { status: 413 }); // la taille annoncée ne compte pas, celle reçue oui
  await assert.rejects(f.receive(body(), "a"), { status: 400 });
  const cut = Object.assign(new Readable({ read() { this.push(PNG); this.destroy(new Error("coupé")); } }), { headers: {} });
  await assert.rejects(f.receive(cut, "a"), { status: 400 });
  assert.deepEqual(readdirSync(dir), []);
  await assert.rejects(f.use(["../../etc/passwd"], async () => {}), { status: 410 });
  await assert.rejects(f.use(Array(6).fill("0".repeat(32)), async () => {}), { status: 400 });
  await assert.rejects(f.use("x", async () => {}), { status: 400 });
});

test("un fichier oublié s'efface, et la réserve est limitée", async () => {
  let t = 0;
  const dir = box(), f = createFiles({ multica: async () => "", dir, now: () => t });
  for (let k = 0; k < 40; k++) await f.receive(body(PNG), "a.png");
  await assert.rejects(f.receive(body(PNG), "a.png"), { status: 429 });
  t = 11 * 60_000;
  await f.receive(body(PNG), "b.png");
  assert.equal(readdirSync(dir).length, 1);
});

test("la démonstration en lecture seule refuse un fichier avant de l'écrire", async () => {
  const dir = box(), f = createFiles({ multica: async () => "", dir, closed: true }), url = new URL("http://x/api/files");
  await assert.rejects(f.handle(Object.assign(body(PNG), { method: "POST" }), {}, "/api/files", url, { access: { canAct: true } }), { status: 403 });
  assert.deepEqual(readdirSync(dir), []);
});

test("lire un fichier joint : identifiant contrôlé, une seule commande, ni lien symbolique ni dossier laissé", async () => {
  const dir = box(), calls = [];
  let trap = false;
  const f = createFiles({ dir, multica: async (args, o) => {
    calls.push(args);
    assert.equal(o.json, false);
    const out = args[3].slice("--output-dir=".length);
    trap ? symlinkSync("/etc/hostname", join(out, "a.txt")) : writeFileSync(join(out, "vue.png"), PNG);
    return "";
  } });
  const ask = async (path, access = { canAct: true }) => {
    const out = {}, res = { writeHead: (status, h) => Object.assign(out, { status, h }), end: (data) => (out.data = data) }, url = new URL(`http://x${path}`);
    await f.handle({ method: "GET", headers: {} }, res, url.pathname, url, { send: (_r, status, b) => Object.assign(out, { status, b }), access });
    return out;
  };
  const [a, b] = await Promise.all([ask(`/api/files/${ID}`), ask(`/api/files/${ID}?telecharger`)]);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(0, 3), ["attachment", "download", ID]);
  assert.equal(a.h["content-type"], "image/png");
  assert.match(b.h["content-disposition"], /^attachment/);
  for (const bad of ["--help", "..%2F..%2Fetc", "abc", `${ID}x`]) await assert.rejects(ask(`/api/files/${bad}`), { status: 400 });
  trap = true;
  await assert.rejects(ask(`/api/files/${ID.replace("9900", "9901")}`), { status: 404 });
  assert.deepEqual(readdirSync(dir), []);
});

test("sans droit d'agir : on voit les images, on n'envoie rien et on ne télécharge pas le reste", async () => {
  const f = createFiles({ dir: box(), multica: async (args) => writeFileSync(join(args[3].slice(13), "secret.txt"), "motdepasse") });
  const url = new URL(`http://x/api/files/${ID}`);
  await assert.rejects(f.handle({ method: "GET", headers: {} }, {}, url.pathname, url, { access: { canAct: false } }), { status: 403 });
  await assert.rejects(f.handle({ method: "POST", headers: {} }, {}, "/api/files", url, { access: { canAct: false } }), { status: 403 });
});

test("au démarrage, les restes d'un arrêt brutal s'en vont, le reste du dossier ne bouge pas", async () => {
  const dir = box(), old = join(dir, "painel-fichier-abc123"), text = join(dir, "painel-Ab12Cd"), fresh = join(dir, "painel-fichier-def456"), other = join(dir, "painel-autre");
  for (const d of [old, text, fresh, other]) mkdirSync(d);
  for (const d of [old, text, other]) utimesSync(d, 1, 1);
  createFiles({ multica: async () => {}, dir });
  for (let k = 0; k < 40 && (existsSync(old) || existsSync(text)); k++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(existsSync(text), false, "le texte d'une demande coupée non plus ne reste pas (#129)");
  assert.deepEqual([existsSync(old), existsSync(fresh), existsSync(other)], [false, true, true]);
});

test("les images lues quittent la mémoire au bout d'une demi-heure, même si personne n'en ouvre d'autre (#260)", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  let at = 1_000_000;
  const f = createFiles({ now: () => at, dir: box(), multica: async (args) => writeFileSync(join(args.find((a) => a.startsWith("--output-dir=")).slice(13), "a.png"), Buffer.alloc(1000)) });
  await f.read("abcd0000-0000-4000-8000-000000000001");
  at += 20 * 60_000, t.mock.timers.tick(60_000);
  assert.equal(f.kept, 1);
  at += 11 * 60_000, t.mock.timers.tick(60_000);
  assert.equal(f.kept, 0);
});
