// Contexto legível de uma execução a partir das mensagens dela:
// - about: a primeira fala do agente (em geral ele reformula o pedido: "Vou…");
// - now: o que ele está fazendo agora (última fala ou última ferramenta usada).

import { mask } from "./mask.mjs";

const ABOUT_MAX = 160;
const NOW_MAX = 120;

// Comme dans mask.mjs, aucune expression ne relit le texte depuis chacun de ses signes : un lien s'arrête au « [ » suivant.

/** Markdown/menções → texto corrido de uma linha. */
export function plain(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^[\]]*\]\([^)[]*\)/g, " ") // imagens
    .replace(/\[@([^[\]]+)\]\(mention:\/\/[^)[]+\)/g, "@$1")
    .replace(/\[([^[\]]+)\]\([^)[]+\)/g, "$1") // links
    .replace(/\*{3}@|[*`>#|]+/g, (m) => (m.endsWith("@") ? m : " ")) // « f***@domaine » est un e-mail masqué
    .replace(/_+/g, (m, at, all) => (/[\p{L}\p{N}]$/u.test(all.slice(Math.max(0, at - 2), at)) && /^[\p{L}\p{N}]/u.test(all.slice(at + m.length, at + m.length + 2)) ? m : " ")) // mon_module reste entier
    .replace(/\s+/g, " ")
    .trim();
}

/** Coupe avec des points de suspension, sans laisser un demi-émoji. */
function cut(s, max) {
  return s.length > max ? `${s.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, "").replace(/[\u200d\ufe0f]+$/, "").trimEnd()}…` : s;
}

/** Primeira frase, cortada em max caracteres (com reticências). */
export function firstSentence(text, max) {
  const t = plain(text);
  if (!t) return "";
  const m = /^(.{12,}?[.!?:])(\s|$)/.exec(t);
  return cut(m ? m[1] : t, max);
}

const TOOL_MAX = 70;
/**
 * Caminhos absolutos viram só o nome do arquivo (sem pastas internas). Un chemin relatif ou une adresse web
 * restent entiers : la barre doit commencer le mot.
 */
const shortPaths = (s) => s.replace(/(?<![^\s"'`<>|;&=(:,])(?:[A-Za-z]:|~)?(?:[\\/][^\s"'`<>|;&\\/]+){2,}[\\/]?/g, (p) => p.split(/[\\/]/).filter(Boolean).at(-1) ?? p);

/** Ferramenta em uma linha: a descrição dela, ou o arquivo, ou o começo do comando. Pas de Markdown ici : « _ » et « * » comptent. */
function toolLine(m) {
  const i = m.input ?? {};
  const what = String(i.description ?? i.file_path ?? i.path ?? i.query ?? i.pattern ?? i.url ?? i.command ?? "").split("\n")[0].slice(0, 4000);
  // Masquer d'abord : raccourci, un jeton ne se reconnaît plus.
  const line = cut(shortPaths(mask(what)).replace(/\s+/g, " ").trim(), TOOL_MAX);
  return `${m.tool ?? "outil"}${line ? `: ${line}` : ""}`;
}

/** Fala que descreve o trabalho: planejamento ("Vou…", "Plano…") ou a primeira com conteúdo. */
const PLAN = /^(je vais|je commence|je m['’]occupe|d['’]abord|commençons|objectif|plan\b|vou|vamos|plano|objetivo|entendi|i'll|i will|let me|i'm going|going to|primeiro)/i;
function pickAbout(texts) {
  // Frase muito curta ("Servidor pronto.") não diz do que se trata: continua no texto.
  const firsts = texts.map((m) => {
    const one = firstSentence(m.content, ABOUT_MAX);
    if (one.length >= 40) return one;
    const all = plain(m.content);
    return cut(all, ABOUT_MAX);
  });
  return firsts.find((s) => PLAN.test(s)) ?? firsts.find((s) => s.length >= 40) ?? firsts[0] ?? "";
}

const safe = (m) => ({ ...m, content: mask(m.content) });
/** Ce qu'il faut garder d'un message pour le résumer de nouveau : pas les sorties d'outils ni les fichiers écrits. */
const slim = ({ seq, type, content, tool, input }) => ({ seq, type, ...(type === "text" ? { content: String(content ?? "").slice(0, 8000) } : { tool, input: Object.fromEntries(["description", "file_path", "path", "query", "pattern", "url", "command"].filter((k) => input?.[k] != null).map((k) => [k, String(input[k]).slice(0, 4000)])) }) });
/**
 * Le résumé d'une exécution qui avance : `fresh` = les messages arrivés depuis `before.last`. kept et last servent à la
 * fois suivante, pour ne jamais relire l'exécution depuis le début.
 */
export function advance(before, fresh) {
  const got = (Array.isArray(fresh) ? fresh : []).slice().sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)), last = before?.last ?? 0;
  const list = [...(last ? before.kept : []), ...got.filter((m) => (m.seq ?? Infinity) > last && ["text", "tool_use"].includes(m.type)).map(slim)];
  const starts = list.filter((m) => m.type === "text" && plain(m.content)).slice(0, 6);
  return { ...summarize(list), kept: list.filter((m, i) => starts.includes(m) || i === list.length - 1), last: Math.max(last, got.at(-1)?.seq ?? 0) };
}
/**
 * Resumo a partir das mensagens cruas de `issue run-messages`.
 * Retorna { about, now }, já mascarados (strings vazias se não houver nada útil).
 */
export function summarize(messages) {
  const list = (Array.isArray(messages) ? messages : []).slice().sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
  const texts = list.filter((m) => m.type === "text" && plain(m.content)).slice(0, 6).map(safe);
  const about = pickAbout(texts);
  const found = list.filter((m) => m.type === "text" || m.type === "tool_use").at(-1), last = found?.type === "text" ? safe(found) : found;
  let now = "";
  if (last?.type === "tool_use") now = `🔧 ${toolLine(last)}`;
  else if (last && firstSentence(last.content, ABOUT_MAX) !== about) now = firstSentence(last.content, NOW_MAX);
  return { about, now: cut(now, NOW_MAX) };
}
