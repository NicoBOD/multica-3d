// Rythme des lectures de Multica : chaque lecture lance un programme, alors on lit souvent quand
// quelqu'un regarde, et presque plus quand il n'y a personne.

/** Moins de `ms` depuis `at` ? Une date à venir compte comme vieille : l'horloge de l'ordinateur a reculé. */
export const within = (at, ms, now = Date.now()) => now >= at && now - at < ms;

const IDLE_MS = 10_000; // une page est ouverte, mais personne n'y touche depuis longtemps
const WITHOUT_STREAM = 75_000; // une page sans flux en direct redemande l'état ; au-delà, elle est partie

/**
 * Attente avant la prochaine lecture, en ms. Personne ne regarde : une lecture légère toutes les restMs, de
 * quoi garder les notifications, le jardin et les fêtes. full : la lecture complète (légère si light) ; fast : le
 * simple état des agents, null = arrêtée. idle : une page est ouverte, sans un geste depuis dix minutes. direct : Multica prévient tout seul, on ne lit plus que par sécurité.
 */
export function plan({ watched = true, idle = false, direct = false, boosted = false, failures = 0 } = {}, { fullMs = 30_000, fastMs = 2000, restMs = 60_000 } = {}) {
  if (failures) { // Multica ne répond plus : on réessaie sans le bousculer
    const again = Math.min(15_000, 2000 * 2 ** Math.min(failures, 4));
    // Sans personne, l'attente double jusqu'au délai de repos : une panne ne fait pas lire davantage qu'un jour normal.
    const full = watched ? 15_000 : Math.max(15_000, Math.min(restMs, 15_000 * 2 ** Math.min(failures - 1, 6)));
    return { light: !watched, full, fast: watched ? Math.max(again, Math.min(fastMs, 15_000)) : null };
  }
  if (!watched) return { light: true, full: restMs, fast: boosted ? 1500 : null };
  if (boosted) return { light: false, full: fullMs, fast: 1500 };
  if (direct) return { light: false, full: Math.max(120_000, fullMs), fast: Math.max(30_000, fastMs) };
  return { light: false, full: fullMs, fast: idle ? Math.max(IDLE_MS, fastMs) : fastMs };
}

/**
 * Qui regarde ? Une page ouverte compte, sauf si elle dit être cachée depuis longtemps (calm). Une page que
 * personne ne touche (idle) compte encore, mais ne demande pas de lire aussi souvent.
 */
export function createPresence({ now = () => Date.now() } = {}) {
  const pages = new Map(); // page → 0 cachée, 1 affichée sans personne, 2 quelqu'un est là
  let seenAt = -Infinity;
  const level = () => (within(seenAt, WITHOUT_STREAM, now()) ? 2 : Math.max(0, ...pages.values()));
  /** Rend « vrai » si l'attention remonte (première page, ou premier geste après une absence) : il faut tout relire. */
  const arrive = (note) => {
    const before = level();
    note();
    return level() > before;
  };
  return {
    join: (page, { calm = false, idle = false } = {}) => arrive(() => pages.set(page, calm ? 0 : idle ? 1 : 2)),
    leave: (page) => pages.delete(page),
    /** Une page sans flux en direct vient de lire l'état. */
    seen: () => arrive(() => (seenAt = now())),
    get watched() {
      return level() > 0;
    },
    get idle() {
      return level() === 1;
    },
    get pages() {
      return pages.size;
    },
  };
}
