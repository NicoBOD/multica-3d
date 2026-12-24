// Catalogue des statuts de l'espace de travail (ceux de Multica et les personnalisés).
// Une CLI trop ancienne pour `issue-status list` garde simplement les statuts de base.

export const BASE_STATUSES = new Set(["backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"]);
const KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/i; // la clé part en argument de la CLI : jamais d'option « --x »

export function createStatuses({ multica, ttlMs = 10 * 60_000, now = () => Date.now() }) {
  let list = [];
  let readAt = -Infinity;

  /** Relit le catalogue (cache de 10 min). En cas d'erreur, garde ce qui était connu. */
  async function refresh() {
    if (now() - readAt < ttlMs) return list;
    readAt = now();
    const res = await multica(["issue-status", "list"]);
    const raw = Array.isArray(res) ? res : (res?.statuses ?? []);
    list = raw
      .filter((s) => KEY.test(s?.key ?? "") && !s.archived_at)
      .map((s) => ({ key: s.key, name: String(s.name ?? s.key).slice(0, 60), category: s.category ?? null }));
    return list;
  }

  return {
    refresh,
    list: () => list,
    has: (key) => BASE_STATUSES.has(key) || list.some((s) => s.key === key),
  };
}
