import test from "node:test";
import assert from "node:assert/strict";
import { METHODS, PLACES, addPlace, civil, defaultPlace, defaultShift, hijri, hijriText, localHour, moment, placeNamed, prayerTimes, sceneHour, seasonOf } from "../public/prayer.js";
import { createRites, PREVIEWS, settings } from "../public/rites.js";
import { tzOffset } from "../public/locale.js";
import { readPrayer } from "../config.mjs";

const at = (t, tz) => {
  const m = Math.round(localHour(t, tz) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

test("heures de Casablanca : à une minute près de celles publiées le 19 décembre 2026", () => {
  const p = placeNamed("casablanca"), t = prayerTimes({ y: 2026, m: 12, d: 19 }, p);
  for (const [id, want] of [["fajr", "05:55"], ["dhuhr", "12:33"], ["asr", "15:08"], ["maghrib", "17:30"]]) {
    assert.ok(Math.abs(minutes(at(t[id], p.tz)) - minutes(want)) <= 1, `${id} : ${at(t[id], p.tz)} au lieu de ${want}`);
  }
});

test("le Maroc est à l'heure GMT depuis le 20 septembre 2026, même si le navigateur l'ignore", () => {
  assert.equal(tzOffset("Africa/Casablanca", Date.UTC(2026, 8, 19, 12)), 3_600_000);
  assert.equal(tzOffset("Africa/Casablanca", Date.UTC(2026, 8, 21, 12)), 0);
  assert.equal(tzOffset("Africa/Casablanca", Date.UTC(2027, 6, 1, 12)), 0);
});

test("dans toutes les villes et toute l'année, les prières se suivent dans l'ordre", () => {
  for (const p of PLACES) for (let m = 1; m <= 12; m++) {
    const t = prayerTimes({ y: 2027, m, d: 21 }, p), list = [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha];
    assert.ok(list.every((x, i) => Number.isFinite(x) && (!i || x > list[i - 1])), `${p.name}, mois ${m}`);
  }
});

test("calendrier hégirien : premiers jours de mois annoncés au Maroc", () => {
  const shift = defaultShift(placeNamed("Rabat"));
  for (const [y, m, d, want] of [[2026, 6, 17, "1er mouharram 1448"], [2026, 9, 13, "1er rabia ath-thani 1448"], [2026, 10, 13, "1er joumada al-oula 1448"], [2026, 12, 11, "1er rajab 1448"]]) {
    assert.equal(hijriText(hijri({ y, m, d }, shift)), want);
  }
  assert.equal(seasonOf({ m: 9, d: 12 }), "ramadan");
  assert.equal(seasonOf({ m: 10, d: 1 }), "fitr");
  assert.equal(seasonOf({ m: 12, d: 10 }), "adha");
  assert.equal(seasonOf({ m: 7, d: 14 }), null);
});

test("le vendredi : ablutions, sermon puis prière de deux rakaas à la mosquée", () => {
  const p = placeNamed("Casablanca"), t = prayerTimes({ y: 2026, m: 12, d: 25 }, p).dhuhr;
  assert.equal(civil(t, p.tz).dow, 5);
  assert.equal(moment(t - 1000, p).phase, null);
  assert.deepEqual([1, 8, 22].map((m) => moment(t + m * 60_000, p).phase), ["wudu", "khutba", "prayer"]);
  assert.equal(moment(t + 40 * 60_000, p).phase, "couscous", "on partage le couscous après la prière");
  assert.equal(moment(t + 70 * 60_000, p).phase, null);
  for (const season of ["ramadan", "fitr", "adha"]) assert.notEqual(moment(t + 40 * 60_000, p, { season }).phase, "couscous", season);
  assert.equal(moment(t, p).prayer.rakaa, 2);
  assert.equal(moment(t - 1000, p).next.label, "Prière du vendredi");
});

test("ramadan : on rompt le jeûne, on prie, puis on mange ; tarawih après icha", () => {
  const p = placeNamed("Paris"), day = { y: 2027, m: 2, d: 20 }, t = prayerTimes(day, p), opt = { season: "ramadan" };
  assert.deepEqual([1, 6, 15, 30].map((m) => moment(t.maghrib + m * 60_000, p, opt).phase), ["iftar", "wudu", "prayer", "repas"]);
  assert.equal(moment(t.isha + 25 * 60_000, p, opt).phase, "tarawih");
});

test("le jour hégirien commence au coucher du soleil : tarawih dès la veille du premier jeûne, plus le dernier soir", () => {
  const p = placeNamed("Casablanca"), MIN = 60_000, on = (y, m, d) => prayerTimes({ y, m, d }, p);
  // Premier jour de jeûne calculé pour le Maroc : le 9 février 2027 ; dernier : le 9 mars.
  assert.deepEqual([hijriText(hijri({ y: 2027, m: 2, d: 9 }, -1)), hijriText(hijri({ y: 2027, m: 3, d: 10 }, -1))], ["1er ramadan 1448", "1er chawwal 1448"]);
  const eve = on(2027, 2, 8), last = on(2027, 3, 9), phase = (t) => moment(t, p).phase;
  assert.equal(phase(eve.isha + 25 * MIN), "tarawih");
  assert.equal(phase(eve.maghrib + 1 * MIN), "wudu", "personne n'a encore jeûné : pas d'iftar");
  assert.deepEqual([moment(eve.maghrib - MIN, p), moment(eve.maghrib, p)].map((s) => [hijriText(s.hijri), s.season]), [["30 chaabane 1448", null], ["1er ramadan 1448", "ramadan"]]);
  assert.deepEqual([1, 6, 15, 30].map((m) => phase(last.maghrib + m * MIN)), ["iftar", "wudu", "prayer", "repas"], "le dernier jeûne se rompt comme les autres");
  assert.equal(phase(last.isha + 25 * MIN), null);
  assert.equal(moment(last.isha + 25 * MIN, p).season, "fitr");
  assert.ok(!moment(last.isha, p).list.some((x) => x.id === "aid"), "la prière de l'Aïd est le lendemain");
  assert.ok(moment(on(2027, 3, 10).sunrise, p).list.some((x) => x.id === "aid"));
  // Icha après minuit : la soirée garde sa date.
  const b = placeNamed("Bruxelles"), late = prayerTimes({ y: 2027, m: 6, d: 20 }, b).isha + MIN;
  assert.deepEqual(moment(late, b).hijri, moment(prayerTimes({ y: 2027, m: 6, d: 20 }, b).maghrib, b).hijri);
});

test("dernier soir du Ramadan : les tables d'iftar restent jusqu'à la fin du repas, puis viennent celles de l'Aïd", () => {
  const { maghrib } = prayerTimes({ y: 2027, m: 3, d: 8 }, placeNamed("Paris")), at = (m) => createRites({ clock: () => maghrib + m * 60_000 }).state();
  assert.deepEqual([-10, 1, 6, 15, 30, 60].map((m) => at(m).table), ["ramadan", "ramadan", "ramadan", "ramadan", "ramadan", "fitr"]);
});

/** Heures publiées, à comparer à une minute près (deux pour les villes calculées de plus loin). */
function near(name, rows, slack) {
  const p = placeNamed(name);
  for (const [date, ...want] of rows) {
    const [y, m, d] = date.split("-").map(Number), t = prayerTimes({ y, m, d }, p);
    ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"].forEach((id, i) => {
      const gap = minutes(at(t[id], p.tz)) - minutes(want[i]);
      assert.ok(Math.abs(gap) <= slack, `${name}, ${date}, ${id} : ${at(t[id], p.tz)} au lieu de ${want[i]}`);
      if (id === "maghrib") assert.ok(gap >= 0, `${name}, ${date} : jamais avant l'heure officielle du coucher`);
    });
  }
}
test("Istanbul : comme la Diyanet", () => near("Istanbul", [
  ["2026-12-31", "06:50", "08:22", "13:12", "15:31", "17:52", "19:18"],
  ["2027-02-08", "06:35", "08:01", "13:23", "16:09", "18:36", "19:57"],
  ["2027-02-20", "06:21", "07:46", "13:23", "16:20", "18:50", "20:10"],
  ["2027-03-08", "05:57", "07:21", "13:20", "16:33", "19:09", "20:28"],
], 1));
test("Tunis : comme l'Institut national de la météorologie, hiver et été", () => near("Tunis", [
  ["2026-06-21", "03:08", "05:01", "12:28", "16:13", "19:44", "21:35"],
  ["2026-12-22", "05:55", "07:28", "12:25", "14:49", "17:10", "18:41"],
  ["2026-12-29", "05:58", "07:31", "12:28", "14:53", "17:14", "18:45"],
], 1));

test("La Mecque et Médine : Icha deux heures après Maghrib pendant le Ramadan, une heure et demie le reste de l'année", () => {
  for (const name of ["La Mecque", "Médine"]) {
    const p = placeNamed(name), wait = (m, d, opt) => { const t = prayerTimes({ y: 2027, m, d }, p, opt); return (t.isha - t.maghrib) / 60_000; };
    assert.deepEqual([wait(2, 7), wait(2, 8), wait(2, 20), wait(3, 8), wait(3, 9)], [90, 120, 120, 120, 90], name);
    assert.equal(wait(2, 8, { shift: -1 }), 90, "le Ramadan suit le décalage choisi");
  }
  const t = prayerTimes({ y: 2027, m: 2, d: 20 }, placeNamed("La Mecque"));
  assert.deepEqual([at(t.maghrib, "Asia/Riyadh"), at(t.isha, "Asia/Riyadh")], ["18:21", "20:21"]);
});

test("été au nord : aucune heure ne saute d'un jour à l'autre", () => {
  const DAY = 86_400_000;
  for (const p of PLACES) for (let n = 0, last = null; n < 365; n++) {
    const day = Date.UTC(2027, 0, 1) + n * DAY, x = new Date(day), t = prayerTimes({ y: 2027, m: x.getUTCMonth() + 1, d: x.getUTCDate() }, p);
    // En heure universelle, pour ne pas compter le passage à l'heure d'été ; La Mecque change de règle au Ramadan.
    const now = Object.fromEntries(["fajr", "dhuhr", "asr", "maghrib", "isha"].map((k) => [k, (t[k] - day) / 60_000]));
    if (last) for (const k of Object.keys(now)) if (p.method !== "mecque" || k !== "isha") assert.ok(Math.abs(now[k] - last[k]) <= 6, `${p.name}, jour ${n}, ${k} : ${now[k] - last[k]} min`);
    last = now;
  }
});

test("la nuit du passage à l'heure d'été, la prochaine prière est bien celle du lendemain", () => {
  const p = placeNamed("Paris"); // le 28 mars 2027 ne dure que 23 heures
  assert.equal(moment(Date.UTC(2027, 2, 27, 22, 30), p).next.at, prayerTimes({ y: 2027, m: 3, d: 28 }, p).fajr);
  assert.equal(moment(Date.UTC(2026, 11, 31, 22), p).next.at, prayerTimes({ y: 2027, m: 1, d: 1 }, p).fajr);
});

test("cercle de science : de la fin de maghrib jusqu'à peu avant icha, sauf s'il reste trop peu de temps", () => {
  const p = placeNamed("Paris");
  const t = prayerTimes({ y: 2026, m: 12, d: 22 }, p), at = (x) => moment(x, p);
  assert.equal(at(t.maghrib + 17 * 60_000).phase, "prayer");
  const s = at(t.maghrib + 19 * 60_000);
  assert.deepEqual([s.phase, s.prayer, s.next.id, s.until], ["cercle", null, "isha", t.isha - 5 * 60_000]);
  assert.equal(at(t.isha - 4 * 60_000).phase, null, "chacun se prépare pour icha");
  assert.equal(at(t.isha + 60_000).phase, "wudu");
  // Ramadan : le repas d'iftar prend presque tout ce temps.
  const r = prayerTimes({ y: 2027, m: 2, d: 20 }, p);
  assert.equal(moment(r.maghrib + 54 * 60_000, p, { season: "ramadan" }).phase, null);
  for (const place of PLACES) for (let m = 1; m <= 12; m++) {
    const day = { y: 2027, m, d: 15 }, t = prayerTimes(day, place);
    if (!t.isha) continue;
    for (let k = 0; k < t.isha - t.maghrib; k += 60_000) {
      const s = moment(t.maghrib + k, place);
      if (s.phase === "cercle") assert.ok(s.until - s.since >= 15 * 60_000 && s.until <= t.isha - 5 * 60_000, `${place.name}, mois ${m}`);
    }
  }
});

test("tables et thé : couscous le vendredi, rien à boire en journée pendant le ramadan", () => {
  const p = placeNamed("Paris"), noon = (y, m, d) => Date.UTC(y, m - 1, d, 10);
  const at = (t) => createRites({ clock: () => t }).state();
  settings.place = "Paris";
  settings.shift = 0;
  assert.deepEqual([at(noon(2026, 12, 25)), at(noon(2026, 12, 24)), at(noon(2027, 2, 19))].map((s) => [s.table, s.tea]), [["couscous", true], [null, true], ["ramadan", false]]);
  let now = prayerTimes({ y: 2026, m: 12, d: 25 }, p).dhuhr + 34 * 60_000;
  const r = createRites({ clock: () => now }), a = r.signature();
  assert.equal(r.state().where, "table");
  assert.equal(r.state().serving, false);
  now += 15 * 60_000;
  assert.equal(r.state().serving, true, "le thé est servi après le plat");
  assert.notEqual(r.signature(), a);
  r.show("cercle");
  assert.deepEqual([r.state().where, r.state().prayer], ["cercle", null]);
});

test("après icha, la prochaine prière est le fajr du lendemain", () => {
  const p = placeNamed("Paris"), t = prayerTimes({ y: 2026, m: 12, d: 19 }, p).isha + 60 * 60_000, n = moment(t, p).next;
  assert.equal(n.id, "fajr");
  assert.ok(n.at > t && n.tomorrow);
});

test("le soleil du décor suit celui de la ville", () => {
  const p = placeNamed("Casablanca"), t = prayerTimes({ y: 2026, m: 12, d: 19 }, p);
  assert.ok(Math.abs(sceneHour(t.sunrise, p) - 6.4) < 0.02);
  assert.ok(Math.abs(sceneHour(t.sunset, p) - 17.9) < 0.02);
  for (let h = 0, last = -1; h < 24; h += 0.25) {
    const now = sceneHour(Date.UTC(2026, 11, 19) + h * 3_600_000, p);
    assert.ok(now > last, `recule à ${h} h`);
    last = now;
  }
});

test("ville : celle du serveur, sinon la capitale du fuseau ; une ville hors liste s'ajoute", () => {
  assert.equal(defaultPlace(undefined, "Africa/Casablanca").name, "Rabat");
  assert.equal(defaultPlace(undefined, "Europe/Paris").name, "Paris");
  assert.equal(defaultPlace("Fes", "Europe/Paris").name, "Fès");
  assert.equal(readPrayer({}), null);
  assert.deepEqual(readPrayer({ PRAYER_CITY: "Nîmes", PRAYER_LAT: "43.84", PRAYER_LON: "4.36", PRAYER_TZ: "Europe/Paris", PRAYER_METHOD: "france" }), { name: "Nîmes", lat: 43.84, lon: 4.36, tz: "Europe/Paris", method: "france" });
  assert.deepEqual(readPrayer({ PRAYER_CITY: "Rabat", PRAYER_LAT: "abc" }), { name: "Rabat" });
  addPlace(readPrayer({ PRAYER_CITY: "Nîmes", PRAYER_LAT: "43.84", PRAYER_LON: "4.36", PRAYER_TZ: "Europe/Paris" }));
  assert.equal(defaultPlace("nimes", "Europe/Paris").name, "Nîmes");
  for (const p of PLACES) assert.ok(METHODS[p.method], p.name);
});

test("ville de la liste : les réglages du serveur remplacent les siens, et rien n'est ignoré en silence", (t) => {
  const said = t.mock.method(console, "error", () => {});
  const day = { y: 2026, m: 12, d: 29 }, paris = { ...placeNamed("Paris") }, before = prayerTimes(day, paris);
  const mine = readPrayer({ PRAYER_CITY: "paris", PRAYER_METHOD: "lmi", TIMEZONE: "Africa/Casablanca" });
  assert.deepEqual(mine, { name: "Paris", method: "lmi" }, "sans coordonnées ni fuseau, elle garde les siens");
  addPlace(mine);
  assert.ok(prayerTimes(day, placeNamed("Paris")).fajr < before.fajr - 20 * 60_000, "Fajr à 18° au lieu de 12°");
  assert.equal(PLACES.filter((p) => p.name === "Paris").length, 1);
  addPlace(paris);
  assert.deepEqual(placeNamed("Paris"), paris);
  assert.equal(said.mock.callCount(), 0);
  const warned = (env) => (said.mock.resetCalls(), [readPrayer(env), said.mock.calls.map((c) => c.arguments[0]).join(" ")]);
  assert.deepEqual(warned({ PRAYER_CITY: "Brest" })[0], { name: "Brest" });
  assert.match(warned({ PRAYER_CITY: "Brest" })[1], /pas dans la liste.*PRAYER_LAT/);
  assert.match(warned({ PRAYER_CITY: "Rabat", PRAYER_LAT: "95", PRAYER_LON: "0" })[1], /Celles de la liste/);
  assert.match(warned({ PRAYER_METHOD: "lmi" })[1], /il manque PRAYER_CITY/);
  assert.match(warned({ PRAYER_CITY: "Rabat", PRAYER_METHOD: "constructor" })[1], /inconnue.*maroc, france/);
});

test("aperçu : il se déroule puis rend la main à l'heure réelle", () => {
  let now = Date.UTC(2026, 11, 22, 10);
  const r = createRites({ clock: () => now });
  assert.equal(r.state().phase, null);
  r.show("iftar");
  const seen = [];
  for (let i = 0; i < 600; i++, now += 1000) {
    const s = r.state();
    if (s.preview && seen.at(-1) !== s.phase) seen.push(s.phase);
    if (s.preview) assert.equal(s.decor, "ramadan");
  }
  assert.deepEqual(seen, PREVIEWS.iftar.steps.map(([p]) => p));
  assert.equal(r.state().preview, null);
  assert.equal(r.state().decor, null);
});

test("ablutions : chacun passe à son tour, une personne par robinet", () => {
  const p = placeNamed("Paris"), start = prayerTimes({ y: 2026, m: 12, d: 22 }, p).asr;
  let now = start;
  const r = createRites({ clock: () => now }), ids = Array.from({ length: 20 }, (_, i) => `a${i}`);
  const first = r.state();
  assert.equal(first.phase, "wudu");
  const washed = new Set();
  for (; r.state().phase === "wudu"; now += 1000) {
    const s = r.state(), used = new Set();
    for (const id of ids) {
      const { step, seat } = r.turnOf(s, "siege", id, 8);
      if (step !== "wash") continue;
      assert.ok(!used.has(seat));
      used.add(seat);
      washed.add(id);
    }
  }
  assert.equal(washed.size, ids.length);
  now -= 20_000;
  assert.ok(ids.every((id) => r.turnOf(r.state(), "siege", id, 8).step === "done"), "tout le monde est prêt avant la prière");
});
