// Petits réglages gardés dans ce navigateur. Un stockage plein ou interdit (navigation privée) ne casse rien.
export function kept(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}
export function keep(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {}
}
/** Un interrupteur, allumé tant qu'on ne l'a pas coupé. */
export const flag = (key) => ({ get: () => kept(key) !== "non", set: (on) => keep(key, on ? "oui" : "non") });
