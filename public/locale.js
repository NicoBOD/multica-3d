// Langue et fuseau horaire de l'interface, au même endroit pour tous les modules.
// Le serveur remplace le fuseau par celui de TIMEZONE quand il sert ce fichier.
export const LOCALE = "fr-FR";
export const TZ = "Europe/Paris";

/** Décalage du fuseau par rapport à UTC à l'instant t, en ms (suit l'heure d'été). */
const offsets = new Map(); // "fuseau|heure UTC" → ms (le décalage ne change qu'à une heure pile)
export function tzOffset(tz, t) {
  const slot = Math.floor(t / 1_800_000);
  const key = `${tz}|${slot}`;
  if (offsets.has(key)) return offsets.get(key);
  const at = slot * 1_800_000;
  let off;
  try {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
        .formatToParts(at)
        .map((x) => [x.type, x.value]),
    );
    off = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at;
  } catch {
    off = tz === TZ ? 0 : tzOffset(TZ, t); // fuseau inconnu : celui de l'interface
  }
  if (offsets.size > 5000) offsets.clear();
  offsets.set(key, off);
  return off;
}
