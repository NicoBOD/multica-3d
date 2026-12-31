// Notifications sur le téléphone, même page fermée (Web Push), sans dépendance : tout vient de node:crypto.
//
// Coupées tant que personne ne les active. Quand un appareil s'abonne, son navigateur donne une adresse
// chez son propre service de notification (Google, Mozilla, Apple, Microsoft) : c'est le seul appel vers
// l'extérieur, et seulement pour ces appareils. Le message part chiffré (RFC 8291) : ce service voit
// qu'un message passe, pas ce qu'il dit. Clés et abonnements : data/push.json, lisible par toi seul.

import { createCipheriv, createECDH, createHash, createPrivateKey, generateKeyPairSync, hkdfSync, randomBytes, sign } from "node:crypto";
import { chmod, mkdir, rename, writeFile } from "node:fs/promises";
import { lookup as dnsLookup } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { dirname } from "node:path";
import { OLD_PAGE } from "./health.mjs";
import { describe } from "./notify.mjs";
import { within } from "./rhythm.mjs";
import { readJson as readFileJson } from "./store.mjs";

const b64 = (buf) => Buffer.from(buf).toString("base64url");
const raw = (s) => Buffer.from(String(s ?? ""), "base64url");
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const MAX = 20, GAP = 20_000; // appareils au plus ; temps mini entre deux envois (les points suivants partent ensemble)
const LIFE = 12 * 3600; // secondes : au-delà, une demande n'est plus une nouvelle, ni pour le service ni pour nos nouveaux essais
const AGAIN = [30_000, 60_000, 2 * 60_000, 5 * 60_000, 10 * 60_000, 20 * 60_000, 30 * 60_000]; // attente avant chaque nouvel essai ; la dernière se répète

// ---------- chiffrement (RFC 8291 et 8188) ----------

/** Chiffre un texte pour un appareil. salt et priv ne servent qu'aux essais. */
export function encrypt(text, { p256dh, auth }, { salt = randomBytes(16), priv = null } = {}) {
  const ua = raw(p256dh), secret = raw(auth), ecdh = createECDH("prime256v1");
  if (priv) ecdh.setPrivateKey(raw(priv));
  else ecdh.generateKeys();
  const mine = ecdh.getPublicKey(), info = (name) => Buffer.from(`Content-Encoding: ${name}\0`);
  const ikm = Buffer.from(hkdfSync("sha256", ecdh.computeSecret(ua), secret, Buffer.concat([Buffer.from("WebPush: info\0"), ua, mine]), 32));
  const key = Buffer.from(hkdfSync("sha256", ikm, salt, info("aes128gcm"), 16)), nonce = Buffer.from(hkdfSync("sha256", ikm, salt, info("nonce"), 12));
  const c = createCipheriv("aes-128-gcm", key, nonce), body = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const size = Buffer.alloc(5);
  size.writeUInt32BE(4096), (size[4] = mine.length);
  return Buffer.concat([salt, size, mine, body]);
}

/** Prouve au service que l'envoi vient bien de ce bureau (VAPID, RFC 8292). */
export function vapid(endpoint, { d, x, y }, { subject, now = Date.now() }) {
  const part = (o) => b64(JSON.stringify(o));
  const head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", d, x, y }, format: "jwk" });
  return `vapid t=${head}.${b64(sign("sha256", Buffer.from(head), { key, dsaEncoding: "ieee-p1363" }))}, k=${publicKey({ x, y })}`;
}
export const publicKey = ({ x, y }) => b64(Buffer.concat([Buffer.from([4]), raw(x), raw(y)]));

// ---------- adresse de l'abonnement ----------
// Elle vient du navigateur, et c'est ce serveur qui l'appelle : elle ne doit jamais viser le réseau privé.

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3]]) PRIVATE.addSubnet(net, bits, "ipv4");
/** Une adresse IPv6 publique commence par 2 ou 3 (2000::/3) ; on écarte aussi celles qui en cachent une IPv4. */
const PUBLIC6 = new BlockList(), HIDDEN6 = new BlockList();
PUBLIC6.addSubnet("2000::", 3, "ipv6");
for (const [net, bits] of [["2002::", 16], ["2001::", 32], ["2001:db8::", 32]]) HIDDEN6.addSubnet(net, bits, "ipv6");
export function isPrivate(ip) {
  const kind = isIP(ip);
  if (kind === 4) return PRIVATE.check(ip, "ipv4");
  return kind !== 6 || !PUBLIC6.check(ip, "ipv6") || HIDDEN6.check(ip, "ipv6");
}

/** L'adresse, si elle peut être celle d'un service de notification ; sinon une erreur 400. */
export function checkEndpoint(value) {
  let u;
  try {
    u = new URL(String(value ?? ""));
  } catch {
    throw bad("Cet appareil n’a pas pu être ajouté. Recharge la page, puis réessaie.");
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.href.length > 2048) throw bad("Abonnement refusé : adresse non sécurisée.");
  if (isIP(host.replace(/^\[|\]$/g, "")) || !/^([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(host) || /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|onion)$/.test(host)) throw bad("Abonnement refusé : ce n’est pas un service de notification public.");
  return u.href;
}
/** Les clés données par le navigateur : un point de la courbe P-256 et 16 octets. */
export function checkKeys({ p256dh, auth } = {}) {
  const key = raw(p256dh), secret = raw(auth);
  try {
    if (key.length !== 65 || key[0] !== 4 || secret.length !== 16) throw 0;
    const e = createECDH("prime256v1");
    e.generateKeys(), e.computeSecret(key); // refuse un point hors de la courbe
  } catch {
    throw bad("Cet appareil n’a pas pu être ajouté. Recharge la page, puis réessaie.");
  }
  return { p256dh: b64(key), auth: b64(secret) };
}

/** Résout le nom au moment d'appeler et refuse toute adresse privée : un nom public peut changer de cible. */
const guarded = (host, options, done) => dnsLookup(host, { ...options, all: true }, (err, list) => {
  if (!err && (!list.length || list.some((a) => isPrivate(a.address)))) err = Object.assign(new Error("adresse privée refusée"), { code: "EPRIVATE" });
  if (err) return done(err);
  options.all ? done(null, list) : done(null, list[0].address, list[0].family);
});
/** Envoie, sans suivre de redirection. Rend le code de réponse et le délai demandé. */
export function post(endpoint, headers, body) {
  return new Promise((ok, ko) => {
    const req = request(endpoint, { method: "POST", headers: { ...headers, "content-length": body.length }, lookup: guarded, timeout: 10_000 }, (res) => {
      res.resume();
      ok({ status: res.statusCode, wait: Number(res.headers["retry-after"]) || 0 });
    });
    req.on("timeout", () => req.destroy(new Error("pas de réponse")));
    req.on("error", ko);
    req.end(body);
  });
}

// ---------- service ----------

const idOf = (endpoint) => createHash("sha256").update(endpoint).digest("base64url").slice(0, 22);

/**
 * reason = pourquoi c'est indisponible (démonstration, pas de mot de passe), ou null.
 * subject = contact donné au service de notification (PUSH_CONTACT) : jamais l'adresse du bureau.
 * still(point) = attend-il encore ? Un message en retard ne parle pas de ce qui est réglé.
 */
export function createPush({ file = null, reason = null, subject = "https://github.com/NicoBOD/multica-3d", send = post, now = () => Date.now(), pause = (ms) => new Promise((r) => setTimeout(r, ms).unref?.()), later = (fn, ms) => setTimeout(fn, ms).unref?.(), still = () => true }) {
  let keys = null, subs = [], parted = [], writing = Promise.resolve(); // parted : appareils que leur service ne connaît plus, { endpoint, detail } ; leur nouvelle adresse peut encore arriver
  let waiting = [], timer = null, lastAt = -Infinity;
  const owed = new Map(); // appareil → [{ item, at }] : ce qui n'a pas pu partir
  let tries = 0, planned = false;

  function save() {
    if (!file) return;
    const text = JSON.stringify({ keys, subs, ...(parted.length ? { parted } : {}) });
    writing = writing.catch(() => {}).then(async () => {
      await mkdir(dirname(file), { recursive: true });
      const next = `${file}.${process.pid}.tmp`;
      await writeFile(next, text, { mode: 0o600 });
      await chmod(next, 0o600); // même si le fichier provisoire existait déjà
      await rename(next, file);
    });
    return writing;
  }

  /** Rend vrai si c'est parti, faux si c'est refusé, null si la panne est passagère. fresh = premier message d'un nouvel abonnement : le service peut ne pas le connaître encore. */
  async function sendTo(sub, message, again = true, fresh = false) {
    const body = encrypt(JSON.stringify(message), sub.keys);
    const headers = { "content-type": "application/octet-stream", "content-encoding": "aes128gcm", ttl: String(LIFE), urgency: "high", topic: "attente", authorization: vapid(sub.endpoint, keys, { subject, now: now() }) };
    const host = new URL(sub.endpoint).hostname; // l'adresse complète est un secret : jamais dans le journal
    try {
      const { status, wait } = await send(sub.endpoint, headers, body);
      if (status >= 200 && status < 300) return true;
      if (status === 404 || status === 410) {
        if (fresh && again) return await pause(2000), sendTo(sub, message, false, true);
        if (fresh) console.error(`notification du téléphone : ${host} refuse ce nouvel abonnement (${status})`);
        // L'appareil s'est désabonné : on l'oublie.
        subs = subs.filter((s) => s.endpoint !== sub.endpoint);
        if (!fresh) parted = [...parted.filter((s) => s.endpoint !== sub.endpoint), { endpoint: sub.endpoint, detail: sub.detail }].slice(-MAX);
        await save();
        return false;
      }
      if (again && !fresh && (status === 429 || status >= 500)) return await pause(Math.min(60, wait || 15) * 1000), sendTo(sub, message, false);
      console.error(`notification du téléphone : ${host} a répondu ${status}`);
      return status === 429 || status >= 500 ? null : false;
    } catch (e) {
      console.error(`notification du téléphone : ${host}, ${e.code ?? e.message}`);
      return e.code === "EPRIVATE" ? false : null;
    }
  }
  /** Envoie ces points à un appareil, avec ceux qui n'avaient pas pu partir. Réseau coupé : ils attendent le prochain essai. */
  async function deliver(sub, items, nameOf) {
    const old = (owed.get(sub.endpoint) ?? []).filter((x) => within(x.at, LIFE * 1000, now()) && still(x.item)), all = [...old, ...items.map((item) => ({ item, at: now() }))];
    owed.delete(sub.endpoint);
    if (!all.length) return true;
    const ok = await sendTo(sub, messageFor(all.map((x) => x.item), nameOf, sub.detail));
    if (ok) tries = 0;
    if (ok !== null) return ok;
    owed.set(sub.endpoint, [...all, ...(owed.get(sub.endpoint) ?? [])]);
    if (!planned) (planned = true), later(() => retry(nameOf), AGAIN[Math.min(tries++, AGAIN.length - 1)]);
    return false;
  }
  function retry(nameOf) {
    planned = false;
    return Promise.all(subs.filter((s) => owed.has(s.endpoint)).map((s) => deliver(s, [], nameOf)));
  }

  /** Le message : sans nom ni ticket, sauf si la personne l'a demandé pour cet appareil. Jamais le texte d'une question. */
  function messageFor(items, nameOf, detail) {
    const plain = { title: items.length > 1 ? `${items.length} points attendent ta réponse` : "Un agent attend ta réponse", body: "Ouvre le bureau pour répondre." };
    return { ...(detail ? describe(items, nameOf) : plain), url: `/#t=${items.length > 1 ? 1 : encodeURIComponent(items[0].key ?? 1)}`, tag: "attente" };
  }

  return {
    async load() {
      const x = file ? await readFileJson(file) : null;
      if (x?.keys?.d) keys = { d: x.keys.d, x: x.keys.x, y: x.keys.y };
      subs = (Array.isArray(x?.subs) ? x.subs : []).filter((s) => {
        try {
          return keys && checkEndpoint(s.endpoint) && checkKeys(s.keys);
        } catch {
          return false;
        }
      }).slice(-MAX);
      parted = (Array.isArray(x?.parted) ? x.parted : []).filter((s) => typeof s?.endpoint === "string").slice(-MAX);
    },
    saved: () => writing.catch(() => {}),
    get count() {
      return subs.length;
    },
    /** Nouveaux points : un seul envoi pour ceux qui arrivent ensemble. */
    tell(items, nameOf) {
      if (reason || !subs.length) return (waiting = []), null;
      waiting.push(...items);
      if (!waiting.length || timer) return null;
      const left = within(lastAt, GAP, now()) ? lastAt + GAP - now() : 0;
      if (left > 0) return (timer = setTimeout(() => ((timer = null), this.tell([], nameOf)), left)), timer.unref?.(), null;
      lastAt = now();
      const some = waiting.splice(0);
      return Promise.all(subs.map((s) => deliver(s, some, nameOf)));
    },
    async handle(req, res, path, url, { send: reply, readJson }) {
      if (path !== "/api/push" || !["GET", "POST"].includes(req.method)) return false;
      const view = (endpoint) => {
        const mine = subs.find((s) => idOf(s.endpoint) === endpoint);
        return { available: !reason, reason, key: keys && publicKey(keys), count: subs.length, on: Boolean(mine), detail: Boolean(mine?.detail) };
      };
      if (req.method === "GET") return reply(res, 200, view(url.searchParams.get("id"))), true;
      if (reason) throw bad(reason, 409);
      const { act, sub, endpoint, detail } = await readJson(req);
      if (act === "key") {
        if (!keys) {
          const { d, x, y } = generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" });
          keys = { d, x, y };
          await save();
        }
        return reply(res, 200, view()), true;
      }
      if (act === "on") {
        if (!keys) throw bad("Clé manquante : recommence l’activation.", 409);
        const next = { endpoint: checkEndpoint(sub?.endpoint), keys: checkKeys(sub?.keys), detail: detail === true, at: new Date(now()).toISOString() };
        const known = subs.some((s) => s.endpoint === next.endpoint);
        if (!known && subs.length >= MAX) throw bad(`${MAX} appareils au maximum : coupe d’abord les anciens.`, 409);
        subs = [...subs.filter((s) => s.endpoint !== next.endpoint), next];
        await save();
        // Le premier message confirme que tout marche ; il n'a rien à dire de plus.
        const hello = { title: "Les notifications sont activées", body: "Tu seras prévenu ici quand un agent t’attend.", url: "/", tag: "essai" };
        const sent = known ? null : (await sendTo(next, hello, true, true)) === true;
        return reply(res, 200, { ...view(idOf(next.endpoint)), sent }), true;
      }
      // Le navigateur a changé l'adresse de l'abonnement (public/sw.js) : même appareil, même réglage, rien à lui dire.
      if (act === "move") {
        if (!keys) throw bad("Clé manquante : recommence l’activation.", 409);
        const to = checkEndpoint(sub?.endpoint), was = [...subs, ...parted].find((s) => s.endpoint === endpoint) ?? subs.find((s) => s.endpoint === to), next = { endpoint: to, keys: checkKeys(sub?.keys), detail: Boolean(was?.detail), at: new Date(now()).toISOString() };
        // Coupé d'ici ou d'ailleurs entre-temps : il ne se réabonne pas tout seul. Le navigateur peut aussi ne pas dire l'ancienne adresse.
        if (endpoint && !was) throw bad("Le bureau ne connaît plus cet appareil.", 409);
        if (!subs.includes(was) && subs.length >= MAX) throw bad(`${MAX} appareils au maximum : coupe d’abord les anciens.`, 409);
        if (was && owed.has(endpoint)) owed.set(next.endpoint, owed.get(endpoint)), owed.delete(endpoint);
        subs = [...subs.filter((s) => s !== was && s.endpoint !== next.endpoint), next], parted = parted.filter((s) => s !== was);
        await save();
        return reply(res, 200, view(idOf(next.endpoint))), true;
      }
      if (act === "off") {
        subs = subs.filter((s) => s.endpoint !== endpoint), parted = parted.filter((s) => s.endpoint !== endpoint);
        await save();
        return reply(res, 200, view()), true;
      }
      if (act === "clear") {
        subs = [], parted = [];
        await save();
        return reply(res, 200, view()), true;
      }
      throw bad(OLD_PAGE);
    },
  };
}
