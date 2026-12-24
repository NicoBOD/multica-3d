// « À toi de jouer » : une seule liste de ce qui attend une réponse humaine.
// Questions des agents, tickets dans un statut de décision, tickets bloqués ou
// à relire, tâches planifiées en échec. Un ticket n'apparaît qu'une fois.

const CLOSED = new Set(["done", "cancelled", "completed", "closed"]);
/** Statuts personnalisés qui attendent une personne. WAITING_STATUSES (clés séparées par des virgules) remplace cette règle. */
const HUMAN = /^(decisions?|choi[xs]e?s?|validations?|approvals?|arbitrages?|a[_-]valider|a[_-]decider|waiting[_-]for|needs?[_-](human|decision|approval|input))(?:$|[_-])/i;
export const ORDER = ["question", "decision", "blocked", "failed", "review"];
/** Ce qui mérite de prévenir ou de se déplacer : on attend une réponse, pas une simple relecture. */
export const URGENT = new Set(["question", "decision", "blocked", "failed"]);

export function readWaiting(value) {
  const keys = String(value ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s));
  return keys.length ? new Set(keys) : null;
}

export function createTodo({ multica, clean = (t) => String(t ?? ""), statuses = { list: () => [] }, waiting = null, now = () => Date.now(), everyMs = 20_000, tz = "Europe/Paris" }) {
  let items = [];
  let readAt = -Infinity;
  let known = null; // clés de la lecture précédente : null tant que rien n'a été lu
  let lastAsked = []; // dernières questions lues, gardées si la boîte de réception ne répond pas
  const agentOf = new Map(); // ticket → { at, id } : dernier agent passé sur le ticket
  const issues = new Map(); // ticket → { at, issue }

  const waitingKeys = () => statuses.list().map((s) => s.key).filter((k) => (waiting ? waiting.has(k) : HUMAN.test(k)));
  const nameOf = (key) => statuses.list().find((s) => s.key === key)?.name ?? null;

  async function issueOf(id) {
    const hit = issues.get(id);
    if (hit && now() - hit.at < 3 * 60_000) return hit.issue;
    const issue = await multica(["issue", "get", id]);
    issues.set(id, { at: now(), issue });
    return issue;
  }
  /** Personne n'est assigné ? On retrouve le dernier agent qui a travaillé sur le ticket. */
  async function lastAgent(issue) {
    const hit = agentOf.get(issue.id);
    if (hit && hit.at === issue.updated_at) return hit.id;
    const res = await multica(["issue", "runs", issue.id]);
    const runs = (Array.isArray(res) ? res : (res.runs ?? res.tasks ?? [])).filter((r) => r.agent_id);
    const id = runs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]?.agent_id ?? null;
    agentOf.set(issue.id, { at: issue.updated_at, id });
    return id;
  }

  /** Tickets dans ces statuts, page par page (500 au plus). */
  async function listed(keys) {
    const out = [];
    for (let page = 0; page < 5; page++) {
      const res = await multica(["issue", "list", "--status", keys.join(","), "--limit", "100", "--offset", String(page * 100), "--fields", "id,identifier,title,status,assignee_type,assignee_id,updated_at"]);
      out.push(...(res.issues ?? []));
      if (!res.has_more) break;
    }
    return out;
  }

  /** Relit Multica (au plus toutes les 20 s). Renvoie les nouveautés urgentes depuis la dernière lecture. */
  async function refresh({ schedules = [], isAcked = () => false, force = false } = {}) {
    if (!force && now() - readAt < everyMs) return [];
    readAt = now();
    // Les relectures, souvent nombreuses, sont lues à part : elles ne poussent jamais un blocage hors de la liste.
    const urgentKeys = [...new Set(["blocked", ...waitingKeys()])].filter((k) => k !== "in_review");
    const [inbox, urgent, review] = await Promise.all([
      multica(["inbox", "list", "--type=agent_question", "--unread"]).catch(() => null),
      listed(urgentKeys), listed(["in_review"]),
    ]);
    if (inbox) lastAsked = Array.isArray(inbox) ? inbox : (inbox.items ?? inbox.notifications ?? []);
    const byIssue = new Map();
    for (const i of [...urgent, ...review]) {
      const kind = i.status === "blocked" ? "blocked" : i.status === "in_review" ? "review" : "decision";
      byIssue.set(i.id, {
        key: `${kind}:${i.id}:${i.status}`, kind, at: i.updated_at, label: nameOf(i.status),
        issue: { id: i.id, identifier: i.identifier, title: clean(i.title).slice(0, 200) },
        agentId: i.assignee_type === "agent" ? i.assignee_id : null, raw: i,
      });
    }
    // Les questions, de la plus récente à la plus ancienne : une seule par ticket, et seulement s'il est encore ouvert.
    const asked = lastAsked.filter((n) => !n.read)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    for (const n of asked) {
      const hit = byIssue.get(n.issue_id);
      if (hit?.inbox) {
        hit.inbox.push(n.id);
        continue;
      }
      const issue = hit?.raw ?? (n.issue_id ? await issueOf(n.issue_id).catch(() => null) : null);
      if (issue && CLOSED.has(issue.status)) continue;
      const q = {
        // over : le point que cette question recouvre. Il réapparaît une fois la question lue, sans être une nouveauté.
        key: `question:${n.id}`, over: hit?.key ?? null, kind: "question", at: n.created_at, inbox: [n.id], label: issue && !["blocked", "in_review"].includes(issue.status) ? nameOf(issue.status) : null,
        issue: n.issue_id ? { id: n.issue_id, identifier: n.issue_identifier ?? issue?.identifier ?? "", title: clean(n.title ?? issue?.title).slice(0, 200) } : null,
        agentId: n.actor_type === "agent" ? n.actor_id : null, text: clean(n.summary).slice(0, 6000),
      };
      byIssue.set(n.issue_id ?? n.id, q);
    }
    const next = [...byIssue.values()];
    for (const it of next) {
      if (!it.agentId && it.raw) it.agentId = await lastAgent(it.raw).catch(() => null);
      delete it.raw;
    }
    for (const s of schedules) {
      if (s.lastRun?.status !== "failed" || isAcked(s.lastRun.id)) continue;
      next.push({ key: `failed:${s.lastRun.id}`, kind: "failed", at: s.lastRun.at, label: null, issue: null, agentId: s.agentId, schedule: { id: s.id, title: s.title }, runId: s.lastRun.id });
    }
    next.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || String(b.at).localeCompare(String(a.at)));
    items = next;
    const fresh = known ? next.filter((i) => !known.has(i.key) && URGENT.has(i.kind)) : [];
    known = new Set(next.flatMap((i) => (i.over ? [i.key, i.over] : [i.key]))); // un ticket reparti puis revenu s'annonce de nouveau
    return fresh;
  }

  /** Pour tout le monde : combien, et qui. Les textes restent derrière la connexion. */
  function summary() {
    return {
      count: items.length,
      urgent: items.filter((i) => URGENT.has(i.kind)).length,
      items: items.map((i) => ({ key: i.key, ...(i.over ? { over: i.over } : {}), kind: i.kind, agentId: i.agentId, ref: i.issue?.identifier ?? null, at: i.at })),
    };
  }

  async function handle(req, res, path, url, { send }) {
    if (path !== "/api/todo" || req.method !== "GET") return false;
    send(res, 200, { items, tz });
    return true;
  }

  return { refresh, summary, handle, items: () => items };
}
