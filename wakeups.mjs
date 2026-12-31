// Tous les réveils de l'espace de travail, réunis : quels agents vont revenir, et quand.
//
// Avec le jeton du bureau, Multica rend cette liste en une lecture. Sans lui, la commande ne la donne que ticket
// par ticket : on lit alors les tickets ouverts les plus récents, quelques-uns à la fois, et seulement quand
// quelqu'un ouvre la page. Rien ne se relit tout seul.

export const MOST = 60;
const AT_ONCE = 4, KEEP = 50_000, PAGE = 100;
const OVER = new Set(["done", "closed", "cancelled"]);

/** « ended » : terminé de lui-même ou ticket fermé, plus rien à en faire. */
export function scopeOf(w) {
  if (w.enabled) return "active";
  return w.paused_reason ? "paused" : w.disabled_at ? "disabled" : "ended";
}

/** link() rend la liaison ({ api }) ou null. */
export function createWakeups({ multica, link = () => null, rows, now = () => Date.now() }) {
  const kept = new Map(); // ticket → { at, key, list }

  async function direct(api, stopped, mine) {
    const page = (scope) => api("GET", `/api/issue-wakeups?scope=${scope}&limit=${PAGE}`);
    const [pages, chats] = await Promise.all([
      Promise.all((stopped ? ["paused", "disabled"] : ["active"]).map(page)),
      // Les discussions sont privées : seulement pour la personne connectée.
      stopped || !mine ? [] : api("GET", "/api/chat/my-wakeups").catch(() => []),
    ]);
    if (pages.some((p) => !Array.isArray(p?.items))) throw new Error("réponse inattendue");
    return {
      direct: true, chats: (Array.isArray(chats) ? chats : []).filter((w) => w?.status === "active"),
      items: pages.flatMap((p) => p.items), more: pages.reduce((n, p) => n + Math.max(0, (p.total ?? 0) - p.items.length), 0),
    };
  }

  async function sweep(stopped) {
    const statuses = rows(await multica(["issue-status", "list"]), "statuses").filter((s) => !s.archived_at && !OVER.has(s.category)).map((s) => s.key);
    const got = await multica(["issue", "list", `--limit=${MOST}`, "--fields=id,identifier,title", "--sort=created_at", "--direction=desc", ...(statuses.length ? [`--status=${statuses.join(",")}`] : [])]);
    const issues = rows(got, "issues").slice(0, MOST), items = [];
    let next = 0, unread = 0;
    const worker = async () => {
      while (next < issues.length) {
        const i = issues[next++];
        let hit = kept.get(i.id);
        if (!hit || now() - hit.at > KEEP) {
          const list = await multica(["issue", "wakeup", "list", i.id]).then((r) => rows(r, "wakeups"), () => null);
          if (!list) {
            unread++;
            continue;
          }
          kept.set(i.id, (hit = { at: now(), key: i.identifier, list }));
        }
        for (const w of hit.list) items.push({ ...w, issue_id: i.id, issue_identifier: i.identifier, issue_title: i.title });
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
    if (issues.length && unread === issues.length) throw new Error("Les réveils n’ont pas pu être lus.");
    for (const [k, v] of kept) if (now() - v.at > KEEP) kept.delete(k);
    return { direct: false, chats: [], items: items.filter((w) => (stopped ? ["paused", "disabled"] : ["active"]).includes(scopeOf(w))), looked: issues.length, unread, partial: Boolean(got?.has_more) };
  }

  return {
    async all({ stopped = false, mine = false, fresh = false } = {}) {
      if (fresh) kept.clear();
      const api = link()?.api;
      if (api) {
        try {
          return await direct(api, stopped, mine);
        } catch {} // jeton refusé ou serveur plus ancien : la commande sait encore répondre
      }
      return sweep(stopped);
    },
    /** Une action vient de changer les réveils de ce ticket (identifiant ou numéro), ou d'on ne sait lesquels : on relira. */
    forget(ref = null) {
      if (ref === null) return kept.clear();
      for (const [id, v] of kept) if (id === ref || v.key === ref) kept.delete(id);
    },
  };
}
