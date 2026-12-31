import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";
import { createStatic, encodingOf, fresh, modulesOf, pageHeaders, rebrand, sendJson } from "../static.mjs";

let dir, server, base, shaped = 0;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), "fichiers-"));
  await writeFile(join(dir, "app.js"), "// MARQUE\n".repeat(400));
  await writeFile(join(dir, "petit.js"), "export const a = 1;");
  await writeFile(join(dir, "photo.png"), Buffer.alloc(5000));
  const serve = createStatic({ dir, shape: (b) => (shaped++, Buffer.from(b.toString().replaceAll("MARQUE", "Atelier"))), longCache: (n) => n.endsWith(".png") });
  server = createServer(async (req, res) => {
    if (req.url === "/json") return sendJson(res, 200, { texte: "bonjour ".repeat(1000) });
    if (req.url === "/court") return sendJson(res, 201, { ok: true }, { "x-essai": "1" });
    if (!(await serve(req, res, req.url.slice(1)))) res.writeHead(404).end();
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => (server.close(), await rm(dir, { recursive: true })));
const get = async (path, headers = {}, method = "GET") => {
  const { request } = await import("node:http");
  return new Promise((ok, ko) => request(base + path, { headers, method }, async (res) => {
    const parts = [];
    for await (const d of res) parts.push(d);
    ok({ status: res.statusCode, h: res.headers, body: Buffer.concat(parts) });
  }).on("error", ko).end());
};

test("formats : brotli d'abord, gzip sinon, rien si le navigateur refuse", () => {
  assert.equal(encodingOf("gzip, deflate, br"), "br");
  assert.equal(encodingOf("gzip;q=1.0, br;q=0"), "gzip");
  assert.equal(encodingOf("identity"), null);
  assert.equal(encodingOf(undefined), null);
});

test("empreinte : comparée avec ou sans W/, parmi plusieurs", () => {
  assert.equal(fresh('"x", W/"abc"', 'W/"abc"'), true);
  assert.equal(fresh('"abc"', 'W/"abc"'), true);
  assert.equal(fresh('"autre"', 'W/"abc"'), false);
  assert.equal(fresh(undefined, 'W/"abc"'), false);
});

test("un fichier part compressé, avec la marque remplacée, et n'est préparé qu'une fois", async () => {
  const [a, b, c] = await Promise.all([get("/app.js", { "accept-encoding": "br" }), get("/app.js", { "accept-encoding": "gzip" }), get("/app.js")]);
  const text = "// Atelier\n".repeat(400);
  assert.equal(zlib.brotliDecompressSync(a.body).toString(), text);
  assert.equal(zlib.gunzipSync(b.body).toString(), text);
  assert.equal(c.body.toString(), text);
  assert.deepEqual([a.h["content-encoding"], b.h["content-encoding"], c.h["content-encoding"]], ["br", "gzip", undefined]);
  assert.equal(a.h.vary, "accept-encoding");
  assert.ok(a.body.length < 200);
  const n = shaped;
  await get("/app.js", { "accept-encoding": "br" });
  assert.equal(shaped, n);
});

test("revisite : 304 sans contenu, puis 200 si le fichier change", async () => {
  const first = await get("/app.js", { "accept-encoding": "br" }), again = await get("/app.js", { "if-none-match": first.h.etag, "accept-encoding": "gzip" });
  assert.deepEqual([again.status, again.body.length, again.h.etag], [304, 0, first.h.etag]);
  await writeFile(join(dir, "app.js"), "// changé\n".repeat(300));
  await utimes(join(dir, "app.js"), new Date(), new Date(Date.now() + 5000));
  const next = await get("/app.js", { "if-none-match": first.h.etag });
  assert.equal(next.status, 200);
  assert.match(next.body.toString(), /changé/);
});

test("une image et un petit fichier partent tels quels ; HEAD, dossier et chemin absent", async () => {
  const img = await get("/photo.png", { "accept-encoding": "br" });
  assert.equal(img.h["content-encoding"], undefined);
  assert.match(img.h["cache-control"], /max-age=604800/);
  assert.equal((await get("/petit.js", { "accept-encoding": "br" })).h["content-encoding"], undefined);
  const head = await get("/petit.js", {}, "HEAD");
  assert.deepEqual([head.status, head.body.length, head.h["content-length"]], [200, 0, "19"]);
  for (const p of ["/absent.js", "/../static.mjs", "/..%2fstatic.mjs", "/.", "/%00"]) assert.equal((await get(p)).status, 404, p);
});

test("JSON : gros, il est compressé ; court, non ; jamais gardé", async () => {
  const big = await get("/json", { "accept-encoding": "gzip, br" }), short = await get("/court", { "accept-encoding": "br" });
  assert.equal(JSON.parse(zlib.brotliDecompressSync(big.body)).texte.length, 8000);
  assert.equal(big.h["cache-control"], "no-store");
  assert.deepEqual([short.status, short.h["content-encoding"], short.h["x-essai"], JSON.parse(short.body).ok], [201, undefined, "1", true]);
});

const here = (p) => new URL(`../${p}`, import.meta.url);
test("BRAND_NAME et BRAND_LOGO : guillemets, barres et « $& » ne cassent ni un script ni la page", async () => {
  for (const name of ["Chez \"Nico\"", "A$&B", "C:\\bureau", "L’atelier d'Ana & Cie <3>"]) {
    const js = rebrand('export const NOM = "Polo Multica 3D", LOGO = "/brand/logo.svg";', "looks.js", { name, logo: name });
    const { NOM, LOGO } = await import(`data:text/javascript,${encodeURIComponent(js)}`);
    assert.deepEqual([NOM, LOGO], [`Polo ${name}`, name]);
    const html = rebrand('<title>Multica 3D</title><img alt="Multica 3D">', "index.html", { name });
    assert.doesNotMatch(html, /Multica 3D|<3>|"Nico"/), assert.equal(html.match(/</g).length, 3);
  }
  // Partout où le nom est remplacé, il est bien entre guillemets droits.
  for (const f of (await readdir(here("public/"))).filter((n) => n.endsWith(".js"))) for (const line of (await readFile(here(`public/${f}`), "utf8")).split("\n")) {
    if (/Multica 3D|\/brand\/logo\.svg/.test(line)) assert.match(line, /"[^"`]*(?:Multica 3D|\/brand\/logo\.svg)[^"`]*"/, f);
  }
});

test("chaque page annonce sa politique : ses scripts par leur empreinte, aucun cadre, aucun autre site", async () => {
  for (const f of ["public/index.html", "login.html"]) {
    const html = await readFile(here(f), "utf8"), h = pageHeaders(html), policy = h["content-security-policy"], scripts = /script-src ([^;]+)/.exec(policy)[1];
    const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    assert.ok(inline.length > 0);
    for (const code of inline) assert.ok(scripts.includes(`'sha256-${createHash("sha256").update(code).digest("base64")}'`), f);
    assert.doesNotMatch(scripts, /unsafe|\*|https?:/), assert.match(policy, /frame-ancestors 'none'/), assert.equal(h["x-frame-options"], "DENY");
    assert.doesNotMatch(html, /\son[a-z]+="/, "un gestionnaire en ligne serait refusé");
    assert.equal(pageHeaders(html.replaceAll("\n", "\r\n"))["content-security-policy"], policy, "un fichier aux fins de ligne Windows garde les mêmes empreintes");
  }
  assert.match(pageHeaders("", { logo: "https://exemple.test/a/logo.png" })["content-security-policy"], /img-src 'self' data: blob: https:\/\/exemple\.test;/);
  assert.match(pageHeaders("", { logo: "//exemple.test/logo.png" })["content-security-policy"], /img-src 'self' data: blob: exemple\.test;/);
});

test("le code a une adresse à empreinte, gardée un an ; une nouvelle version a une nouvelle adresse (#106, #285)", async (t) => {
  const box = await mkdtemp(join(tmpdir(), "versions-")), put = (n, text) => writeFile(join(box, n), text);
  t.after(() => rm(box, { recursive: true, force: true }));
  await mkdir(join(box, "vendor/three/addons"), { recursive: true });
  await Promise.all([
    put("index.html", '<html><head><link rel="stylesheet" href="/styles.css" /><script type="importmap">{"imports":{"three":"/vendor/three/t.js","three/addons/":"/vendor/three/addons/"}}</script></head><body><img src="/brand/logo.svg"><script type="module" src="/app.js"></script></body></html>'),
    put("app.js", 'import { a } from "./un.js";\nimport {\n  b,\n} from "./deux.js";\nimport("./plus-tard.js");'), put("un.js", 'export * from "./deux.js";'), put("deux.js", "export const b = 1;"), put("plus-tard.js", ""), put("sw.js", ""), put("styles.css", "a{}"), put("vendor/three/t.js", "export {}"),
  ]);
  const serve = createStatic({ dir: box }), ask = async (path, headers = {}) => {
    const got = {};
    await serve({ headers, method: "GET" }, { writeHead(status, h) { return Object.assign(got, { status, h }), this; }, end: (b) => (got.body = String(b ?? "")) }, path);
    return got;
  };
  const page = await ask("index.html"), at = (n, p = page) => new RegExp(`"/(v-[0-9a-f]{10}/${n})"`).exec(p.body)?.[1];
  assert.equal(page.h["cache-control"], "private, no-cache");
  for (const n of ["app.js", "styles.css", "vendor/three/t.js", "vendor/three/addons/"]) assert.ok(at(n), n);
  assert.match(page.body, /src="\/brand\/logo\.svg"/);
  assert.deepEqual([...page.body.matchAll(/modulepreload" href="\/v-[0-9a-f]{10}\/([\w-]+\.js)"/g)].map((m) => m[1]), ["app.js", "un.js", "deux.js"], "ce qu'il faut pour démarrer, pas ce qui attend");
  assert.match((await ask(at("app.js"))).h["cache-control"], /max-age=31536000, immutable/);
  assert.match((await ask(at("vendor/three/t.js"))).h["cache-control"], /immutable/);
  assert.equal((await ask("app.js")).h["cache-control"], "private, no-cache");
  assert.equal(await serve({ headers: {}, method: "GET" }, {}, "v-0123456789/../../static.mjs"), false);
  const build = serve.build();
  // Le fichier change avant que la page soit redemandée : l'ancienne adresse ne doit pas garder le nouveau contenu.
  await put("deux.js", "export const b = 2; // neuf");
  const mixed = await ask(at("deux.js"));
  assert.deepEqual([mixed.body.includes("neuf"), mixed.h["cache-control"]], [true, "private, no-cache"]);
  const next = await ask("index.html");
  assert.notEqual(at("app.js", next), at("app.js")), assert.notEqual(serve.build(), build), assert.notEqual(next.h.etag, page.h.etag);
  assert.equal(at("vendor/three/t.js", next), at("vendor/three/t.js"), "three.js n'est pas retéléchargé");
  assert.equal((await ask("index.html", { "if-none-match": next.h.etag })).status, 304);
});

test("les modules annoncés d'avance existent tous, et app.js est le premier", async () => {
  const names = new Set(await readdir(here("public/"))), texts = new Map();
  for (const n of names) if (n.endsWith(".js")) texts.set(n, await readFile(here(`public/${n}`), "utf8"));
  const all = modulesOf("app.js", (n) => texts.get(n));
  assert.ok(all[0] === "app.js" && all.length > 50 && all.every((n) => names.has(n)));
});
