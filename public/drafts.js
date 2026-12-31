// Brouillons : ce que tu écris reste sur ce navigateur tant que l'envoi n'a pas réussi, même si tu
// changes d'onglet, fermes la fiche ou recharges la page.
const KEY = "painel-brouillons", MAX = 60, KEEP = 30 * 864e5; // les plus récents, un mois au plus
let store = globalThis.localStorage ?? null, mem = null;
const read = () => {
  if (mem) return mem;
  try {
    const old = Date.now() - KEEP;
    mem = new Map(Object.entries(JSON.parse(store?.getItem(KEY)) ?? {}).filter(([, d]) => typeof d?.text === "string" && d.at > old));
  } catch {
    mem = new Map();
  }
  return mem;
};
const save = () => {
  const list = [...read()].sort((a, b) => b[1].at - a[1].at).slice(0, MAX);
  mem = new Map(list);
  try {
    store?.setItem(KEY, JSON.stringify(Object.fromEntries(list)));
  } catch {} // navigation privée ou mémoire pleine : le brouillon vit quand même jusqu'au rechargement
};
// Un autre onglet a écrit : on relit au prochain accès.
globalThis.addEventListener?.("storage", (e) => e.key === KEY && (mem = null));

/** Texte en cours pour cette clé (« ticket:<id> », « agent:<id> »…), ou une chaîne vide. */
export const draftOf = (key) => read().get(key)?.text ?? "";
/** Le brouillon entier : { text, at, from }, ou null. */
export const draftInfo = (key) => read().get(key) ?? null;
/** `from` : ce que le texte modifie, pour savoir au retour si l'original a changé depuis. */
export function keepDraft(key, text, from) {
  if (text?.trim()) read().set(key, { text, at: Date.now(), ...(from ? { from } : {}) });
  else if (!read().delete(key)) return;
  save();
}
export const dropDraft = (key) => keepDraft(key, "");
/** Pour les essais : une autre mémoire que celle du navigateur. */
export const useStore = (s) => ((store = s), (mem = null));
