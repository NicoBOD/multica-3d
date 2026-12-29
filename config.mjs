// Réglages communs au serveur.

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

/**
 * Ville des heures de prière (mode muslim) : PRAYER_CITY seul pour une ville de la liste, ou avec
 * PRAYER_LAT, PRAYER_LON, PRAYER_TZ et PRAYER_METHOD pour n'importe quelle autre.
 */
export function readPrayer(env) {
  const name = String(env.PRAYER_CITY ?? "").trim().slice(0, 40);
  if (!name) return null;
  const lat = Number.parseFloat(env.PRAYER_LAT), lon = Number.parseFloat(env.PRAYER_LON);
  if (!(Math.abs(lat) <= 66 && Math.abs(lon) <= 180)) return { name };
  return { name, lat, lon, tz: readTimezone(env.PRAYER_TZ || env.TIMEZONE), ...(/^[a-z]{2,12}$/.test(env.PRAYER_METHOD ?? "") ? { method: env.PRAYER_METHOD } : {}) };
}
export const PRAYER = readPrayer(process.env);

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** Noms acceptés dans la barre d'adresse (ALLOWED_HOSTS, séparés par des virgules). Vide = tous. */
export function readHosts(value) {
  const names = String(value ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  return names.length ? new Set([...names, ...LOOPBACK]) : null;
}
/** Bloque un site malveillant qui ferait pointer son propre nom vers ce serveur (DNS rebinding). */
export function hostAllowed(header, hosts) {
  if (!hosts) return true;
  return hosts.has(String(header ?? "").toLowerCase().replace(/:\d+$/, ""));
}
export const ALLOWED_HOSTS = readHosts(process.env.ALLOWED_HOSTS);

/** Mode « à la demande » : minutes sans aucun onglet ouvert avant l'arrêt (IDLE_EXIT_MINUTES). 0 = jamais. */
export function readIdleMinutes(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export const IDLE_EXIT_MINUTES = readIdleMinutes(process.env.IDLE_EXIT_MINUTES);

/**
 * OPEN_READ=1 : montre aussi les détails (tickets, documents, historique…) sans mot de passe, en lecture seule.
 * N'agit que si le serveur n'écoute que sur cet ordinateur et qu'aucun mot de passe n'est défini.
 */
export function readOpenRead(value, host, passwordHash) {
  if (!["1", "true", "oui"].includes(String(value ?? "").trim().toLowerCase())) return false;
  if (passwordHash) return false; // la connexion décide
  if (/^(localhost|127(\.\d{1,3}){3}|\[?::1\]?)$/i.test(String(host ?? ""))) return true;
  console.error("OPEN_READ ignoré : le serveur est joignable depuis d'autres ordinateurs (HOST).");
  return false;
}

/**
 * « poste » (l'ordinateur de quelqu'un) ou « serveur » (sans écran) : deviné à la présence d'un bureau
 * graphique sous Linux, et forçable avec PROFIL. Il ne change que les valeurs par défaut.
 */
export function readProfile(env, platform = process.platform) {
  const asked = String(env.PROFIL ?? "").trim().toLowerCase();
  if (asked === "poste" || asked === "serveur") return asked;
  if (platform !== "linux") return "poste";
  return env.DISPLAY || env.WAYLAND_DISPLAY || env.XDG_CURRENT_DESKTOP ? "poste" : "serveur";
}
const RHYTHMS = { poste: { poll: 30, fast: 2 }, serveur: { poll: 60, fast: 10 } };
/** Secondes entre deux lectures complètes (poll) et deux lectures de l'état (fast). Un serveur est partagé. */
export const rhythmOf = (env, profile) => ({ poll: Number(env.POLL_SECONDS ?? RHYTHMS[profile].poll), fast: Number(env.FAST_SECONDS ?? RHYTHMS[profile].fast) });
/** Les notifications « de l'ordinateur » (notify-send) n'ont de sens que là où quelqu'un a un écran. */
export const desktopNotify = (env, profile) => env.DESKTOP_NOTIFY === "1" && profile === "poste";
