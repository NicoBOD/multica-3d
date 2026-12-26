// @mentions : on lit « @Nom » dans la zone de texte, Multica reçoit [@Nom](mention://type/id).
// Et qui se met au travail, quand un message part ou qu'un statut change.
// Logique pure, sans page : la liste de suggestions est dans composer.js.
import { statusClass } from "./statuses.js";

export const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const LETTER = /[\p{L}\p{N}]/u;

/** Le « @… » que l'on est en train d'écrire, juste avant le curseur ; null sinon. */
export function queryAt(text, caret) {
  const before = text.slice(0, caret), start = before.lastIndexOf("@");
  if (start < 0 || (start && !/[\s(«"'’,;:]/.test(before[start - 1]))) return null;
  const q = before.slice(start + 1);
  return /[\n@]/.test(q) || q.length > 40 || /^\s/.test(q) || / {2}/.test(q) ? null : { start, q };
}

const ORDER = { agent: 0, squad: 1, member: 2 };
/** Les personnes qui répondent à la recherche : celles du ticket d'abord, puis début du nom, début d'un mot, milieu. */
export function suggest(people, q, { near = [], limit = 8 } = {}) {
  const want = norm(q).trim();
  const rank = (p) => {
    const n = norm(p.name);
    if (!want || n.startsWith(want)) return 0;
    return n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(want)) ? 1 : n.includes(want) ? 2 : 9;
  };
  const at = (p) => (near.indexOf(p.id) < 0 ? 99 : near.indexOf(p.id));
  return people.filter((p) => !p.gone).map((p) => ({ p, r: rank(p) })).filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || at(a.p) - at(b.p) || ORDER[a.p.type] - ORDER[b.p.type] || a.p.name.localeCompare(b.p.name, "fr")).slice(0, limit).map((x) => x.p);
}

/** Remplace la recherche par le nom choisi, suivi d'une espace. */
export function insertName(text, { start }, caret, person) {
  const put = `@${person.name} `, rest = text.slice(caret).replace(/^ /, "");
  return { text: text.slice(0, start) + put + rest, caret: start + put.length };
}

/** Découpe le texte : morceaux ordinaires et mentions. `picked` (nom → personne) départage deux homonymes. */
function pieces(text, people, picked) {
  const by = new Map();
  for (const p of people) if (!p.gone) by.set(p.name, by.has(p.name) ? null : p); // deux fois le même nom : on ne devine pas
  for (const [name, p] of picked) by.set(name, p);
  const names = [...by.keys()].filter(Boolean).sort((a, b) => b.length - a.length), out = [];
  // Rien n'est une mention dans un bout de code, ni dans un lien déjà écrit.
  for (const [k, part] of String(text).split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`|\[[^\]\n]*\]\([^)\s]*\))/).entries()) {
    let from = 0;
    if (k % 2 === 0) for (let i = part.indexOf("@"); i >= 0; i = part.indexOf("@", i + 1)) {
      if (i && LETTER.test(part[i - 1])) continue; // une adresse e-mail
      const name = names.find((n) => part.startsWith(n, i + 1) && !LETTER.test(part[i + 1 + n.length] ?? ""));
      if (!name || !by.get(name)) continue;
      out.push(part.slice(from, i), by.get(name));
      from = i + 1 + name.length;
    }
    out.push(part.slice(from));
  }
  return out;
}
/** Le texte tel que Multica l'attend. */
export const toMarkdown = (text, people, picked = new Map()) =>
  pieces(text, people, picked).map((x) => (typeof x === "string" ? x : `[@${x.name.replace(/[[\]]/g, "")}](mention://${x.type}/${x.id})`)).join("");
/** Les personnes nommées dans le texte, une seule fois chacune. */
export const namesIn = (text, people, picked = new Map()) => [...new Map(pieces(text, people, picked).filter((x) => typeof x !== "string").map((p) => [`${p.type}:${p.id}`, p])).values()];

/**
 * Qui Multica va réveiller. Une mention décide seule ; sans mention, une réponse va à l'agent à qui
 * l'on répond, sinon à celui du fil, et un nouveau message à l'agent ou à l'équipe responsable du ticket.
 */
export function wakes({ named = [], to = null, thread = null, owner = null }) {
  if (named.length) return named.filter((p) => p.type !== "member").map((p) => ({ type: p.type, id: p.id, why: "mention" }));
  if (thread) {
    const last = to?.who?.type === "agent" ? to : [...thread].reverse().find((c) => c.who?.type === "agent" && !c.deleted);
    return last ? [{ ...last.who, why: "fil" }] : [];
  }
  return owner && owner.type !== "member" ? [{ ...owner, why: "responsable" }] : [];
}

/** Terminé ou annulé, y compris pour un statut ajouté dans Multica. */
export const ended = (key) => key === "cancelled" || statusClass(key) === "ok";
/**
 * Qui se mettrait au travail si le ticket prenait ce statut : le responsable quand le ticket quitte un
 * statut en attente, ou la personne prévue par le flux du projet. null si personne.
 */
export function starterOf({ from, to, owner, parked = ["backlog"], flow = [], live = [] }) {
  if (from === to || ended(to)) return null;
  const agentic = (w) => w && w.type !== "member" && !live.includes(w.id);
  const next = flow.find((s) => s.status === to)?.handler;
  if (agentic(next) && next.id !== owner?.id) return next;
  return parked.includes(from) && !parked.includes(to) && agentic(owner) ? owner : null;
}
