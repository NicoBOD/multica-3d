// Calendrier hégirien : les jours d'un mois et ses temps forts. Les règles seules, sans affichage.
// Les dates sont calculées : l'observation du croissant peut les déplacer d'un jour.
import { hijri } from "./prayer.js";

const DAY = 86_400_000;
const civilOf = (t) => {
  const x = new Date(t);
  return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), dow: x.getUTCDay() };
};
const stamp = ({ y, m, d }) => Date.UTC(y, m - 1, d);
export const addDays = (day, n) => civilOf(stamp(day) + n * DAY);
export const daysBetween = (a, b) => Math.round((stamp(b) - stamp(a)) / DAY);

/** kind : "fete" (on ne jeûne pas), "jeune" (jeûne recommandé), "ramadan", "repere". */
const EVENTS = [
  { m: 1, d: 1, id: "an", kind: "repere", label: "Nouvel an hégirien" },
  { m: 1, d: 10, id: "achoura", kind: "jeune", label: "Achoura", note: "Jeûne recommandé, avec la veille." },
  { m: 9, d: 1, id: "ramadan", kind: "ramadan", label: "Début du Ramadan" },
  { m: 10, d: 1, id: "fitr", kind: "fete", label: "Aïd al-Fitr", note: "Fin du Ramadan. On ne jeûne pas ce jour-là." },
  { m: 12, d: 9, id: "arafat", kind: "jeune", label: "Jour d’Arafat", note: "Jeûne recommandé pour qui n’est pas en pèlerinage." },
  { m: 12, d: 10, id: "adha", kind: "fete", label: "Aïd al-Adha", note: "On ne jeûne pas ce jour-là." },
];
const WHITE = { id: "blanc", kind: "blanc", label: "Jour blanc", note: "Jeûne recommandé." };
const TACHRIQ = { id: "tachriq", kind: "fete", label: "Jour de tachriq", note: "On ne jeûne pas ce jour-là." };
const FASTING = { id: "jeune-ramadan", kind: "ramadan", label: "Ramadan", note: "Jour de jeûne." };

/** Ce qui marque une date hégirienne, ou null. */
export function eventOf(h) {
  const e = EVENTS.find((x) => x.m === h.m && x.d === h.d);
  if (e) return e;
  if (h.m === 12 && h.d >= 11 && h.d <= 13) return TACHRIQ; // le 13 n'est donc pas un jour blanc ce mois-là
  if (h.m === 9) return FASTING;
  return h.d >= 13 && h.d <= 15 ? WHITE : null;
}

/** Le mois hégirien qui contient un jour civil : { y, m, days: [{ day, h, event }] }. */
export function monthOf(day, shift = 0) {
  const here = hijri(day, shift), first = addDays(day, 1 - here.d), days = [];
  for (let i = 0; i < 31; i++) {
    const d = addDays(first, i), h = hijri(d, shift);
    if (h.m !== here.m) break;
    days.push({ day: d, h, event: eventOf(h) });
  }
  return { y: here.y, m: here.m, days };
}
/** Un jour du mois d'avant (-1) ou d'après (+1). */
export const step = (month, side) => (side < 0 ? addDays(month.days[0].day, -1) : addDays(month.days.at(-1).day, 1));

/** Prochains temps forts à partir d'un jour (compris), du plus proche au plus lointain. */
export function upcoming(day, shift = 0) {
  const seen = new Set(), out = [];
  for (let i = 0; i < 390 && seen.size < EVENTS.length + 1; i++) {
    const d = addDays(day, i), h = hijri(d, shift), e = eventOf(h);
    if (!e || seen.has(e.id) || e === TACHRIQ || e === FASTING) continue;
    seen.add(e.id);
    out.push({ ...e, label: e === WHITE ? "Jours blancs" : e.label, day: d, h, days: i });
  }
  return out;
}
