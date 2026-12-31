// Heures de prière, date hégirienne et temps forts de l'année, calculés ici sans appeler aucun site.
// Module pur (sans page ni three.js) : utilisé par l'interface et par les tests.
import { tzOffset } from "./locale.js";

const DAY = 86_400_000, MIN = 60_000;
const rad = Math.PI / 180;
const sin = (d) => Math.sin(d * rad), cos = (d) => Math.cos(d * rad), tan = (d) => Math.tan(d * rad);
const acos = (x) => Math.acos(x) / rad, asin = (x) => Math.asin(x) / rad;
const fix = (a, n) => ((a % n) + n) % n;

/** Angles du soleil sous l'horizon (Fajr, Icha) selon l'autorité du pays ; sunrise, dhuhr, asr et maghrib = minutes ajoutées. */
export const METHODS = {
  maroc: { label: "Maroc (ministère des Habous)", fajr: 19, isha: 17, dhuhr: 5, maghrib: 5 },
  france: { label: "France (Musulmans de France)", fajr: 12, isha: 12, dhuhr: 5, maghrib: 4 },
  lmi: { label: "Ligue islamique mondiale", fajr: 18, isha: 17, dhuhr: 1, maghrib: 1 },
  mecque: { label: "Oumm al-Qoura (La Mecque)", fajr: 18.5, ishaMinutes: 90, ramadanMinutes: 120, dhuhr: 0, maghrib: 0 },
  egypte: { label: "Autorité générale égyptienne", fajr: 19.5, isha: 17.5, dhuhr: 0, maghrib: 0 },
  turquie: { label: "Turquie (Diyanet)", fajr: 18, isha: 17, sunrise: -7, dhuhr: 5, asr: 4, maghrib: 7 },
  // Angles et marges relevés sur les horaires de l'Institut national de la météorologie (hiver, printemps, été 2026).
  tunisie: { label: "Tunisie (Institut national de la météorologie)", fajr: 18, isha: 18, dhuhr: 7, maghrib: 3 },
};

// nom, latitude, longitude, fuseau, méthode
const LIST = [
  ["Agadir", 30.42, -9.6, "Africa/Casablanca", "maroc"], ["Al Hoceïma", 35.25, -3.93, "Africa/Casablanca", "maroc"],
  ["Casablanca", 33.57, -7.59, "Africa/Casablanca", "maroc"], ["El Jadida", 33.25, -8.5, "Africa/Casablanca", "maroc"],
  ["Essaouira", 31.51, -9.77, "Africa/Casablanca", "maroc"], ["Fès", 34.03, -5.0, "Africa/Casablanca", "maroc"],
  ["Kénitra", 34.26, -6.58, "Africa/Casablanca", "maroc"], ["Laâyoune", 27.15, -13.2, "Africa/El_Aaiun", "maroc"],
  ["Marrakech", 31.63, -8.0, "Africa/Casablanca", "maroc"], ["Meknès", 33.89, -5.55, "Africa/Casablanca", "maroc"],
  ["Oujda", 34.68, -1.91, "Africa/Casablanca", "maroc"],
  ["Rabat", 34.02, -6.84, "Africa/Casablanca", "maroc"], ["Tanger", 35.77, -5.8, "Africa/Casablanca", "maroc"],
  ["Tétouan", 35.57, -5.37, "Africa/Casablanca", "maroc"],
  ["Bordeaux", 44.84, -0.58, "Europe/Paris", "france"], ["Lille", 50.63, 3.06, "Europe/Paris", "france"],
  ["Lyon", 45.76, 4.84, "Europe/Paris", "france"], ["Marseille", 43.3, 5.37, "Europe/Paris", "france"],
  ["Nantes", 47.22, -1.55, "Europe/Paris", "france"], ["Paris", 48.86, 2.35, "Europe/Paris", "france"],
  ["Strasbourg", 48.58, 7.75, "Europe/Paris", "france"], ["Toulouse", 43.6, 1.44, "Europe/Paris", "france"],
  ["Alger", 36.75, 3.06, "Africa/Algiers", "lmi"], ["Bruxelles", 50.85, 4.35, "Europe/Brussels", "lmi"],
  ["Dakar", 14.69, -17.45, "Africa/Dakar", "lmi"], ["Genève", 46.2, 6.14, "Europe/Zurich", "lmi"],
  ["Istanbul", 41.01, 28.98, "Europe/Istanbul", "turquie"], ["La Mecque", 21.42, 39.83, "Asia/Riyadh", "mecque"],
  ["Le Caire", 30.04, 31.24, "Africa/Cairo", "egypte"], ["Londres", 51.51, -0.13, "Europe/London", "lmi"],
  ["Médine", 24.47, 39.61, "Asia/Riyadh", "mecque"], ["Montréal", 45.5, -73.57, "America/Toronto", "lmi"],
  ["Tunis", 36.81, 10.18, "Africa/Tunis", "tunisie"],
];
export const PLACES = LIST.map(([name, lat, lon, tz, method]) => ({ name, lat, lon, tz, method }));
const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** La ville des réglages du serveur : ajoutée en tête, ou, si elle est dans la liste, ses réglages y remplacent les nôtres. */
export function addPlace(p) {
  const known = p?.name && placeNamed(p.name);
  if (known) Object.assign(known, p, { name: known.name });
  else if (p?.name && Number.isFinite(p.lat) && Number.isFinite(p.lon)) PLACES.unshift({ method: "lmi", ...p });
}
/** Ville par son nom (sans tenir compte des accents), ou null. */
export const placeNamed = (name) => PLACES.find((p) => plain(p.name) === plain(name)) ?? null;
/** Ville proposée d'office : celle du réglage, sinon la capitale du fuseau de l'interface. */
export const defaultPlace = (name, tz) => placeNamed(name) ?? (/^Africa\/(Casablanca|El_Aaiun)$/.test(tz) ? placeNamed("Rabat") : PLACES.find((p) => p.tz === tz && p.name === "Paris") ?? PLACES.find((p) => p.tz === tz) ?? placeNamed("La Mecque"));

export const PRAYERS = [
  { id: "fajr", label: "Fajr", rakaa: 2 }, { id: "dhuhr", label: "Dohr", rakaa: 4 }, { id: "asr", label: "Asr", rakaa: 4 },
  { id: "maghrib", label: "Maghrib", rakaa: 3 }, { id: "isha", label: "Icha", rakaa: 4 },
];

/** Position du soleil : déclinaison (degrés) et équation du temps (heures). */
function sunAt(t) {
  const d = t / DAY + 2440587.5 - 2451545;
  const g = fix(357.529 + 0.98560028 * d, 360), q = fix(280.459 + 0.98564736 * d, 360);
  const L = fix(q + 1.915 * sin(g) + 0.02 * sin(2 * g), 360), e = 23.439 - 0.00000036 * d;
  const ra = fix(Math.atan2(cos(e) * sin(L), cos(L)) / rad / 15, 24);
  let eq = q / 15 - ra;
  if (eq > 12) eq -= 24;
  if (eq < -12) eq += 24;
  return { decl: asin(sin(e) * sin(L)), eq };
}

/** Jour civil { y, m, d, dow } dans le fuseau tz à l'instant t (dow : 0 = dimanche). */
export function civil(t, tz) {
  const x = new Date(t + tzOffset(tz, t));
  return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), dow: x.getUTCDay() };
}
/** Heure locale à l'instant t, en heures décimales. */
export const localHour = (t, tz) => fix((t + tzOffset(tz, t)) / 3_600_000, 24);

/**
 * Les heures du jour, en millisecondes UTC : fajr, sunrise, dhuhr, asr, maghrib, isha (null si le soleil n'y descend pas).
 * shift = décalage de la date hégirienne : il dit quels jours sont ceux du Ramadan.
 */
export function prayerTimes({ y, m, d }, place, { shift = defaultShift(place) } = {}) {
  const { lat, lon } = place, meth = METHODS[place.method] ?? METHODS.lmi;
  const midnight = Date.UTC(y, m - 1, d);
  const noonAt = (t) => midnight + (12 - lon / 15 - sunAt(t).eq) * 3_600_000;
  const noon = noonAt(noonAt(midnight + DAY / 2));
  /** Instant où le soleil est à `alt` degrés de hauteur, avant (-1) ou après (+1) midi. */
  const when = (alt, side) => {
    let t = noon + side * 6 * 3_600_000;
    for (let i = 0; i < 4; i++) {
      const { decl } = sunAt(t), h = (sin(typeof alt === "function" ? alt(decl) : alt) - sin(lat) * sin(decl)) / (cos(lat) * cos(decl));
      if (Math.abs(h) > 1) return null;
      t = noonAt(t) + (side * acos(h) * 3_600_000) / 15;
    }
    return t;
  };
  const sunset = when(-0.833, 1);
  const shadow = (decl) => Math.atan(1 / (1 + tan(Math.abs(lat - decl)))) / rad; // ombre = longueur de l'objet
  const maghrib = sunset && sunset + meth.maghrib * MIN;
  const sunrise = when(-0.833, -1), third = sunset && sunrise ? (DAY - (sunset - sunrise)) / 3 : null;
  // Été des pays du nord : le tiers de la nuit borne Icha et Fajr, que le soleil atteigne l'angle ou non.
  // Ne s'en servir que les nuits sans angle ferait sauter l'heure d'un coup d'un jour à l'autre.
  const latest = sunset && sunset + third, earliest = sunrise && sunrise - third;
  const wait = meth.ramadanMinutes && seasonOf(hijri({ y, m, d }, shift)) === "ramadan" ? meth.ramadanMinutes : meth.ishaMinutes;
  const isha = wait ? maghrib + wait * MIN : latest && Math.min(when(-meth.isha, 1) ?? latest, latest);
  const fajr = earliest && Math.max(when(-meth.fajr, -1) ?? earliest, earliest);
  const round = (t) => t && Math.round(t / MIN) * MIN, up = (t) => t && Math.ceil(t / MIN) * MIN; // jamais avant l'heure
  return { fajr: round(fajr), sunrise: round(sunrise && sunrise + (meth.sunrise ?? 0) * MIN), dhuhr: up(noon + meth.dhuhr * MIN), asr: up(when(shadow, 1) + (meth.asr ?? 0) * MIN), maghrib: up(maghrib), isha: up(isha), sunset: round(sunset) };
}

// ---------------- Calendrier hégirien ----------------

export const HIJRI_MONTHS = ["mouharram", "safar", "rabia al-awwal", "rabia ath-thani", "joumada al-oula", "joumada ath-thania", "rajab", "chaabane", "ramadan", "chawwal", "dhou al-qi’da", "dhou al-hijja"];
const hijriFormat = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { timeZone: "UTC", day: "numeric", month: "numeric", year: "numeric" });
/**
 * Date hégirienne { y, m, d } d'un jour civil. Le calendrier de base est celui d'Oumm al-Qoura ; `shift` le
 * décale d'un jour ou deux, car chaque pays annonce ses mois d'après l'observation du croissant.
 */
export function hijri({ y, m, d }, shift = 0) {
  const p = Object.fromEntries(hijriFormat.formatToParts(Date.UTC(y, m - 1, d + shift, 12)).map((x) => [x.type, parseInt(x.value, 10)]));
  return { y: p.year, m: p.month, d: p.day };
}
export const hijriText = (h) => `${h.d === 1 ? "1er" : h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y}`;
/** Le Maroc commence en général ses mois un jour après Oumm al-Qoura. */
export const defaultShift = (place) => (place.method === "maroc" ? -1 : 0);

/** Temps fort du jour : "ramadan", "fitr", "adha" ou null. */
export function seasonOf(h) {
  if (h.m === 9) return "ramadan";
  if (h.m === 10 && h.d <= 3) return "fitr";
  if (h.m === 12 && h.d >= 10 && h.d <= 13) return "adha";
  return null;
}

// ---------------- Déroulement ----------------

/** Durées, en minutes à partir de l'appel. */
export const PACE = { wudu: 6, prayer: 12, iftar: 4, repas: 30, khutba: 14, tarawih: 25, couscous: 25 };
/** Cercle de science : il s'arrête un peu avant icha, et n'a pas lieu s'il reste trop peu de temps. */
const CIRCLE = { least: 15, before: 5 };

/**
 * Où en est-on ? { prayer, phase, since, until, rakaa, friday, season } ou phase null entre deux prières.
 * Le jour hégirien commence au coucher du soleil : dès Maghrib (evening), hijri et season sont ceux du lendemain civil.
 * fasted dit si ce jour civil était un jour de Ramadan : l'iftar du dernier soir en dépend encore.
 * phase : "wudu" (appel et ablutions), "iftar", "khutba", "prayer", "repas", "tarawih", "couscous" (après la
 * prière du vendredi) ou "cercle" (entre maghrib et icha : ce n'est pas une prière, prayer reste null).
 */
export function moment(t, place, { shift = defaultShift(place), season: forced = null } = {}) {
  const day = civil(t, place.tz), times = prayerTimes(day, place, { shift }), today = hijri(day, shift), tonight = hijri(day, shift + 1);
  const byDay = forced ?? seasonOf(today), byNight = forced ?? seasonOf(tonight);
  const evening = Boolean(times.maghrib) && t >= times.maghrib, h = evening ? tonight : today, season = evening ? byNight : byDay;
  const list = PRAYERS.map((p) => ({ ...p, at: times[p.id] }));
  if (byDay === "fitr" || byDay === "adha") {
    if (forced || today.d === 1 || (today.m === 12 && today.d === 10)) list.splice(1, 0, { id: "aid", label: "Prière de l’Aïd", rakaa: 2, at: times.sunrise + 30 * MIN });
  }
  const friday = day.dow === 5;
  // L'été au nord, Icha tombe vers minuit : celle de la veille reste à venir, ou en cours.
  const eve = localHour(t, place.tz) < 4 ? civil(t - DAY / 2, place.tz) : null, late = eve && prayerTimes(eve, place, { shift }).isha;
  const isha = { ...PRAYERS.find((p) => p.id === "isha"), at: late, eve: true }, night = late && t < late + 60 * MIN ? [isha] : [];
  for (const p of list) if (p.id === "dhuhr" && friday) Object.assign(p, { label: "Prière du vendredi", rakaa: 2, friday: true });
  const out = { day, times, hijri: h, season, evening, fasted: byDay === "ramadan", friday, list, prayer: null, phase: null, since: 0, until: 0 };
  for (const p of [...night, ...list]) {
    if (!p.at) continue;
    let s = p.at;
    for (const [phase, len] of phasesOf(p, p.id === "isha" && !p.eve ? byNight : byDay)) {
      const e = s + len * MIN;
      if (t >= s && t < e) return Object.assign(out, { prayer: p, phase, since: s, until: e, next: nextOf(t, [...night, ...list], place) });
      s = e;
    }
    const end = p.id === "maghrib" && times.isha ? times.isha - CIRCLE.before * MIN : 0;
    if (t >= s && t < end && end - s >= CIRCLE.least * MIN) Object.assign(out, { phase: "cercle", since: s, until: end });
  }
  return Object.assign(out, { next: nextOf(t, [...night, ...list], place) });
}
/** Étapes d'une prière : [phase, minutes]. */
export function phasesOf(p, season) {
  // Le couscous suit la prière du vendredi ; pas pendant le jeûne, ni à l'Aïd qui a déjà ses tables.
  if (p.friday) return [["wudu", PACE.wudu], ["khutba", PACE.khutba], ["prayer", PACE.prayer], ...(season ? [] : [["couscous", PACE.couscous]])];
  if (p.id === "aid") return [["wudu", PACE.wudu], ["prayer", PACE.prayer], ["khutba", PACE.khutba]]; // à l'Aïd, le sermon suit la prière
  const steps = [["wudu", PACE.wudu], ["prayer", PACE.prayer]];
  if (season === "ramadan" && p.id === "maghrib") return [["iftar", PACE.iftar], ...steps, ["repas", PACE.repas]];
  if (season === "ramadan" && p.id === "isha") steps.push(["tarawih", PACE.tarawih]);
  return steps;
}
function nextOf(t, list, place) {
  const n = list.find((p) => p.at && p.at > t);
  if (n) return n;
  const { y, m, d } = civil(t, place.tz); // jour suivant du calendrier : « + 24 h » en sauterait un la nuit du passage à l'heure d'été
  return { ...PRAYERS[0], at: prayerTimes({ y, m, d: d + 1 }, place).fajr, tomorrow: true };
}

/** Heure de la scène : le lever, le midi et le coucher réels tombent sur ceux du décor (6 h 24, 12 h, 17 h 54). */
export function sceneHour(t, place) {
  const day = civil(t, place.tz), { sunrise, dhuhr, sunset } = prayerTimes(day, place);
  const h = localHour(t, place.tz);
  if (!sunrise || !sunset) return h;
  const at = (x) => localHour(x, place.tz);
  const pts = [[0, 0], [at(sunrise), 6.4], [at(dhuhr), 12], [at(sunset), 17.9], [24, 24]];
  for (let i = 1; i < pts.length; i++) if (h <= pts[i][0]) {
    const [a, A] = pts[i - 1], [b, B] = pts[i];
    return A + ((h - a) / (b - a || 1)) * (B - A);
  }
  return h;
}
