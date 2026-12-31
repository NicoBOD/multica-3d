// O que um agente está fazendo agora, quando pode ser mais de uma coisa:
// chats, tarefas/issues, agendadas e o que está na fila.
import { icon } from "./icons.js";
import { kindLabel } from "./statuses.js";

const KIND = { chat: ["message-circle", "discussion", "discussions"], autopilot: ["alarm-clock", "planifiée", "planifiées"], schedule: ["alarm-clock", "planifiée", "planifiées"] };
const OTHER = ["clipboard-list", "ticket", "tickets"];

/** Sa machine est éteinte : ce qu'on lui confie attend qu'elle se rallume, même s'il est aussi bloqué. */
export const isOff = (a) => Boolean(a?.off || a?.state === "offline");
/** L'agent en plein travail sur ce ticket, s'il y en a un : changer son statut mérite alors une question. */
export const busyOn = (agents, issue) => agents.find((a) => a.work?.some((w) => w.issue?.id === issue && !w.queued));
/** À mettre après son nom, dans une liste où l'on choisit un agent. */
export const OFF = " (hors ligne)", offNote = (a) => (isOff(a) ? OFF : "");
export const WAITS = "Sa machine est éteinte : le travail partira quand elle se rallumera.";

/** Ícone de uma execução em andamento. */
export const workIcon = (w) => icon(w.queued ? "clock" : w.kind === "starting" ? "play" : (KIND[w.kind] ?? OTHER)[0]);

/**
 * Texto curto de uma execução: "TASK-12 · título" (issue) ou, num chat, do que se
 * trata ("Vou publicar a matéria…", a primeira fala do agente) em vez de "Chat com Ana".
 */
export function workTitle(w) {
  if (w.issue) return `${w.issue.identifier} · ${w.issue.title}`;
  return w.about || w.label || kindLabel(w.kind);
}

/** Dica completa (tooltip): projeto, pedido, quem pediu e o que está fazendo agora. */
export function workHint(w) {
  return [
    w.issue?.project ? `Projet : ${w.issue.project}` : "",
    w.issue ? `${w.issue.identifier} · ${w.issue.title}` : "",
    w.about ? `Demande : ${w.about}` : "",
    w.by ? `Par : ${w.by}` : "",
    w.now ? `Maintenant : ${w.now}` : "",
    "Clique pour voir le détail",
  ].filter(Boolean).join(" · ");
}

/** Atributos para abrir o detalhe ao clicar (issue → painel da issue; chat → passos da execução). */
export const workAttrs = (w, agentId, esc) =>
  `data-wrun="${esc(w.id ?? "")}" data-wissue="${esc(w.issue?.id ?? "")}" data-wagent="${esc(agentId)}" title="${esc(workHint(w))}"`;

/** Só as execuções rodando (sem as da fila). */
export const activeWork = (agent) => (agent.work ?? []).filter((w) => !w.queued);

/**
 * Resumo para o rótulo: { n, text } — n = execuções rodando ao mesmo tempo;
 * text = "2 discussions · 1 ticket · 1 en file" (vazio se é só uma coisa e nada na fila).
 */
export function workSummary(agent) {
  const work = agent.work ?? [];
  const active = work.filter((w) => !w.queued);
  const queued = work.length - active.length;
  const groups = new Map();
  for (const w of active) {
    const names = KIND[w.kind] ?? OTHER;
    groups.set(names[1], { names, n: (groups.get(names[1])?.n ?? 0) + 1 });
  }
  const parts = [...groups.values()].map(({ names, n }) => `${n} ${names[n > 1 ? 2 : 1]}`);
  if (queued) parts.push(`${queued} en file`);
  return { n: active.length, queued, text: active.length > 1 || queued ? parts.join(" · ") : "" };
}

const DONE = new Set(["completed", "succeeded", "done"]);
export const FAILED = new Set(["failed", "error"]);
/** Les dernières exécutions finies, la plus récente d'abord ; un ticket repris plusieurs fois n'apparaît qu'une fois. */
export function lastDone(runs, max = 6) {
  const seen = new Set();
  return runs.filter((r) => r.end && (DONE.has(r.status) || FAILED.has(r.status))).sort((a, b) => b.end.localeCompare(a.end))
    .filter((r) => !r.issue || (!seen.has(r.issue) && seen.add(r.issue))).slice(0, max);
}

/** Une exécution dont on ne montre que la fin. */
export const cutNote = (n) => (n > 1 ? `${n} étapes plus anciennes ne sont pas montrées ici. Elles restent dans Multica.` : "Une étape plus ancienne n’est pas montrée ici. Elle reste dans Multica.");
