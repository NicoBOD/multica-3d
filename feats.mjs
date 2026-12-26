// Réussites : combien de tâches chaque agent a menées à bien depuis qu'on le regarde, et les grandes étapes
// de l'équipe. Tout vient de lectures déjà faites (today.mjs et usage.mjs) : aucun appel de plus à Multica.
// Les deux peuvent être incomplètes : pour chaque jour, on garde le plus grand nombre, jamais moins.
// Rien d'autre que des nombres et le titre du dernier projet terminé n'est enregistré (data/feats.json).
import { readJson, writeJson } from "./store.mjs";

const EACH = 100; // une étape toutes les cent tâches
const LEAP = 60; // au-delà, d'un coup, c'est un passé que l'on découvre, pas une réussite du moment
const DAYS = 62; // jours gardés un par un ; les plus anciens sont ajoutés au total
const OVER = new Set(["completed", "done", "finished"]);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function createFeats({ sources = [], file = null, now = () => Date.now(), dayOf, initial = {} }) {
  let agents = {}; // agent → { base, days: { "AAAA-MM-JJ": n } }
  let steps = { team: null, projects: null, last: null }; // dernière étape fêtée, projets déjà terminés, dernière fête
  let saving = Promise.resolve(), was = null;
  for (const [id, n] of Object.entries(initial)) agents[id] = { base: n, days: {} };

  async function load() {
    const raw = file && (await readJson(file));
    if (!raw) return;
    for (const [id, a] of Object.entries(raw.agents ?? {})) agents[id] = { base: Math.max(0, Math.floor(Number(a.base) || 0)), until: DAY.test(a.until) ? a.until : null, days: Object.fromEntries(Object.entries(a.days ?? {}).filter(([d, n]) => DAY.test(d) && n > 0)) };
    if (raw.steps) steps = { ...steps, ...raw.steps };
  }
  const save = () => file && (saving = saving.then(() => writeJson(file, { agents, steps })).catch((e) => console.error(`réussites : ${e.message}`)));
  const of = (id) => (agents[id] ? agents[id].base + Object.values(agents[id].days).reduce((s, n) => s + n, 0) : 0);
  const team = () => Object.keys(agents).reduce((s, id) => s + of(id), 0);

  /** Les jours anciens rejoignent le total : le fichier ne grossit pas sans fin. */
  function fold(a) {
    const limit = dayOf(now() - DAYS * 86_400_000);
    for (const d of Object.keys(a.days)) if (d < limit) (a.base += a.days[d]), delete a.days[d], (a.until = a.until > d ? a.until : d);
  }
  const party = (o) => (steps.last = { ...o, at: new Date(now()).toISOString(), id: `${o.kind}:${o.key ?? o.n}` });

  /** Relit les réussites connues. complete = les lectures du départ sont finies. Renvoie true si un nombre a changé. */
  function gather({ complete = true } = {}) {
    let grown = false;
    for (const from of sources) for (const [id, days] of Object.entries(from?.successesBy?.() ?? {})) {
      const a = (agents[id] ??= { base: 0, days: {} });
      for (const [d, n] of Object.entries(days)) if (DAY.test(d) && !(a.until >= d) && n > (a.days[d] ?? 0)) (a.days[d] = Math.floor(n)), (grown = true);
      if (grown) fold(a);
    }
    if (complete) {
      const total = team(), at = Math.floor(total / EACH) * EACH;
      if (steps.team === null) steps.team = at, (grown = true); // premier jour : on ne fête pas le passé
      else if (at > steps.team) {
        if (was !== null && total - was <= LEAP) party({ kind: "equipe", n: at });
        (steps.team = at), (grown = true);
      }
      was = total;
    }
    if (grown) save();
    return grown;
  }

  /** Projets lus dans Multica : [{ id, title, status, done, total }]. Renvoie true si l'un d'eux vient de se terminer. */
  function projects(list) {
    const over = list.filter((p) => OVER.has(p.status)), first = steps.projects === null, seen = new Set(steps.projects ?? []), fresh = over.filter((p) => !seen.has(p.id));
    if (!fresh.length && !first) return false;
    steps.projects = [...seen, ...fresh.map((p) => p.id)].slice(-400);
    if (!first) party({ kind: "projet", key: fresh.at(-1).id, title: String(fresh.at(-1).title ?? "").slice(0, 80) });
    save();
    return !first;
  }

  return {
    load, gather, projects, of, team,
    saved: () => saving,
    /** La dernière grande étape, pendant une journée : chaque navigateur la fête une fois. */
    party: () => (steps.last && now() - Date.parse(steps.last.at) < 24 * 3600_000 ? steps.last : null),
  };
}
