// « Plus tard » : les dates proposées, dans le fuseau de l'interface, et leur texte.
import { LOCALE, TZ, tzOffset } from "./locale.js";

const HOUR = 3600_000, DAY = 24 * HOUR, MORNING = 9;
/** Une heure lue sur la pendule du fuseau → l'instant. */
const instant = (wall, tz) => wall - tzOffset(tz, wall - tzOffset(tz, wall));
const wallOf = (t, tz) => t + tzOffset(tz, t);
const midnight = (t, tz) => Math.floor(wallOf(t, tz) / DAY) * DAY;

/** [{ id, label, at }] : seulement ce qui a un sens à cette heure-ci. */
export function presets(now = Date.now(), tz = TZ) {
  const day = midnight(now, tz), hour = new Date(wallOf(now, tz)).getUTCHours(), week = new Date(day).getUTCDay();
  const at = (days, h) => instant(day + days * DAY + h * HOUR, tz);
  const evening = hour < 16 ? 18 : hour < 20 ? 21 : null, monday = (8 - week) % 7 || 7;
  return [
    { id: "3h", label: "Dans 3 heures", at: Math.ceil((now + 3 * HOUR) / 300_000) * 300_000 },
    hour < 6 && { id: "matin", label: "Ce matin", at: at(0, MORNING) },
    evening && { id: "soir", label: "Ce soir", at: at(0, evening) },
    { id: "demain", label: "Demain matin", at: at(1, MORNING) },
    monday > 1 && { id: "lundi", label: "Lundi matin", at: at(monday, MORNING) },
  ].filter(Boolean);
}

/** « 9 h », « 18 h 30 ». */
export const clock = (t, tz = TZ) => new Date(wallOf(t, tz)).toISOString().slice(11, 16).replace(/^0/, "").replace(":", " h ").replace(/ 00$/, "");
/** « à 18 h », « demain à 9 h », « lundi à 9 h », « le 3 janvier à 9 h ». */
export function whenText(at, now = Date.now(), tz = TZ) {
  const t = new Date(at).getTime(), days = Math.round((midnight(t, tz) - midnight(now, tz)) / DAY), day = new Date(midnight(t, tz));
  const name = days <= 0 ? "" : days === 1 ? "demain " : days < 7 ? `${day.toLocaleDateString(LOCALE, { timeZone: "UTC", weekday: "long" })} ` : `le ${day.toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "long", ...(days > 300 ? { year: "numeric" } : {}) }).replace(/^1 /, "1er ")} `;
  return `${name}à ${clock(t, tz)}`;
}
/** Valeur d'un champ « date et heure » (sans fuseau) ↔ instant. */
export const toField = (t, tz = TZ) => new Date(wallOf(t, tz)).toISOString().slice(0, 16);
export function fromField(value, tz = TZ) {
  const wall = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value ?? "") ? Date.parse(`${value.slice(0, 16)}Z`) : NaN;
  return Number.isNaN(wall) ? null : instant(wall, tz);
}

/** Le point à ouvrir quand « gone » quitte la liste : le suivant, sinon le précédent. */
export function nextOf(list, gone) {
  const at = list.findIndex((i) => i.key === gone);
  return (list[at + 1] ?? list[at - 1])?.key ?? null;
}
