// Jardin des tâches réussies (mode muslim) : combien d'exécutions ont abouti chaque jour, mois après
// mois. Les jours récents viennent des dernières exécutions des agents (today.mjs), les autres de la
// lecture du mois (usage.mjs). Les deux peuvent être incomplètes : on garde toujours le plus grand
// nombre. Rien d'autre que des nombres n'est enregistré (data/garden.json).
import { readJson, writeJson } from "./store.mjs";

export function createGarden({ today, usage, file, now = () => Date.now(), initial = {} }) {
  let months = structuredClone(initial), saving = Promise.resolve(); // "AAAA-MM" → { "1": n, … }

  async function load() {
    if (!file) return;
    const raw = await readJson(file);
    for (const [m, days] of Object.entries(raw?.months ?? {})) if (/^\d{4}-\d{2}$/.test(m)) for (const [d, n] of Object.entries(days ?? {})) keep(`${m}-${String(d).padStart(2, "0")}`, n);
  }
  const save = () => (saving = saving.then(() => writeJson(file, { months })).catch((e) => console.error(`jardin : ${e.message}`)));

  /** Retient n réussites pour ce jour (AAAA-MM-JJ) si c'est plus que ce qu'on savait. */
  function keep(date, n) {
    const month = date.slice(0, 7), d = Number(date.slice(8));
    if (!(d >= 1 && d <= 31) || !(n > (months[month]?.[d] ?? 0))) return false;
    (months[month] ??= {})[d] = Math.floor(n);
    return true;
  }

  /** Relit les réussites connues. Renvoie true si une plante au moins a poussé. */
  function gather() {
    let grown = false;
    for (const from of [today, usage]) for (const [date, n] of Object.entries(from?.successes() ?? {})) grown = keep(date, n) || grown;
    if (grown && file) save();
    return grown;
  }

  /** Le jardin d'un mois (AAAA-MM), celui en cours par défaut. */
  function of(month) {
    const date = today.dayOf(now()), current = date.slice(0, 7), m = month ?? current;
    return { month: m, today: date, days: months[m] ?? {}, months: [...new Set([...Object.keys(months), current])].sort() };
  }

  return {
    load, gather, of,
    saved: () => saving,
    /** Réponse à GET /api/garden?month=AAAA-MM : [statut, contenu]. */
    answer(month) {
      return month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? [400, { error: "Ce mois n’existe pas. Choisis-en un autre." }] : [200, of(month || undefined)];
    },
  };
}
