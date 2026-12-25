// Rappel avant la prière : faut-il prévenir maintenant, et que dire ? Les règles seules, utilisées par le
// serveur (notification de l'ordinateur) et par la page (message, si l'ordinateur ne prévient pas).
import { LOCALE, tzOffset } from "./locale.js";
import { PRAYERS, moment } from "./prayer.js";

const MIN = 60_000;
export const MINUTES = [5, 10, 15, 20, 30];
export const IDS = PRAYERS.map((p) => p.id);
export const DEFAULTS = { on: false, minutes: 10, prayers: IDS };

/** Remet des réglages venus d'un fichier ou d'une page dans les valeurs permises. */
export function cleanReminder(x = {}) {
  const list = Array.isArray(x?.prayers) ? IDS.filter((id) => x.prayers.includes(id)) : IDS;
  return { on: x?.on === true, minutes: MINUTES.includes(Number(x?.minutes)) ? Number(x.minutes) : DEFAULTS.minutes, prayers: list };
}

/** Le rappel à donner à l'instant t : { key, title, body }, ou null. */
export function reminderAt(t, { on, minutes, prayers }, place, shift) {
  if (!on) return null;
  const s = moment(t, place, { shift });
  // L'Aïd suit le Fajr : il se règle avec lui.
  const p = [...s.list, s.next].find((x) => x.at && prayers.includes(x.id === "aid" ? "fajr" : x.id) && t >= x.at - minutes * MIN && t < x.at - MIN / 2);
  if (!p) return null;
  const left = Math.max(1, Math.round((p.at - t) / MIN));
  const at = new Date(p.at + tzOffset(place.tz, p.at)).toLocaleTimeString(LOCALE, { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
  const fast = s.season === "ramadan" && !p.tomorrow;
  return {
    key: `${p.id}:${p.at}`,
    title: `${p.label} dans ${left} min`,
    body: fast && p.id === "maghrib" ? `Rupture du jeûne à ${at}.` : fast && p.id === "fajr" ? `Appel à ${at}, début du jeûne.` : p.id === "aid" ? `À ${at}.` : `Appel à ${at}.`,
  };
}
