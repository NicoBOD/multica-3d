// Réglages communs au serveur. Une valeur refusée est toujours dite au démarrage, avec ce qui la remplace.
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { METHODS, placeNamed } from "./public/prayer.js";
import { GUIDE } from "./public/guide.js";

/** Un nombre écrit à la main : la virgule vaut le point. NaN si ce n'en est pas un. */
const numberIn = (value) => (/^[+-]?(\d+[.,]?\d*|[.,]\d+)$/.test(String(value ?? "").trim()) ? Number(String(value).trim().replace(",", ".")) : NaN);
/** Un délai en secondes. Vide : la valeur par défaut. Illisible ou hors limites, une minuterie tournerait sans pause : la valeur par défaut aussi. */
export function readSeconds(value, name, otherwise, { min = 1, max = 86_400 } = {}) {
  if (!String(value ?? "").trim()) return otherwise;
  const n = numberIn(value);
  if (n >= min && n <= max) return n;
  console.error(`${name} « ${value} » refusé : écris un nombre de secondes, de ${min} à ${max}. Le bureau garde ${otherwise}.`);
  return otherwise;
}

/** La version du bureau : « 1.0.0 (a1b2c3d) », sans le commit quand le dossier ne vient pas de git. */
export async function readRelease(root = fileURLToPath(new URL(".", import.meta.url))) {
  const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  // Sans .git ici, git répondrait pour un dépôt qui contient ce dossier.
  const commit = existsSync(join(root, ".git")) ? await promisify(execFile)("git", ["rev-parse", "--short", "HEAD"], { cwd: root, timeout: 5000 }).then((r) => r.stdout.trim(), () => "") : "";
  return commit ? `${version} (${commit})` : version;
}

/** Fuseau horaire de l'interface et des tâches planifiées (TIMEZONE, Europe/Paris par défaut). */
export function readTimezone(value) {
  const tz = value || "Europe/Paris";
  try {
    new Intl.DateTimeFormat("fr-FR", { timeZone: tz });
    return tz;
  } catch {
    console.error(`TIMEZONE « ${tz} » inconnu : Europe/Paris est utilisé.`);
    return "Europe/Paris";
  }
}
export const TIMEZONE = readTimezone(process.env.TIMEZONE);

/** Où est le guide (DOCS_URL) : l'adresse d'un dossier qui contient configuration.md. Vide ou illisible : celui du projet. */
export function readDocs(value) {
  const v = String(value ?? "").trim();
  if (!v) return GUIDE;
  if (URL.canParse(v) && /^https?:$/.test(new URL(v).protocol) && !/\s/.test(v)) return `${new URL(v).href.replace(/\/+$/, "")}/`; // href : sans guillemet ni chevron, elle va dans des liens
  console.error(`DOCS_URL « ${v} » refusé : écris une adresse entière, qui commence par https://. Le guide du projet est utilisé.`);
  return GUIDE;
}
export const DOCS = readDocs(process.env.DOCS_URL);

/**
 * Ville des heures de prière (mode muslim) : PRAYER_CITY seul pour une ville de la liste, ou avec
 * PRAYER_LAT, PRAYER_LON, PRAYER_TZ et PRAYER_METHOD pour n'importe quelle autre. Pour une ville de la liste,
 * chacun de ces réglages remplace sa valeur ; ce qui n'est pas compris est signalé, jamais ignoré en silence.
 */
export function readPrayer(env) {
  const name = String(env.PRAYER_CITY ?? "").trim().slice(0, 40);
  if (!name) {
    if (["LAT", "LON", "TZ", "METHOD"].some((k) => env[`PRAYER_${k}`])) console.error("Les réglages PRAYER_LAT, PRAYER_LON, PRAYER_TZ et PRAYER_METHOD sont ignorés : il manque PRAYER_CITY.");
    return null;
  }
  const lat = numberIn(env.PRAYER_LAT), lon = numberIn(env.PRAYER_LON), placed = Math.abs(lat) <= 66 && Math.abs(lon) <= 180;
  const known = placeNamed(name), asked = String(env.PRAYER_METHOD ?? "").trim().toLowerCase(), method = Object.hasOwn(METHODS, asked) ? asked : null;
  if (!placed && (!known || env.PRAYER_LAT || env.PRAYER_LON)) console.error(`PRAYER_CITY « ${name} » : ${known ? "" : "cette ville n’est pas dans la liste ; "}il faut PRAYER_LAT (de -66 à 66) et PRAYER_LON (de -180 à 180). ${known ? "Celles de la liste sont utilisées" : "Une autre ville est utilisée, à changer dans le panneau des heures de prière"}.`);
  if (asked && !method) console.error(`PRAYER_METHOD « ${asked} » inconnue : le réglage est ignoré. Méthodes : ${Object.keys(METHODS).join(", ")}.`);
  if (!known && !placed) return { name };
  const tz = env.PRAYER_TZ || !known ? { tz: readTimezone(env.PRAYER_TZ || env.TIMEZONE) } : {}; // une ville de la liste garde son fuseau
  return { name: known?.name ?? name, ...(placed ? { lat, lon } : {}), ...tz, ...(method ? { method } : {}) };
}
export const PRAYER = readPrayer(process.env);

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** Noms acceptés dans la barre d'adresse (ALLOWED_HOSTS, séparés par des virgules). Vide = tous. */
export function readHosts(value) {
  // « https://nom:3050/ » : seul le nom compte, comme dans l'en-tête Host lu par hostAllowed.
  const names = String(value ?? "").split(",").map((s) => s.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/\/.*$/, "").replace(/:\d+$/, "")).filter(Boolean);
  for (const n of names) if (!/^([\w.-]+|\[[\da-f:.]+\])$/.test(n)) console.error(`ALLOWED_HOSTS : « ${n} » n’est pas un nom de site, aucune adresse ne lui correspondra.`);
  return names.length ? new Set([...names, ...LOOPBACK]) : null;
}
/** Bloque un site malveillant qui ferait pointer son propre nom vers ce serveur (DNS rebinding). */
export function hostAllowed(header, hosts) {
  if (!hosts) return true;
  return hosts.has(String(header ?? "").toLowerCase().replace(/:\d+$/, ""));
}
export const ALLOWED_HOSTS = readHosts(process.env.ALLOWED_HOSTS);
/** Une adresse de cet ordinateur seul. */
export const isLoopback = (host) => /^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i.test(String(host ?? ""));
/**
 * Sans ALLOWED_HOSTS, un bureau local, réel et sans mot de passe n'accepte que les noms qu'un site malveillant ne peut pas
 * faire pointer vers lui : cet ordinateur, une adresse IP en chiffres, un nom sans point ou de réseau local (.local, .lan…), un nom Tailscale,
 * celui de PUBLIC_URL, et une fin qui mêle lettres et chiffres (multica.3d) : Internet n'en a pas, elle vient du fichier hosts.
 * Avec un mot de passe, un tel site ne verrait que la page de connexion : tous les noms passent, comme avant.
 */
export function guardedHosts({ allowed, host, open, publicUrl }) {
  if (allowed || !open || !isLoopback(host)) return allowed;
  const own = URL.canParse(publicUrl ?? "") ? new URL(publicUrl).hostname : null;
  return { has: (name) => LOOPBACK.includes(name) || name === own || /^\d{1,3}(\.\d{1,3}){3}$|^\[[\da-f:.]+\]$|^[\w-]+$|\.(localhost|local|lan|internal|home\.arpa|ts\.net)$|\.(?=[a-z]*\d)(?=\d*[a-z])[a-z\d]+$/.test(name) };
}
/**
 * Demande passée par un relais, d'après ses en-têtes ou son HTTP/1.0 : aucun navigateur ne le parle plus, nginx réglé
 * au plus court, si. L'absence de ces signes ne prouve rien : un relais peut n'en laisser aucun.
 */
export const relayed = (req) => req.httpVersion === "1.0" || ["x-forwarded-for", "x-forwarded-host", "x-forwarded-proto", "x-real-ip", "forwarded", "via", "cf-connecting-ip", "tailscale-user-login"].some((h) => req.headers[h]);

/** Un réglage oui/non. Une valeur inconnue est signalée, et vaut non. */
export function readYes(value, name) {
  const v = String(value ?? "").trim().toLowerCase();
  if (["1", "true", "oui", "yes", "on"].includes(v)) return true;
  if (!["", "0", "false", "non", "no", "off"].includes(v)) console.error(`${name} « ${value} » n’est pas compris : écris 1 pour oui, 0 pour non. Le réglage est ignoré.`);
  return false;
}

/** Mode « à la demande » : minutes sans aucun onglet ouvert avant l'arrêt (IDLE_EXIT_MINUTES). 0 = jamais. */
export function readIdleMinutes(value) {
  const n = numberIn(value), text = String(value ?? "").trim();
  if (n > 0) return n;
  if (text && n !== 0) console.error(`IDLE_EXIT_MINUTES « ${text} » refusé : écris un nombre de minutes. Le bureau ne s’éteindra pas tout seul.`);
  return 0;
}
export const IDLE_EXIT_MINUTES = readIdleMinutes(process.env.IDLE_EXIT_MINUTES);

/**
 * OPEN_READ=1 : montre aussi les détails (tickets, documents, historique…) sans mot de passe, en lecture seule.
 * N'agit que si le serveur n'écoute que sur cet ordinateur et qu'aucun mot de passe n'est défini.
 */
export function readOpenRead(value, host, passwordHash) {
  if (!readYes(value, "OPEN_READ")) return false;
  if (passwordHash) return false; // la connexion décide
  if (isLoopback(host)) return true;
  console.error("OPEN_READ ignoré : le serveur est joignable depuis d’autres ordinateurs (HOST).");
  return false;
}

/**
 * « poste » (l'ordinateur de quelqu'un) ou « serveur » (sans écran) : deviné à la présence d'un bureau
 * graphique sous Linux, et forçable avec PROFIL. Il ne change que les valeurs par défaut.
 */
export function readProfile(env, platform = process.platform) {
  const asked = String(env.PROFIL ?? "").trim().toLowerCase();
  if (asked === "poste" || asked === "serveur") return asked;
  const guess = platform !== "linux" || env.DISPLAY || env.WAYLAND_DISPLAY || env.XDG_CURRENT_DESKTOP ? "poste" : "serveur";
  if (asked) console.error(`PROFIL « ${asked} » inconnu : écris poste ou serveur. Le bureau a choisi « ${guess} ».`);
  return guess;
}
const RHYTHMS = { poste: { poll: 30, fast: 2 }, serveur: { poll: 60, fast: 10 } };
/** Secondes entre deux lectures complètes (poll) et deux lectures de l'état (fast). Un serveur est partagé. */
export const rhythmOf = (env, profile) => ({ poll: readSeconds(env.POLL_SECONDS, "POLL_SECONDS", RHYTHMS[profile].poll), fast: readSeconds(env.FAST_SECONDS, "FAST_SECONDS", RHYTHMS[profile].fast) });
/** Les notifications « de l'ordinateur » (notify-send) n'ont de sens que là où quelqu'un a un écran. */
export const desktopNotify = (env, profile) => readYes(env.DESKTOP_NOTIFY, "DESKTOP_NOTIFY") && profile === "poste";
