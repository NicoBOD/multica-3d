// Mot de passe administrateur et sessions. Le mot de passe est gardé en empreinte scrypt dans ADMIN_PASSWORD_HASH
// ("scrypt$<sel hex>$<empreinte hex>"). Une session est un cookie HttpOnly + SameSite=Strict signé avec HMAC :
// « fin.numéro.signature ». Rien n'est gardé sur le serveur, sauf les sessions fermées avant l'heure.
// Dans le doute, tout se ferme : un réglage illisible n'ouvre jamais la porte.
import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { isLoopback, readYes } from "./config.mjs";
import { readJson, writeJson } from "./store.mjs";

const slowHash = promisify(scrypt);
export const MIN_PASSWORD = 8;
const TRIES = 5, LOCK = 15 * 60_000; // cinq erreurs, puis quinze minutes d'attente pour cette adresse
const MANY = 30, SLOW = 3000; // au-delà de 30 erreurs, toutes adresses confondues, un essai toutes les 3 secondes
const LINE = 10; // vérifications qui attendent leur tour : une seule se calcule à la fois

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 32).toString("hex")}`;
}
/** L'empreinte lue, ou null si elle est abîmée : tronquée, elle accepterait presque n'importe quel mot de passe. */
export function readHash(value) {
  const m = /^scrypt\$((?:[0-9a-f]{2}){8,64})\$([0-9a-f]{64})$/i.exec(String(value ?? "").trim());
  return m && { salt: Buffer.from(m[1], "hex"), want: Buffer.from(m[2], "hex") };
}
/** Durée d'une session en heures (SESSION_HOURS). « 7j » n'est pas un nombre : la valeur habituelle, jamais « sans fin ». */
export function readHours(value) {
  if (!String(value ?? "").trim()) return 168; // 7 jours
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return Math.min(n, 24 * 3660);
  console.error(`SESSION_HOURS « ${value} » illisible : écris un nombre d’heures, par exemple 168. Une session dure 7 jours en attendant.`);
  return 168;
}
/** L'adresse du visiteur. Un en-tête s'invente : seul compte ce qu'un relais de confiance a ajouté, en dernier. */
export function visitor(req, relays = new Set()) {
  const short = (a) => String(a ?? "").trim().replace(/^::ffff:(?=\d+\.)/i, "").slice(0, 64), trusted = (a) => isLoopback(a) || relays.has(a);
  let who = short(req.socket?.remoteAddress);
  const via = String(req.headers["x-forwarded-for"] ?? "").split(",").map(short).filter(Boolean);
  while (trusted(who) && via.length) who = via.pop();
  return who || "inconnue";
}

/** onLogout : prévient que des pages ouvertes n'ont plus de session. file : les sessions fermées, gardées d'un démarrage à l'autre. */
export function createLogin({ env = process.env, port = "", file = null, onLogout = () => {}, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const given = String(env.ADMIN_PASSWORD_HASH ?? ""), stored = readHash(given);
  if (given && !stored) console.error("ADMIN_PASSWORD_HASH est abîmée : toute connexion est refusée. Refais-la avec « npm run hash -- 'ton mot de passe' » et copie-la entière, entre apostrophes simples (le signe $ disparaît entre guillemets).");
  const hours = readHours(env.SESSION_HOURS), secure = readYes(env.COOKIE_SECURE, "COOKIE_SECURE");
  const relays = new Set(String(env.TRUSTED_PROXY ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  // L'empreinte entre dans la clé : changer de mot de passe ferme toutes les sessions.
  const key = createHmac("sha256", env.SESSION_SECRET || randomBytes(32)).update(given).digest();
  // Un navigateur ne distingue pas les ports : deux bureaux sur la même machine ne partagent pas leur cookie.
  const name = port ? `painel_${port}` : "painel", COOKIE = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`);
  const sign = (value) => createHmac("sha256", key).update(value).digest("hex");

  // ---------- sessions ----------
  let closed = new Map(), saving = Promise.resolve(); // numéro → fin prévue ; oublié une fois cette heure passée
  const live = (s) => Boolean(s) && s.end > now() && !closed.has(s.id);
  function sessionOf(req) {
    const m = given && COOKIE.exec(req.headers.cookie ?? "");
    if (!m) return null;
    let value = "";
    try {
      value = decodeURIComponent(m[1]);
    } catch {} // un cookie illisible vaut une absence de cookie
    const [, end, id, mac] = /^(\d{1,16})\.([\w-]{8,40})\.([0-9a-f]{64})$/.exec(value) ?? [];
    if (!mac || !timingSafeEqual(Buffer.from(sign(`${end}.${id}`)), Buffer.from(mac))) return null;
    const session = { id, end: Number(end) };
    return live(session) ? session : null;
  }
  function cookie(req, value, maxAge) {
    return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.round(maxAge)}${secure || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
  }
  function open(req) {
    const value = `${Math.round(now() + hours * 3600_000)}.${randomBytes(12).toString("base64url")}`;
    return cookie(req, `${value}.${sign(value)}`, hours * 3600);
  }
  async function close(req) {
    const s = sessionOf(req);
    if (s) {
      closed = new Map([...closed].filter(([, end]) => end > now())).set(s.id, s.end);
      if (file) await (saving = saving.then(() => writeJson(file, { closed: Object.fromEntries(closed) }, { mode: 0o600 })).catch((e) => console.error(`sessions : ${e.message}`)));
      onLogout();
    }
    return cookie(req, "", 0);
  }

  // ---------- essais ----------
  const failures = new Map(); // adresse → { count, at, until }
  let queue = Promise.resolve(), waiting = 0;
  const check = async (password) => typeof password === "string" && password !== "" && timingSafeEqual(stored.want, await slowHash(password, stored.salt, stored.want.length));
  const minutes = (ms) => { const n = Math.ceil(ms / 60_000); return n > 1 ? `${n} minutes` : "1 minute"; };

  /** Rend { ok } ou { status, error, after }. L'essai est compté avant d'être vérifié : quarante à la fois ne passent pas. */
  async function attempt(req, password) {
    if (!stored) return { status: 503, error: "Le mot de passe de ce bureau est mal réglé. Le journal du serveur dit comment le corriger." };
    const who = visitor(req, relays);
    for (const [k, f] of failures) if (Math.abs(now() - f.at) > LOCK) failures.delete(k); // abs : une horloge reculée bloquerait pour des heures
    const f = failures.get(who) ?? { count: 0, at: 0, until: 0 };
    if (f.until > now()) return { status: 429, error: `Trop de tentatives. Réessaie dans ${minutes(f.until - now())}.`, after: Math.ceil((f.until - now()) / 1000) };
    if (waiting >= LINE) return { status: 429, error: "Trop de tentatives en même temps. Réessaie dans quelques secondes.", after: 5 };
    Object.assign(f, { count: f.count + 1, at: now() });
    if (f.count >= TRIES) f.until = now() + LOCK;
    failures.delete(who), failures.set(who, f);
    if (failures.size > 5000) failures.delete(failures.keys().next().value);
    const crowded = [...failures.values()].reduce((n, x) => n + x.count, 0) > MANY;
    waiting++;
    const turn = queue.then(async () => {
      const ok = await check(password);
      if (!ok && crowded) await wait(SLOW);
      return ok;
    });
    queue = turn.catch(() => {}).finally(() => waiting--);
    if (await turn) return failures.delete(who), { ok: true };
    await wait(600);
    return { status: 401, error: "Mot de passe incorrect." };
  }

  return {
    enabled: Boolean(given), sessionOf, live, open, close, attempt,
    async load() {
      const raw = file && given ? await readJson(file) : null;
      for (const [id, end] of Object.entries(raw?.closed ?? {})) if (Number(end) > now()) closed.set(id, Number(end));
    },
  };
}
