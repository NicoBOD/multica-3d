// Langue et fuseau horaire de l'interface, au même endroit pour tous les modules.
// Le serveur remplace le fuseau par celui de TIMEZONE quand il sert ce fichier.
export const LOCALE = "fr-FR";
export const TZ = "Europe/Paris";
/** Ville des heures de prière choisie sur le serveur (PRAYER_CITY…), ou null. Remplacé lui aussi par le serveur. */
export const PRAYER = null;

/** Décalage du fuseau par rapport à UTC à l'instant t, en ms (suit l'heure d'été). */
const offsets = new Map(); // "fuseau|heure UTC" → ms (le décalage ne change qu'à une heure pile)
/** Le Maroc est revenu à l'heure GMT le 20 septembre 2026 ; bien des navigateurs et Node ne le savent pas encore. */
const MOROCCO = /^Africa\/(Casablanca|El_Aaiun)$/, MOROCCO_GMT = Date.UTC(2026, 8, 20, 1);
export function tzOffset(tz, t) {
  if (t >= MOROCCO_GMT && MOROCCO.test(tz)) return 0;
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

/** La date dont les champs UTC sont ceux de la pendule du bureau. */
export const localAt = (at, tz = TZ) => {
  const t = new Date(at).getTime();
  return new Date(t + tzOffset(tz, t));
};
/**
 * Une date écrite à l'heure du bureau, avec les options de toLocaleString. Toutes les heures affichées passent par ici :
 * écrites par le navigateur, elles seraient fausses d'une heure quand il ne connaît pas un changement récent.
 */
export const dateAt = (at, options, tz = TZ) => localAt(at, tz).toLocaleString(LOCALE, { timeZone: "UTC", ...options });
/** « 09:05 » */
export const clockAt = (at, tz = TZ) => dateAt(at, { hour: "2-digit", minute: "2-digit" }, tz);
/** Le jour, « 2026-12-31 » ; vide pour une date illisible. */
export const dayAt = (at, tz = TZ) => {
  const d = localAt(at, tz);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};
/** L'heure en nombre : 18.5 pour 18 h 30. */
export const hourAt = (at = Date.now(), tz = TZ) => {
  const d = localAt(at, tz);
  return d.getUTCHours() + d.getUTCMinutes() / 60;
};

/** « 1 ticket », « 2 tickets », « 1 200 tickets ». */
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString(LOCALE)} ${n > 1 ? many : one}`;
