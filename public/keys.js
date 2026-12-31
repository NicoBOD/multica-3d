// Les raccourcis, quel que soit le clavier.
import { flag } from "./kept.js";

/**
 * Le chiffre voulu, de 1 à 9, ou 0. Un clavier français donne « & é " ' ( » sur la rangée du haut sans Maj :
 * c'est alors la place de la touche qui compte. Avec Maj, seul le caractère fait foi.
 */
export const digitOf = (e) => Number(/^[1-9]$/.test(e.key) ? e.key : ((!e.shiftKey && /^Digit([1-9])$/.exec(e.code ?? "")?.[1]) || 0));

/** La main est-elle dans ce panneau, ou nulle part ? Sur un autre bouton de la page, ses touches sont à lui. */
export const handIn = (el, at, body = document.body) => !at || at === body || el.contains(at);

/** Les touches d'une seule lettre : on peut les couper (dictée vocale, clavier partagé). Ctrl+K, F1, Échap et les flèches restent. */
export const letters = flag("painel-raccourcis");
/** Une lettre, un chiffre ou un signe tapé seul, hors d'un champ de texte : un raccourci, jamais une saisie. */
export const isLetter = (e, at = document.activeElement) => e.key?.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey && !(at?.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(at?.tagName ?? "") && !["range", "checkbox", "radio"].includes(at.type)));
/** Posé avant tous les autres, ce filtre vaut pour chaque écran, même chargé plus tard. */
export const muteLetters = (root = window) => root.addEventListener("keydown", (e) => !letters.get() && isLetter(e) && e.stopImmediatePropagation(), true);
