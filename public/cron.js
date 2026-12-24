// Expressions cron : fréquence en français et prochaines exécutions.
import { TZ, tzOffset } from "./locale.js";

const DOW = ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"];

function parseField(field, min, max) {
  const out = new Set();
  for (const part of field.split(",")) {
    const [range, stepStr] = part.split("/");
    const step = Number(stepStr ?? 1);
    let [a, b] = range === "*" ? [min, max] : range.split("-").map(Number);
    if (b === undefined) b = stepStr ? max : a;
    for (let v = a; v <= b; v += step) out.add(v === 7 && max === 6 ? 0 : v);
  }
  return out;
}

/** Aceita o prefixo "TZ=America/Sao_Paulo 0 18 * * 1,5". */
function splitTz(expr) {
  const m = /^(?:CRON_)?TZ=(\S+)\s+(.*)$/.exec(String(expr ?? "").trim());
  return m ? { tz: m[1], cron: m[2] } : { tz: null, cron: String(expr ?? "").trim() };
}

function parseCron(expr) {
  const f = splitTz(expr).cron.split(/\s+/);
  if (f.length !== 5) return null;
  try {
    return { min: parseField(f[0], 0, 59), hour: parseField(f[1], 0, 23), dom: parseField(f[2], 1, 31), mon: parseField(f[3], 1, 12), dow: parseField(f[4], 0, 6), raw: f };
  } catch {
    return null;
  }
}

const two = (n) => String(n).padStart(2, "0");

/** "0 9 * * 1-5" → "Du lundi au vendredi à 09:00". */
export function cronText(expr) {
  const c = parseCron(expr);
  if (!c) return expr ?? "";
  const [m, h, dom, , dow] = c.raw;
  if (m.startsWith("*/") && h === "*") return `Toutes les ${m.slice(2)} min`;
  if (m.startsWith("*/")) return `Toutes les ${m.slice(2)} min, de ${two(Math.min(...c.hour))} h à ${two(Math.max(...c.hour))} h`;
  if (h === "*") return m === "0" ? "Toutes les heures" : `Toutes les heures (à la minute ${two(m)})`;
  if (h.startsWith("*/")) return `Toutes les ${h.slice(2)} h`;
  const hours = [...c.hour].sort((a, b) => a - b);
  const mins = [...c.min].sort((a, b) => a - b);
  const times = hours.length > 4 ? `entre ${two(hours[0])} h et ${two(hours.at(-1))} h (${hours.length}×)` : hours.flatMap((hh) => mins.map((mm) => `${two(hh)}:${two(mm)}`)).join(" et ");
  let days = "Tous les jours";
  if (dom !== "*") days = c.dom.size > 1 ? `Les ${[...c.dom].sort((a, b) => a - b).join(" et ")} de chaque mois` : `Le ${dom} de chaque mois`;
  else if (dow === "1-5") days = "Du lundi au vendredi";
  else if (dow !== "*") days = [...c.dow].sort().map((d) => DOW[d]).join(", ").replace(/^./, (s) => s.toUpperCase());
  return hours.length > 4 ? `${days} ${times}` : `${days} à ${times}`;
}

/** Execuções do cron entre agora e +horas (em instantes UTC). */
export function occurrences(expr, tz, fromMs, hours) {
  const c = parseCron(expr);
  if (!c) return [];
  const zone = splitTz(expr).tz ?? tz ?? TZ;
  const out = [];
  const start = Math.ceil(fromMs / 60_000) * 60_000;
  for (let t = start; t < fromMs + hours * 3600_000 && out.length < 200; t += 60_000) {
    const d = new Date(t + tzOffset(zone, t)); // campos em hora local via getUTC*
    if (!c.min.has(d.getUTCMinutes()) || !c.hour.has(d.getUTCHours())) continue;
    if (!c.mon.has(d.getUTCMonth() + 1)) continue;
    const domOk = c.dom.has(d.getUTCDate()), dowOk = c.dow.has(d.getUTCDay());
    const domAny = c.raw[2] === "*", dowAny = c.raw[4] === "*";
    if (domAny && dowAny ? true : domAny ? dowOk : dowAny ? domOk : domOk || dowOk) out.push(t);
  }
  return out;
}
