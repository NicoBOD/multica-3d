// L'humeur de chacun, en une petite image au-dessus de la tête. Tout vient du vrai état de l'agent :
// rien n'est inventé, et rien ne s'affiche pendant la prière. Le dessin est dans stickers.js.

const HOLY = new Set(["pray", "wash", "sermon", "listen", "teach", "study"]); // gestes de prière et d'étude : jamais d'image
const QUIET = new Set(["prayer", "tarawih", "khutba"]); // moments de prière : pour personne
const BREAK = new Set(["sofa", "chat"]);
const MIN = 60_000;
/** Décalage de l'image par rapport à la tête, en mètres : sur le côté, pour laisser l'étiquette lisible. */
export const OFFSET = { side: 0.5, up: 0.14 };
/** Durée d'un tour et part du tour où l'image se montre : ce qui appelle à l'aide se voit plus souvent. */
const RHYTHM = { question: [9, 0.72], zzz: [11, 0.6], idee: [8, 0.7], etoile: [7, 0.8], goutte: [15, 0.36], nuage: [13, 0.4], sablier: [21, 0.24], tasse: [23, 0.22], the: [23, 0.22], points: [17, 0.28] };

/**
 * L'image qui dit l'état de l'agent, ou null. kind = ce que fait son personnage (« desk », « sofa »…) ;
 * phase = moment de prière en cours ; tea = on peut boire (pas pendant le jeûne) ; since = quand il a fini
 * sa dernière tâche ({ at, ok }), vu par cette page.
 */
export function moodOf(agent, { now = Date.now(), kind = null, phase = null, muslim = false, tea = true, since = null } = {}) {
  if (!agent || HOLY.has(kind) || QUIET.has(phase) || kind === "meet" || kind === "visit") return null;
  if (agent.state === "offline") return "zzz";
  if (agent.state === "blocked") return "question";
  if (agent.state === "working") {
    const live = (agent.work ?? []).filter((w) => !w.queued);
    if (!live.length) return null;
    const age = (w) => now - Date.parse(w.startedAt ?? ""), first = Math.min(...live.map((w) => age(w)).filter((v) => v >= 0), Infinity);
    if (live.length > 2 || live.some((w) => age(w) > 45 * MIN)) return "goutte"; // beaucoup à la fois, ou une longue tâche
    if (first < 2.5 * MIN) return "idee"; // il vient de s'y mettre
    return live.every((w) => w.kind === "chat") ? "points" : live.length > 1 ? "goutte" : null;
  }
  if (since && now - since.at < 3 * MIN) return since.ok ? "etoile" : "nuage";
  if (agent.review > 0) return "sablier"; // son travail attend une relecture
  return BREAK.has(kind) && tea ? (muslim ? "the" : "tasse") : null;
}

/** Ce qui se voit à l'instant t (secondes) : opacité et taille de 0 à 1. seed = décalage propre à chacun. */
export function pulse(name, t, seed = 0) {
  const [turn, part] = RHYTHM[name] ?? [12, 0.4], u = (((t + seed * 7.3) % turn) + turn) % turn, len = turn * part;
  if (u > len) return 0;
  const k = Math.min(1, u / 0.35, (len - u) / 0.45);
  return k * k * (3 - 2 * k);
}

/** Les fins de tâche vues entre deux lectures : id → { at, ok }. Remplit et nettoie la mémoire donnée. */
export function noteEnds(memory, ends, now = Date.now()) {
  for (const e of ends) memory.set(e.agentId, { at: now, ok: e.kind === "done" });
  for (const [id, e] of memory) if (now - e.at > 5 * MIN) memory.delete(id);
  return memory;
}
