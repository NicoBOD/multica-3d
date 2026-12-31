// Rappel avant la prière, sur l'ordinateur : même quand l'onglet est caché, tant que le bureau est allumé.
// Les règles sont dans public/reminder.js ; ici, le réglage gardé sur le disque et l'horloge.
import { defaultPlace, defaultShift, placeNamed } from "./public/prayer.js";
import { DEFAULTS, cleanReminder, reminderAt } from "./public/reminder.js";
import { readJson as readFileJson, writeJson } from "./store.mjs";

export function createReminder({ file, notifier, city = null, tz = "Europe/Paris", now = () => Date.now() }) {
  let conf = { ...DEFAULTS, place: null, shift: null }, sent = null, timer = null;
  const place = () => placeNamed(conf.place) ?? defaultPlace(city, tz);
  const shiftOf = () => conf.shift ?? defaultShift(place());
  const save = () => writeJson(file, { ...conf, sent });
  const take = (x) => ({
    ...cleanReminder(x),
    place: placeNamed(x?.place)?.name ?? null,
    shift: Number.isInteger(x?.shift) && Math.abs(x.shift) <= 2 ? x.shift : null,
  });
  const view = () => ({ available: notifier.enabled, notify: notifier.on, on: conf.on, minutes: conf.minutes, prayers: conf.prayers });

  /** Une prière n'est annoncée qu'une fois, même après un redémarrage. */
  async function check() {
    if (!notifier.on) return false;
    const r = reminderAt(now(), conf, place(), shiftOf());
    if (!r || r.key === sent) return false;
    sent = r.key;
    notifier.send({ title: r.title, body: r.body });
    await save().catch((e) => console.error(`rappel de prière : ${e.message}`));
    return true;
  }

  return {
    check,
    async load() {
      const x = await readFileJson(file);
      if (!x) return;
      conf = take(x);
      sent = typeof x.sent === "string" ? x.sent : null;
    },
    start() {
      timer = setInterval(check, 15_000);
      timer.unref?.();
      check();
    },
    async handle(req, res, path, _url, { send, readJson }) {
      if (path !== "/api/reminder" || !["GET", "POST"].includes(req.method)) return false;
      if (req.method === "POST") {
        if (!notifier.enabled) return send(res, 409, { error: "Notifications de l’ordinateur non activées sur ce serveur (DESKTOP_NOTIFY)." }), true;
        const was = conf, next = (conf = take({ ...conf, ...(await readJson(req)) }));
        await save().catch((e) => {
          if (conf === next) conf = was; // la page revient à l'ancien réglage : le rappel aussi
          throw e;
        });
      }
      return send(res, 200, view()), true;
    },
  };
}
