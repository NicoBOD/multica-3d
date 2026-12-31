import assert from "node:assert/strict";
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkEndpoint, checkKeys, createPush, encrypt, isPrivate, post, publicKey, vapid } from "../push.mjs";

const raw = (s) => Buffer.from(s, "base64url");

test("chiffrement : l'exemple de la RFC 8291, au caractère près", () => {
  const body = encrypt("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { salt: raw("DGv6ra1nlYgDCS1FRnbzlw"), priv: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" });
  assert.equal(body.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

/** Un appareil inventé : ses clés, et de quoi déchiffrer ce qu'il reçoit. */
function phone(endpoint) {
  const ecdh = createECDH("prime256v1"), auth = randomBytes(16);
  ecdh.generateKeys();
  return {
    sub: { endpoint, keys: { p256dh: ecdh.getPublicKey("base64url"), auth: auth.toString("base64url") } },
    open(body) {
      const salt = body.subarray(0, 16), n = body[20], theirs = body.subarray(21, 21 + n), data = body.subarray(21 + n);
      const ikm = Buffer.from(hkdfSync("sha256", ecdh.computeSecret(theirs), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), theirs]), 32));
      const get = (name, len) => Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from(`Content-Encoding: ${name}\0`), len));
      const d = createDecipheriv("aes-128-gcm", get("aes128gcm", 16), get("nonce", 12));
      d.setAuthTag(data.subarray(-16));
      const out = Buffer.concat([d.update(data.subarray(0, -16)), d.final()]);
      assert.equal(out.at(-1), 2);
      return JSON.parse(out.subarray(0, -1));
    },
  };
}
/** Un faux service de notification, sur cette machine : il garde ce qu'il reçoit. */
async function service(answer = () => 201) {
  const got = [];
  const s = createServer(async (req, res) => {
    const parts = [];
    for await (const c of req) parts.push(c);
    got.push({ path: req.url, headers: req.headers, body: Buffer.concat(parts) });
    res.writeHead(answer(got.length)).end();
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  const send = async (endpoint, headers, body) => ({ status: (await fetch(`http://127.0.0.1:${s.address().port}${new URL(endpoint).pathname}`, { method: "POST", headers, body })).status, wait: 0 });
  return { got, send, end: () => new Promise((ok) => (s.close(ok), s.closeAllConnections())) };
}
const caller = (push) => async (method, body, query = "") => {
  let out;
  await push.handle({ method }, {}, "/api/push", new URL(`http://x/api/push${query}`), { send: (_r, status, b) => (out = b), readJson: async () => body });
  return out;
};
const A = "https://push.exemple.org/envoi/abc";

test("envoi : signé, chiffré, sans nom ni ticket par défaut, et groupé", async (essai) => {
  const s = await service(), dir = await mkdtemp(join(tmpdir(), "push-")), file = join(dir, "data", "push.json");
  essai.after(async () => (await s.end(), await rm(dir, { recursive: true }))); // même après un échec : un service laissé ouvert bloquerait la suite
  let t = Date.parse("2026-12-26T10:00:00Z");
  const push = createPush({ file, send: s.send, now: () => t }), call = caller(push), one = phone(A), two = phone("https://push.exemple.org/envoi/def");
  assert.deepEqual((await call("GET")), { available: true, reason: null, key: null, count: 0, on: false, detail: false });
  assert.equal(await push.tell([{ kind: "blocked" }], () => "Zoé"), null, "personne d'abonné : rien ne part");
  const { key } = await call("POST", { act: "key" });
  assert.equal((await call("POST", { act: "key" })).key, key, "la clé ne change plus");
  assert.equal((await call("POST", { act: "on", sub: one.sub })).sent, true);
  await call("POST", { act: "on", sub: two.sub, detail: true });
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o600); // Windows a ses propres droits
  // La signature se vérifie avec la clé publique annoncée.
  const { headers } = s.got[0], [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(headers.authorization), [h, c, sig] = jwt.split(".");
  assert.equal(k, key);
  const pub = raw(key), jwk = { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") };
  assert.ok(verify("sha256", Buffer.from(`${h}.${c}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, raw(sig)));
  const claims = JSON.parse(raw(c));
  assert.deepEqual([claims.aud, claims.exp - t / 1000 <= 86_400, claims.sub.startsWith("https://")], ["https://push.exemple.org", true, true]);
  assert.deepEqual([headers["content-encoding"], headers.urgency, Number(headers.ttl) > 0], ["aes128gcm", "high", true]);
  assert.match(one.open(s.got[0].body).title, /activées/);
  // Une question : l'un voit une phrase neutre, l'autre le nom et le ticket. Jamais la question.
  s.got.length = 0;
  await push.tell([{ key: "question:q1", kind: "question", agentId: "a", text: "Le code est 1234 ?", issue: { identifier: "A-1", title: "Secret" } }], () => "Zoé");
  const [m1, m2] = ["abc", "def"].map((x) => s.got.find((g) => g.path.endsWith(x))).map((g, i) => [one, two][i].open(g.body));
  assert.deepEqual(m1, { title: "Un agent attend ta réponse", body: "Ouvre le bureau pour répondre.", url: "/#t=question%3Aq1", tag: "attente" });
  assert.deepEqual([m2.title, m2.body], ["Zoé te pose une question", "Ticket A-1"]);
  assert.ok(!JSON.stringify([m1, m2]).match(/1234|Secret/));
  assert.equal(push.tell([{ kind: "blocked" }], () => null), null, "trop tôt après le précédent : il attend");
  // Le bureau redémarre : même clé, mêmes appareils.
  const again = createPush({ file, send: s.send });
  await again.load();
  assert.equal(again.count, 2);
  const id = (await import("node:crypto")).createHash("sha256").update(A).digest("base64url").slice(0, 22);
  assert.deepEqual([(await caller(again)("GET", null, `?id=${id}`)).on, (await caller(again)("GET")).key], [true, key]);
  await caller(again)("POST", { act: "off", endpoint: A });
  assert.equal(again.count, 1);
  await caller(again)("POST", { act: "clear" });
  assert.ok(!(await readFile(file, "utf8")).includes("exemple.org"));
});

test("envoi : un appareil parti est oublié, une panne est réessayée une fois", async () => {
  const error = console.error, said = [];
  console.error = (m) => said.push(m);
  const gone = await service((n) => (n === 1 ? 201 : 410)), push = createPush({ send: gone.send }), call = caller(push);
  await call("POST", { act: "key" });
  await call("POST", { act: "on", sub: phone(A).sub });
  await push.tell([{ kind: "blocked" }], () => null);
  assert.equal(push.count, 0);
  const down = await service((n) => (n === 1 ? 201 : 503)), other = createPush({ send: down.send, pause: async () => {} });
  await caller(other)("POST", { act: "key" });
  await caller(other)("POST", { act: "on", sub: phone(A).sub });
  await other.tell([{ kind: "blocked" }], () => null);
  assert.equal(down.got.length, 3);
  assert.equal(other.count, 1);
  assert.ok(said.length && said.every((m) => !m.includes("/envoi/")), "l'adresse complète ne va pas dans le journal");
  console.error = error;
  await gone.end(), await down.end();
});

test("abonnement : seulement une adresse https publique, et de vraies clés", async () => {
  for (const no of ["", "http://push.exemple.org/x", "https://localhost/x", "https://127.0.0.1/x", "https://10.0.0.4/x", "https://[::1]/x", "https://[fd00::1]/x", "https://serveur/x", "https://nas.local/x", "https://a.internal/x", "https://moi:mdp@push.exemple.org/x", "https://push.exemple.org:8443/x", "https://2130706433/x", "https://0x7f.1/x", "javascript:alert(1)", `https://push.exemple.org/${"a".repeat(2100)}`]) assert.throws(() => checkEndpoint(no), { status: 400 }, no);
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc:DEF", "https://updates.push.services.mozilla.com/wpush/v2/gAA", "https://web.push.apple.com/QOx", "https://wns2-par02p.notify.windows.com/w/?token=x"]) assert.equal(checkEndpoint(ok), ok);
  for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.100.1.1", "127.0.0.1", "0.0.0.0", "::1", "fe80::1", "fd12::1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "pas une adresse"]) assert.ok(isPrivate(ip), ip);
  for (const ip of ["142.250.75.234", "2a00:1450:4007:80e::200a"]) assert.ok(!isPrivate(ip), ip);
  const good = phone(A).sub.keys;
  assert.deepEqual(checkKeys(good), good);
  for (const k of [{}, { ...good, auth: "abc" }, { ...good, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString("base64url") }]) assert.throws(() => checkKeys(k), { status: 400 });
  // Un nom public qui mène à cette machine : l'appel s'arrête à la résolution.
  await assert.rejects(post("https://localhost/x", {}, Buffer.from("x")), { code: "EPRIVATE" });
});

test("sans mot de passe ou en démonstration : indisponible, et le dit", async () => {
  const call = caller(createPush({ reason: "Pas ici." }));
  assert.deepEqual([(await call("GET")).available, (await call("GET")).reason], [false, "Pas ici."]);
  await assert.rejects(call("POST", { act: "key" }), { status: 409 });
});

test("clé publique : 65 octets, comme l'attend le navigateur", () => {
  const e = createECDH("prime256v1");
  e.generateKeys();
  const pub = e.getPublicKey(), keys = { x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url"), d: e.getPrivateKey("base64url") };
  assert.equal(raw(publicKey(keys)).length, 65);
  assert.match(vapid(A, keys, { subject: "mailto:a@exemple.org" }), /^vapid t=[\w-]+\.[\w-]+\.[\w-]{86}, k=[\w-]{87}$/);
});

test("premier message refusé une fois : un nouvel essai, et l'appareil reste abonné", async (t) => {
  const s = await service((n) => (n === 1 ? 410 : 201)), push = createPush({ send: s.send, pause: async () => {} }), call = caller(push);
  t.after(s.end);
  await call("POST", { act: "key" });
  const said = await call("POST", { act: "on", sub: phone(A).sub });
  assert.deepEqual([said.sent, said.on, push.count, s.got.length], [true, true, 1, 2]);
});

test("abonnement refusé deux fois : oublié, et le journal dit par qui et avec quel code", async (t) => {
  const error = console.error, log = [];
  console.error = (m) => log.push(m);
  const s = await service(() => 410), push = createPush({ send: s.send, pause: async () => {} }), call = caller(push);
  t.after(() => (s.end(), (console.error = error)));
  await call("POST", { act: "key" });
  const said = await call("POST", { act: "on", sub: phone(A).sub });
  console.error = error;
  assert.deepEqual([said.sent, said.on, push.count, s.got.length], [false, false, 0, 2]);
  assert.deepEqual(log, ["notification du téléphone : push.exemple.org refuse ce nouvel abonnement (410)"]);
});

test("réseau coupé : la demande attend et repart, sauf ce qui est réglé entre-temps ou trop vieux (#168)", async () => {
  const error = console.error, plans = [], got = [];
  console.error = () => {};
  let t = 1_800_000_000_000, down = true, open = new Set(["a", "b", "c"]);
  const send = async () => {
    if (down) throw Object.assign(new Error("coupé"), { code: "ENETUNREACH" });
    return got.push(1), { status: 201 };
  };
  const push = createPush({ send, now: () => t, later: (fn, ms) => plans.push([fn, ms]), still: (i) => open.has(i.key) }), call = caller(push);
  await call("POST", { act: "key" });
  down = false, await call("POST", { act: "on", sub: phone(A).sub }), down = true, (got.length = 0);
  assert.deepEqual(await push.tell([{ key: "a", kind: "blocked" }], () => null), [false]);
  t += 60_000, await push.tell([{ key: "b", kind: "question" }], () => null);
  assert.equal(plans.length, 1, "un seul nouvel essai prévu à la fois");
  await plans[0][0]();
  assert.deepEqual(plans.map(([, ms]) => ms), [30_000, 60_000], "de plus en plus espacés");
  down = false, open.delete("a");
  await plans[1][0]();
  assert.deepEqual([got.length, plans.length], [1, 2], "parti une fois, plus rien à prévoir");
  // Tout est réglé, ou douze heures ont passé : rien ne part.
  for (const late of [() => open.clear(), () => (open = new Set(["c"]), (t += 13 * 3600_000))]) {
    open = new Set(["c"]), down = true, (t += 60_000);
    await push.tell([{ key: "c", kind: "blocked" }], () => null);
    down = false, late();
    await plans.at(-1)[0]();
    assert.equal(got.length, 1);
  }
  console.error = error;
});

test("adresse changée par le navigateur : même appareil, même réglage, aucun message (#280)", async () => {
  const error = console.error, B = `${A}-2`, C = `${A}-3`;
  let status = 201, sent = 0;
  console.error = () => {};
  const push = createPush({ send: async () => (sent++, { status }), pause: async () => {} }), call = caller(push);
  await call("POST", { act: "key" });
  await call("POST", { act: "on", sub: phone(A).sub, detail: true });
  const got = await call("POST", { act: "move", endpoint: A, sub: phone(B).sub });
  assert.deepEqual([got.on, got.detail, push.count, sent], [true, true, 1, 1]);
  // Le service a déjà refusé l'ancienne adresse : l'appareil n'est pas perdu pour autant.
  status = 410, await push.tell([{ kind: "blocked" }], () => null);
  assert.equal(push.count, 0);
  assert.equal((await call("POST", { act: "move", endpoint: B, sub: phone(C).sub })).detail, true);
  // Coupé par la personne : il ne revient pas tout seul.
  await call("POST", { act: "clear" });
  await assert.rejects(call("POST", { act: "move", endpoint: C, sub: phone(A).sub }), { status: 409 });
  // Le navigateur n'a pas dit l'ancienne adresse : prévenu quand même, sans détail.
  assert.deepEqual(await call("POST", { act: "move", endpoint: "", sub: phone(A).sub }).then((x) => [x.on, x.detail]), [true, false]);
  await assert.rejects(call("POST", { act: "move", endpoint: "", sub: { ...phone(A).sub, endpoint: "https://10.0.0.1/x" } }), { status: 400 });
  console.error = error;
});
