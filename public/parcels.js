// Les colis : chaque ticket confié à un agent arrive jusqu'à son bureau, et y reste tant que le travail
// dure. Ici, seulement les règles (quoi livrer, à qui, quand) : le trajet et les dessins sont dans courier.js.

const PILE = 3; // colis au plus sur un bureau
const PATIENCE = 45; // au-delà (vue cachée, prière…), le colis est posé sans livreur
const AGAIN = 90; // le même travail, revu dans ce délai, n'est pas livré une deuxième fois
const refOf = (text) => /\b\d*[A-Z][A-Z0-9]*-\d+\b/.exec(String(text ?? ""))?.[0] ?? null;

/** Les travaux en cours d'un agent : [{ key, ref }], sans la file d'attente. */
export function worksOf(agent) {
  if (agent?.state !== "working") return [];
  const seen = new Set();
  return (agent.work ?? []).filter((w) => !w.queued).map((w) => (w.kind === "starting" ? { key: "debut", ref: refOf(w.label) } : { key: w.issue?.id ?? w.id, ref: w.issue?.identifier ?? null }))
    .filter((w) => w.key && !seen.has(w.key) && seen.add(w.key)).slice(0, PILE);
}

/** now() en secondes. max = livraisons à la fois. */
export function createParcels({ max = 3, now = () => performance.now() / 1000 } = {}) {
  const desks = new Map(); // agent → [{ key, ref, step: "attente" | "route" | "pose", since }]
  const recent = new Map(); // agent:travail → quand on l'a vu pour la dernière fois
  let first = true;
  const all = () => [...desks].flatMap(([id, list]) => list.map((o) => ({ id, o })));
  const find = (id, key) => desks.get(id)?.find((o) => o.key === key);

  return {
    /** Compare avec la dernière lecture. quiet = tout poser sans livrer (journée revue). Renvoie les colis retirés. */
    sync(agents, { quiet = false } = {}) {
      const t = now(), gone = [], here = new Set();
      for (const a of agents ?? []) {
        here.add(a.id);
        const want = worksOf(a), old = desks.get(a.id) ?? [];
        if (a.state === "working" && !want.length && !a.work?.length) continue; // il travaille, mais on ne sait pas encore sur quoi
        const start = old.find((o) => o.key === "debut"), fresh = want.filter((w) => !old.some((o) => o.key === w.key));
        // Le vrai travail remplace l'annonce du départ : c'est le même colis.
        if (start && !want.some((w) => w.key === "debut") && fresh.length) {
          const w = fresh.find((w) => w.ref && w.ref === start.ref) ?? fresh[0];
          Object.assign(start, { key: w.key, ref: w.ref ?? start.ref });
          fresh.splice(fresh.indexOf(w), 1);
        }
        const kept = old.filter((o) => want.some((w) => w.key === o.key) || (gone.push({ id: a.id, ...o }), false));
        for (const w of fresh) kept.push({ ...w, step: first || quiet || t - (recent.get(`${a.id}:${w.key}`) ?? -Infinity) < AGAIN ? "pose" : "attente", since: t });
        for (const o of kept) if (o.key !== "debut") recent.set(`${a.id}:${o.key}`, t); // relancé exprès : on livre de nouveau
        kept.length ? desks.set(a.id, kept) : desks.delete(a.id);
      }
      for (const [id, list] of desks) if (!here.has(id)) desks.delete(id), gone.push(...list.map((o) => ({ id, ...o })));
      for (const [k, at] of recent) if (t - at > AGAIN) recent.delete(k);
      first = false;
      return gone;
    },
    /** Colis à livrer maintenant, les plus anciens d'abord : [{ id, key, ref }]. can(id) = on peut aller jusqu'à lui ; most = coursiers libres. */
    next(can, most = max) {
      const t = now(), list = all(), out = [];
      let room = Math.min(most, max - list.filter(({ o }) => o.step === "route").length);
      for (const { id, o } of list.filter(({ o }) => o.step === "attente").sort((a, b) => a.o.since - b.o.since)) {
        if (t - o.since > PATIENCE) o.step = "pose";
        else if (room > 0 && can(id)) room--, (o.step = "route"), out.push({ id, key: o.key, ref: o.ref });
      }
      return out;
    },
    /** Le colis est-il toujours attendu ? Renvoie sa référence à jour, ou null. key peut avoir changé (voir sync). */
    due: (id, key) => find(id, key) ?? (key === "debut" ? desks.get(id)?.find((o) => o.step === "route") : null) ?? null,
    /** Arrivé, ou posé d'office quand la livraison est interrompue. */
    drop(id, key) {
      const o = this.due(id, key);
      if (o) o.step = "pose";
      return Boolean(o);
    },
    /** Tout ce qui attend ou voyage est posé tout de suite. */
    settle() {
      for (const { o } of all()) o.step = "pose";
    },
    /** Relivre le premier colis posé (commande « Voir une livraison »). */
    again(id) {
      const o = this.on(id)[0];
      if (o) (o.step = "attente"), (o.since = now());
      return Boolean(o);
    },
    /** Colis posés sur le bureau d'un agent. */
    on: (id) => (desks.get(id) ?? []).filter((o) => o.step === "pose"),
    owners: () => [...desks.keys()],
  };
}
