// Les dates de la démonstration : des horaires fixes, et un décor qui avance avec les jours quand on la laisse allumée.
import { TZ, tzOffset } from "./public/locale.js";

export const DAY = 86_400_000;
const iso = (ms) => new Date(ms).toISOString();

/** Les départs d'un horaire { h, m, days }, du plus proche au plus lointain ; way : 1 pour les prochains, -1 pour les derniers. */
export function departures({ h, m = 0, days = null }, now, count = 1, way = 1) {
  const today = Math.floor((now + tzOffset(TZ, now)) / DAY) * DAY, out = [];
  for (let n = 0; out.length < count; n += way) {
    const local = today + n * DAY + (h * 60 + m) * 60_000, t = local - tzOffset(TZ, local - tzOffset(TZ, local));
    if ((!days || days.includes(new Date(local).getUTCDay())) && (way > 0 ? t > now : t <= now)) out.push(t);
  }
  return out;
}
/** Le même horaire, écrit comme dans Multica. */
export const cronOf = ({ h, m = 0, days = null }) => `${m} ${h} * * ${days ? days.join(",").replace("1,2,3,4,5", "1-5") : "*"}`;

/**
 * Fait glisser les dates écrites au démarrage : les instants d'un jour toutes les 24 heures, les échéances à minuit (heure universelle).
 * Ce qu'un visiteur a écrit entre-temps est plus récent que « start » : il ne part pas dans le futur.
 */
export function createSlide(start, roots) {
  const dayOf = (ms) => iso(ms).slice(0, 10);
  let day = dayOf(start);
  const clock = { start };
  clock.roll = (now = Date.now()) => {
    const from = clock.start, late = Math.max(0, Math.floor((now - from) / DAY)) * DAY, gap = Date.parse(dayOf(now)) - Date.parse(day);
    if (!late && gap <= 0) return;
    const moved = (key, v) => {
      if (/^\d{4}-\d\d-\d\d$/.test(v)) return dayOf(Date.parse(v) + gap);
      const at = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? Date.parse(v) : NaN;
      return at <= from || (at && /next|due/.test(key)) ? iso(at + late) : v;
    };
    const seen = new Set();
    const walk = (x) => {
      if (!x || typeof x !== "object" || seen.has(x)) return;
      seen.add(x);
      if (x instanceof Map) return x.forEach(walk);
      for (const [k, v] of Object.entries(x)) typeof v === "string" ? (x[k] = moved(k, v)) : walk(v);
    };
    roots().forEach(walk);
    clock.start += late, (day = dayOf(now));
  };
  return clock;
}
