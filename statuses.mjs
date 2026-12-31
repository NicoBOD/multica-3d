// Catalogue des statuts de l'espace de travail (ceux de Multica et les personnalisés).
// Une CLI trop ancienne pour `issue-status list` garde simplement les statuts de base.
import { baseLabel } from "./public/statuses.js";

export const BASE_STATUSES = new Set(["backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"]);
const KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/i; // la clé part en argument de la CLI : jamais d'option « --x »

export function createStatuses({ multica, ttlMs = 10 * 60_000, now = () => Date.now() }) {
  let list = [];
  let readAt = -Infinity, reading = null;

  /** Relit le catalogue (cache de 10 min). En cas d'erreur, garde ce qui était connu et retente à la lecture suivante. */
  function refresh() {
    if (now() - readAt < ttlMs) return Promise.resolve(list);
    if (reading) return reading;
    const mine = (reading = Promise.resolve().then(async () => {
      try {
        const res = await multica(["issue-status", "list"]);
        const raw = Array.isArray(res) ? res : (res?.statuses ?? []);
        if (reading !== mine) return list; // oublié entre-temps : cette lecture date d'avant le changement
        readAt = now();
        list = raw
          .filter((s) => KEY.test(s?.key ?? "") && !s.archived_at)
          .map((s) => ({ key: s.key, name: baseLabel(s.key) ?? String(s.name ?? s.key).slice(0, 60), category: s.category ?? null }));
        return list;
      } catch (e) {
        if (/unknown (?:sub)?command/i.test(String(e.stderr || e.message))) readAt = now(); // cette version ne la connaît pas : inutile d'insister
        throw e;
      } finally {
        if (reading === mine) reading = null;
      }
    }));
    return mine;
  }

  return {
    refresh,
    /** Un statut vient de changer : la prochaine lecture redemande la liste. */
    forget: () => ((readAt = -Infinity), (reading = null)),
    list: () => list,
    has: (key) => BASE_STATUSES.has(key) || list.some((s) => s.key === key),
  };
}
