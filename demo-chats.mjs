// Discussions de démonstration : la même API que Multica, en mémoire, avec des agents qui répondent.
// Rien n'est écrit sur le disque, et la mémoire est limitée : une démonstration peut être publique.

import { LEAD_TALK } from "./demo-catalog.mjs";

const uid = (() => {
  let n = 0;
  return (prefix) => `${prefix}0000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;
})();
const iso = (ms) => new Date(ms).toISOString();
const MAX = 80, LONG = 200;

const ANSWERS = [
  (q, a) => `Bonne question. Voici ce que je ferais :\n\n1. **Relire** ce qui existe déjà\n2. Te proposer une première version courte\n3. L’améliorer avec ton avis\n\nDis-moi si je commence, ou ouvre un ticket pour garder une trace.`,
  (q, a) => `J’ai regardé de mon côté. *Rien de bloquant* aujourd’hui, et deux points à suivre :\n\n- le rapport de la semaine, prêt à relire\n- une question en attente dans \`DEMO-106\`\n\nTu veux le détail ?`,
  (q, a) => `Bien reçu : « ${q} ».\n\nC’est la démonstration, alors je réponds toujours un peu la même chose. Avec ton vrai Multica, c’est **${a}** qui te répondrait ici.`,
];

export function createDemoChats({ agents, tell = () => {}, delay = 1 }) {
  const now = () => Date.now(), names = new Map(agents.map((a) => [a.id, a.name]));
  const sessions = new Map(); // id → { …, messages, run }
  const oops = (status, message) => Object.assign(new Error(message), { status, simple: true });

  function open(agent_id, title, messages = []) {
    const at = messages[0]?.created_at ?? iso(now()), s = { id: uid("5"), agent_id, title, created_at: at, updated_at: at, unread: false, messages, run: null, n: messages.length };
    sessions.set(s.id, s);
    if (sessions.size > MAX) sessions.delete(sessions.keys().next().value);
    return s;
  }
  const said = (role, content, at) => ({ id: uid("6"), role, content, created_at: iso(at), message_kind: "message" });
  if (agents[0]) open(agents[0].id, "Idées pour la semaine", [said("user", "Tu aurais trois idées de publications pour la semaine ?", now() - 3 * 36e5), said("assistant", "Oui, en voici trois :\n\n- **Lundi** : les coulisses du bureau\n- **Mercredi** : une astuce en trois images\n- **Vendredi** : la question de la semaine\n\nJe peux écrire la première dès maintenant.", now() - 3 * 36e5 + 40_000)]);
  if (agents[2]) open(agents[2].id, "Ton des articles", [said("user", "On tutoie ou on vouvoie dans les actualités ?", now() - 26 * 36e5), said("assistant", "Les dix derniers articles vouvoient. Je garde le vouvoiement, sauf si tu préfères changer.", now() - 26 * 36e5 + 25_000)]);

  if (agents[0]) {
    const s = open(agents[0].id, "Refonte du site", [said("user", "Où en est la refonte ?", now() - 5 * 36e5), said("assistant", "Deux tickets avancent bien. **Un seul attend ta réponse** : les horaires de la page de contact.", now() - 5 * 36e5 + 30_000)]);
    sessions.delete(s.id);
    sessions.set((s.id = LEAD_TALK), Object.assign(s, { is_project_main: true }));
  }

  /** Répond comme un agent : il réfléchit, cherche, écrit peu à peu, puis conclut. */
  function answer(s, question) {
    const text = ANSWERS[s.n++ % ANSWERS.length](question.replace(/\s+/g, " ").slice(0, 80), names.get(s.agent_id) ?? "l’agent");
    const run = { id: uid("e"), status: "running", at: iso(now()), steps: [], timers: [] };
    s.run = run;
    const later = (ms, fn) => run.timers.push(setTimeout(() => s.run === run && fn(), ms * delay).unref?.());
    const step = (m) => (run.steps.push({ seq: run.steps.length + 1, created_at: iso(now()), ...m }), tell({ type: "steps", runId: run.id, agentId: s.agent_id, seq: run.steps.length }));
    later(700, () => step({ type: "tool_use", tool: "Lecture", input: { description: "relit les derniers tickets" } }));
    const cut = text.indexOf("\n") + 1 || text.length;
    later(2300, () => step({ type: "text", content: text.slice(0, cut) }));
    later(3300, () => step({ type: "text", content: text.slice(cut, cut + Math.ceil((text.length - cut) / 2)) }));
    later(4500, () => {
      s.messages.push(said("assistant", text, now()));
      s.updated_at = iso(now()), s.unread = true, s.run = null;
      tell({ type: "chat", action: "done", sessionId: s.id, agentId: s.agent_id, runId: run.id });
    });
    return run;
  }

  return async function api(method, path, body) {
    const url = new URL(path, "http://demo"), [, id, rest = ""] = /^\/api\/chat\/sessions(?:\/([^/]+)(\/.*)?)?$/.exec(url.pathname) ?? [];
    const task = /^\/api\/tasks\/([^/]+)\/(messages|cancel)$/.exec(url.pathname);
    if (task) {
      const s = [...sessions.values()].find((x) => x.run?.id === task[1]);
      if (!s) throw oops(404, "Cette réponse est déjà terminée.");
      if (task[2] === "messages") return s.run.steps;
      const spoke = s.run.steps.some((m) => m.type === "text");
      for (const t of s.run.timers) clearTimeout(t);
      s.run = null;
      const last = s.messages.at(-1);
      if (!spoke) s.messages.pop();
      tell({ type: "chat", action: "cancel_finalized", sessionId: s.id, agentId: s.agent_id });
      return spoke ? {} : { cancelled_chat_message: { content: last.content, restore_to_input: true } };
    }
    if (!id) {
      if (method === "POST") {
        if (!names.has(body?.agent_id)) throw oops(404, "Agent introuvable.");
        return open(body.agent_id, "");
      }
      return [...sessions.values()].map((s) => ({ ...s, has_unread: s.unread, last_message: s.messages.at(-1) ?? null }));
    }
    const s = sessions.get(id);
    if (!s) throw oops(404, "Cette discussion n’existe plus.");
    if (rest === "/messages/page") return { messages: s.messages.slice(-Number(url.searchParams.get("limit") ?? 50)), has_more: false };
    if (rest === "/pending-task") return s.run ? { task_id: s.run.id, status: s.run.status, created_at: s.run.at } : {};
    if (rest === "/read") return (s.unread = false), null;
    if (rest === "/messages" && method === "POST") {
      if (s.run) throw oops(409, "Attends la fin de la réponse, ou arrête-la.");
      s.messages.push(said("user", body.content, now()));
      s.messages.splice(0, s.messages.length - LONG);
      s.title ||= body.content.replace(/\s+/g, " ").slice(0, 48);
      s.updated_at = iso(now());
      return { task_id: answer(s, body.content).id, queued: false };
    }
    throw oops(404, "Adresse inconnue.");
  };
}
