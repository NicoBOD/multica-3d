// Les agents viennent te voir : quand ils ont fini, ou quand ils attendent ta réponse.
// Ici, seulement les règles (qui vient, quand, combien de temps) : la marche est dans office3d.js.

export const VISIT_MODES = [["tout", "Toujours"], ["attente", "Quand on m’attend"], ["jamais", "Jamais"]];
const KEY = "painel-visites";
export const visitMode = () => (VISIT_MODES.some(([k]) => k === globalThis.localStorage?.getItem(KEY)) ? localStorage.getItem(KEY) : "tout");
export const setVisitMode = (m) => localStorage.setItem(KEY, m);

const STAY = 14; // secondes passées devant toi
const TOGETHER = 3; // visiteurs en même temps
const AGAIN = 180; // un même agent ne revient pas annoncer une fin avant ce délai
const PATIENCE = { done: 90, urgent: 600 }; // au-delà, la nouvelle n'en est plus une

const taskOf = (a) => a?.work?.find((w) => !w.queued) ?? a?.work?.[0] ?? null;

/** Ce que deux lectures successives ont à annoncer : les agents qui viennent de finir. */
export function finished(before, after) {
  const prev = new Map((before ?? []).map((a) => [a.id, a]));
  const out = [];
  for (const a of after ?? []) {
    const b = prev.get(a.id);
    if (!b || b.state !== "working" || a.state !== "idle") continue;
    const w = taskOf(b), issue = w?.issue ?? null;
    out.push({ agentId: a.id, kind: (a.today?.failed ?? 0) > (b.today?.failed ?? 0) ? "missed" : "done", issue: issue && { id: issue.id, ref: issue.identifier }, chat: w?.kind === "chat" });
  }
  return out;
}

/** La phrase dite en arrivant. */
export function phrase(v, muslim = false) {
  const on = v.issue?.ref ?? v.ref, about = on ? ` ${on}` : "";
  if (v.kind === "question") return on ? `J’ai une question sur ${on}.` : "J’ai une question.";
  if (v.kind === "decision") return on ? `Il me faut ta décision sur ${on}.` : "Il me faut ta décision.";
  if (v.kind === "blocked") return on ? `Ça bloque sur ${on}.` : "Je n’arrive plus à avancer.";
  if (v.kind === "failed") return "Ma tâche planifiée a échoué.";
  if (v.kind === "missed") return on ? `Je n’ai pas réussi ${on}.` : "Je n’ai pas réussi cette fois.";
  const text = v.chat ? "ma réponse est prête." : `j’ai terminé${about}.`;
  return muslim ? `Alhamdoulillah, ${text}` : text[0].toUpperCase() + text.slice(1);
}

const URGENT = new Set(["question", "decision", "blocked", "failed"]);

/**
 * canCome(agentId) : l'agent peut-il quitter sa place maintenant ? changed() : les places ont changé.
 * Une visite : attente → en route → devant toi → repartie.
 */
export function createVisits({ canCome, changed, mode = visitMode, now = () => performance.now() / 1000 }) {
  let queue = []; // visites pas encore parties
  const active = new Map(); // agentId → visite
  const last = new Map(); // agentId → dernière fin annoncée
  let clock = 0; // temps de la scène : il s'arrête quand on ne la regarde pas. L'attente, elle, se compte en temps réel (now).

  const freeSlot = () => [0, 1, 2].find((s) => ![...active.values()].some((v) => v.slot === s));

  return {
    get: (id) => active.get(id) ?? null,
    get size() {
      return active.size;
    },
    active: () => [...active.values()],
    add(v) {
      const m = mode(), urgent = URGENT.has(v.kind);
      if (m === "jamais" || (m === "attente" && !urgent) || !v.agentId) return false;
      if (!urgent && now() - (last.get(v.agentId) ?? -Infinity) < AGAIN) return false;
      const waiting = queue.find((q) => q.agentId === v.agentId);
      if (active.has(v.agentId) || (waiting && !urgent)) return false;
      if (waiting) queue = queue.filter((q) => q !== waiting); // une question passe avant une bonne nouvelle
      if (!urgent) last.set(v.agentId, now());
      queue.push({ ...v, urgent, since: now() });
      queue.sort((a, b) => b.urgent - a.urgent || a.since - b.since);
      return true;
    },
    /** L'agent est arrivé devant toi : il parle, puis il s'en va. */
    arrived(id) {
      const v = active.get(id);
      if (v && v.until === undefined) v.until = clock + STAY;
      return v;
    },
    /** Il repart tout de suite (on a cliqué, ou il a mieux à faire). */
    leave(id) {
      if (active.delete(id)) changed();
    },
    /** Même chose, sans prévenir (appelé pendant le calcul des places). */
    drop: (id) => active.delete(id),
    clear() {
      queue = [];
      if (!active.size) return;
      active.clear();
      changed();
    },
    tick(t) {
      clock = t;
      let moved = false;
      for (const [id, v] of active) {
        // Bloqué en chemin (plan changé, onglet mis en veille) : il ne reste pas là pour toujours.
        if (t > (v.until ?? v.left + 60)) active.delete(id), (moved = true);
      }
      if (queue.length) queue = queue.filter((v) => now() - v.since < (v.urgent ? PATIENCE.urgent : PATIENCE.done));
      while (active.size < TOGETHER) {
        const i = queue.findIndex((v) => canCome(v.agentId));
        if (i < 0) break;
        const [v] = queue.splice(i, 1);
        active.set(v.agentId, { ...v, slot: freeSlot(), left: t });
        moved = true;
      }
      if (moved) changed();
    },
  };
}
