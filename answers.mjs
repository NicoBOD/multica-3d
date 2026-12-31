// Répondre à un agent en un clic. Deux choses très différentes dans un commentaire de Multica :
// - une question à choix : l'agent s'est arrêté et attend. La réponse passe par l'API de Multica, au nom de la
//   personne du jeton (multica-api.mjs) ; elle relance l'agent, et la première réponse valable l'emporte.
// - des boutons proposés (terminer, confier, marquer un doublon…) : de simples réglages du ticket, que la page
//   demande par les actions déjà contrôlées de catalog.mjs. Pas de jeton, et l'agent ne repart pas pour les lire.

import { isId } from "./multica-api.mjs";
import { REF } from "./public/ref.js";

const OPTION = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, STATUS = /^[a-z0-9][a-z0-9_-]{0,63}$/i, PRIORITIES = new Set(["urgent", "high", "medium", "low", "none"]);
const MAX_QUESTIONS = 10, MAX_TEXT = 2000; // les limites de Multica
const oops = (status, message) => Object.assign(new Error(message), { status, simple: true });
const arr = (v) => (Array.isArray(v) ? v : []);

/** La question d'un commentaire, prête à dessiner, ou null. Un genre inconnu reste un simple texte. */
export function questionOf(c, clean = (t) => String(t ?? "")) {
  const say = (v, n) => clean(v ?? "").trim().slice(0, n);
  const items = arr(c?.question?.questions).slice(0, MAX_QUESTIONS).filter((q) => OPTION.test(q?.id ?? "")).map((q) => ({
    id: q.id, many: q.type === "multiple", title: say(q.title, 300), note: say(q.description, 1000), other: q.allow_other !== false,
    options: arr(q.options).filter((o) => OPTION.test(o?.id ?? "")).slice(0, 12).map((o) => ({ id: o.id, label: say(o.label, 120), note: say(o.description, 300), ...(o.recommended ? { best: true } : {}) })),
  })).filter((q) => q.options.length);
  if (!items.length || c.deleted_at) return null;
  return { items, state: c.question_dismissed ? "closed" : c.question_answered_at ? "answered" : "open" };
}
/** La copie en texte d'une question, que Multica écrit avec quelques mots d'anglais. */
export const inFrench = (t) => String(t ?? "").replace(/(?<!\s)\s*- Other \(write your own answer\)/g, "").replace(/ \(recommended\)/g, " (conseillé)").replace(/ \(choose one or more\)/g, " (plusieurs choix possibles)");
/** Ce qu'une personne a répondu, avec les mots de la question : Multica l'écrit en anglais, avec des codes. */
export function answerOf(c, question, clean = (t) => String(t ?? "")) {
  const given = c?.question_answer;
  if (!given || !question || c.deleted_at) return null;
  const by = new Map(arr(given.answers).map((a) => [a.question_id, a]));
  return {
    items: question.items.map((q) => ({ title: q.title, picks: [...arr(by.get(q.id)?.option_ids).map((id) => q.options.find((o) => o.id === id)?.label ?? String(id).slice(0, 64)), ...(by.get(q.id)?.other ? [clean(by.get(q.id).other).slice(0, MAX_TEXT)] : [])] })),
    note: clean(given.note ?? "").slice(0, MAX_TEXT), quotes: arr(given.annotations).slice(0, 20).map((a) => ({ quote: clean(a?.quote ?? "").slice(0, 4000), note: clean(a?.note ?? "").slice(0, 8000) })),
  };
}
/** Les réglages que l'agent propose en boutons (trois au plus). Un genre inconnu est ignoré. */
export function offersOf(c) {
  if (c?.deleted_at) return [];
  return arr(c?.reply_actions).slice(0, 3).map((a) => {
    if (a?.type === "set_status" && STATUS.test(a.status ?? "")) return { kind: "status", to: a.status };
    if (a?.type === "set_priority" && PRIORITIES.has(a.priority)) return { kind: "priority", to: a.priority };
    if (a?.type === "resolve_thread") return { kind: "resolve" };
    if (a?.type === "mark_duplicate" && isId(a.duplicate_of_issue_id)) return { kind: "duplicate", to: a.duplicate_of_issue_id, name: REF.test(a.duplicate_of_identifier ?? "") ? a.duplicate_of_identifier : null };
    if (a?.type === "assign" && !a.assignee_id) return { kind: "assign", to: null };
    if (a?.type === "assign" && ["agent", "member", "squad"].includes(a.assignee_type) && isId(a.assignee_id)) return { kind: "assign", to: { type: a.assignee_type, id: a.assignee_id } };
    return null;
  }).filter(Boolean);
}

/** Réponses reçues de la page → celles que Multica attend. Une question peut rester sans réponse. */
export function readAnswers(body) {
  const list = body?.answers ?? [], note = String(body?.note ?? "").trim();
  if (!Array.isArray(list) || list.length > MAX_QUESTIONS) throw oops(400, "Ta réponse n’est pas arrivée en entier. Réessaie.");
  const answers = list.map((a) => {
    const picks = a?.picks ?? [], other = String(a?.other ?? "").trim();
    if (!OPTION.test(a?.id ?? "") || !Array.isArray(picks) || picks.length > 12 || !picks.every((p) => OPTION.test(p))) throw oops(400, "Ta réponse n’est pas arrivée en entier. Réessaie.");
    if (other.length > MAX_TEXT) throw oops(400, `Ta réponse est trop longue : ${MAX_TEXT.toLocaleString("fr-FR")} caractères au plus.`);
    return { question_id: a.id, option_ids: [...new Set(picks)], ...(other ? { other } : {}) };
  }).filter((a) => a.option_ids.length || a.other);
  if (new Set(answers.map((a) => a.question_id)).size !== answers.length) throw oops(400, "Ta réponse n’est pas arrivée en entier. Réessaie.");
  if (note.length > MAX_TEXT) throw oops(400, `Ta note est trop longue : ${MAX_TEXT.toLocaleString("fr-FR")} caractères au plus.`);
  if (!answers.length && !note) throw oops(400, "Choisis une réponse, ou écris la tienne.");
  return { answers, ...(note ? { note } : {}) };
}

/** Multica attend que l'agent soit reparti avant de confirmer : c'est parfois long. */
const PATIENCE = { timeoutMs: 60_000 };
/** Pourquoi Multica a refusé. `gone` : la carte n'est plus à jour, la page relit le ticket. */
function why(e) {
  if (e.status === 409) return e.data?.question ? Object.assign(oops(409, "Cette question est déjà fermée : quelqu’un y a répondu, ou l’a fermée."), { gone: true }) : oops(409, "Cet agent ne peut pas reprendre : il est archivé, ou sans machine. Ta réponse n’est pas partie.");
  if (e.status === 403) return oops(403, "Le jeton d’accès du bureau ne permet pas de faire travailler cet agent. Ta réponse n’est pas partie.");
  if (e.status === 404) return Object.assign(oops(404, "Cette question n’existe plus, ou ce Multica est trop ancien pour y répondre d’ici."), { gone: true });
  if (e.status === 503) return oops(503, "L’agent n’a pas pu démarrer. Multica n’a pas gardé ta réponse : réessaie.");
  // Coupure en cours de route : elle est peut-être arrivée. Recommencer est sans risque, Multica n'en garde qu'une.
  if (e.unsure) return oops(502, "Multica n’a pas confirmé. Tu peux réessayer : une seule réponse compte.");
  return e;
}

/** link() rend la liaison ({ api }) ou null, comme pour les discussions. */
export function createAnswers({ link, onStart = () => {}, onChange = () => {} }) {
  async function handle(req, res, path, _url, { send, readJson, access }) {
    const [, id, close] = /^\/api\/answer\/([^/]+)(\/close)?$/.exec(path) ?? [];
    if (!id || req.method !== "POST") return false;
    const say = (status, body) => (send(res, status, body), true);
    if (!access?.canAct) return say(403, { error: "Connecte-toi pour répondre." });
    const now = link();
    if (!now) return say(409, { error: "Il manque le jeton d’accès du bureau : réponds plutôt par un message." });
    try {
      if (!isId(id)) throw oops(400, "Cette question n’existe plus. Actualise la fiche.");
      const body = await readJson(req);
      if (close) {
        await now.api("POST", `/api/comments/${id}/question-dismiss`, null, PATIENCE);
        onChange();
        return say(200, { ok: true });
      }
      const out = await now.api("POST", `/api/comments/${id}/question-answer`, readAnswers(body), PATIENCE);
      const agentId = out?.question?.author_type === "agent" && isId(out.question.author_id) ? out.question.author_id : null, started = out?.agent_started !== false;
      if (agentId && started) onStart(agentId, "Lit ta réponse");
      onChange();
      return say(200, { ok: true, started, id: isId(out?.answer?.id) ? out.answer.id : null });
    } catch (e) {
      if (!e.simple) throw e;
      const r = why(e);
      return say(r.status, { error: r.message, ...(r.gone ? { gone: true } : {}) });
    }
  }
  return { handle };
}
