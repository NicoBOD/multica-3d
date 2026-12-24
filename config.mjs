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
