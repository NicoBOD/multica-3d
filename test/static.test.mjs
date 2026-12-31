import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import zlib from "node:zlib";
import { createStatic, encodingOf, fresh, pageHeaders, rebrand, sendJson } from "../static.mjs";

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
