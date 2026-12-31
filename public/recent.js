// Ce que tu as ouvert en dernier (tickets, documents, projets), pour la recherche rapide. Gardé sur ce navigateur.
import { keep, kept } from "./kept.js";
import { REF } from "./ref.js";

const KEY = "painel-recents", MAX = 12;
const KIND = { tickets: "issue", documents: "doc", projets: "project" };
const isRef = (id) => /^[0-9a-f][0-9a-f-]{7,39}$/i.test(id) || REF.test(id);

export function recents() {
  try {
    return JSON.parse(kept(KEY) ?? "[]").filter((r) => r && isRef(r.id) && Object.values(KIND).includes(r.kind)).slice(0, MAX);
  } catch {
    return [];
  }
}
const write = (list) => keep(KEY, JSON.stringify(list.slice(0, MAX)));
const same = (a, b) => a.kind === b.kind && (a.id === b.id || Boolean(a.key && (a.key === b.key || a.key === b.id)) || Boolean(b.key && b.key === a.id));

/** Note une ouverture. Ce que l'on savait déjà du même élément (son titre…) est gardé. */
export function opened(item) {
  if (!item || !isRef(item.id ?? "")) return;
  const list = recents(), old = list.find((r) => same(r, item)) ?? {};
  const known = Object.fromEntries(Object.entries({ key: item.key, title: item.title }).filter(([, v]) => v));
  write([{ kind: item.kind, id: item.id, key: old.key, title: old.title, ...known }, ...list.filter((r) => !same(r, item))]);
}
/** Une rubrique de la vue « Multica » : « tickets/<id>/<onglet> ». */
export function openedPlace(place) {
  const [section, id] = String(place ?? "").split("/");
  if (KIND[section] && id) opened({ kind: KIND[section], id });
}
/** Titres lus par le serveur ; ce qu'il n'a pas retrouvé quitte la liste, sauf les sortes qu'il n'a pas pu lire (missing). */
export function named({ issues = [], docs = [], projects = [], missing = [] }, asked = []) {
  const unread = missing.map((k) => ({ issues: "issue", docs: "doc", projects: "project" })[k]);
  const found = [...issues.map((x) => ({ kind: "issue", ...x })), ...docs.map((x) => ({ kind: "doc", ...x })), ...projects.map((x) => ({ kind: "project", ...x }))];
  write(recents().flatMap((r) => {
    const hit = found.find((x) => same(x, r));
    return hit ? [{ kind: r.kind, id: hit.id, key: hit.key, title: hit.title }] : asked.some((a) => same(a, r)) && !unread.includes(r.kind) ? [] : [r];
  }));
}
export const forget = () => write([]);
