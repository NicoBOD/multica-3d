// Recherche rapide : tri et présentation des résultats, sans rien afficher (voir createPalette dans extras.js).
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Sans accent ni majuscule, à longueur égale : une position dans l'un vaut dans l'autre. */
export const fold = (s) => [...String(s ?? "")].map((c) => {
  const f = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return f.length === c.length ? f : c;
}).join("");
/** Sans accent ni majuscule, d'un seul coup : pour comparer, quand les positions ne servent pas. */
export const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
/** La recherche de toutes les listes : tous les mots doivent y être. Sans recherche, tout convient. */
export function finder(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  return (text) => !words.length || ((t) => words.every((w) => t.includes(w)))(norm(text));
}
const wordsOf = (q) => fold(q).split(/\s+/).filter(Boolean);

/** Le texte protégé pour du HTML, avec les mots cherchés entre <mark>. */
export function mark(text, q) {
  const t = String(text ?? ""), low = fold(t), hits = [];
  if (low.length !== t.length) return esc(t);
  for (const w of new Set(wordsOf(q))) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) hits.push([i, i + w.length]);
  hits.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let out = "", at = 0;
  for (const [a, b] of hits) if (a >= at) (out += `${esc(t.slice(at, a))}<mark>${esc(t.slice(a, b))}</mark>`), (at = b);
  return out + esc(t.slice(at));
}

/** Note d'un élément du bureau : 0 = ne correspond pas ; un nom qui commence par la recherche passe devant. */
export function score(item, q) {
  const words = wordsOf(q), label = fold(item.label), rest = fold(`${item.key ?? ""} ${item.sub ?? ""} ${item.words ?? ""} ${item.type}`);
  if (!words.every((w) => label.includes(w) || rest.includes(w))) return 0;
  const whole = words.join(" ");
  if (fold(item.key) === whole) return 5;
  if (label.startsWith(whole) || fold(item.key).startsWith(whole)) return 4;
  if (words.every((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(label))) return 3;
  return words.every((w) => label.includes(w)) ? 2 : 1;
}

/**
 * La liste affichée. Les résultats du bureau sont là tout de suite ; ceux de Multica se placent en dessous
 * des premiers, pour que la ligne visée ne bouge pas sous le curseur ou sous la touche Entrée.
 */
export function arrange({ q, office, recent = [], remote = [], head = 6, max = 60 }) {
  const id = (x) => (x.ref ? `${x.ref.kind}:${x.ref.id}` : x);
  if (!q.trim()) {
    const first = recent.map((r) => ({ ...r, group: "Ouverts récemment" }));
    return [...first, ...office.map((o) => ({ ...o, group: first.length ? "Dans le bureau" : "" }))].slice(0, max);
  }
  const local = [...recent, ...office].map((o, i) => [score(o, q), i, o]).filter(([s]) => s).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, , o]) => o);
  const seen = new Set(), once = (l) => l.filter((x) => !seen.has(id(x)) && seen.add(id(x)));
  const near = once(local), found = once(remote);
  const at = found.length ? head : near.length;
  return [...near.slice(0, at).map((x) => ({ ...x, group: found.length ? "Dans le bureau" : "" })), ...found.map((x) => ({ ...x, group: "Dans Multica" })), ...near.slice(at).map((x) => ({ ...x, group: "Aussi dans le bureau" }))].slice(0, max);
}
