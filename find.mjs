// Recherche rapide (Ctrl+K) : tickets, documents et projets d'un seul coup. Multica cherche dans les
// titres, les descriptions, les commentaires et le texte des documents ; ici, on réunit et on nettoie.
import { ID, bad } from "./catalog-json.mjs";
import { OLD_PAGE } from "./health.mjs";
import { isGone } from "./meetings.mjs";

const LIMIT = { issues: 12, docs: 6, projects: 5 };
const list = (res, ...keys) => (Array.isArray(res) ? res : (keys.map((k) => res?.[k]).find(Array.isArray) ?? []));
/** Un extrait sur une ligne : sans la mise en forme, et avec le nom au lieu du lien d'une mention. */
export const flat = (s) => String(s ?? "")
  .replace(/!?\[([^[\]]*)\]\([^)[]*\)/g, "$1").replace(/^[#>\s]*[-*]?\s+|[*`~]{1,3}(?=\S)|(?<=\S)[*`~]{1,3}|(?<!\w)_{1,2}(?=\S)|(?<=\S)_{1,2}(?!\w)/gm, " ").replace(/\s+/g, " ").replace(/ ([,.])/g, "$1").trim();
const fold = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function createFind({ multica, clean = (t) => String(t ?? ""), now = () => Date.now(), keepMs = 30_000 }) {
  const seen = new Map(); // recherche → { at, answer }
  const lists = { docs: null, projects: null }; // listes complètes, pour les titres : { at, rows }
  const text = (s, n) => clean(flat(s)).slice(0, n);

  /** La même demande, posée deux fois de suite, ne part qu'une fois. */
  function once(key, make) {
    const hit = seen.get(key);
    if (hit && now() - hit.at < keepMs) return hit.answer;
    const answer = make();
    seen.set(key, { at: now(), answer });
    // Une réponse incomplète ne se garde pas : la prochaine frappe réessaie.
    answer.then((r) => r.missing?.length && seen.delete(key), () => seen.delete(key));
    if (seen.size > 60) seen.delete(seen.keys().next().value);
    return answer;
  }
  function all(kind) {
    const hit = lists[kind];
    if (hit && now() - hit.at < 2 * 60_000) return hit.rows;
    const rows = multica(kind === "docs" ? ["doc", "list"] : ["project", "list"]).then((r) => list(r, kind));
    lists[kind] = { at: now(), rows };
    rows.catch(() => (lists[kind] = null));
    return rows;
  }

  const issue = (i) => {
    // Le commentaire d'abord : c'est lui que la liste ne montre nulle part ailleurs.
    const [where, found] = i.matched_comment_snippet ? ["comment", i.matched_comment_snippet] : i.matched_description_snippet ? ["description", i.matched_description_snippet]
      : i.matched_snippet ? [i.match_source === "comment" ? "comment" : "description", i.matched_snippet] : [];
    return { id: i.id, key: i.identifier, title: text(i.title, 200), status: i.status, ...(found ? { where, found: text(found, 180) } : {}) };
  };
  const doc = (d) => ({ id: d.id ?? d.doc_id, title: text(d.title, 200), ...(d.matched_snippet ? { found: text(d.matched_snippet, 180) } : {}) });
  const project = (p) => ({ id: p.id, title: text(p.title ?? p.name, 200) });

  async function search(q) {
    const words = fold(q).split(/\s+/);
    const [issues, docs, projects] = await Promise.allSettled([
      multica(["issue", "search", `--limit=${LIMIT.issues}`, "--include-closed", "--", q]).then((r) => list(r, "issues").slice(0, LIMIT.issues).map(issue)),
      multica(["doc", "search", `--limit=${LIMIT.docs}`, "--", q]).then((r) => list(r, "docs", "results", "items").slice(0, LIMIT.docs).map(doc)),
      all("projects").then((rows) => rows.filter((p) => words.every((w) => fold(p.title ?? p.name).includes(w))).slice(0, LIMIT.projects).map(project)),
    ]);
    const out = {}, missing = [];
    for (const [k, r] of Object.entries({ issues, docs, projects })) (out[k] = r.value ?? []), r.reason && missing.push(k);
    if (missing.length === 3) throw issues.reason;
    return { ...out, missing };
  }

  /** Titres d'éléments ouverts récemment, quand le navigateur n'en connaît que l'identifiant. missing : ce que Multica n'a pas pu dire, à ne pas prendre pour « supprimé ». */
  async function names({ issues, docs, projects }) {
    const missing = new Set(), lost = (kind, none) => () => (missing.add(kind), none);
    const pick = async (kind, ids, make) => (ids.length ? (await all(kind).catch(lost(kind, []))).filter((x) => ids.includes(x.id)).map(make) : []);
    const [a, b, c] = await Promise.all([
      Promise.all(issues.map((id) => multica(["issue", "get", id]).then(issue, (e) => (isGone(e) ? null : lost("issues", null)())))).then((l) => l.filter(Boolean)),
      pick("docs", docs, doc), pick("projects", projects, project),
    ]);
    return { issues: a, docs: b, projects: c, missing: [...missing] };
  }

  async function handle(req, res, path, url, { send }) {
    if (!path.startsWith("/api/find") || req.method !== "GET") return false;
    if (path === "/api/find") {
      const q = String(url.searchParams.get("q") ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
      if (q.length < 2) throw bad("Tape au moins 2 caractères.");
      return send(res, 200, await once(`q:${q}`, () => search(q))), true;
    }
    if (path !== "/api/find/names") return false;
    const ids = (name) => [...new Set((url.searchParams.get(name) ?? "").split(",").filter(Boolean))];
    const want = { issues: ids("issues"), docs: ids("docs"), projects: ids("projects") };
    for (const l of Object.values(want)) if (l.length > 12 || l.some((id) => !ID.test(id))) throw bad(OLD_PAGE);
    return send(res, 200, await once(`n:${JSON.stringify(want)}`, () => names(want))), true;
  }
  return { handle };
}
