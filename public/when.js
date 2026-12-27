// Dates et durées dites simplement, à l'heure du bureau.
import { LOCALE, TZ } from "./locale.js";

const time = (d) => new Date(d).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayOf = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });
/** « aujourd'hui à 12:03 », « hier à 9:10 », « 3 déc. à 14:00 ». */
export function when(iso) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const today = dayOf(Date.now()), day = dayOf(iso);
  if (day === today) return `aujourd’hui à ${time(iso)}`;
  if (day === dayOf(Date.now() - 86_400_000)) return `hier à ${time(iso)}`;
  return `${new Date(iso).toLocaleDateString(LOCALE, { timeZone: TZ, day: "numeric", month: "short", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) })} à ${time(iso)}`;
}
export function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? "à l’instant" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : when(iso);
}
export function lasted(from, to = Date.now()) {
  const s = Math.max(0, (new Date(to) - new Date(from)) / 1000);
  return s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`;
}
/** Un jour du calendrier (AAAA-MM-JJ) : « 13 juil. ». */
export const plainDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "short", ...(d.slice(0, 4) === dayOf(Date.now()).slice(0, 4) ? {} : { year: "numeric" }) });
export const todayIs = () => dayOf(Date.now());

const shift = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Les dates les plus demandées pour une échéance : [AAAA-MM-JJ, libellé]. */
export function quickDays(today) {
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(), next = (want) => shift(today, ((want - dow + 7) % 7) || 7);
  return [[today, "Aujourd’hui"], [shift(today, 1), "Demain"], [next(5), "Vendredi"], [next(1), "Lundi"], [shift(today, 14), "Dans deux semaines"]].filter(([d], k, all) => all.findIndex(([x]) => x === d) === k);
}
/** « 13/7 », « 13/07/2027 », « 13 juillet » ou « 2027-07-13 » → AAAA-MM-JJ ; sans année, la prochaine fois que ce jour revient. */
export function readDay(text, today) {
  const s = String(text ?? "").trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const MONTHS = ["janv", "fevr", "mars", "avr", "mai", "juin", "juil", "aout", "sept", "oct", "nov", "dec"];
  let y, m, d, k;
  if ((k = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, m, d] = k.slice(1).map(Number);
  else if ((k = /^(\d{1,2})[/.\s-](\d{1,2})(?:[/.\s-](\d{2}|\d{4}))?$/.exec(s))) [d, m, y] = k.slice(1).map((x) => (x ? Number(x) : 0));
  else if ((k = /^(\d{1,2})(?:er)?\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?$/.exec(s))) (d = Number(k[1])), (m = MONTHS.findIndex((x) => k[2].startsWith(x)) + 1), (y = Number(k[3] ?? 0));
  else return null;
  if (y && y < 100) y += 2000;
  const make = (year) => `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  let out = make(y || Number(today.slice(0, 4)));
  if (!y && out < today) out = make(Number(today.slice(0, 4)) + 1);
  const t = new Date(`${out}T12:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === out ? out : null;
}

/** L'instant où il sera `hour` heures demain, à l'heure du bureau. */
export function tomorrowAt(hour, now = Date.now(), tz = TZ) {
  const wall = (ms) => Date.parse(`${new Date(ms).toLocaleString("sv-SE", { timeZone: tz }).replace(" ", "T")}Z`);
  const day = new Date(wall(now) + 86_400_000).toISOString().slice(0, 10), want = Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00Z`);
  let ms = want;
  for (let k = 0; k < 2; k++) ms += want - wall(ms);
  return new Date(ms).toISOString();
}
