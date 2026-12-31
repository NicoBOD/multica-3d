// Discuter avec un agent, sans ticket : les discussions privées de Multica, par son API (multica-api.mjs).
// Elles sont au nom de la personne qui a créé le jeton : réservées à qui est connecté au bureau.

import { OLD_PAGE } from "./health.mjs";
import { plain, summarize } from "./context.mjs";
import { isId } from "./multica-api.mjs";

const TEXT_MAX = 20_000, PAGE = 50;
const oops = (status, message) => Object.assign(new Error(message), { status, simple: true });
/** Genres de messages que Multica écrit lui-même : une note, pas une bulle. */
const SPOKEN = new Set(["message", "onboarding_opening", ""]);
const FAILED = "L’agent n’a pas pu répondre. Tu peux renvoyer ton message.";

/** Ce que l'agent est en train d'écrire (après son dernier outil), et ce qu'il fait. */
export function progress(messages, clean) {
  const list = (Array.isArray(messages) ? messages : []).slice().sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  let text = "";
  for (const m of list) {
    if (m.type === "text") text += m.content ?? "";
    else if (m.type === "tool_use" || m.type === "tool_result") text = "";
  }
  const { now } = summarize(list);
  return { text: clean(text).slice(-8000), doing: text ? "" : clean(now.replace(/^[^\p{L}\p{N}«"'(\[]+/u, "")) };
}

/** api() rend la liaison ({ api }) ou null ; why() dit pourquoi elle manque, en une phrase. */
export function createChats({ link, why = () => "", clean = (t) => String(t ?? ""), onStart = () => {} }) {
  const agentOf = new Map(); // discussion → agent

  const line = (t, n) => clean(t).replace(/\s+/g, " ").trim().slice(0, n);
  function session(s) {
    agentOf.set(s.id, s.agent_id);
    if (agentOf.size > 2000) agentOf.delete(agentOf.keys().next().value);
    const last = s.last_message;
    return { id: s.id, agentId: s.agent_id, title: line(s.title, 120), at: last?.created_at ?? s.updated_at ?? s.created_at ?? null, unread: Boolean(s.has_unread), last: last ? line(plain(last.content).replace(/ ([,.])/g, "$1"), 140) : "", mine: last?.role === "user" };
  }
  const SHOWN = 60;
  /** { sessions, more } ; more : combien de discussions plus anciennes ne sont pas rendues. */
  async function list(api, agentId) {
    const all = ((await api("GET", "/api/chat/sessions")) ?? []).filter((s) => isId(s?.id) && isId(s.agent_id) && !s.is_project_main && (!agentId || s.agent_id === agentId)).map(session)
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return { sessions: all.slice(0, SHOWN), more: Math.max(0, all.length - SHOWN) };
  }

  const files = (l) => (Array.isArray(l) ? l.map((f) => line(f.filename ?? f.name, 120)).filter(Boolean).slice(0, 10) : []);
  function message(m) {
    const kind = String(m.message_kind ?? ""), names = files(m.attachments);
    const base = { id: String(m.id).slice(0, 60), role: m.role === "user" ? "user" : "agent", at: m.created_at ?? null, ...(names.length ? { files: names } : {}) };
    if (kind === "no_response") return { ...base, role: "note", text: "L’agent a terminé sans rien répondre." };
    const text = clean(m.content).slice(0, TEXT_MAX);
    if (m.failure_reason) return { ...base, text, failed: FAILED };
    return SPOKEN.has(kind) ? { ...base, text } : { ...base, role: "note", text };
  }
  async function read(api, id, before) {
    const older = before ? `&before_created_at=${encodeURIComponent(before.at)}&before_id=${before.id}` : "";
    const [page, wait] = await Promise.all([api("GET", `/api/chat/sessions/${id}/messages/page?limit=${PAGE}${older}`), before ? null : api("GET", `/api/chat/sessions/${id}/pending-task`)]);
    const list = (page?.messages ?? []).map(message), next = page?.has_more ? page.next_cursor : null;
    const out = { id, messages: list, older: next && isId(next.id) ? { at: next.created_at, id: next.id } : null, pending: null };
    if (!isId(wait?.task_id)) return out;
    const live = ["running", "dispatched"].includes(wait.status);
    const said = live ? progress(await api("GET", `/api/tasks/${wait.task_id}/messages`).catch(() => []), clean) : { text: "", doing: "" };
    const queued = (wait.queued_tasks ?? []).filter((q) => q.content && !list.some((m) => m.id === q.message_id)).map((q) => clean(q.content).slice(0, TEXT_MAX));
    out.pending = { runId: wait.task_id, live, at: wait.created_at ?? null, ...said, queued };
    return out;
  }

  async function handle(req, res, path, url, { send, readJson, access }) {
    if (path !== "/api/chat" && !path.startsWith("/api/chat/")) return false;
    const say = (status, body) => (send(res, status, body), true);
    if (!access?.canAct) return say(403, { error: "Ces discussions sont privées : connecte-toi au bureau pour les lire et y répondre." });
    const now = link();
    if (!now) return req.method === "GET" && path === "/api/chat" ? say(200, { on: false, why: why() }) : say(409, { error: "Les discussions ne sont pas encore activées sur ce bureau : ouvre « Discuter » pour savoir comment faire." });
    const { api } = now;
    try {
      if (path === "/api/chat" && req.method === "GET") {
        const agent = url.searchParams.get("agent");
        if (agent && !isId(agent)) throw oops(400, "Cet agent n’existe plus. Recharge la page.");
        return say(200, { on: true, ...(await list(api, agent)) });
      }
      if (path === "/api/chat" && req.method === "POST") {
        const { agentId } = await readJson(req);
        if (!isId(agentId)) throw oops(400, "Cet agent n’existe plus. Recharge la page.");
        // Sans titre : Multica en tire un du premier message.
        const made = await api("POST", "/api/chat/sessions", { agent_id: agentId, title: "" });
        if (!isId(made?.id)) throw oops(502, "Multica n’a pas ouvert la discussion. Réessaie dans un instant.");
        return say(201, { session: session(made) });
      }
      const [, id, act = ""] = /^\/api\/chat\/([^/]+)(?:\/([a-z]+))?$/.exec(path) ?? [];
      if (!isId(id)) throw oops(400, "Cette discussion n’existe plus. Rouvre la liste.");
      if (!act && req.method === "GET") {
        const at = url.searchParams.get("at"), from = url.searchParams.get("from");
        if ((at || from) && !(isId(from) && /^[\dT:.Z+-]{10,40}$/.test(at ?? ""))) throw oops(400, "Ces messages n’ont pas pu être retrouvés. Rouvre la discussion.");
        return say(200, await read(api, id, from ? { at, id: from } : null));
      }
      if (req.method !== "POST") return say(404, { error: OLD_PAGE });
      const body = await readJson(req);
      if (act === "message") {
        const text = String(body.text ?? "").trim();
        if (!text) throw oops(400, "Écris ton message.");
        if (text.length > TEXT_MAX) throw oops(400, `Ton message est trop long : ${TEXT_MAX.toLocaleString("fr-FR")} caractères au plus.`);
        // key : le même envoi, retenté après une coupure, n'est compté qu'une fois par Multica.
        const sent = await api("POST", `/api/chat/sessions/${id}/messages`, { content: text, ...(isId(body.key) ? { submission_id: body.key } : {}) });
        const agentId = agentOf.get(id) ?? (isId(body.agentId) ? body.agentId : null);
        if (agentId && !sent?.queued) onStart(agentId, "Discute avec toi");
        return say(200, { ok: true, runId: isId(sent?.task_id) ? sent.task_id : null, queued: Boolean(sent?.queued) });
      }
      if (act === "stop") {
        // Seulement la réponse en cours de cette discussion-là, jamais une exécution quelconque.
        const wait = await api("GET", `/api/chat/sessions/${id}/pending-task`);
        if (!isId(wait?.task_id) || wait.task_id !== body.runId) return say(200, { ok: true, over: true });
        const done = await api("POST", `/api/tasks/${wait.task_id}/cancel`, {}), back = done?.cancelled_chat_message;
        return say(200, { ok: true, text: back?.restore_to_input ? String(back.content ?? "").slice(0, TEXT_MAX) : null });
      }
      if (act === "read") return await api("POST", `/api/chat/sessions/${id}/read`), say(200, { ok: true });
      return say(404, { error: OLD_PAGE });
    } catch (e) {
      if (!e.simple) throw e;
      return say(e.status, { error: e.message });
    }
  }
  return { handle };
}
