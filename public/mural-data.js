// Ce que montre le tableau mural : objectifs, réponses attendues, tickets en cours. Les règles seules, sans affichage.
import { activeWork } from "./work.js";

const WAITS = { question: "Question", decision: "Décision", blocked: "Bloqué", failed: "Tâche en échec" };

/** Ce que le tableau montre, à partir de la dernière lecture. */
export function muralOf(data) {
  const names = new Map((data?.agents ?? []).map((a) => [a.id, a.name]));
  const doing = [];
  for (const a of data?.agents ?? []) {
    for (const w of activeWork(a)) if (w.issue && !w.queued) doing.push({ id: w.issue.id, ref: w.issue.identifier, title: w.issue.title, agentId: a.id, who: a.name });
  }
  return {
    goals: (data?.goals ?? []).map((g) => ({ ...g, part: g.total ? g.done / g.total : 0 })),
    waits: (data?.todo?.items ?? []).filter((i) => WAITS[i.kind]).map((i) => ({ key: i.key, kind: i.kind, label: WAITS[i.kind], ref: i.ref, agentId: i.agentId, who: names.get(i.agentId) ?? "" })),
    doing: doing.filter((d, i) => doing.findIndex((x) => x.id === d.id && x.agentId === d.agentId) === i),
  };
}
