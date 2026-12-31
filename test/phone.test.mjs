import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import "./three.mjs";
import { GOODBYE, manifest } from "../phone.mjs";
import { launch } from "./serveur.mjs";

globalThis.localStorage ??= { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = String(v); } };
const { createStandIn } = await import("../public/office-later.js");
const { lastDone } = await import("../public/work.js");
const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

// ---------- bureau à la demande ----------
function fake() {
  const calls = [], note = (name) => (...a) => void calls.push([name, ...a]);
  const real = Object.fromEntries(["setHour", "setWeather", "setCampus", "update", "setPaused", "goTo", "focus", "highlight"].map((n) => [n, note(n)]));
  return { calls, real: Object.assign(real, { places: () => [{ id: "tout" }], place: "facade" }) };
}
const host = { classList: { add() {}, remove() {} } };

test("bureau à la demande : rien ne se charge tant que l'on ne va pas en 3D", async () => {
  let built = 0, placed = 0;
  const { calls, real } = fake(), office = createStandIn(host, { onPlace: () => placed++ }, async () => (built++, real));
  office.setHour(12), office.setHour(18), office.update({ n: 1 }), office.update({ n: 2 });
  office.setCampus({ mode: "um", key: "a" }), office.setCampus({ groupBy: "runtime" });
  office.highlight("x"), office.visit({}), office.setPaused(true), office.delights.ended([]);
  assert.deepEqual([office.ready, office.places(), office.place, office.walking, office.campus.key, office.following], [false, [], "tout", false, "a", null]);
  assert.equal(built, 0);
  office.setPaused(false), office.goTo("reunion"), office.setPaused(false);
  await office.load();
  assert.equal(built, 1, "un seul chargement, même demandé trois fois");
  assert.deepEqual(calls, [["setHour", 18], ["update", { n: 2 }], ["setCampus", { mode: "um", key: "a", groupBy: "runtime" }], ["goTo", "reunion"], ["setPaused", false]]);
  assert.deepEqual([office.ready, office.place, office.places().length, placed], [true, "facade", 1, 1]);
  office.highlight("y");
  assert.deepEqual(calls.at(-1), ["highlight", "y"], "ensuite, tout va au vrai bureau");
});

test("bureau à la demande : après une panne de réseau, le prochain essai recommence", async () => {
  let n = 0, failed = 0;
  const { real } = fake(), office = createStandIn(host, { onFail: () => failed++ }, async () => { if (!n++) throw new Error("réseau"); return real; });
  office.setPaused(false);
  await new Promise((r) => setTimeout(r));
  assert.deepEqual([failed, office.ready], [1, false]);
  await office.load();
  assert.equal(office.ready, true);
});

test("sans 3D, le reste de la page démarre : une panne se dit une fois, et la page n'attend jamais la scène", async () => {
  let failed = [];
  const office = createStandIn(host, { onFail: (e) => failed.push(e.message) }, async () => { throw new Error("Error creating WebGL context."); });
  office.update({ n: 1 }), office.setPaused(false), office.goTo("reunion"), office.focus("a");
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(failed, ["Error creating WebGL context."], "un seul message, même avec des gestes en attente");
  assert.deepEqual([office.ready, office.places(), office.campus.mode], [false, [], "sede"]);
  assert.doesNotMatch(await read("public/app.js"), /await openOffice/);
});

test("bureau à la demande : la doublure connaît tout ce que l'application demande au bureau", async () => {
  const office = createStandIn(host, {}, async () => ({})), app = await read("public/app.js");
  const asked = new Set([...app.matchAll(/\boffice\.([a-zA-Z]+)/g)].map((m) => m[1]));
  assert.deepEqual([...asked].filter((k) => !(k in office)), []);
  const scenes = new Set([...app.matchAll(/\boffice\.delights\.([a-zA-Z]+)/g)].map((m) => m[1]));
  assert.deepEqual([...scenes].filter((k) => !(k in office.delights)), []);
});

// ---------- accueil ----------
test("accueil : les dernières fins, une fois par ticket, la plus récente d'abord", () => {
  const run = (id, end, status = "completed", issue = null) => ({ id, end, status, issue });
  const got = lastDone([run("a", "2026-01-01T08", "completed", "t1"), run("b", "2026-01-01T09", "failed", "t1"), run("c", null, "running"), run("d", "2026-01-01T10"), run("e", "2026-01-01T07"), run("f", "2026-01-01T11", "cancelled")], 2);
  assert.deepEqual(got.map((r) => r.id), ["d", "b"]);
});

// ---------- service worker ----------
async function worker(pushManager = {}) {
  const on = {}, store = new Map(), shown = [], w = { net: async () => new Response("") , store, shown };
  const cache = { put: async (k, r) => void store.set(k, r), match: async (k) => store.get(k)?.clone(), keys: async () => [...store.keys()].map((k) => ({ url: `https://b.test${k}` })), delete: async (r) => store.delete(new URL(r.url).pathname) };
  const self = { addEventListener: (k, f) => (on[k] = f), skipWaiting() {}, registration: { showNotification: async (...a) => void shown.push(a), pushManager } };
  vm.runInNewContext(await read("public/sw.js"), { self, caches: { open: async () => cache, keys: async () => [] }, clients: {}, location: { origin: "https://b.test" }, URL, Response, setTimeout: () => 0, fetch: (...a) => w.net(...a), Promise });
  w.get = async (path, { mode = "cors", method = "GET", headers = {}, origin = "https://b.test" } = {}) => {
    let answer = null;
    const waits = [];
    on.fetch({ request: { url: origin + path, method, mode, headers: new Headers(headers) }, respondWith: (p) => (answer = p), waitUntil: (p) => waits.push(p) });
    const res = answer && (await answer);
    await Promise.all(waits);
    return res && res.text();
  };
  w.moved = async (e) => {
    const waits = [];
    on.pushsubscriptionchange({ ...e, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  w.push = async (data) => {
    const waits = [];
    on.push({ data: { json: () => JSON.parse(data) }, waitUntil: (p) => waits.push(p) });
    await Promise.all(waits);
  };
  return w;
}
const page = (text, type = "text/html", status = 200, headers = {}) => {
  const r = new Response(text, { status, headers: { "content-type": type, ...headers } });
  Object.defineProperty(r, "type", { value: "basic" });
  const clone = r.clone.bind(r);
  r.clone = () => Object.defineProperty(clone(), "type", { value: "basic" });
  return r;
};
const down = async () => { throw new TypeError("réseau"); };

test("service worker : jamais /api, ni une écriture, ni un autre site", async () => {
  const w = await worker();
  for (const [path, o] of [["/api/office"], ["/api/events"], ["/models/x.glb"], ["/sw.js"], ["/app.js", { method: "POST" }], ["/app.js", { headers: { range: "bytes=0-1" } }], ["/x.js", { origin: "https://ailleurs.test" }]]) assert.equal(await w.get(path, o), null, path);
});

test("service worker : le réseau d'abord, la copie seulement s'il ne répond pas", async () => {
  const w = await worker();
  w.net = async () => page("v1", "text/javascript");
  assert.equal(await w.get("/app.js?x=1"), "v1");
  w.net = async () => page("v2", "text/javascript");
  assert.equal(await w.get("/app.js"), "v2", "une nouvelle version passe tout de suite");
  w.net = down;
  assert.equal(await w.get("/app.js"), "v2");
  await assert.rejects(w.get("/jamais-vu.js"));
});

test("service worker : la page de connexion n'est jamais gardée à la place du bureau", async () => {
  const w = await worker(), nav = { mode: "navigate" }, app = '<script type="module" src="/app.js"></script>';
  w.net = async () => page("connexion");
  assert.equal(await w.get("/", nav), "connexion");
  assert.equal(w.store.size, 0);
  w.net = async () => page(app);
  await w.get("/", nav);
  w.net = async () => page("connexion");
  assert.equal(await w.get("/", nav), "connexion", "session finie : la connexion s'affiche");
  w.net = async () => page("relais en panne", "text/html", 502);
  assert.equal(await w.get("/", nav), app);
  // Ses fichiers aussi : sans eux, la page reste vide (#163).
  w.net = async () => page("console.log(1)", "text/javascript");
  await w.get("/app.js");
  w.net = async () => page("relais en panne", "text/html", 503);
  assert.deepEqual([await w.get("/app.js"), await w.get("/jamais-vu.js")], ["console.log(1)", "relais en panne"]);
  w.store.delete("/app.js");
  w.net = async () => page("refusé", "text/plain", 401);
  await w.get("/app.js");
  assert.deepEqual([...w.store.keys()], ["/"], "un refus ne se garde pas");
});

test("service worker : un fichier à empreinte vient de la copie, et une nouvelle page efface ceux de l'ancienne version (#106)", async () => {
  const w = await worker(), nav = { mode: "navigate" }, html = (v) => `<script src="/v-${v}/vendor/x"></script><script type="module" src="/v-${v}/app.js"></script>`, A = "aaaaaaaaaa", B = "bbbbbbbbbb";
  w.net = async () => page(html(A));
  await w.get("/", nav);
  w.net = async () => page("code A", "text/javascript", 200, { "cache-control": "private, max-age=31536000, immutable" });
  await w.get(`/v-${A}/app.js`), await w.get("/pas-de-version.js");
  let asked = 0;
  w.net = async () => (asked++, page("autre", "text/javascript"));
  assert.deepEqual([await w.get(`/v-${A}/app.js`), asked], ["code A", 0], "rien n'est redemandé");
  w.net = async () => page("code B", "text/javascript", 200, { "cache-control": "private, no-cache" });
  assert.equal(await w.get(`/v-${A}/tard.js`), "code B");
  assert.ok(!w.store.has(`/v-${A}/tard.js`), "le code d'une autre version ne se garde pas sous cette adresse");
  w.net = async () => page(html(B));
  assert.equal(await w.get("/", nav), html(B));
  assert.deepEqual([...w.store.keys()], ["/", "/pas-de-version.js"]);
});

test("service worker : la première page à empreinte efface les fichiers nus de la version d'avant", async () => {
  const w = await worker(), nav = { mode: "navigate" };
  w.store.set("/", page('<script type="module" src="/app.js"></script>')), w.store.set("/app.js", page("vieux", "text/javascript")), w.store.set("/brand/logo.svg", page("", "image/svg+xml"));
  w.net = async () => page('<script type="module" src="/v-aaaaaaaaaa/app.js"></script>');
  await w.get("/", nav);
  assert.deepEqual([...w.store.keys()], ["/", "/brand/logo.svg"]);
});

test("service worker : un message illisible ou une adresse d'ailleurs donnent la notification neutre", async () => {
  const w = await worker();
  await w.push("{cassé"), await w.push(JSON.stringify({ title: "T", url: "https://ailleurs.test/" })), await w.push(JSON.stringify({ url: "//ailleurs.test" }));
  assert.deepEqual(w.shown.map(([t, o]) => [t, o.data.url]), [["Un agent attend ta réponse", "/#t=1"], ["T", "/#t=1"], ["Un agent attend ta réponse", "/#t=1"]]);
});

test("service worker : une nouvelle adresse d'abonnement remplace l'ancienne, et un refus se dit (#280)", async () => {
  const sub = (endpoint) => ({ endpoint, options: {}, toJSON: () => ({ endpoint }) }), sent = [], fresh = sub("https://p.test/2");
  const w = await worker({ subscribe: async () => fresh, getSubscription: async () => sub("https://p.test/3") });
  w.net = async (_url, o) => (sent.push(JSON.parse(o.body)), new Response("{}"));
  await w.moved({ oldSubscription: sub("https://p.test/1") }), await w.moved({ oldSubscription: null });
  assert.deepEqual(sent, [{ act: "move", endpoint: "https://p.test/1", sub: { endpoint: "https://p.test/2" } }, { act: "move", endpoint: "", sub: { endpoint: "https://p.test/3" } }]);
  assert.equal(w.shown.length, 0);
  // Session finie : la personne l'apprend, et la page saura quelle adresse remplacer.
  w.net = async () => new Response("{}", { status: 401 });
  await w.moved({ oldSubscription: sub("https://p.test/1") });
  assert.deepEqual([w.shown.length, await w.store.get("/abonnement-deplace").text()], [1, "https://p.test/1"]);
  w.net = async () => new Response("{}", { status: 409 });
  await w.moved({ oldSubscription: sub("https://p.test/1") });
  assert.equal(w.shown.length, 1, "coupé exprès : rien à dire");
});

// ---------- manifeste et routes ----------
test("manifeste : les icônes annoncées existent, la marque de l'installation s'applique", async () => {
  const text = await read("public/manifest.webmanifest"), m = JSON.parse(text);
  for (const i of m.icons.filter((i) => i.type === "image/png")) {
    const png = await readFile(new URL(`../public${i.src}`, import.meta.url));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes);
  }
  const mine = JSON.parse(manifest(text, { name: "Atelier", logo: "https://x.test/l.svg" }));
  assert.deepEqual([mine.short_name, mine.icons.length, mine.name.includes("Atelier")], ["Atelier", 1, true]);
  assert.match(GOODBYE, /unregister/);
});

test("avant la connexion : le nom et l'icône seulement ; après PHONE_APP=0, un service worker qui s'efface", async () => {
  const run = async (env, look) => {
    const s = await launch(0, env);
    try {
      await look((path, o) => fetch(`http://127.0.0.1:${s.port}${path}`, o));
    } finally {
      await s.stop();
    }
  };
  await run({ DEMO: "1", ADMIN_PASSWORD_HASH: "scrypt$00$00" }, async (get) => {
    const m = await get("/manifest.webmanifest");
    assert.deepEqual([m.status, m.headers.get("content-type").split(";")[0]], [200, "application/manifest+json"]);
    assert.deepEqual(await Promise.all(["/brand/icon-192.png", "/sw.js", "/home.js", "/api/push"].map(async (p) => (await get(p)).status)), [200, 401, 401, 401]);
  });
  await run({ DEMO: "1", PHONE_APP: "0" }, async (get) => {
    assert.match(await (await get("/sw.js")).text(), /unregister/);
    const push = await (await get("/api/push")).json();
    assert.deepEqual([push.available, push.key], [false, null]);
    assert.equal((await get("/api/push", { method: "POST", body: "{}" })).status, 403, "sans l'en-tête du bureau, une écriture est refusée");
  });
});
