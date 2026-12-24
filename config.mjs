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
