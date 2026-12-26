// Points mis de côté dans « À toi de jouer » : remis à plus tard, terminés, ou à qui tu as répondu.
// Multica sait remettre à plus tard et archiver ce qui est dans sa boîte de réception ; le reste (un
// ticket bloqué, une tâche en échec…) est gardé ici, dans data/, pour tous les écrans du bureau.
import { readJson, writeJson } from "./store.mjs";

const HOUR = 3600_000, YEAR = 365 * 24 * HOUR;
const UNDO = 15 * 60_000; // temps pendant lequel un point terminé peut encore revenir
export const ANSWERED = 24 * HOUR; // répondu, mais le ticket n'a pas bougé : on le remontre le lendemain

/** Date de retour demandée par le navigateur : entre une minute et un an. */
export function readUntil(value, now) {
  const t = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,3})?)?(Z|[+-]\d\d:\d\d)$/.test(value ?? "") ? Date.parse(value) : NaN;
  return t > now + 60_000 && t < now + YEAR ? new Date(t).toISOString().replace(/\.\d+Z$/, "Z") : null;
}

export function createAside({ file = null, now = () => Date.now() } = {}) {
  let list = new Map(); // clé du point → { kind: "later" | "done" | "answered", at, until?, where: "multica" | "bureau", inbox, issueId, keys, point }
  let writing = Promise.resolve();
  const save = () => (file ? (writing = writing.catch(() => {}).then(() => writeJson(file, Object.fromEntries(list), { mode: 0o600 }))) : null);
  const over = (e) => Boolean(e.until) && Date.parse(e.until) <= now();

  /** Ce que cette mise de côté cache : le point lui-même, celui qu'il recouvre, et tout le ticket si Multica l'a mis en attente. */
  function covers(e, item) {
    if (over(e)) return false;
    if (e.kind === "later" && e.where === "multica" && e.issueId && e.issueId === item.issue?.id) return true;
    if (!e.keys.includes(item.key)) return false;
    // Terminé ou répondu, mais un message est arrivé depuis : le point revient.
    return e.kind === "later" || !(Date.parse(item.said ?? 0) > e.at);
  }

  return {
    async load() {
      const raw = file ? await readJson(file) : null;
      if (raw && typeof raw === "object") list = new Map(Object.entries(raw).filter(([, e]) => Array.isArray(e?.keys) && Number.isFinite(e.at) && e.point?.key));
    },
    saved: () => writing.catch(() => {}),
    get: (key) => list.get(key) ?? null,
    hides: (item) => [...list.values()].some((e) => covers(e, item)),
    put(item, e) {
      list.set(item.key, { ...e, at: now(), inbox: item.inbox ?? [], issueId: item.issue?.id ?? null, keys: [item.key, item.over].filter(Boolean), point: item });
      return save();
    },
    drop(key) {
      if (list.delete(key)) return save();
    },
    /** Après une lecture réussie. present = clés encore là ; asleep = Map ticket → date, ce que Multica garde en attente (null = pas lu). */
    tidy(present, asleep, asleepAt) {
      const before = list.size;
      for (const [key, e] of list) {
        const age = now() - e.at;
        if (over(e)) list.delete(key);
        // Multica a mis fin à l'attente (quelqu'un t'a cité, ou tu l'as fait là-bas).
        else if (e.kind === "later" && e.where === "multica") asleep && asleepAt > e.at && !asleep.has(e.issueId) && list.delete(key);
        // Le ticket est passé à autre chose : plus rien à cacher.
        else if (age > UNDO && !e.keys.some((k) => present.has(k))) list.delete(key);
      }
      if (list.size !== before) save();
    },
    /** Ce qui reviendra plus tard, le plus tôt d'abord. */
    waiting: () => [...list.values()].filter((e) => e.until && !over(e)).sort((a, b) => a.until.localeCompare(b.until)).map((e) => ({ ...e.point, later: { until: e.until, where: e.where, answered: e.kind === "answered" } })),
  };
}
