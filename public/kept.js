// Petits réglages gardés dans ce navigateur, et le seul endroit qui touche à son stockage : plein ou interdit
// (navigation privée, données du site bloquées), il lève une erreur à chaque accès. Rien ne casse alors : le choix
// vaut jusqu'à la fermeture de la page.
const memory = new Map(); // ce que le navigateur n'a pas pu garder

export function kept(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
/** Rend faux si le navigateur ne l'a pas gardé pour la prochaine visite. */
export function keep(key, value) {
  try {
    globalThis.localStorage.setItem(key, value);
    return memory.delete(key), true;
  } catch {
    return memory.set(key, String(value)), false;
  }
}
export function drop(key) {
  memory.delete(key);
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {}
}
/** Tout ce qui est gardé ; null si le stockage est interdit. */
export function keptKeys() {
  try {
    return Object.keys(globalThis.localStorage);
  } catch {
    return null;
  }
}
/** Les mêmes gestes, sous la forme que certains modules reçoivent en réglage. */
export const storage = { getItem: kept, setItem: keep, removeItem: drop };
/** Un interrupteur, allumé tant qu'on ne l'a pas coupé. */
export const flag = (key) => ({ get: () => kept(key) !== "non", set: (on) => keep(key, on ? "oui" : "non") });

/** Une petite note propre à cet onglet : elle survit à un rechargement, pas à la fermeture. */
export function tabKept(key) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
export function tabKeep(key, value) {
  try {
    sessionStorage.setItem(key, value);
  } catch {}
}
