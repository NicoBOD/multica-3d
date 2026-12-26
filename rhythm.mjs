// Rythme des lectures de Multica : chaque lecture lance un programme, alors on lit souvent quand
// quelqu'un regarde, et presque plus quand il n'y a personne.

const WITHOUT_STREAM = 75_000; // une page sans flux en direct redemande l'état ; au-delà, elle est partie

/**
 * Attente avant la prochaine lecture, en ms. Personne ne regarde : une lecture légère toutes les restMs, de
 * quoi garder les notifications, le jardin et les fêtes. full : la lecture complète (légère si light) ; fast : le
 * simple état des agents, null = arrêtée. direct : Multica prévient tout seul, on ne lit plus que par sécurité.
 */
export function plan({ watched = true, direct = false, boosted = false, failures = 0 } = {}, { fullMs = 30_000, fastMs = 2000, restMs = 60_000 } = {}) {
  if (failures) { // Multica ne répond plus : on réessaie sans le bousculer
    const again = Math.min(15_000, 2000 * 2 ** Math.min(failures, 4));
    return { light: !watched, full: 15_000, fast: watched ? Math.max(again, Math.min(fastMs, 15_000)) : null };
  }
  if (!watched) return { light: true, full: restMs, fast: boosted ? 1500 : null };
  if (boosted) return { light: false, full: fullMs, fast: 1500 };
  return direct ? { light: false, full: Math.max(120_000, fullMs), fast: Math.max(30_000, fastMs) } : { light: false, full: fullMs, fast: fastMs };
}

/** Qui regarde ? Une page ouverte compte, sauf si elle dit être cachée depuis longtemps (calm). */
export function createPresence({ now = () => Date.now() } = {}) {
  const pages = new Map(); // page → true si elle est au calme
  let seenAt = -Infinity;
  const watched = () => [...pages.values()].some((calm) => !calm) || now() - seenAt < WITHOUT_STREAM;
  /** Rend « vrai » si le bureau se reposait : il faut le réveiller. */
  const arrive = (note) => {
    const rested = !watched();
    note();
    return rested && watched();
  };
  return {
    join: (page, { calm = false } = {}) => arrive(() => pages.set(page, calm)),
    leave: (page) => pages.delete(page),
    /** Une page sans flux en direct vient de lire l'état. */
    seen: () => arrive(() => (seenAt = now())),
    get watched() {
      return watched();
    },
    get pages() {
      return pages.size;
    },
  };
}
