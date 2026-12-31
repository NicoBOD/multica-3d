// Le nom à recopier avant une suppression définitive : la même comparaison dans la page et sur le serveur.
// Une apostrophe du clavier, deux espaces qui n'en font qu'une à l'écran ou un nom interminable ne bloquent pas.

const MOST = 60;
const tidy = (s) => String(s ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
const plain = (s) => tidy(s).replace(/[’‘ʼ´`]/g, "'");

/** Ce qu'on demande de recopier : le nom, ou seulement son début s'il est très long. */
export function toCopy(name) {
  const all = [...tidy(name)];
  return all.length > MOST ? all.slice(0, MOST).join("").trim() : all.join("");
}
export const sameName = (typed, name) => Boolean(plain(typed)) && [toCopy(name), name].some((x) => plain(x) === plain(typed));
/** Le nom affiché n'est-il que le début ? */
export const isCut = (name) => toCopy(name) !== tidy(name);
