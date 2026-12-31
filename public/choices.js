// Les listes de choix des formulaires (projets, membres, statuts…), gardées une minute pour toute la page.
import { api } from "./agent-panel.js";

const kept = new Map();
export function choices(kind, { fresh = false } = {}) {
  const hit = kept.get(kind);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.list;
  const list = api(`/api/catalog/options/${kind}`).then((r) => r.options).catch((e) => (kept.delete(kind), Promise.reject(e)));
  kept.set(kind, { at: Date.now(), list });
  return list;
}
