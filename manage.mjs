// Recherche de tickets de l'Historique : titres, descriptions et commentaires, tickets terminés compris.
// Lire et modifier un ticket passe par ticket.mjs, catalog.mjs et actions.mjs.

const MOST = 50;
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

/** Menções `[@Nome](mention://agent/id)` viram "@Nome" para leitura. */
const plain = (s) => String(s ?? "").replace(/\[@([^[\]]+)\]\(mention:\/\/[^)[]+\)/g, "@$1");

export function createManage({ multica, redact }) {
  const text = (s, n) => redact(plain(s)).slice(0, n);
  const list = (res, key) => (Array.isArray(res) ? res : (res?.[key] ?? []));

  /** Busca em títulos, descrições e comentários. more : la liste est pleine, il y en a sans doute d'autres. */
  async function search(q) {
    const query = String(q ?? "").trim().slice(0, 200);
    if (query.length < 2) throw bad("Tape au moins 2 lettres.");
    if (query.startsWith("-")) throw bad("La recherche ne peut pas commencer par « - ».");
    const res = await multica(["issue", "search", query, "--limit", String(MOST), "--include-closed"]);
    const found = list(res, "issues");
    return { more: found.length >= MOST || Boolean(res?.has_more), issues: found.map((i) => ({
      id: i.id,
      identifier: i.identifier,
      title: text(i.title, 300),
      status: i.status,
      assignee: i.assignee_type === "agent" ? i.assignee_id : null,
      assigneeType: i.assignee_type ?? null,
      owner: i.assignee_id ? `${i.assignee_type}:${i.assignee_id}` : null,
      by: i.creator_id ? `${i.creator_type}:${i.creator_id}` : null,
      project: i.project_id, // absent si la recherche ne le dit pas : la page prévient alors dans le doute
      match: i.match_source ?? null,
      createdAt: i.created_at ?? null,
      activityAt: i.last_activity_at ?? i.updated_at ?? i.created_at,
    })) };
  }

  /** Rotas /api/manage/*. Retorna true se tratou. */
  async function handle(req, res, path, url, { readJson, send }) {
    if (!path.startsWith("/api/manage/")) return false;
    if (path === "/api/manage/search" && req.method === "GET") return send(res, 200, await search(url.searchParams.get("q"))), true;
    return false;
  }

  return { handle };
}
