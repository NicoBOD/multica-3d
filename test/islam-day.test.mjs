import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { addDays, eventOf, monthOf, step, upcoming } from "../public/hijri-calendar.js";
import { moment, placeNamed, prayerTimes } from "../public/prayer.js";
import { cleanReminder, reminderAt } from "../public/reminder.js";
import { PASSAGES, arabicOf, frenchOf, verseOf } from "../public/verses.js";
import { SURAS } from "../public/verses-data.js";
import { createNotifier } from "../notify.mjs";
import { createReminder } from "../reminder.mjs";
import { createTranslation } from "../verses.mjs";

const day = (y, m, d) => addDays({ y, m, d }, 0);
const rabat = placeNamed("Rabat");

test("versets : références valides, texte arabe seul, sans la formule d'ouverture", () => {
  assert.equal(new Set(PASSAGES.map((p) => p.ref)).size, PASSAGES.length);
  for (const p of PASSAGES) {
    assert.ok(p.sura >= 1 && p.sura <= 114 && SURAS[p.sura] && p.from >= 1, p.ref);
    assert.equal(p.ar.length, p.to - p.from + 1, p.ref);
    for (const t of p.ar) {
      assert.match(t, /^[\u0621-\u0652\u0670\u0671\u06d6-\u06dc ]+$/, p.ref);
      assert.equal(/بِسْمِ/.test(t), false, p.ref);
    }
  }
});
test("verset du jour : le même toute la journée, et chacun passe avant qu'un seul revienne", () => {
  const start = day(2026, 12, 25);
  assert.equal(verseOf(start), verseOf(day(2026, 12, 25)));
  assert.equal(new Set(PASSAGES.map((_, i) => verseOf(addDays(start, i)))).size, PASSAGES.length);
});
test("verset : l'affichage ne change que des espaces, et la traduction est entière ou absente", () => {
  const long = PASSAGES.find((p) => p.ar.length > 1), one = PASSAGES.find((p) => /[\u06d6-\u06dc]/.test(p.ar[0]) && p.ar.length === 1);
  assert.equal(arabicOf(one).replaceAll("\u00a0", " "), one.ar[0]);
  assert.match(arabicOf(long), /﴿[٠-٩]+﴾/);
  assert.equal(frenchOf(long, { [long.keys[0]]: "début" }), null);
  assert.equal(frenchOf(long, Object.fromEntries(long.keys.map((k) => [k, "mot"]))), long.keys.map(() => "mot").join(" "));
});
test("traduction : absente ou abîmée, le verset reste lisible en arabe", async () => {
  const dir = await mkdtemp(join(tmpdir(), "m3d-")), file = join(dir, "fr.json");
  assert.equal((await createTranslation({ file }).read()).verses, null);
  await writeFile(file, "{");
  assert.equal((await createTranslation({ file }).read()).verses, null);
  await writeFile(file, JSON.stringify({ translator: "Nom", verses: { "2:45": "texte", secret: "non", "3:1": 4 } }));
  assert.deepEqual(await createTranslation({ file }).read(), { translator: "Nom", verses: { "2:45": "texte" } });
});

test("calendrier : mois complets, qui se suivent", () => {
  let m = monthOf(day(2026, 12, 25), -1);
  assert.equal(`${m.m} ${m.y}`, "7 1448");
  for (let i = 0; i < 26; i++) {
    assert.ok(m.days.length === 29 || m.days.length === 30, `${m.m} ${m.y} : ${m.days.length}`);
    assert.deepEqual(m.days.map((d) => d.h.d), m.days.map((_, k) => k + 1));
    const next = monthOf(step(m, 1), -1);
    assert.equal(next.m, (m.m % 12) + 1);
    assert.deepEqual(monthOf(step(next, -1), -1).days, m.days);
    m = next;
  }
});
test("calendrier : jours blancs, sauf pendant le Ramadan et le 13 dhou al-hijja", () => {
  assert.equal(eventOf({ m: 7, d: 13 }).id, "blanc");
  assert.equal(eventOf({ m: 12, d: 13 }).id, "tachriq");
  assert.equal(eventOf({ m: 12, d: 14 }).id, "blanc");
  assert.equal(eventOf({ m: 9, d: 14 }).id, "jeune-ramadan");
  assert.equal(eventOf({ m: 1, d: 10 }).id, "achoura");
  assert.equal(eventOf({ m: 12, d: 9 }).id, "arafat");
  assert.equal(eventOf({ m: 3, d: 12 }), null);
});
test("calendrier : les prochains temps forts, une fois chacun et dans l'ordre", () => {
  const list = upcoming(day(2026, 12, 25), -1);
  assert.deepEqual(list.map((e) => e.id).sort(), ["achoura", "adha", "an", "arafat", "blanc", "fitr", "ramadan"]);
  assert.ok(list.every((e, i) => !i || e.days >= list[i - 1].days));
  assert.equal(list.find((e) => e.id === "adha").days, list.find((e) => e.id === "arafat").days + 1);
  assert.ok([29, 30].includes(list.find((e) => e.id === "fitr").days - list.find((e) => e.id === "ramadan").days));
});

test("calendrier : chaque type de jour a son signe et sa ligne dans la légende", async () => {
  const page = await readFile(new URL("../public/calendar.js", import.meta.url), "utf8"), rules = await readFile(new URL("../public/hijri-calendar.js", import.meta.url), "utf8");
  const legend = page.match(/const LEGEND = (.*);/)[1], signs = page.match(/const SIGNS = (.*);/)[1];
  const kinds = new Set([...rules.matchAll(/kind: "(\w+)"/g)].map((m) => m[1]));
  assert.equal(kinds.size, 5);
  for (const k of kinds) assert.ok(legend.includes(`["${k}", `), `légende : ${k}`), assert.ok(signs.includes(`${k}: `), `signe : ${k}`);
});

const DHUHR = prayerTimes(day(2026, 12, 24), rabat).dhuhr, MIN = 60_000;
test("rappel : seulement dans les minutes choisies, et pour les prières choisies", () => {
  const conf = cleanReminder({ on: true, minutes: 10 });
  assert.equal(reminderAt(DHUHR - 11 * MIN, conf, rabat), null);
  assert.equal(reminderAt(DHUHR - 10 * MIN, conf, rabat).title, "Dohr dans 10 min");
  assert.equal(reminderAt(DHUHR - 4 * MIN, conf, rabat).title, "Dohr dans 4 min");
  assert.equal(reminderAt(DHUHR, conf, rabat), null);
  assert.equal(reminderAt(DHUHR - 5 * MIN, { ...conf, prayers: ["fajr"] }, rabat), null);
  assert.equal(reminderAt(DHUHR - 5 * MIN, { ...conf, on: false }, rabat), null);
  const friday = prayerTimes(day(2026, 12, 25), rabat).dhuhr;
  assert.equal(reminderAt(friday - 5 * MIN, conf, rabat).title, "Prière du vendredi dans 5 min");
});
test("rappel : des réglages abîmés reviennent à des valeurs permises", () => {
  assert.deepEqual(cleanReminder({ on: "oui", minutes: 7, prayers: ["asr", "autre"] }), { on: false, minutes: 10, prayers: ["asr"] });
  assert.equal(cleanReminder(null).prayers.length, 5);
});
test("rappel : une seule notification par prière, même après un redémarrage, et jamais si elles sont coupées", async () => {
  const dir = await mkdtemp(join(tmpdir(), "m3d-")), file = join(dir, "reminder.json"), calls = [];
  const run = (cmd, args) => (calls.push(args), { on() {}, stdout: { on() {} } });
  const make = async (enabled = true) => {
    const r = createReminder({ file, notifier: createNotifier({ enabled, file: join(dir, "notify.json"), run }), city: "Rabat", tz: "Africa/Casablanca", now: () => DHUHR - 9 * MIN });
    await r.load();
    return r;
  };
  const ask = async (r, method, body) => {
    let out;
    await r.handle({ method }, {}, "/api/reminder", null, { send: (_res, code, x) => (out = { code, ...x }), readJson: async () => body });
    return out;
  };
  const a = await make();
  assert.equal(await a.check(), false, "coupé au départ");
  assert.deepEqual(await ask(a, "POST", { on: true, minutes: 10, prayers: ["dhuhr"], place: "Rabat", shift: -1 }), { code: 200, available: true, notify: true, on: true, minutes: 10, prayers: ["dhuhr"] });
  assert.equal(await a.check(), true);
  assert.equal(await a.check(), false);
  assert.equal(await (await make()).check(), false);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].includes("Dohr dans 9 min"));
  assert.equal(JSON.parse(await readFile(file, "utf8")).on, true);
  assert.equal((await ask(await make(false), "POST", { on: true })).code, 409);
  assert.equal(await (await make(false)).check(), false);
});

test("rappel : toutes les prières de l'année sont annoncées, même Icha quand elle tombe après minuit", () => {
  const conf = cleanReminder({ on: true, minutes: 10 });
  let midnight = 0;
  for (const name of ["Rabat", "Paris", "Bruxelles", "Londres"]) {
    const place = placeNamed(name);
    for (let n = 0; n < 365; n++) {
      const d = addDays({ y: 2027, m: 1, d: 1 }, n), times = prayerTimes(d, place);
      for (const id of ["fajr", "dhuhr", "asr", "maghrib", "isha"]) {
        const r = reminderAt(times[id] - 5 * MIN, conf, place);
        assert.ok(r?.key.endsWith(`:${times[id]}`), `${name}, ${d.y}-${d.m}-${d.d}, ${id}`);
      }
      const isha = moment(times.isha + 2 * MIN, place);
      assert.equal(isha.prayer?.id, "isha", `${name}, ${d.m}-${d.d} : la prière se joue`);
      if (new Date(times.isha).toLocaleDateString("en-CA", { timeZone: place.tz }) !== new Date(times.dhuhr).toLocaleDateString("en-CA", { timeZone: place.tz })) midnight++;
    }
  }
  assert.ok(midnight > 50, "le cas existe bien");
});
