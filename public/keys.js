// Les raccourcis, quel que soit le clavier.

/**
 * Le chiffre voulu, de 1 à 9, ou 0. Un clavier français donne « & é " ' ( » sur la rangée du haut sans Maj :
 * c'est alors la place de la touche qui compte. Avec Maj, seul le caractère fait foi.
 */
export const digitOf = (e) => Number(/^[1-9]$/.test(e.key) ? e.key : ((!e.shiftKey && /^Digit([1-9])$/.exec(e.code ?? "")?.[1]) || 0));

/** La main est-elle dans ce panneau, ou nulle part ? Sur un autre bouton de la page, ses touches sont à lui. */
export const handIn = (el, at, body = document.body) => !at || at === body || el.contains(at);
