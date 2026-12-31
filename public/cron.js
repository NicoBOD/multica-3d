// Expressions cron : fréquence en français et prochaines exécutions.
import { TZ, tzOffset } from "./locale.js";

const DOW = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MON_NAMES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], DOW_NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** Les valeurs d'un champ, ou null s'il est incomplet ou hors limites. Dimanche s'écrit 0 ou 7. */
function parseField(field, min, max, names = []) {
  const out = new Set(), top = max === 6 ? 7 : max;
  const value = (s) => {
    const nth = names.indexOf(s.toUpperCase()), n = nth >= 0 ? nth + min : /^\d{1,2}$/.test(s) ? Number(s) : NaN;
    return n >= min && n <= top ? n : null;
  };
  for (const part of field.split(",")) {
    const [, range, stepStr] = /^([^/]+)(?:\/(\d{1,2}))?$/.exec(part) ?? [];
    const step = Number(stepStr ?? 1), ends = range?.split("-") ?? [];
    if (!step || !ends.length || ends.length > 2) return null; // un pas de zéro n'avancerait jamais
    const any = range === "*" || range === "?";
    const a = any ? min : value(ends[0]), b = any ? max : ends.length === 2 ? value(ends[1]) : stepStr ? max : a;
    if (a === null || b === null || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v === 7 && max === 6 ? 0 : v);
  }
  return out;
}

/** Aceita o prefixo "TZ=America/Sao_Paulo 0 18 * * 1,5". */
export function splitTz(expr) {
  const m = /^(?:CRON_)?TZ=(\S+)\s+(.*)$/.exec(String(expr ?? "").trim());
  return m ? { tz: m[1], cron: m[2] } : { tz: null, cron: String(expr ?? "").trim() };
}

function parseCron(expr) {
  const f = splitTz(expr).cron.split(/\s+/);
  if (f.length !== 5) return null;
  const [min, hour, dom, mon, dow] = [parseField(f[0], 0, 59), parseField(f[1], 0, 23), parseField(f[2], 1, 31), parseField(f[3], 1, 12, MON_NAMES), parseField(f[4], 0, 6, DOW_NAMES)];
  if (!min || !hour || !dom || !mon || !dow) return null;
  const all = (s) => ["*", "?", "*/1"].includes(s);
  // Jour du mois ET jour de la semaine donnés : cron part quand l'un OU l'autre convient.
  const either = !all(f[2]) && !all(f[4]), full = either && (dom.size === 31 || dow.size === 7);
  return { min, hour, dom, mon, dow, raw: f, anyDom: full || dom.size === 31, anyDow: full || dow.size === 7 };
}
/** Cinq champs complets, chacun dans ses limites. */
export const cronOk = (expr) => parseCron(expr) !== null;
/** Deux écritures qui partent exactement aux mêmes moments (« 1-5 » et « MON-FRI »). */
export function sameCron(a, b) {
  const [x, y] = [a, b].map((e) => {
    const c = parseCron(e);
    return c && JSON.stringify([...[c.min, c.hour, c.dom, c.mon, c.dow].map(sorted), c.anyDom, c.anyDow]);
  });
  return Boolean(x) && x === y;
}

const two = (n) => String(n).padStart(2, "0");
const sorted = (set) => [...set].sort((a, b) => a - b);
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} et ${list.at(-1)}` : String(list[0]));
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
const run = (list) => list.length > 2 && list.every((v, k) => !k || v === list[k - 1] + 1); // 1, 2, 3… sans trou
/** Pas régulier qui fait le tour (0, 15, 30, 45 sur 60), ou 0. */
const pace = (list, total) => (list.length > 1 && total % list.length === 0 && list.every((v) => (v - list[0]) % (total / list.length) === 0) ? total / list.length : 0);
const weekFirst = (set) => sorted([...set].map((d) => d || 7)).map((d) => d % 7); // la semaine commence le lundi

/** Les jours et les mois : « du lundi au vendredi », « le 1 de chaque mois »… `null` : tous les jours. undefined : trop particulier. */
function daysText(c, brief) {
  const months = sorted(c.mon), week = weekFirst(c.dow), days = sorted(c.dom);
  const de = (m) => (/^[ao]/.test(m) ? `d’${m}` : `de ${m}`);
  const inMonths = months.length === 12 ? "" : run(months) ? `${de(MONTHS[months[0] - 1])} à ${MONTHS[months.at(-1) - 1]}` : `en ${and(months.map((m) => MONTHS[m - 1]))}`;
  if (c.anyDom && c.anyDow) return { days: null, months: inMonths };
  let text = "", placed = false; // placed : le mois est déjà dans la phrase
  if (!c.anyDom) {
    if (days.length > 5 && !run(days)) return undefined;
    placed = months.length === 1 && c.anyDow;
    const of = placed ? ` ${MONTHS[months[0] - 1]}` : inMonths ? " du mois" : " de chaque mois", nth = (d) => (placed && d === 1 ? "1er" : d);
    text = (days.length === 1 ? `le ${nth(days[0])}` : run(days) ? `du ${nth(days[0])} au ${days.at(-1)}` : `les ${and(days.map(nth))}`) + of;
  }
  if (!c.anyDow) {
    const range = run(week) ? `du ${DAYS[week[0]]} au ${DAYS[week.at(-1)]}` : null;
    if (text) text += range ? ` et ${range}` : ` et chaque ${and(week.map((d) => DAYS[d]))}`;
    else text = range ?? (brief ? week.map((d) => DOW[d]).join(", ") : `le ${and(week.map((d) => DAYS[d]))}`);
  }
  return { days: text, months: placed ? "" : inMonths };
}

/** "0 9 * * 1-5" → "Du lundi au vendredi à 09:00". Une expression illisible est rendue telle quelle. */
export function cronText(expr) {
  const c = parseCron(expr);
  if (!c) return expr ?? "";
  const odd = `Horaire particulier (${splitTz(expr).cron})`;
  const mins = sorted(c.min), hours = sorted(c.hour), n = mins.length * hours.length;
  const first = `${two(hours[0])}:${two(mins[0])}`, last = `${two(hours.at(-1))}:${two(mins.at(-1))}`;
  let often = null; // « Toutes les 15 min », sinon des heures précises
  if (hours.length === 24) {
    const every = pace(mins, 60);
    if (mins.length === 60) often = "Chaque minute";
    else if (every) often = `Toutes les ${every} min`;
    else if (mins.length > 6) return odd;
    else often = n === 24 && !mins[0] ? "Toutes les heures" : `Toutes les heures (${mins.length > 1 ? "aux minutes" : "à la minute"} ${and(mins.map(two))})`;
  } else if (mins.length === 1 && /^\*\//.test(c.raw[1]) && pace(hours, 24)) {
    often = `Toutes les ${pace(hours, 24)} h${mins[0] ? ` (à la minute ${two(mins[0])})` : ""}`;
  } else if (n > 3 && (mins.length === 60 || pace(mins, 60))) {
    const span = hours.length === 1 || hours.at(-1) - hours[0] === hours.length - 1;
    if (!span && hours.length > 4) return odd;
    often = `${mins.length === 60 ? "Chaque minute" : `Toutes les ${pace(mins, 60)} min`}, ${span ? `de ${first} à ${last}` : `seulement à ${and(hours.map((h) => `${two(h)} h`))}`}`;
  }
  const when = daysText(c, !often);
  if (!when) return odd;
  const tail = when.months ? `, ${when.months}` : "";
  if (often) return `${often}${when.days ? `, ${when.days}` : ""}${tail}`;
  const days = cap(when.days ?? "tous les jours");
  // « entre 08 h et 16 h » ne vaut que pour des heures régulières : 22 h, 23 h, 0 h, 1 h… se citent.
  const even = hours.every((h, k) => k < 2 || h - hours[k - 1] === hours[1] - hours[0]);
  if (!even && n > 8) return odd;
  if (n > 8 || (even && hours.length > 4)) {
    const whole = mins.length === 1 && !mins[0], at = (t) => (whole ? `${t.slice(0, 2)} h` : t);
    return `${days} entre ${at(first)} et ${at(last)} (${n}×)${tail}`;
  }
  return `${days} à ${and(hours.flatMap((h) => mins.map((m) => `${two(h)}:${two(m)}`)))}${tail}`;
}

/** Le rythme qu'un horaire suit, parmi ceux qui se choisissent sans écrire de cron ; sinon « cron ». */
export function pickOf(expr) {
  const c = splitTz(expr).tz ? null : parseCron(expr), free = { every: "cron", time: "09:00", days: [1], dom: 1 };
  if (!c || c.min.size > 1 || c.hour.size > 1 || c.mon.size < 12) return free;
  const time = `${two([...c.hour][0])}:${two([...c.min][0])}`, days = weekFirst(c.dow);
  if (c.anyDom && c.anyDow) return { ...free, every: "day", time };
  if (c.anyDom) return { ...free, every: days.join() === "1,2,3,4,5" ? "work" : "days", time, days };
  return c.anyDow && c.dom.size === 1 ? { ...free, every: "month", time, dom: [...c.dom][0] } : free;
}
/** Le cron de ce rythme, ou une chaîne vide s'il n'est pas fini de choisir. */
export function cronOfPick({ every, time, days, dom }) {
  const [, h, m] = /^(\d\d):(\d\d)/.exec(time ?? "") ?? [];
  const when = { day: "* * *", work: "* * 1-5", days: days?.length ? `* * ${days.length === 7 ? "*" : days.join(",")}` : null, month: `${dom} * *` }[every];
  const cron = h && when ? `${Number(m)} ${Number(h)} ${when}` : "";
  return cronOk(cron) ? cron : "";
}

/** Execuções do cron entre agora e +horas (em instantes UTC). */
export function occurrences(expr, tz, fromMs, hours) {
  const c = parseCron(expr);
  if (!c) return [];
  const zone = splitTz(expr).tz ?? tz ?? TZ;
  const out = [];
  const start = Math.ceil(fromMs / 60_000) * 60_000;
  for (let t = start; t < fromMs + hours * 3600_000; t += 60_000) {
    const d = new Date(t + tzOffset(zone, t)); // campos em hora local via getUTC*
    if (!c.min.has(d.getUTCMinutes()) || !c.hour.has(d.getUTCHours())) continue;
    if (!c.mon.has(d.getUTCMonth() + 1)) continue;
    const domOk = c.dom.has(d.getUTCDate()), dowOk = c.dow.has(d.getUTCDay());
    if (c.anyDom ? c.anyDow || dowOk : c.anyDow ? domOk : domOk || dowOk) out.push(t);
  }
  return out;
}
